// A system of one to five repositories (SEAM-LEARN-1, JavaScript only, behind SEAM_LEARN=1). The owner adds
// a repository in Settings, takes one out, and changes the branch that Seam reads. Rows are in
// system_repository (migration 10); the first one is also the system's own `repository` and `branch`.
//
// Adding takes the owner through the host once more (the way of /systems/connected): only a repository
// that the owner's own authorization lists as administered, that Seam's application can see, and that is
// in no other system may join. The names found go in the session for this system, and each press checks
// them again. A repository is in one system only; a system holds at most MOST_REPOSITORIES.
//
// What a repository's findings do: the actions (an issue, a fix, a change) work on the first repository
// of a system only. A finding of another repository is shown with its repository, and offers none.

import { AccessGone } from "./appauth.js";
import { branchExists, decide, readSignals, suggest } from "./branch.js";
import { parseBranch, parseRepository, REPOSITORY_APP } from "./facts.js";
import { HostError, isJobsRepository } from "./hostapp.js";
import { MOST_REPOSITORIES, note, OWNER, systemRepositories } from "./model.js";
import * as pages from "./pages-repos.js";
import { scheduleScan, VIA_APP } from "./scan.js";
import { dropGraphs, flagRelink } from "./update.js";
import { OWNER_ONLY } from "./roles.js";
import { notAllowed, notFound, redirect } from "./web.js";

const ADD_LIST = "repositories_to_add"; // { system, names }: what the owner's authorization listed, for one system
const LISTED_MOST = 100; // the host's largest page: the names kept in the session
const POST = ["POST"];
const BOTH = ["GET", "POST"];
const methods = (allowed, run) => (req) => (allowed.includes(req.method) ? run(req) : notAllowed(allowed));

export const learnOn = (req) => req.settings.learn && req.system.via === VIA_APP;
const back = (system) => `/systems/${system.id}/settings`;
const say = (req, words) => req.session.set("settings_problem", words);

// The system that a way back is for: one that this person owns, that came in through the application,
// and that is still looked at. Null for anything else, so a made-up number does nothing.
export function addTarget(req, text) {
  if (!req.settings.learn || !/^[0-9]{1,15}$/.test(text)) return null;
  const row = req.storage.one(
    "SELECT system.* FROM system JOIN membership ON membership.system_id = system.id WHERE system.id = ? AND membership.person_id = ? AND membership.role = ? AND system.removed IS NULL AND system.via = ? AND system.access_lost IS NULL",
    Number(text),
    req.person.id,
    OWNER,
    VIA_APP,
  );
  return row === null ? null : { id: row.id, installation: row.installation_id };
}

// Is this repository in a system other than `systemId` (of anybody's), as its own or as one of its repositories?
export const heldElsewhere = (storage, repository, systemId) =>
  storage.one(
    `SELECT system.id FROM system WHERE system.removed IS NULL AND system.id != ? AND lower(system.repository) = lower(?)
     UNION SELECT system.id FROM system_repository JOIN system ON system.id = system_repository.system_id WHERE system.removed IS NULL AND system_repository.removed IS NULL AND system.id != ? AND lower(system_repository.repository) = lower(?)`,
    systemId,
    repository,
    systemId,
    repository,
  ) !== null;

// The names the way back found, for the system, after it checked each one: administered by the owner,
// seen by the application, in no other system and not in this one already.
export function keepListed(req, target, found) {
  const mine = new Set(systemRepositories(req.storage, { id: target.id }).map((one) => one.repository.toLowerCase()));
  const names = [];
  for (const installation of found) {
    if (installation.id !== target.installation) continue;
    for (const one of installation.repositories) {
      if (names.length < LISTED_MOST && !isJobsRepository(req.settings, one.repository) && req.administers(one) && !mine.has(one.repository.toLowerCase()) && !heldElsewhere(req.storage, one.repository, target.id)) names.push(one.repository);
    }
  }
  req.session.set(ADD_LIST, { system: target.id, names });
  return redirect(`/systems/${target.id}/settings/repositories/add`);
}

