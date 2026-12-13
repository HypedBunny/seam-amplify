// Who may reach what. Deny by default: control/roles.py.
//
// Every view carries one rule. `enforce` runs before every view and enforces the rule itself, so a
// view cannot forget to check, and a view with no rule (or a rule not in RULES) answers nobody.
//
// | Rule         | Who passes |
// |--------------|------------|
// | `PUBLIC`     | Anyone. Only the pages in PUBLIC_NAMES may carry it |
// | `OPEN`       | Anyone, by GET or HEAD, and no session is read. Only the addresses in OPEN_NAMES |
// | `PERSON`     | A signed-in person |
// | `OWNER_ONLY` | The owner of the system in the address (Django's OWNER) |
// | `MEMBERS`    | Its owner, its admin or its reviewer |
// | `ADMINS`     | Its owner or its admin (SEAM-FIXES-2: approve fixes, approve and merge) |
// | `SETUP`      | Its owner, its reviewer, or the person invited to its set-up task |
// | `RUNNER`     | A job of the paired repository: the CI identity token and the pairing code (api.js) |
// | `OPERATOR`   | The operator of this Seam: the first account on SEAM_ALLOWED_ACCOUNTS. JavaScript only: the repository application |
//
// Every rule that names a person passes only an account on the sign-in list, checked again at
// every request. A person who has no part in a system gets "not found", never "not allowed".

import { ADMIN, INVITED, OWNER, REVIEWER, SETUP_TASK, getSystem, person as personRow } from "./model.js";
import * as pages from "./pages.js";
import { quote } from "./py.js";
import { allowed } from "./settings.js";
import { DEMO_PAGES, DEMO_WORDS, isDemo } from "./demo.js";
import { redirect, text } from "./web.js";

export const SESSION_PERSON = "person";
export const SESSION_RETURN = "return_person"; // a signed-in person who opened the demo: their own sign-in, kept for "Back to your systems"

const rule = (name, who, roles = []) => Object.freeze({ name, who, roles: Object.freeze(roles) });
export const PUBLIC = rule("public", "anyone");
export const OPEN = rule("open, read only, no session", "open");
export const PERSON = rule("signed in", "person");
export const OWNER_ONLY = rule("owner", "system", [OWNER]);
export const MEMBERS = rule("owner or reviewer", "system", [OWNER, ADMIN, REVIEWER]);
export const ADMINS = rule("owner or admin", "system", [OWNER, ADMIN]);
export const SETUP = rule("owner, reviewer or invited to the set-up", "system", [OWNER, ADMIN, REVIEWER, `${INVITED}:${SETUP_TASK}`]);
export const RUNNER = rule("runner", "runner");
export const OPERATOR = rule("operator", "operator");
export const RULES = Object.freeze([PUBLIC, OPEN, PERSON, OWNER_ONLY, ADMINS, MEMBERS, SETUP, RUNNER, OPERATOR]);

export const PUBLIC_NAMES = Object.freeze(["landing", "sign-in-start", "sign-in-back", "terms", "privacy", "demo", "demo-leave", "demo-model", "try"]); // the last two are the JavaScript's own (SEAM-LEGAL): a person reads them before signing in
export const OPEN_NAMES = Object.freeze(["health", "static", "robots", "llms"]);

export class NotFoundError extends Error {}

export function refuse(words = "You may not do this.") {
  return text(403, words);
}

// accounts/allowed.not_listed: the plain page for an account that is not on the list. A session it
// held is ended first.
export function notListed(req, number, wasIn) {
  if (wasIn) req.session.flush();
  return req.page(pages.notListed, { number, wasIn }, 403);
}

function signedIn(req) {
  const id = req.session.get(SESSION_PERSON, null);
  return id === null ? null : personRow(req.storage.one("SELECT * FROM person WHERE id = ?", id));
}

// Roles.process_view: an answer that refuses, or null after setting req.person, req.system, req.role.
// The runner's rule is admitted by api.js and does not pass here.
export function enforce(req, view, name, rules = RULES, isAllowed = allowed) {
  req.person = req.system = req.role = null;
  const which = view?.rule;
  if (which === undefined || !rules.includes(which)) return refuse("No rule allows this."); // deny by default
  if (which.who === "anyone") {
    if (!PUBLIC_NAMES.includes(name)) return refuse("No rule allows this.");
    const person = signedIn(req);
    req.person = person !== null && (isAllowed(req.settings, person.hostId) || (req.settings.demo && isDemo(person))) ? person : null;
    return null;
  }
  if (which.who === "open") {
    if (!OPEN_NAMES.includes(name) || !["GET", "HEAD"].includes(req.method)) return refuse("No rule allows this.");
    return null; // nothing of a person or a system is read
  }
  if (which.who === "runner") return refuse("No rule allows this."); // a runner's call never reaches here
  const person = signedIn(req);
  if (person === null) {
    if (req.method === "GET") return redirect(`/?next=${quote(req.path, "/")}`);
    return refuse("Sign in first.");
  }
  // SEAM-AMPLIFY-1: the demo person (SEAM_DEMO=1) is on no list; it may only read the pages of
  // DEMO_PAGES, and sign out. Every other page and every press says so, and nothing is written.
  if (req.settings.demo && isDemo(person)) {
    const reads = ["GET", "HEAD"].includes(req.method) && DEMO_PAGES.includes(name);
    if (!reads && name !== "sign-out") return refuse(DEMO_WORDS);
  } else if (!isAllowed(req.settings, person.hostId)) return notListed(req, person.hostId, true); // taken off the list after this session was made
  req.person = person;
  if (which.who === "person") return null;
  if (which.who === "operator") {
    if (req.settings.operator === null || person.hostId !== req.settings.operator) return refuse("Only the operator of this Seam, the first account on its list, may do this.");
    return null;
  }
  const part = req.storage.one(
    "SELECT membership.role, membership.task, membership.system_id FROM membership JOIN system ON system.id = membership.system_id WHERE membership.system_id = ? AND membership.person_id = ? AND system.removed IS NULL ORDER BY membership.id LIMIT 1",
    req.args.system,
    person.id,
  );
  if (part === null) throw new NotFoundError();
  const role = part.role !== INVITED ? part.role : `${INVITED}:${part.task}`;
  if (!which.roles.includes(role)) return refuse();
  req.system = getSystem(req.storage, part.system_id);
  req.role = part.role;
  return null;
}
