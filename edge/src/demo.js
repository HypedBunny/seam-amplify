// The public demo (SEAM_DEMO=1): anyone who opens /demo is signed in as one shared demo person, the
// owner of one demo system, and reads Seam's real pages. Nothing in the demo writes, reaches the Git
// host or calls a model: the demo person may only GET the pages of DEMO_PAGES (roles.js enforces it),
// and every other press or page says DEMO_WORDS. Every page says the data is made up (pages.js).
// The data is Seam's own output (demo-data.js); its times move forward so that the look reads as
// recent, and no look ever starts on it (DEMO_DIGEST).
//
// SEAM-AMPLIFY-1, JavaScript only: with SEAM_DEMO unset, nothing here is reached.

import { DEMO_DATA } from "./demo-data.js";
import { DEMO_MODEL } from "./demo-model.js";
import { HOST } from "./facts.js";
import { sha256Text } from "./sha256.js";

// Not a number, so no account of the Git host can ever have it (accounts are numbers).
export const DEMO_HOST_ID = "demo";
export const DEMO_LOGIN = "demo-founder";
export const DEMO_WORDS = `This is the demo, with made-up data. Sign in with ${HOST} to do this on your own repositories.`;
export const DEMO_SIGNED_IN = "This is the demo, with made-up data. Your own systems are one press away.";
// The data names the Git host as {HOST} (only runner/githost/ may name it); the name goes in here.
const named = (text) => (typeof text === "string" ? text.replaceAll("{HOST}", HOST) : text);
export const DEMO_PAGES = Object.freeze(["landing", "health", "static", "terms", "privacy", "how-seam-works", "after-sign-in", "systems", "home", "history", "settings", "ask-change", "model"]);
// The demo system's pairing digest starts with this; a real one is a hex digest. scan.js leaves such a
// system out of every look, so no step of the alarm ever starts on it.
export const DEMO_DIGEST = "demo-";
const FRESH = 60 * 60 * 1000; // the look reads as one hour old
const DAY = 24 * 60 * 60 * 1000;

export const isDemo = (person) => person !== null && person !== undefined && person.hostId === DEMO_HOST_ID;

// The demo system's history and jobs, from the data, relative to the end of its look. A change asked and
// made (Seam's next stage) keeps no address: on the real host the demo's names could one day belong to
// someone, so the pages show the numbers and link nowhere.
function fill(storage, id, personId, end) {
  const d = DEMO_DATA;
  for (const e of d.events) storage.run("INSERT INTO event (system_id, at, who, what, cost) VALUES (?, ?, ?, ?, ?)", id, end + e.at, e.who, named(e.what), e.cost);
  for (const j of d.jobs ?? []) {
    storage.run(
      "INSERT INTO job (system_id, kind, target, asked_by, asked, state, step, detail, said, branch, pr_number, pr_url, cost, finished) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)",
      id, j.kind, j.target, personId, end + j.asked, j.state, j.step, j.detail, named(j.said), j.branch, j.pr_number, j.cost, j.finished === null ? null : end + j.finished,
    );
  }
}

// SEAM-LEARN-1, slice 3 (3.5): with Learn on, the demo system has two repositories and a confirmed model of both (demo-model.js, written by
// hand and checked by a test against the validator of Nova's answers). Made once; a demo made before gets it at its next visit.
const DEMO_VERSION = sha256Text(JSON.stringify(DEMO_MODEL)).slice(0, 16); // the made-up map's version

function ensureModel(storage, systemId, personId, end) {
  // A demo made before migration 10 got a row for its first repository from the migration, and an older version of this
  // function then added a second row for it (the map showed it twice). Keep the first row, which the findings name, and move
  // the graph onto it.
  for (const twin of storage.all("SELECT a.id AS keep, b.id AS twin FROM system_repository a JOIN system_repository b ON b.system_id = a.system_id AND b.repository = a.repository AND b.id > a.id WHERE a.system_id = ? AND a.removed IS NULL AND b.removed IS NULL", systemId)) {
    storage.run("UPDATE repo_graph SET system_repository_id = ? WHERE system_repository_id = ?", twin.keep, twin.twin);
    storage.run("UPDATE system_repository SET removed = ? WHERE id = ?", end, twin.twin);
  }
  // The demo's map follows demo-model.js: when the made-up data changes, a demo made before gets the new map at its next visit.
  const kept = storage.one("SELECT id, model FROM system_model WHERE system_id = ?", systemId);
  if (kept !== null) {
    if (JSON.parse(kept.model || "{}").demoVersion === DEMO_VERSION) return;
    storage.run("DELETE FROM repo_facts WHERE repo_graph_id IN (SELECT id FROM repo_graph WHERE system_id = ?)", systemId);
    storage.run("DELETE FROM repo_graph WHERE system_id = ?", systemId);
    storage.run("DELETE FROM system_model WHERE id = ?", kept.id);
  }
  const model = DEMO_MODEL;
  for (const one of model.repositories) {
    const row =
      storage.one("SELECT id FROM system_repository WHERE system_id = ? AND repository = ? AND removed IS NULL", systemId, one.repository) ??
      storage.one("INSERT INTO system_repository (system_id, repository, branch, added) VALUES (?, ?, ?, ?) RETURNING id", systemId, one.repository, one.branch, end - 2 * DAY);
    storage.run("INSERT INTO repo_graph (system_id, system_repository_id, sha, built, step, cursor, graph, counts) VALUES (?, ?, 'abc1234', ?, 'done', '{}', ?, ?)", systemId, row.id, end - 60 * 1000, JSON.stringify(one.graph), JSON.stringify(one.counts));
  }
  const a = model.answer;
  storage.run(
    "INSERT INTO system_model (system_id, state, asked, done, model, cost, purpose, parts, flows, questions, confirmed, confirmed_by, said) VALUES (?, 'confirmed', ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, '')",
    systemId, end - 30 * 1000, end - 20 * 1000, JSON.stringify({ id: "", ...model.meta, tries: 0, retryAt: 0, stopped: false, dropped: 0, demoVersion: DEMO_VERSION }), a.purpose, JSON.stringify(a.parts), JSON.stringify(a.flows), JSON.stringify(a.questions), end - 10 * 1000, personId,
  );
}