// SEAM-RECONNECT: where may the new repositories of one connection join? The systems of this person that came in through the application, that Seam still reads, that
// were made of this installation (a system reads all its repositories through one installation), and that have room for all of them. `likely` is true when each owner
// of a new repository (the part before "/") already owns a repository of the system.
const ownerOf = (repository) => repository.slice(0, repository.indexOf("/")).toLowerCase();
export function roomFor(storage, personId, installation, repositories) {
  const rows = storage.all(
    "SELECT system.* FROM system JOIN membership ON membership.system_id = system.id WHERE membership.person_id = ? AND membership.role = ? AND system.removed IS NULL AND system.via = ? AND system.access_lost IS NULL AND system.installation_id = ? ORDER BY system.name, system.id",
    personId,
    OWNER,
    VIA_APP,
    installation,
  );
  const owners = new Set(repositories.map(ownerOf));
  return rows
    .map((row) => ({ id: row.id, name: row.name, held: systemRepositories(storage, row).map((one) => one.repository) }))
    .filter((one) => one.held.length + repositories.length <= MOST_REPOSITORIES)
    .map((one) => ({ ...one, likely: [...owners].every((owner) => one.held.some((name) => ownerOf(name) === owner)) }));
}

const candidates = (req) => {
  const kept = req.session.get(ADD_LIST, null);
  if (kept === null || typeof kept !== "object" || kept.system !== req.system.id || !Array.isArray(kept.names)) return null;
  const mine = new Set(systemRepositories(req.storage, req.system).map((one) => one.repository.toLowerCase()));
  return kept.names.filter((name) => typeof name === "string" && !isJobsRepository(req.settings, name) && !mine.has(name.toLowerCase()) && !heldElsewhere(req.storage, name, req.system.id));
};

const hostContext = (req) => ({ storage: req.storage, memory: req.memory, settings: req.settings, fetch: req.fetch, now: req.now });

// The repository joins the system (the one of the request, or `system`), in one stretch with its checks, after the host was asked.
export function join(req, repository, decided, system = req.system) {
  const { storage } = req;
  return storage.transaction(() => {
    const rows = systemRepositories(storage, system);
    if (isJobsRepository(req.settings, repository)) return "That repository belongs to Seam itself, so Seam added nothing.";
    if (rows.length >= MOST_REPOSITORIES) return `A system holds at most ${MOST_REPOSITORIES} repositories, so Seam added nothing.`;
    if (rows.some((one) => one.repository.toLowerCase() === repository.toLowerCase()) || heldElsewhere(storage, repository, system.id)) return `${repository} is in a system already, so Seam added nothing. A repository is in one system only.`;
    if (rows[0].id === 0) {
      // a system that has no row yet: its own repository gets one first, and its findings are named
      const first = storage.one("INSERT INTO system_repository (system_id, repository, repository_id, branch, added) VALUES (?, ?, ?, ?, ?) RETURNING id", system.id, system.repository, system.repositoryId, system.branch, system.created).id;
      storage.run("UPDATE finding SET repository_id = ? WHERE system_id = ? AND repository_id = 0", first, system.id);
    }
    storage.run("INSERT INTO system_repository (system_id, repository, branch, reason, staging, added) VALUES (?, ?, ?, ?, ?, ?)", system.id, repository, decided.branch, decided.reason, decided.staging, req.now);
    note(storage, system.id, req.person.login, `Added the repository ${repository}, reading the branch ${decided.branch}.`, req.now);
    flagRelink(storage, system.id); // slice 4: a system that has a model reads the new repository, links it, and shows what changed
    if (storage.one("SELECT state FROM scan WHERE system_id = ?", system.id)?.state !== "running") scheduleScan(req, system.id, req.now); // a look that runs reads it by itself
    req.session.pop(ADD_LIST, null);
    return `Seam added ${repository} and reads the branch ${decided.branch} of it. Seam looks at the system again now.`;
  });
}

