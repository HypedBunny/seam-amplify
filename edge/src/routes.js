// Every address of the control plane, in the order of control/urls.py, each with its view and so
// with its rule. edge/tests/ fail if one has no rule, and `enforce` refuses it at run time anyway.

import * as views from "./views.js";
import { PATHS } from "./api.js";
import { FIX_PATHS } from "./jobs.js";

const route = (name, pattern, view) => ({ name, pattern, view, regex: compile(pattern) });

// Django's path converters: int, str, slug, as `path()` turns them into a pattern.
function compile(pattern) {
  const source = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/<(int|str|slug):(\w+)>/g, (whole, kind, name) => `(?<${name}>${{ int: "[0-9]+", str: "[^/]+", slug: "[-a-zA-Z0-9_]+" }[kind]})`);
  return new RegExp(`^${source}$`);
}

export const ROUTES = [
  route("landing", "", views.landing),
  route("health", "health", views.health),
  route("terms", "terms", views.terms),
  route("privacy", "privacy", views.privacy),
  route("static", "static/<str:name>", views.staticFile),
  route("sign-in-start", "sign-in/start", views.start),
  route("sign-in-back", "sign-in/back", views.signInBack),
  route("sign-out", "sign-out", views.signOut),
  route("after-sign-in", "start", views.afterSignIn),
  route("invite", "invite/<str:code>", views.invite),
  route("systems", "systems/", views.systemsList),
  route("add", "systems/add", views.add),
  route("elsewhere", "systems/elsewhere", views.elsewhere),
  route("choose", "systems/add/choose", views.choose),
  route("chosen", "systems/add/chosen", views.chosen),
  route("connected", "systems/connected", views.connected),
  route("connected-back", "systems/connected/back", views.connectedBackView),
  route("home", "systems/<int:system>/", views.home),
  route("setup", "systems/<int:system>/setup", views.setup),
  route("send-setup", "systems/<int:system>/setup/send", views.sendSetup),
  route("stage", "systems/<int:system>/stage/<slug:slug>", views.stage),
  route("check-again", "systems/<int:system>/check-again", views.checkAgain),
  route("look-again", "systems/<int:system>/look-again", views.lookAgain),
  route("file-issue", "systems/<int:system>/findings/<int:finding>/issue", views.fileIssue),
  route("file-critical", "systems/<int:system>/findings/critical/issues", views.fileCritical),
  route("fix-package", "systems/<int:system>/findings/<int:finding>/fix", views.fixPackage),
  route("explain-finding", "systems/<int:system>/findings/<int:finding>/explain", views.explainFinding),
  route("ask-change", "systems/<int:system>/change", views.askChange),
  route("answer-item", "systems/<int:system>/needs/<int:item>", views.answerItem),
  route("mark-journeys", "systems/<int:system>/safety-net/journeys", views.markJourneys),
  route("plan-quote", "systems/<int:system>/plan/quote", views.planQuote),
  route("plan-stop", "systems/<int:system>/plan/stop", views.planStop),
  route("plan-continue", "systems/<int:system>/plan/continue", views.planContinue),
  route("ai-account", "systems/<int:system>/ai-account", views.aiAccount),
  route("history", "systems/<int:system>/history", views.history),
  route("settings", "systems/<int:system>/settings", views.systemSettings),
  route("rename", "systems/<int:system>/settings/name", views.rename),
  route("invite-reviewer", "systems/<int:system>/settings/invite", views.inviteReviewer),
  route("remove", "systems/<int:system>/settings/remove", views.remove),
  route("operator", "operator/repository-app", views.operatorApp),
  route("operator-back", "operator/repository-app/back", views.operatorBack),
  route("operator-forget", "operator/repository-app/forget", views.operatorForget),
  route("operator-legal", "operator/legal", views.operatorLegal),
  route("people", "operator/people", views.people),
  route("tour", "tour", views.tour),
  route("how-seam-works", "how-seam-works", views.howSeamWorks),
  route("demo", "demo", views.demo), // SEAM-AMPLIFY-1: the public demo
  route("try", "try", views.tryNow), // SEAM-AMPLIFY-1: the sign-in page, when the landing page is at /
  route("contact", "contact", views.contact), // SEAM-AMPLIFY-1: e-mail from the operator, by consent
  route("runner-pair", PATHS.pair.slice(1), views.runnerPair),
  route("runner-pull", PATHS.pull.slice(1), views.runnerPull),
  route("runner-publish", PATHS.publish.slice(1), views.runnerPublish),
  route("runner-progress", PATHS.progress.slice(1), views.runnerProgress),
  route("runner-ask", PATHS.ask.slice(1), views.runnerAsk),
  route("runner-fix-begin", FIX_PATHS.begin.slice(1), views.fixBegin),
  route("runner-fix-end", FIX_PATHS.end.slice(1), views.fixEnd),
];

// The addresses that only the JavaScript control plane has: the repository application, its list,
// and since SEAM-APP connecting through it, the scan and the issues (Django stays the reference for
// what existed, frozen). The comparison with Django names them.
export const JAVASCRIPT_ONLY = Object.freeze(["terms", "privacy", "choose", "chosen", "connected", "connected-back", "look-again", "file-issue", "file-critical", "fix-package", "explain-finding", "ask-change", "operator", "operator-back", "operator-forget", "operator-legal", "people", "tour", "how-seam-works", "demo", "try", "contact", "runner-fix-begin", "runner-fix-end"]);

// The route of a path (Django's path_info, without its first "/"), with its parts: the first that matches.
export function resolve(routes, path) {
  for (const one of routes) {
    const found = one.regex.exec(path);
    if (found === null) continue;
    const args = {};
    for (const [name, value] of Object.entries(found.groups ?? {})) args[name] = one.pattern.includes(`<int:${name}>`) ? toInt(value) : value;
    return { route: one, args };
  }
  return null;
}

// int(text) of an address's digits. Past the exact numbers no row has the id, so it is -1, which no row has either.
function toInt(digits) {
  const number = Number(digits);
  return Number.isSafeInteger(number) ? number : -1;
}
