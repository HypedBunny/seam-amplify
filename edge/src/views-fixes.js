// The presses of SEAM-FIXES-2 (the owner's decisions of 2026-12-09), each behind a rule of roles.js:
//   POST /systems/<id>/fixes               approve one recommended fix (a group or one package)  owner or admin
//   GET  /systems/<id>/jobs/<job>/approve  the old screen of approval: it leads to the card on the home      owner or admin
//   POST /systems/<id>/jobs/<job>/merge    "Yes, put it live": merge a pull request that Seam opened       owner or admin
//   POST /systems/<id>/jobs/<job>/later    "Not now" and "Look at it now": the card waits for the next look owner or admin
//   POST /systems/<id>/settings/role       make a reviewer an admin, or an admin a reviewer      owner only
// Their markup is pages-fixes.js; their logic is fixes.js, merge.js and jobs.js.

import { claimRecommendation, CHANGED, recommend } from "./fixes.js";
import { startLock, runPin } from "./jobs.js";
import { approveAndMerge, claimMerge, mergeable } from "./merge.js";
import { ADMIN, note, REVIEWER } from "./model.js";
import { ADMINS, OWNER_ONLY } from "./roles.js";
import { VIA_APP } from "./scan.js";
import { appContext, kindOf, tell } from "./views.js";
import { notAllowed, notFound, redirect } from "./web.js";

const methods = (allowed, run) => (req) => (allowed.includes(req.method) ? run(req) : notAllowed(allowed));
const ownContext = (req) => ({ storage: req.storage, memory: req.memory, settings: req.settings, fetch: req.fetch, now: req.now, who: req.person.login });

export const fixGroup = {
  rule: ADMINS,
  run: methods(["POST"], (req) => {
    const system = req.system;
    const back = `/systems/${system.id}/#suggests`;
    if (system.via !== VIA_APP || system.accessLost !== null) return redirect(back);
    // The list is computed again at the press: a forged or stale id finds nothing.
    const c = appContext(req, system);
    const found = recommend(c.groups, c.jobs, c.scan, c.lockOn).find((one) => one.id === req.form().get("fix", ""));
    if (found === undefined) {
      tell(req.session, "suggests", CHANGED, "error");
      return redirect(back);
    }
    const claimed = claimRecommendation(req.storage, system.id, found, req.person.id, req.now);
    if (claimed.said) {
      tell(req.session, "suggests", claimed.said, "error");
      return redirect(back);
    }
    if (found.kind === "lock" && typeof req.wake === "function") req.wake(claimed.job.next_at); // the alarm ends the job at its deadline (jobs.endLate)
    const ctx = ownContext(req);
    const session = req.session;
    req.afterwards = async () => {
      const done = await (found.kind === "lock" ? startLock : runPin)(ctx, system, claimed.job);
      tell(session, `card-${claimed.job.id}`, done.said, kindOf(done));
      return redirect(`/systems/${system.id}/#card-${claimed.job.id}`); // the fix shows under "Seam is working on", or, once ready, "Seam asks you"
    };
    return redirect(back);
  }),
};

export const mergePull = {
  rule: ADMINS,
  run: methods(["POST"], (req) => {
    const system = req.system;
    const at = `card-${Number(req.args.job)}`;
    const back = `/systems/${system.id}/#${at}`; // the card, in place: its answer comes back as a toast
    if (system.via !== VIA_APP || system.accessLost !== null) return redirect(back);
    const claimed = claimMerge(req.storage, system.id, Number(req.args.job), req.now);
    if (claimed.said) {
      tell(req.session, at, claimed.said, "error");
      return redirect(back);
    }
    const ctx = ownContext(req);
    const session = req.session;
    req.afterwards = async () => {
      const done = await approveAndMerge(ctx, system, claimed.job, claimed.d);
      tell(session, at, done.said, done.merged ? "info" : "error");
      return redirect(back);
    };
    return redirect(back);
  }),
};

// The old address of the screen of approval: the question is on the home now, so it leads to its card. A job that is no pull request of Seam is not found.
export const approvePull = {
  rule: ADMINS,
  run: methods(["GET"], (req) => {
    const system = req.system;
    const job = system.via === VIA_APP ? req.storage.one("SELECT * FROM job WHERE id = ? AND system_id = ?", Number(req.args.job), system.id) : null;
    if (job === null || !mergeable(job)) return notFound();
    return redirect(`/systems/${system.id}/#card-${job.id}`);
  }),
};

// "Not now" and "Look at it now": the time of the press is kept in the job's detail (no new column). The card leaves "Seam asks you" until
// Seam's next daily look has ended (fixes.snoozed), and comes back by itself, or at once with "Look at it now".
export const laterPull = {
  rule: ADMINS,
  run: methods(["POST"], (req) => {
    const system = req.system;
    const at = `card-${Number(req.args.job)}`;
    const job = system.via === VIA_APP && system.accessLost === null ? req.storage.one("SELECT * FROM job WHERE id = ? AND system_id = ?", Number(req.args.job), system.id) : null;
    if (job === null || !mergeable(job)) return redirect(`/systems/${system.id}/`);
    const d = JSON.parse(job.detail || "{}");
    if (d.merged) return redirect(`/systems/${system.id}/#${at}`);
    const now = req.form().get("when", "") === "now";
    if (now) delete d.later;
    else d.later = req.now;
    req.storage.run("UPDATE job SET detail = ? WHERE id = ?", JSON.stringify(d), job.id);
    tell(req.session, at, now ? "Seam asks you about it again." : "Fine. Seam keeps it ready and asks again tomorrow.", "info");
    return redirect(`/systems/${system.id}/#${at}`);
  }),
};

// The owner changes a reviewer into an admin, and an admin back. Nobody else changes, and no other role does.
export const setRole = {
  rule: OWNER_ONLY,
  run: methods(["POST"], (req) => {
    const system = req.system;
    const back = `/systems/${system.id}/settings`;
    const form = req.form();
    const role = form.get("role", "");
    if (system.via !== VIA_APP || ![ADMIN, REVIEWER].includes(role)) return redirect(back);
    const one = req.storage.one("SELECT membership.id, membership.role, person.login FROM membership JOIN person ON person.id = membership.person_id WHERE membership.system_id = ? AND membership.person_id = ? AND membership.role IN (?, ?)", system.id, Number(form.get("person", "")), ADMIN, REVIEWER);
    if (one === null) {
      req.session.set("settings_problem", "Only a reviewer can become an admin, and only an admin can become a reviewer again.");
      return redirect(back);
    }
    if (one.role !== role) {
      req.storage.run("UPDATE membership SET role = ? WHERE id = ?", role, one.id);
      note(req.storage, system.id, req.person.login, role === ADMIN ? `Made ${one.login} an admin: they may approve fixes and merge.` : `Made ${one.login} a technical reviewer again: they only read.`, req.now);
    }
    return redirect(back);
  }),
};