const failure = (error) => (error instanceof AccessGone ? "Seam's access to this repository was taken away on the host." : error instanceof HostError ? `the host did not answer as Seam needs (${error.message})` : null);

export const repositoryAdd = {
  rule: OWNER_ONLY,
  run: methods(BOTH, (req) => {
    if (!learnOn(req)) return notFound();
    const system = req.system;
    const listed = candidates(req);
    if (listed === null) {
      say(req, "Press Add another repository again: Seam must read the list of your repositories on the host first.");
      return redirect(back(system));
    }
    if (systemRepositories(req.storage, system).length >= MOST_REPOSITORIES) {
      say(req, `A system holds at most ${MOST_REPOSITORIES} repositories, so Seam added nothing.`);
      return redirect(back(system));
    }
    const form = req.method === "POST" ? req.form() : req.query();
    const repository = parseRepository(form.get("repository", ""));
    if (repository === null || !listed.includes(repository)) {
      if (req.method === "POST") {
        say(req, "That repository is not on the list. It may be in another system now, or the list is old.");
        return redirect(`/systems/${system.id}/settings/repositories/add`);
      }
      return req.page(pages.addList, { place: "settings", most: MOST_REPOSITORIES, candidates: listed, problem: req.session.pop("settings_problem", "") });
    }
    const ctx = hostContext(req);
    const { session } = req;
    // the host is asked after the rule has passed (handle.js): the signals of the repository, then the answer
    if (req.method === "GET") {
      req.afterwards = async () => {
        try {
          const signals = await readSignals(ctx, system.installationId, repository);
          return req.page(pages.branchQuestion, { place: "settings", repository, choice: suggest(signals), branches: signals.branches });
        } catch (error) {
          const words = failure(error);
          if (words === null) throw error;
          session.set("settings_problem", `Seam could not read ${repository}: ${words}.`);
          return redirect(`/systems/${system.id}/settings/repositories/add`);
        }
      };
      return redirect(back(system));
    }
    const choice = form.get("unsure", "") === "yes" ? "unsure" : form.get("branch", "");
    if (choice !== "unsure" && parseBranch(choice) === null) {
      say(req, "Pick one of the branches, or press Not sure.");
      return redirect(`/systems/${system.id}/settings/repositories/add?repository=${encodeURIComponent(repository)}`);
    }
    req.afterwards = async () => {
      let words;
      try {
        const signals = await readSignals(ctx, system.installationId, repository);
        if (choice !== "unsure" && !signals.branches.includes(choice) && !(await branchExists(ctx, system.installationId, repository, choice))) words = `${repository} has no branch ${choice}, so Seam added nothing.`;
        else words = join(req, repository, decide(signals, choice));
      } catch (error) {
        const reason = failure(error);
        if (reason === null) throw error;
        words = `Seam could not read ${repository}: ${reason}. Seam added nothing.`;
      }
      session.set("settings_problem", words);
      return redirect(back(system));
    };
    return redirect(back(system));
  }),
};

