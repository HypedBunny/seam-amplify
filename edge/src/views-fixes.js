// The presses of SEAM-FIXES-2 (the owner's decisions of 2026-12-09), each behind a rule of roles.js:
//   POST /systems/<id>/fixes               approve one recommended fix (a group or one package)  owner or admin
//   GET  /systems/<id>/jobs/<job>/approve  the screen where "Approve and merge" is decided     owner or admin
//   POST /systems/<id>/jobs/<job>/merge    "Approve and merge" a pull request that Seam opened   owner or admin
//   POST /systems/<id>/settings/role       make a reviewer an admin, or an admin a reviewer      owner only
// Their markup is pages-fixes.js; their logic is fixes.js, merge.js and jobs.js.

import { claimRecommendation, CHANGED, recommend } from "./fixes.js";
import { startLock, runPin } from "./jobs.js";
import { approveAndMerge, claimMerge, mergeable } from "./merge.js";
import { ADMIN, note, REVIEWER } from "./model.js";
import { ADMINS, OWNER_ONLY } from "./roles.js";
import { VIA_APP } from "./scan.js";
import * as pages from "./pages-fixes.js";
import { appContext, kindOf, saidOf, tell } from "./views.js";
import { notAllowed, notFound, redirect } from "./web.js";

const methods = (allowed, run) => (req) => (allowed.includes(req.method) ? run(req) : notAllowed(allowed));
const ownContext = (req) => ({ storage: req.storage, memory: req.memory, settings: req.settings, fetch: req.fetch, now: req.now, who: req.person.login });

export const fixGroup = {
  rule: ADMINS,
  run: methods(["POST"], (req) => {
    const system = req.system;
    const back = `/systems/${system.id}/#recommended`;
    if (system.via !== VIA_APP || system.accessLost !== null) return redirect(back);
    // The list is computed again at the press: a forged or stale id finds nothing.
    const c = appContext(req, system);
    const found = recommend(c.groups, c.jobs, c.scan, c.lockOn).find((one) => one.id === req.form().get("fix", ""));
    if (found === undefined) {
      tell(req.session, "recommended", CHANGED, "error");
      return redirect(back);
    }
    const claimed = claimRecommendation(req.storage, system.id, found, req.person.id, req.now);
    if (claimed.said) {
      tell(req.session, "recommended", claimed.said, "error");
      return redirect(back);
    }
    if (found.kind === "lock" && typeof req.wake === "function") req.wake(claimed.job.next_at); // the alarm ends the job at its deadline (jobs.endLate)
    const ctx = ownContext(req);
    const session = req.session;
    req.afterwards = async () => {
      const done = await (found.kind === "lock" ? startLock : runPin)(ctx, system, claimed.job);
      tell(session, "recommended", done.said, kindOf(done));
      return redirect(back);
    };
    return redirect(back);
  }),
};

export const mergePull = {
  rule: ADMINS,
  run: methods(["POST"], (req) => {
    const system = req.system;
    const form = req.form();
    const where = form.get("back", "");
    const back = where === "change" ? `/systems/${system.id}/change` : where === "approve" ? `/systems/${system.id}/jobs/${Number(req.args.job)}/approve` : `/systems/${system.id}/`;
    if (system.via !== VIA_APP || system.accessLost !== null) return redirect(back);
    const claimed = claimMerge(req.storage, system.id, Number(req.args.job), req.now);
    if (claimed.said) {
      tell(req.session, `merge-${req.args.job}`, claimed.said, "error");
      return redirect(back);
    }
    const ctx = ownContext(req);
    const session = req.session;
    req.afterwards = async () => {
      const done = await approveAndMerge(ctx, system, claimed.job, claimed.d);
      tell(session, `merge-${claimed.job.id}`, done.said, done.merged ? "info" : "error");
      return redirect(back);
    };
    return redirect(back);
  }),
};

export const approvePull = {
  rule: ADMINS,
  run: methods(["GET"], (req) => {
    const system = req.system;
    const job = system.via === VIA_APP ? req.storage.one("SELECT * FROM job WHERE id = ? AND system_id = ?", Number(req.args.job), system.id) : null;
    if (job === null || !mergeable(job)) return notFound();
    return req.page(pages.approve, { place: "home", ...appContext(req, system), job, ...saidOf(req) });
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