// The demo person's id and the demo system's id; makes them on first use, and moves the dates of the
// look forward once it is a day old. Run it inside a transaction: a view's is (handle.js runs each view in one).
export function ensureDemo(storage, now, learn = false) {
  {
    let person = storage.one("SELECT id FROM person WHERE host_id = ?", DEMO_HOST_ID);
    if (person === null) {
      person = storage.one("INSERT INTO person (host_id, login, joined, name, tour) VALUES (?, ?, ?, ?, 'skipped') RETURNING id", DEMO_HOST_ID, DEMO_LOGIN, now, "Demo visitor");
    }
    let system = storage.one(
      "SELECT system.id, scan.finished FROM system JOIN membership ON membership.system_id = system.id JOIN scan ON scan.system_id = system.id WHERE membership.person_id = ? AND system.removed IS NULL ORDER BY system.id LIMIT 1",
      person.id,
    );
    if (system === null) {
      const end = now - FRESH;
      const d = DEMO_DATA;
      const id = storage.one(
        "INSERT INTO system (name, repository, branch, pairing, pairing_digest, created, via, installation_id) VALUES (?, ?, ?, '', ?, ?, 'app', '') RETURNING id",
        d.system.name,
        d.system.repository,
        d.system.branch,
        `${DEMO_DIGEST}${now}`, // unique, and no pairing code hashes to it
        end + (d.events[0]?.at ?? 0),
      ).id;
      storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, ?, 'owner', '', ?)", id, person.id, end);
      storage.run(
        "INSERT INTO scan (system_id, state, step, cursor, started, finished, next_at, said, error, runs) VALUES (?, 'done', 'start', '{}', ?, ?, ?, ?, '', ?)",
        id,
        end + d.scan.started,
        end,
        end + DAY, // what the page says of the next look; no look starts on it (DEMO_DIGEST)
        named(d.scan.said),
        d.scan.runs,
      );
      for (const f of d.findings) {
        storage.run(
          "INSERT INTO finding (system_id, key, kind, severity, rank, mark, source, title, what, why, fix, place, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          id, f.key, f.kind, f.severity, f.rank, f.mark, named(f.source), named(f.title), named(f.what), named(f.why), named(f.fix), f.place, end + f.first_seen, end + f.last_seen,
        );
      }
      fill(storage, id, person.id, end);
      if (learn) ensureModel(storage, id, person.id, end);
      return { person: person.id, system: id };
    }
    // A demo made from older data (fewer events or jobs than the data now has) gets the data's again.
    const count = (table) => storage.one(`SELECT count(*) AS n FROM ${table} WHERE system_id = ?`, system.id).n;
    if (count("event") !== DEMO_DATA.events.length || count("job") !== (DEMO_DATA.jobs ?? []).length) {
      storage.run("DELETE FROM event WHERE system_id = ?", system.id);
      storage.run("DELETE FROM job WHERE system_id = ?", system.id);
      fill(storage, system.id, person.id, system.finished);
    }
    const shift = now - FRESH - system.finished;
    if (shift > DAY) {
      storage.run("UPDATE scan SET started = started + ?, finished = finished + ?, next_at = next_at + ? WHERE system_id = ?", shift, shift, shift, system.id);
      storage.run("UPDATE finding SET first_seen = first_seen + ?, last_seen = last_seen + ? WHERE system_id = ?", shift, shift, system.id);
      storage.run("UPDATE event SET at = at + ? WHERE system_id = ?", shift, system.id);
      storage.run("UPDATE system SET created = created + ? WHERE id = ?", shift, system.id);
      storage.run("UPDATE membership SET since = since + ? WHERE system_id = ?", shift, system.id);
      storage.run("UPDATE job SET asked = asked + ?, finished = finished + ? WHERE system_id = ?", shift, shift, system.id);
      storage.run("UPDATE system_model SET asked = asked + ?, done = done + ?, confirmed = confirmed + ? WHERE system_id = ?", shift, shift, shift, system.id);
      storage.run("UPDATE repo_graph SET built = built + ? WHERE system_id = ?", shift, system.id);
      storage.run("UPDATE system_repository SET added = added + ? WHERE system_id = ?", shift, system.id);
    }
    if (learn) ensureModel(storage, system.id, person.id, shift > DAY ? system.finished + shift : system.finished);
    return { person: person.id, system: system.id };
  }
}