// Take a repository out of the system: never the last one. Its findings go with it; its row stays, marked.
export const repositoryRemove = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    if (!learnOn(req)) return notFound();
    const { storage, system } = req;
    const rows = systemRepositories(storage, system);
    const target = rows.find((one) => one.id === req.args.repository);
    if (target === undefined) return notFound();
    if (rows.length < 2) {
      say(req, "A system holds at least one repository, so Seam keeps this one.");
      return redirect(back(system));
    }
    const first = rows[0].id === target.id;
    // the fixes in the jobs table are of the first repository: they go with it, and none may be running
    if (first && storage.one("SELECT id FROM job WHERE system_id = ? AND state IN ('waiting', 'running', 'publishing')", system.id) !== null) {
      say(req, "A fix or a change is running in this system. Take the repository out when it ends.");
      return redirect(back(system));
    }
    storage.run("UPDATE system_repository SET removed = ? WHERE id = ? AND system_id = ?", req.now, target.id, system.id);
    dropGraphs(storage, { repositoryId: target.id }); // its graph and its facts go with it (SEAM-LEARN-1, slice 2 and 4)
    flagRelink(storage, system.id); // slice 4: a system that has a model links its other repositories again, and shows what changed
    // its findings are deleted; one that has an explanation stays, marked gone, because the explanation's cost counts in the monthly limit
    storage.run("DELETE FROM finding WHERE system_id = ? AND repository_id = ? AND NOT EXISTS (SELECT 1 FROM explanation WHERE explanation.finding_id = finding.id)", system.id, target.id);
    storage.run("UPDATE finding SET gone = ? WHERE system_id = ? AND repository_id = ? AND gone IS NULL", req.now, system.id, target.id);
    if (first) {
      storage.run("DELETE FROM job WHERE system_id = ? AND kind IN ('pin', 'lock')", system.id);
      storage.run("UPDATE system SET repository = ?, branch = ? WHERE id = ?", rows[1].repository, rows[1].branch, system.id);
    }
    note(storage, system.id, req.person.login, `Took the repository ${target.repository} out of the system.`, req.now);
    say(req, `Seam took ${target.repository} out of this system and deleted its findings. It stays given to Seam's application on the host until you take it out there.`);
    return redirect(back(system));
  }),
};

// Change the branch that Seam reads in one repository: it must exist.
export const repositoryBranch = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    if (!learnOn(req)) return notFound();
    const { storage, system, session } = req;
    const target = systemRepositories(storage, system).find((one) => one.id === req.args.repository);
    if (target === undefined) return notFound();
    const branch = parseBranch(req.form().get("branch", ""));
    if (branch === null) {
      say(req, "Give the name of a branch: letters, digits, dots, dashes, underscores and slashes.");
      return redirect(back(system));
    }
    const ctx = hostContext(req);
    req.afterwards = async () => {
      let words;
      try {
        if (!(await branchExists(ctx, system.installationId, target.repository, branch))) words = `${target.repository} has no branch ${branch}, so Seam kept ${target.branch}.`;
        else {
          storage.transaction(() => {
            if (systemRepositories(storage, system).some((one) => one.id === target.id)) {
              storage.run("UPDATE system_repository SET branch = ?, reason = 'chosen by you', staging = '' WHERE id = ? AND system_id = ?", branch, target.id, system.id);
              if (systemRepositories(storage, system)[0].id === target.id) storage.run("UPDATE system SET branch = ? WHERE id = ?", branch, system.id);
              note(storage, system.id, req.person.login, `Changed the branch of ${target.repository} to ${branch}.`, req.now);
            }
          });
          words = `Seam reads the branch ${branch} of ${target.repository} from now on.`;
        }
      } catch (error) {
        const reason = failure(error);
        if (reason === null) throw error;
        words = `Seam could not check the branch of ${target.repository}: ${reason}. It kept ${target.branch}.`;
      }
      session.set("settings_problem", words);
      return redirect(back(system));
    };
    return redirect(back(system));
  }),
};

// Is this repository one of the repositories of a system of this person, and not that system's own (first) one?
export const heldAsExtra = (storage, personId, repository) =>
  storage.one(
    "SELECT system.id FROM system_repository JOIN system ON system.id = system_repository.system_id JOIN membership ON membership.system_id = system.id WHERE membership.person_id = ? AND membership.role = ? AND system.removed IS NULL AND system_repository.removed IS NULL AND lower(system_repository.repository) = lower(?) AND lower(system.repository) != lower(?)",
    personId,
    OWNER,
    repository,
    repository,
  ) !== null;
