// The pages and the sign-in: control/accounts/views.py and control/systems/views.py, view by view.
// Every view carries its rule (roles.js); the rule is enforced before the view runs. A view may
// have a part that waits (`prepare`: a digest, the sign-in's call to the Git host), which runs
// before the rule and the view, so that the rule's reading and the view's writes are one
// synchronous stretch with nothing beside it.

import * as api from "./api.js";
import * as documents from "./documents.js";
import { actionsPage, AI_PATHS, editPage, filePage, HOST, HOST_WEB, ISSUER, manifest, MODEL, newFilePage, parseBranch, parseRepository, renderSetup, REPOSITORY_APP, ruleSubject, SETUP_PATH, SETUP_VERSION, settingsPage, SIGNIN, startPage, subject, validName } from "./facts.js";
import { convert, credentials, current as currentApp, exchange, HostError, installationsOf, isJobsRepository, listing, repositoriesOf, signInValues } from "./hostapp.js";
import { compareVersions, VIA_APP, scheduleScan, supportOfPackage } from "./scan.js";
import { claimFindings, FILE_ALL_MOST, fileIssues } from "./issues.js";
import { aiSpent, CHANGE_OFF, changesUsed, claimChange, PERSON_CHANGES, personUsed, claimPin, keysOf, lockable, OFF, packageKey, pinnable, pinOf, REQUEST_MOST, runPin, STARTED_WORDS, startChange, startLock } from "./jobs.js";
import { CHECK_FAILED, CHECK_OFF, checkRequest, refusal, screenRequest, stoppedWords } from "./guard.js";
import { seal } from "./secretbox.js";
import { keptKey, sealKey } from "./appauth.js";
import { netSteps, readNet, readNetQuote, readNetRecipe, readPlan, readPlanQuote } from "./later.js";
import { addTarget, heldAsExtra, heldElsewhere, join, keepListed, learnOn, roomFor } from "./repos.js";
import { contactOf } from "./understand.js";
import { dropGraphs, outsideOf, updating } from "./update.js";
import { modelPage, SAID_KIND } from "./views-model.js";
import { explainContext } from "./model-use.js";
import { ACTIVE, cardsOf, changeState, homeOf, mergedOf } from "./fixes.js";
import { cardOf, draftFor, findingOf, groupOf, vet } from "./recommend.js";
import { changeLimit, digest, firstRepositoryId, getSystem, INVITED, item as itemRow, MOST_REPOSITORIES, newCode, note, OWNER, systemRepositories, person as personRow, PLAN_REVIEWER, relayReviewers, REVIEWER, ROLE_NAMES, SETUP_TASK, SIGN_IN_KEEP_DAYS, tidySignIns } from "./model.js";
import { PATH as SETTINGS_PATH, render as renderSettings, SettingsError } from "./seamfile.js";
import * as pages from "./pages.js";
import * as laterPages from "./pages-later.js";
import * as legalPages from "./pages-legal.js";
import * as appPages from "./pages-app.js";
import * as repoPages from "./pages-repos.js";
import { pyStrip, pySlice, quote, urlencode } from "./py.js";
import { parseExact } from "./pyjson.js";
import * as record from "./record.js";
import { BY_SLUG, formatFixed2, read, readQuote, readReport, STAGES } from "./result.js";
import { MEMBERS, OPEN, OPERATOR, OWNER_ONLY, PERSON, PUBLIC, RUNNER, SETUP, SESSION_PERSON, SESSION_RETURN, notListed, refuse } from "./roles.js";
import { Answer, notAllowed, notFound, redirect, text } from "./web.js";
import { PICTURES, STATIC } from "./static.js";
import { ensureDemo, isDemo } from "./demo.js";
import * as landingPages from "./pages-landing.js";
import { contactAddress } from "./pages-contact.js";
import { passed as turnstilePassed } from "./turnstile.js";
import { askExplain, claimExplain, explanationsOf, FAILED, finishExplain, LIMITS, usage } from "./explain.js";

const QUICK = documents.QUICK;
const QUOTE = documents.QUOTE;
const FULL = documents.FULL;
const START_ITEM = "checkup.full.start.";
const NET_QUOTE = documents.NET_QUOTE;
const NET = documents.NET;
const PLAN_QUOTE = documents.PLAN_QUOTE;
const PLAN = documents.PLAN;
const NET_START_ITEM = "safetynet.start."; // the item that starts the safety net
const JOURNEY_ITEM = "safetynet.j."; // an item that marks a journey
const KEY_JOURNEY = "Key journey";
const NOT_KEY = "Not key";
const START_CHOICE = "Start"; // the one answer that starts paid work
const PLAN_START = "plan.start.";
const PLAN_APPROVE = "plan.approve.";
const PLAN_CARD = "plan.card.";
const PLAN_QUOTED = "plan.quote.";
const PLAN_STOPPED = "plan.stop.";
const PLAN_CONTINUED = "plan.continue.";
const APPROVE_CHOICE = "Approve"; // the one answer that approves a plan
const STOP_WORDS = "Stop with the plan";
const CONTINUE_WORDS = "Go on with the plan";
const MOST_QUOTES = 20; // a contractor's quote can be entered this many times for one system
const DOLLARS = /^(?:[1-9][0-9]{0,6}|[1-9][0-9]{0,2}(?:,[0-9]{3}){1,2})$/; // plain digits, or a comma before each group of three
const KEY_JOURNEYS = 3;
const SHOWN_INVITE = "shown_invite";
const STATE = "signin_state";
const NEXT = "signin_next";
const ASKED = "repositories_asked"; // the state of one listing, with the account and page it asks for
const OPERATOR_STATE = "operator_state"; // the state of one making of the repository application
const CONNECT = "connect_asked"; // the state of one way back from the host after installing Seam's application
const CONNECT_WHERE = "connect_where"; // SEAM-RECONNECT: { installation, repositories: [{ repository, name, branch }] } that wait for the owner to say where they belong
const DONE_MOST = 5; // the finished items that the home shows under Done; the full log is History
const ISSUE_SAID = "issue_said";
const CONNECT_SAID = "connect_said"; // the same kind of message, for the page of Your systems; the operator's two pages have their own keys
const OPERATOR_SAID = "operator_said";
const LEGAL_SAID = "legal_said";
const SAID_AT = "said_at"; // SEAM-UX-1: the element of the home the note is about; the answer goes there
// A press leaves one message for the next page: the page shows it as a toast (pages.js `toast`), red with role "alert" for an error.
const say = (session, key, words, kind, at = "") => {
  session.set(key, words);
  session.set(SAID_AT, at);
  session.set(SAID_KIND, kind);
};
export const tell = (session, at, words, kind = "info") => say(session, ISSUE_SAID, words, kind, at);
// The kind of a finished job's words: a job that failed is an error.
export const kindOf = (done) => (done.failed ? "error" : "info");
// The message that a press left for this page, the element it is about, and its kind.
export const saidOf = (req, key = ISSUE_SAID) => ({ said: req.session.pop(key, ""), saidAt: req.session.pop(SAID_AT, ""), saidKind: req.session.pop(SAID_KIND, "info") });
const CONNECT_PAGE = 100; // the repositories of one installation that one way back reads: the host's largest page

export class NotFound extends Error {}

const methods = (allowedMethods, run) => (req) => (allowedMethods.includes(req.method) ? run(req) : notAllowed(allowedMethods));
const GET = ["GET"];
const POST = ["POST"];
const SAFE = ["GET", "HEAD"];
const BOTH = ["GET", "POST"];

// --- The health URL and the static files: OPEN, no session read.

// AJ, 13 Dec 2026: AI agents may read and score the site (the competition's judges may use them). Every agent may read
// every public page; the signed-in pages answer a sign-in to any visitor, person or agent. llms.txt says what Seam is and
// where an agent can try it without signing in.
export const ROBOTS_TXT = "# Every agent, AI agents included, may read Seam's public pages.\nUser-agent: *\nAllow: /\n";
export const llmsTxt = (demo) => `# Seam

> Seam looks after the software a business runs on. It checks the code every day, prepares the fix, and waits for the owner's yes. It is an entry in the AWS Amplify your Ideas Competition, built on AWS Amplify Gen 3 with Amazon Bedrock (Amazon Nova).

${demo ? `## Try it without signing in

- [The demo](/demo): a demo system (a bakery) with Home, Ask Seam and Your system, as an owner sees them.
- [The demo's system picture](/demo/model): the parts of the system, the tools it uses, and what uses what.

` : ""}## What Seam does

- Checks a connected repository for known security problems and for versions that no longer get fixes, every day.
- Says how things are in one sentence, asks one question, and puts a fix live only when the owner says yes.
- Learns the system first: a graph of the code, and a plain description of what each part is for.
- Takes a change in plain words ("Ask Seam"); an AI agent makes it in a sandbox, behind guardrails and a money cap, and the owner approves it.
- Hosts a part of the system on AWS Amplify ("Look after it", a beta): it works out how to build it, gives production and staging their own addresses, and puts every merge live.

## More

- [How Seam works](/how-seam-works)
- [Terms of use](/terms)
- [Privacy policy](/privacy)
- [Source code (AGPL-3.0)](${HOST_WEB}/HypedBunny/seam-amplify)
`;
export const robots = { rule: OPEN, run: methods(SAFE, () => text(200, ROBOTS_TXT)) };
export const llms = { rule: OPEN, run: methods(SAFE, (req) => text(200, llmsTxt(req.settings.demo))) };

export const health = {
  rule: OPEN,
  run: methods(SAFE, (req) => {
    try {
      req.storage.one("SELECT 1 AS up");
    } catch {
      return text(503, "down");
    }
    return text(200, "up");
  }),
};

const TYPES = { ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };

// Bytes from base64: the runtime's own decoder where it has one (the Worker's runtime has
// Uint8Array.fromBase64), else atob and a copy (Node 22: about 3 ms for the largest picture, once).
export function fromBase64(text, native = Uint8Array.fromBase64) {
  if (typeof native === "function") return native.call(Uint8Array, text);
  const letters = atob(text);
  const bytes = new Uint8Array(letters.length);
  for (let at = 0; at < letters.length; at++) bytes[at] = letters.charCodeAt(at);
  return bytes;
}

// A picture's bytes, from the base64 that static.js carries: turned back once, at its first request.
const PICTURE_BYTES = new Map();
function picture(name) {
  let bytes = PICTURE_BYTES.get(name);
  if (bytes === undefined) {
    bytes = fromBase64(PICTURES[name]);
    PICTURE_BYTES.set(name, bytes);
  }
  return bytes;
}

const FONT = "schibsted-grotesk.woff2";
export const staticFile = {
  rule: OPEN,
  run: methods(SAFE, (req) => {
    const name = req.args.name;
    const body = Object.hasOwn(STATIC, name) ? STATIC[name] : Object.hasOwn(PICTURES, name) ? picture(name) : name === "landing.css" ? landingPages.LANDING_CSS : null; // landing.css: the JavaScript's own (SEAM-AMPLIFY-1)
    if (body === null) throw new NotFound();
    const answer = new Answer(200, body, TYPES[name.slice(name.lastIndexOf("."))]);
    answer.set("Content-Disposition", `inline; filename="${name}"`);
    // The one 37 KB font is the same on every page and changes only with a release: a day in the browser's cache. The pages and the
    // other static files stay no-store. ponytail: no content hash in the address (the code has no such pattern); a new font waits at most a day.
    if (name === FONT) answer.set("Cache-Control", "public, max-age=86400");
    return answer;
  }),
};

// --- The landing page and the two ends of the sign-in.

export function safeNext(path) {
  if (path && path.startsWith("/") && !path.startsWith("//") && !path.includes("\\") && [...path].length < 300) return path;
  return "";
}

const back = (req) => req.settings.origin.replace(/\/+$/, "") + "/sign-in/back";

const signInPage = (req, problem = undefined, status = 200) => {
  // SEAM-AMPLIFY-1: the demo visitor is not signed in to a Seam of their own, so "Try it yourself now"
  // gives them the sign-in page; signing in replaces the demo's session.
  if (problem === undefined && req.person !== null && !isDemo(req.person)) return redirect(safeNext(req.query().get("next")) || "/start");
  const next = req.method === "POST" ? safeNext(req.form().get("next", "")) : safeNext(req.query().get("next"));
  const turnstile = req.settings.turnstile ? req.settings.turnstile.siteKey : undefined; // SEAM-AMPLIFY-1
  const answer = req.page(pages.landing, { next, app: appReady(currentApp(req.storage)), ...(problem ? { problem } : {}), ...(turnstile ? { turnstile } : {}) }, status);
  if (turnstile) answer.turnstile = true;
  return answer;
};
const signInPath = (req) => (req.settings.landing ? "/try" : "/");

export const landing = {
  rule: PUBLIC,
  run: methods(GET, (req) => {
    // SEAM-AMPLIFY-1: with SEAM_LANDING=1 the front page says what Seam is; the sign-in page moves to
    // /try. An address with `next` (a page that asked for the sign-in) still gets the sign-in page.
    if (req.settings.landing && req.query().get("next") === null) {
      const answer = req.page(landingPages.home, {});
      answer.media = true;
      return answer;
    }
    return signInPage(req);
  }),
};

// SEAM-AMPLIFY-1: e-mail from the operator, by consent only. Save (an address and the box ticked), No
// thanks (asked, nothing kept) or Withdraw (the address deleted). Without SEAM_CONTACT_OPT_IN, no address.
export const contact = {
  rule: PERSON,
  run: methods(SAFE.concat(POST), (req) => {
    if (!req.settings.contactOptIn) return notFound();
    const row = () => req.storage.one("SELECT contact_email, contact_consent FROM person WHERE id = ?", req.person.id);
    const show = (problem = "") => {
      const r = row();
      return req.page(pages.contact, { place: "", email: r.contact_email, consent: r.contact_consent, since: r.contact_consent === null ? "" : new Date(r.contact_consent).toISOString().slice(0, 10), problem });
    };
    if (req.method !== "POST") return show();
    const form = req.form();
    const back = form.get("from", "") === "systems" ? "/systems/" : "/contact";
    const what = form.get("do", "");
    if (what === "skip") {
      req.storage.run("UPDATE person SET contact_asked = ? WHERE id = ?", req.now, req.person.id);
      return redirect(back);
    }
    if (what === "withdraw") {
      req.storage.run("UPDATE person SET contact_email = '', contact_consent = NULL, contact_asked = ? WHERE id = ?", req.now, req.person.id);
      return redirect("/contact");
    }
    if (what !== "save") return text(400, "This is not one of the choices.");
    const address = contactAddress(form.get("email", ""));
    if (address === null) return show("Write one e-mail address, for example name@example.com.");
    if (form.get("consent", "") !== "yes") return show("Tick the box to agree, or press No, thanks. Seam keeps no address without your agreement.");
    req.storage.run("UPDATE person SET contact_email = ?, contact_consent = ?, contact_asked = ? WHERE id = ?", address, req.now, req.now, req.person.id);
    return redirect(back);
  }),
};

// SEAM-AMPLIFY-1: "Try it yourself now": the sign-in page that was the front page.
export const tryNow = {
  rule: PUBLIC,
  run: methods(GET, (req) => (req.settings.landing ? signInPage(req) : redirect("/"))),
};

export const start = {
  rule: PUBLIC,
  // Which application the person signs in through: the repository application once it is kept and its secret opens, else the Worker's.
  async prepare(req) {
    if (req.method === "GET" && !req.settings.turnstile) req.signInWith = await signInValues(req);
    // SEAM-AMPLIFY-1: with Turnstile, the sign-in starts only from the page's form, after Siteverify said yes.
    if (req.method === "POST" && req.settings.turnstile) {
      req.turnstileOk = await turnstilePassed(req);
      if (req.turnstileOk) req.signInWith = await signInValues(req);
    }
  },
  run: (req) => (req.settings.turnstile ? methods(BOTH, startChecked)(req) : methods(GET, startSignIn)(req)),
};

// SEAM-AMPLIFY-1: a GET goes back to the page with the check; a POST that did not pass it is refused there.
function startChecked(req) {
  if (req.method === "GET") {
    const next = safeNext(req.query().get("next"));
    return redirect(next ? `${signInPath(req)}?next=${quote(next, "/")}` : signInPath(req));
  }
  if (req.turnstileOk !== true) return signInPage(req, "The check that you are a person did not pass. Try again.", 403);
  return startSignIn(req);
}

function startSignIn(req) {
  {
    const state = newCode(req.random);
    req.session.set(STATE, state);
    req.session.set(NEXT, req.method === "POST" ? safeNext(req.form().get("next", "")) : safeNext(req.query().get("next")));
    try {
      return redirect(req.signIn.begin(req.signInWith, state, back(req)));
    } catch (error) {
      console.warn(`sign-in could not start: ${error.name}`);
      return req.page(pages.landing, { problem: "Sign-in is not set up yet.", app: appReady(currentApp(req.storage)) }, 503);
    }
  }
}

function sameText(a, b) {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let differ = x.length ^ y.length;
  for (let at = 0; at < Math.min(x.length, y.length); at++) differ |= x[at] ^ y[at];
  return differ === 0;
}

export const signInBack = {
  rule: PUBLIC,
  // The state is taken from the session first (it is used up, whatever happens next); then the Git host is asked.
  async prepare(req) {
    if (req.method !== "GET") return;
    const expected = req.session.pop(STATE, null);
    const after = req.session.pop(NEXT, "");
    const query = req.query();
    const given = query.get("state", "");
    const code = query.get("code", "");
    req.signInAfter = after;
    if (!expected || !code || !sameText(expected, given)) {
      req.signInResult = { refused: true };
      return;
    }
    try {
      req.signInResult = { account: await req.signIn.finish(await signInValues(req), req.fetch, code, back(req)) };
    } catch (error) {
      console.warn(`sign-in did not finish: ${error.name}`);
      req.signInResult = { failed: true };
    }
  },
  run: methods(GET, (req) => {
    const result = req.signInResult;
    if (result.refused) return text(403, "This sign-in did not start here. Go back and start again.");
    if (result.failed) return req.page(pages.landing, { problem: "The sign-in did not finish. Please try again.", app: appReady(currentApp(req.storage)) }, 403);
    const number = pySlice(String(result.account[0]), 40);
    const name = pySlice(String(result.account[1]), 100);
    const shown = pySlice(String(result.account[2] ?? ""), 100); // SEAM-ONBOARD-1: the display name, or ""
    if (!req.allowedAtSignIn(req.settings, number)) {
      console.warn("sign-in refused: the account is not on the list");
      req.storage.run("INSERT INTO refused_sign_in (login, at) VALUES (?, ?)", name, req.now); // so the operator sees who tried
      tidySignIns(req);
      return notListed(req, number, false);
    }
    const found = req.storage.one("SELECT id FROM person WHERE host_id = ?", number);
    let id;
    if (found === null) id = req.storage.one("INSERT INTO person (host_id, login, joined) VALUES (?, ?, ?) RETURNING id", number, name, req.now).id;
    else {
      id = found.id;
      req.storage.run("UPDATE person SET login = ? WHERE id = ?", name, id);
    }
    // SEAM-ONBOARD-1: who signed in and when; the first sign-in stays `joined`
    req.storage.run("UPDATE person SET name = ?, last_sign_in = ?, sign_ins = sign_ins + 1 WHERE id = ?", shown, req.now, id);
    req.storage.run("INSERT INTO sign_in (person_id, at) VALUES (?, ?)", id, req.now);
    tidySignIns(req);
    req.session.cycle();
    req.session.set(SESSION_PERSON, id);
    return redirect(safeNext(req.signInAfter) || "/start");
  }),
};

export const signOut = {
  rule: PERSON,
  run: methods(POST, (req) => {
    req.session.flush();
    return redirect("/");
  }),
};

// --- The systems.

function mine(req) {
  return req.storage
    .all("SELECT system.* FROM system JOIN membership ON membership.system_id = system.id WHERE membership.person_id = ? AND membership.role IN ('owner', 'admin', 'reviewer') AND system.removed IS NULL ORDER BY system.name, system.id", req.person.id)
    .map((row) => ({ ...row, progress: JSON.parse(row.progress), paired: row.paired, ledgerKept: row.ledger_kept === 1 }));
}

function documentOf(req, systemId, kind) {
  const row = req.storage.one("SELECT body, plain, received FROM document WHERE system_id = ? AND kind = ?", systemId, kind);
  if (row === null) return null;
  return { body: row.plain === 1 ? JSON.parse(row.body) : parseExact(row.body), received: row.received };
}

const nonEmpty = (value) => value !== null && typeof value === "object" && Object.keys(value).length > 0;

// views._state: the Check-up stage's state, in the words of the stage line.
function state(req, system, quick = undefined) {
  const found = quick === undefined ? req.storage.one("SELECT id FROM document WHERE system_id = ? AND kind = ?", system.id, QUICK) : quick;
  if (system.paired === null) return "Waiting for the setup file";
  const progress = system.progress;
  if (found === null) {
    if (progress.failed) return "Quick check failed";
    return nonEmpty(progress) ? "Quick check running" : "Quick check starts soon";
  }
  const kinds = new Set(req.storage.all("SELECT kind FROM document WHERE system_id = ? AND kind IN (?, ?)", system.id, QUOTE, FULL).map((row) => row.kind));
  if (req.storage.one("SELECT id FROM work WHERE system_id = ? AND job = ? AND done IS NULL", system.id, FULL) !== null) {
    return nonEmpty(progress) ? "Full check-up running" : "Full check-up starts soon";
  }
  if (kinds.has(FULL)) return "Report ready";
  return kinds.has(QUOTE) ? "Full check-up next" : "Quick check done";
}

const unfinished = (req, systemId, job) => req.storage.one("SELECT id FROM work WHERE system_id = ? AND job = ? AND done IS NULL", systemId, job) !== null;
const kindsOf = (req, systemId, kinds) => new Set(req.storage.all(`SELECT kind FROM document WHERE system_id = ? AND kind IN (${kinds.map(() => "?").join(", ")})`, systemId, ...kinds).map((row) => row.kind));

// views._running: a later stage with work open: running, stopped (its job said so), or waiting for the job's next start.
function running(system, slug) {
  if (system.progress.stage !== slug) return "Starts soon";
  return system.progress.failed ? "Stopped" : "Running";
}

// views.stopped: what a later stage's page says when its job stopped, or null when it did not stop.
export function stopped(progress) {
  if (!progress.failed) return null;
  const counts = progress.counts ?? {};
  const after = Object.hasOwn(counts, "bytes") && Object.hasOwn(counts, "most")
    ? "Nothing is lost: it is kept in your repository's record. Whoever runs this Seam for you can move it to a plan that takes larger results. Until then this page cannot show it."
    : "Seam's job tries again at its next start. Nothing reached your live system.";
  return { words: progress.step ?? "", after };
}

// views._net_state: the Safety net stage's state, in the words of the stage line.
function netState(req, system) {
  const kinds = kindsOf(req, system.id, [NET_QUOTE, NET]);
  if (unfinished(req, system.id, NET)) return running(system, "safety-net");
  if (kinds.has(NET)) return "Recorded";
  return kinds.has(NET_QUOTE) ? "Price ready" : "Not started";
}

// views._plan_state: the Plan stage's state, in the words of the stage line.
function planState(req, system) {
  const kinds = kindsOf(req, system.id, [PLAN_QUOTE, PLAN]);
  if (unfinished(req, system.id, PLAN)) return running(system, "plan");
  if (kinds.has(PLAN)) {
    const body = documentOf(req, system.id, PLAN).body;
    const approved = body.approval.approved || req.storage.one("SELECT id FROM item WHERE system_id = ? AND key = ? AND answer != ''", system.id, body.approval.item) !== null;
    return body.stopped ? "Stopped with the plan" : approved ? "Approved" : "Ready for you";
  }
  return kinds.has(PLAN_QUOTE) ? "Price ready" : "Not started";
}

// views._stage_line: the stage that is on now is the last one with something in it.
function stageLine(req, system, state, current = "check-up") {
  const net = netState(req, system);
  const plan = planState(req, system);
  const now = plan !== "Not started" ? "plan" : net !== "Not started" ? "safety-net" : "check-up";
  const subs = { "check-up": state, "safety-net": net, plan };
  return STAGES.map((stage, at) => ({ stage, number: at + 1, now: stage.slug === now, sub: Object.hasOwn(subs, stage.slug) ? subs[stage.slug] : "Not started", open: stage.slug === current }));
}

function openItems(req, systemId) {
  return req.storage.all("SELECT * FROM item WHERE system_id = ? AND answer = '' ORDER BY asked, id", systemId).map(itemRow);
}

function setupFileOf(req, system) {
  if (!req.settings.runnerImage) return null; // no runner has been released: there is nothing honest to commit
  return renderSetup({
    plane: req.settings.origin,
    pairing: system.pairing,
    pairingDigest: system.pairingDigest,
    name: system.name,
    branch: system.branch,
    image: req.settings.runnerImage,
    budget: req.settings.FIRST_MONTHLY_BUDGET,
    ai: system.aiAccess || null,
  });
}

// views.earlier_setup: the repository still holds an earlier setup file than the one Seam offers it.
export const earlierSetup = (system) => Boolean(system.aiAccess) && system.paired !== null && system.setupVersion < SETUP_VERSION;

// views._setup_update: the new text and the link to the file's own edit page, or null.
function setupUpdate(req, system) {
  if (!earlierSetup(system)) return null;
  const text = setupFileOf(req, system);
  if (text === null) return null; // no runner has been released: there is nothing honest to commit
  return { text, editLink: editPage(system.repository, system.branch, SETUP_PATH), path: SETUP_PATH };
}

export const afterSignIn = {
  rule: PERSON,
  run: methods(GET, (req) => {
    const systems = mine(req).slice(0, 2);
    if (systems.length === 1) return redirect(`/systems/${systems[0].id}/`);
    const task = req.storage.one(
      "SELECT membership.system_id FROM membership JOIN system ON system.id = membership.system_id WHERE membership.person_id = ? AND membership.role = ? AND system.removed IS NULL ORDER BY membership.id LIMIT 1",
      req.person.id,
      INVITED,
    );
    if (systems.length === 0 && task !== null) return redirect(`/systems/${task.system_id}/setup`);
    return redirect("/systems/");
  }),
};

export const systemsList = {
  rule: PERSON,
  run: methods(GET, (req) => systemsPage(req)), // popped whatever the application's state: a session without it is not written
};

// Your systems, with Seam's words of the last way back.
function systemsPage(req) {
  const rows = [];
  for (const row of mine(req)) {
    const system = { id: row.id, name: row.name, repository: row.repository, paired: row.paired, progress: row.progress };
    const look = row.via === VIA_APP ? lookOf(req, row) : null; // SEAM-FIX-1: a system of the application has no setup file to wait for
    const needs = openItems(req, row.id).length + (row.paired === null && look === null ? 1 : 0) + (look?.things ?? 0);
    rows.push({ system, state: state(req, system), needs, look });
  }
  const app = currentApp(req.storage);
  // SEAM-APP: with the application and its key, connecting comes first, and Seam's words of the last way back.
  const ready = appReady(app);
  const contactAsk = req.settings.contactOptIn && req.person.contactAsked === null; // SEAM-AMPLIFY-1: asked once
  return req.page(pages.systems, { rows, needing: rows.filter((row) => row.needs).length, today: new Date(req.now), place: "systems", connect: app ? REPOSITORY_APP.install(app.slug) : "", ready, ...saidOf(req, CONNECT_SAID), ...(contactAsk ? { contactAsk } : {}) });
}

// Where Seam's own look at a system of the application is, for its row on Your systems (as its home says it).
function lookOf(req, row) {
  if (row.access_lost !== null) return { lost: true, things: 0, line: `No longer given to Seam on ${HOST}.` };
  const scan = req.storage.one("SELECT state, finished FROM scan WHERE system_id = ?", row.id);
  const open = req.storage.one("SELECT count(*) AS problems, coalesce(sum(CASE WHEN severity = 'critical' THEN 1 ELSE 0 END), 0) AS critical FROM finding WHERE system_id = ? AND gone IS NULL", row.id);
  // what needs this person, as the system's own home counts it (fixes.js cardsOf), and the one line for the row
  const c = appContext(req, row);
  const home = homeOf(c);
  const need = home.asks;
  const model = c.model === "ready" && req.storage.one("SELECT role FROM membership WHERE system_id = ? AND person_id = ?", row.id, req.person.id)?.role === OWNER;
  const waiting = need.length + (model ? 1 : 0); // what waits for a yes; and what Seam can fix and matters (High or Critical) also needs the person's go-ahead
  const fixable = home.open;
  const things = waiting + fixable;
  const looking = scan !== null && (scan.state === "waiting" || scan.state === "running");
  const line = scan?.finished ? appPages.verdictOf({ asks: waiting, working: home.working.length, open: fixable }).short : looking ? "Seam is looking at it now." : "Seam looks at it soon.";
  return { looking, finished: scan?.finished ?? null, problems: open.problems, critical: open.critical, things, waiting, line };
}

export const add = {
  rule: PERSON,
  // A new pairing code and its digest, ready before the view runs; used only if the form is good.
  async prepare(req) {
    if (req.method !== "POST") return;
    req.code = newCode(req.random);
    req.codeDigest = await digest(req.code);
  },
  run: methods(BOTH, (req) => {
    let values = { name: "", repository: "", branch: "main" };
    let problem = "";
    if (req.method === "POST") {
      const form = req.form();
      values = { name: pyStrip(form.get("name", "")), repository: pyStrip(form.get("repository", "")), branch: pyStrip(form.get("branch", "")) };
      const repository = parseRepository(values.repository);
      const branch = repository === null ? null : parseBranch(values.branch || "main");
      if (!validName(values.name)) problem = "Give the system a name of at most 80 characters, without quotes, braces or dollar signs.";
      else if (repository === null || branch === null) problem = `Give the repository's address as it is on ${HOST}, and the name of its main branch.`;
      else if (isJobsRepository(req.settings, repository)) problem = "That repository belongs to Seam itself, so it cannot be a system."; // F7
      else if (req.storage.one("SELECT count(*) AS n FROM membership JOIN system ON system.id = membership.system_id WHERE membership.person_id = ? AND membership.role = ? AND system.removed IS NULL", req.person.id, OWNER).n >= req.settings.MAX_SYSTEMS) {
        problem = "You have as many systems as Seam takes for one person.";
      } else {
        const id = req.storage.one(
          "INSERT INTO system (name, repository, branch, pairing, pairing_digest, created) VALUES (?, ?, ?, ?, ?, ?) RETURNING id",
          values.name,
          repository,
          branch,
          req.code,
          req.codeDigest,
          req.now,
        ).id;
        req.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, ?, ?, '', ?)", id, req.person.id, OWNER, req.now);
        note(req.storage, id, req.person.login, "Added the system to Seam.", req.now);
        return redirect(`/systems/${id}/setup`);
      }
    }
    const app = currentApp(req.storage);
    return req.page(pages.add, { values, problem, place: "systems", connect: app ? REPOSITORY_APP.install(app.slug) : "", ready: appReady(app) }, problem ? 400 : 200);
  }),
};

export const elsewhere = {
  rule: PERSON,
  run: methods(GET, (req) => req.page(pages.elsewhere, { place: "systems" })),
};

// --- The list of repositories (JavaScript only): the person's own authorization, for one request.
//
// /systems/add/choose makes a state for this one listing, keeps it in the session with the account
// and the page asked for, and sends the person to the host's authorization (which completes by
// itself for a person who signed in through the application). /systems/add/chosen takes the
// state out of the session first (used once, whatever happens next), trades the host's code for
// the person's token, asks for the list, and drops the token: nothing of it is kept. A choice is
// posted to /systems/add, exactly as a typed address is, and passes the same checks.

const chosenBack = (req) => req.settings.origin.replace(/\/+$/, "") + "/systems/add/chosen";

export const choose = {
  rule: PERSON,
  run: methods(GET, (req) => {
    const app = currentApp(req.storage);
    if (app === null) return redirect("/systems/add");
    const query = req.query();
    const asked = query.get("installation_id", "");
    const page = query.get("page", "1");
    const state = newCode(req.random);
    req.session.set(ASKED, { state, installation: /^[0-9]{1,20}$/.test(asked) ? asked : null, page: /^[1-9][0-9]{0,1}$/.test(page) ? Number(page) : 1 });
    return redirect(SIGNIN.authorize + "?" + urlencode([["client_id", app.client_id], ["redirect_uri", chosenBack(req)], ["state", state], ["allow_signup", "false"]]));
  }),
};

export const chosen = {
  rule: PERSON,
  // Nothing reaches the host unless this session holds the state it was sent with: only /systems/add/choose,
  // under the rule PERSON, makes one. The rule is checked again before the page is shown.
  async prepare(req) {
    if (req.method !== "GET") return;
    const asked = req.session.pop(ASKED, null);
    const query = req.query();
    const code = query.get("code", "");
    if (asked === null || typeof asked !== "object" || typeof asked.state !== "string" || !code || !sameText(asked.state, query.get("state", ""))) {
      req.listed = { refused: true };
      return;
    }
    const client = await credentials(req);
    if (client === null || client.unreadable) {
      req.listed = { failed: "the list of repositories is not set up on this Seam" };
      return;
    }
    const timeout = req.settings.SEAM_HOST_TIMEOUT_MS;
    try {
      const token = await exchange(req.fetch, client, code, chosenBack(req), timeout);
      req.listed = await listing(req.fetch, token, asked.installation, asked.page, { timeout, perPage: req.settings.SEAM_REPOSITORIES_PAGE });
      req.listed.repositories = req.listed.repositories.filter((one) => !isJobsRepository(req.settings, one.repository)); // F7
    } catch (error) {
      if (!(error instanceof HostError)) throw error;
      console.warn(`the list of repositories was not shown: ${error.message}`);
      req.listed = { failed: error.message };
    }
  },
  run: methods(GET, (req) => {
    const listed = req.listed;
    if (listed.refused) return text(403, "This list was not asked for here. Go back to Add a system and try again.");
    const app = currentApp(req.storage);
    const context = { place: "systems", values: { name: "", repository: "", branch: "main" }, connect: app ? REPOSITORY_APP.install(app.slug) : "" };
    if (listed.failed) return req.page(pages.choose, { ...context, problem: `${HOST} did not give the list (${listed.failed}). Try again, or give the repository's address under More.` }, 502);
    return req.page(pages.choose, { ...context, listed });
  }),
};

// --- Connecting through Seam's application (SEAM-APP (2), JavaScript only).
//
// The host sends a person to /systems/connected after they install the application or change its
// repositories, with the number of an installation that Seam never believes (page D6 of
// runner/githost/repositories.py). Seam makes a state for this one way back, keeps it in the session
// with that number, and sends the person to the host's authorization (it completes by itself for a
// person who signed in through the application). /systems/connected/back takes the state out of the
// session first (used once, whatever happens next), trades the host's code for the person's own
// token, asks the host which installations this person may reach, and acts only on the one named
// when the host lists it for this token (hostapp.ownedInstallations). Each of its repositories
// becomes a system by itself, and its first scan is due at once. The token is dropped.

const connectedBack = (req) => req.settings.origin.replace(/\/+$/, "") + "/systems/connected/back";
export const appReady = (row) => row !== null && Boolean(row.key_box); // the application of SEAM-APP, with its key: it can scan

export const connected = {
  rule: PERSON,
  run: methods(GET, (req) => {
    const app = currentApp(req.storage);
    if (!appReady(app)) return redirect("/systems/");
    const asked = req.query().get("installation_id", "");
    const state = newCode(req.random);
    const target = addTarget(req, req.query().get("add", "")); // SEAM-LEARN-1: the way of "Add another repository": for the installation of this system
    if (req.settings.learn && req.query().get("add", "") !== "" && target === null) {
      // not the owner's system, or Seam lost its access: never the ordinary connecting, which would make systems
      say(req.session, CONNECT_SAID, "Seam cannot add a repository to that system. Only its owner can, and only while Seam has access to it.", "error");
      return redirect("/systems/");
    }
    req.session.set(CONNECT, { state, installation: target ? target.installation : /^[0-9]{1,20}$/.test(asked) ? asked : null, ...(target ? { add: target.id } : {}) });
    return redirect(SIGNIN.authorize + "?" + urlencode([["client_id", app.client_id], ["redirect_uri", connectedBack(req)], ["state", state], ["allow_signup", "false"]]));
  }),
};

export const connectedBackView = {
  rule: PERSON,
  async prepare(req) {
    if (req.method !== "GET") return;
    const asked = req.session.pop(CONNECT, null);
    const query = req.query();
    const code = query.get("code", "");
    if (asked === null || typeof asked !== "object" || typeof asked.state !== "string" || !code || !sameText(asked.state, query.get("state", ""))) {
      req.connected = { refused: true };
      return;
    }
    const client = await credentials(req);
    if (client === null || client.unreadable || !appReady(client.row)) {
      req.connected = { failed: "Seam's application is not set up on this Seam" };
      return;
    }
    const wanted = typeof asked.installation === "string" ? asked.installation : null;
    const timeout = req.settings.SEAM_HOST_TIMEOUT_MS;
    try {
      const token = await exchange(req.fetch, client, code, connectedBack(req), timeout);
      const theirs = req.ownedInstallations(await installationsOf(req.fetch, token, timeout), wanted);
      if (theirs.length === 0) {
        req.connected = wanted === null ? { none: true } : { notTheirs: true };
        return;
      }
      const found = [];
      for (const one of theirs) found.push({ ...one, ...(await repositoriesOf(req.fetch, token, one.id, 1, { timeout, perPage: CONNECT_PAGE })) });
      // A system needs a pairing code: one at random, known to nobody, so that no runner ever pairs with a system of the application.
      const codes = [];
      for (let at = 0; at < found.reduce((sum, one) => sum + one.repositories.length, 0); at++) {
        const made = newCode(req.random);
        codes.push({ code: made, digest: await digest(made) });
      }
      req.connected = { found, codes, add: Number.isSafeInteger(asked.add) ? asked.add : null };
    } catch (error) {
      if (!(error instanceof HostError)) throw error;
      console.warn(`the repositories were not connected: ${error.message}`);
      req.connected = { failed: error.message };
    }
  },
  run: methods(GET, (req) => {
    const c = req.connected;
    // A refusal is said on Your systems after a redirect (SEAM-SPEC-1, S1): the way back's address holds the host's code.
    if (c.refused || c.notTheirs) {
      say(req.session, CONNECT_SAID, c.refused ? "This was not asked for here. Go back to Your systems, press Add a system, and press Connect again." : `${HOST} does not list this installation of Seam's application for your account, so Seam added nothing. Install it on your own account: press Add a system on Your systems.`, "error");
      return redirect("/systems/");
    }
    if (c.failed) {
      say(req.session, CONNECT_SAID, `${HOST} did not answer as Seam needs (${c.failed}). Seam added nothing; press Check what ${HOST} gives Seam to try again.`, "error");
      return redirect("/systems/");
    }
    if (c.none) {
      say(req.session, CONNECT_SAID, `Seam's application is not installed on your account on ${HOST} yet. Press Connect, pick your repositories there, and you come back here.`, "error");
      return redirect("/systems/");
    }
    if (c.add !== null && c.add !== undefined) {
      const target = addTarget(req, String(c.add));
      if (target === null) return redirect("/systems/");
      return keepListed(req, target, c.found);
    }
    const again = [];
    const already = [];
    const stopped = [];
    const fresh = []; // repositories that are in no system of this person: they become a system, or (Learn on) join one; see makeSystems and connectedWhere
    const inSystem = []; // SEAM-LEARN-1: a repository that is one of the repositories of a system of this person
    const notTheirs = []; // repositories this person can read but does not administer: left alone
    const codes = [...c.codes];
    for (const installation of c.found) {
      const listedNow = new Set(installation.repositories.map((one) => one.repository.toLowerCase()));
      for (const one of installation.repositories) {
        const pair = codes.shift();
        if (isJobsRepository(req.settings, one.repository)) continue; // F7: Seam's own jobs repository is never a system (listedNow above still holds it, so an old system is left as it is)
        if (!req.administers(one)) {
          notTheirs.push(one.repository);
          continue;
        }
        const existing = req.storage.one(
          "SELECT system.* FROM system JOIN membership ON membership.system_id = system.id WHERE membership.person_id = ? AND membership.role = ? AND system.removed IS NULL AND lower(system.repository) = lower(?) ORDER BY system.id LIMIT 1",
          req.person.id,
          OWNER,
          one.repository,
        );
        if (existing === null && heldAsExtra(req.storage, req.person.id, one.repository)) {
          inSystem.push(one.repository);
        } else if (existing !== null && existing.via !== VIA_APP) {
          already.push(one.repository); // a system of the setup file stays as it is
        } else if (existing !== null) {
          req.storage.run("UPDATE system SET installation_id = ?, access_lost = NULL WHERE id = ?", installation.id, existing.id);
          if (existing.access_lost !== null) {
            note(req.storage, existing.id, req.person.login, `Seam was given this repository again on ${HOST}.`, req.now);
            scheduleScan(req, existing.id, req.now);
            again.push(one.repository);
          }
        } else {
          fresh.push({ installation: installation.id, one, pair });
        }
      }
      // A repository no longer given to Seam: its system says so, and is not looked at again. Only
      // when the host listed every repository of the installation on this one page.
      if (installation.more) continue;
      const kept = req.storage.all(
        "SELECT system.id, system.repository FROM system JOIN membership ON membership.system_id = system.id WHERE membership.person_id = ? AND membership.role = ? AND system.removed IS NULL AND system.via = ? AND system.installation_id = ? AND system.access_lost IS NULL",
        req.person.id,
        OWNER,
        VIA_APP,
        installation.id,
      );
      for (const row of kept) {
        if (listedNow.has(row.repository.toLowerCase())) continue;
        req.storage.run("UPDATE system SET access_lost = ? WHERE id = ?", req.now, row.id);
        note(req.storage, row.id, req.person.login, `This repository is no longer given to Seam on ${HOST}, so Seam stopped looking at it.`, req.now);
        stopped.push(row.repository);
      }
    }
    // SEAM-RECONNECT: with Learn on, when the owner has a system of this installation with room for all of them, the new repositories wait for the owner's answer
    const asking = fresh.length > 0 && req.settings.learn && fresh.every((one) => one.installation === fresh[0].installation) && roomFor(req.storage, req.person.id, fresh[0].installation, fresh.map((one) => one.one.repository)).length > 0;
    const { added, over, full } = asking ? { added: [], over: [], full: false } : makeSystems(req, fresh);
    const said = [];
    said.push(...madeWords(added, over));
    if (again.length) said.push(`Seam looks again at ${again.join(", ")}.`);
    if (already.length) said.push(`${already.join(", ")} ${already.length === 1 ? "is" : "are"} in Seam already, through the setup file, and stay${already.length === 1 ? "s" : ""} as ${already.length === 1 ? "it is" : "they are"}.`);
    if (inSystem.length) said.push(`${inSystem.join(", ")} ${inSystem.length === 1 ? "is" : "are"} one of the repositories of a system of yours already.`);
    if (stopped.length) said.push(`Seam no longer looks at ${stopped.join(", ")}: ${stopped.length === 1 ? "it is" : "they are"} no longer given to Seam on ${HOST}.`);
    if (notTheirs.length) said.push(`Seam did not add ${notTheirs.slice(0, 5).join(", ")}${notTheirs.length > 5 ? ` and ${notTheirs.length - 5} more` : ""}: you can see ${notTheirs.length === 1 ? "it" : "them"} on ${HOST} but do not administer ${notTheirs.length === 1 ? "it" : "them"}. An administrator of ${notTheirs.length === 1 ? "that repository" : "those repositories"} can connect ${notTheirs.length === 1 ? "it" : "them"}.`);
    if (full) said.push(FULL_WORDS);
    if (c.found.some((one) => one.more)) said.push(`Seam read the first ${CONNECT_PAGE} repositories of an account; pick fewer on ${HOST} to choose which.`);
    if (asking) {
      req.session.set(CONNECT_WHERE, { installation: fresh[0].installation, repositories: fresh.map(({ one }) => ({ repository: one.repository, name: one.name, branch: one.branch || "main" })) });
      if (said.length) say(req.session, CONNECT_SAID, said.join(" "), "info");
      return redirect("/systems/connected/where");
    }
    if (!said.length) said.push("Nothing changed: every repository you gave Seam is here already.");
    const toHome = added.length === 1 && c.found.length === 1 && !already.length;
    if (toHome) tell(req.session, "", said.join(" "), "info"); // the home of the new system shows it (what Seam made of the repositories); Your systems shows the others
    else say(req.session, CONNECT_SAID, said.join(" "), "info");
    if (toHome) return redirect(`/systems/${added[0].id}/`);
    return redirect("/systems/");
  }),
};

// --- Where do the repositories of a later connection belong? (SEAM-RECONNECT, Learn on only)
//
// The way back makes nothing when the owner has a system of this installation with room for all the new repositories: it keeps them in the session (CONNECT_WHERE) and
// sends the owner here. One answer: a system with room (the first that holds a repository of the same host owner is chosen already), or a new system. Until the answer,
// the repositories are in no system. A repository that the owner did not pick is never in the list. The choices are worked out again at each request from the owner's own
// systems, so only the owner of a system adds to it, and a made-up number finds nothing. A system is made, or a repository joins, through the code that always did it.

const FULL_WORDS = "You have as many systems as Seam takes for one person, so some repositories were not added.";

function madeWords(added, over) {
  const words = [];
  if (added.length === 1 && added[0].names.length > 1) words.push(`Seam made one system of ${added[0].names.slice(0, -1).join(", ")} and ${added[0].names.at(-1)}, and looks at it now.`);
  else if (added.length) words.push(`Seam added ${added.length === 1 ? added[0].repository : `${added.length} systems`} and looks at ${added.length === 1 ? "it" : "each"} now.`);
  if (over.length) words.push(`Seam did not add ${over.slice(0, 5).join(", ")}${over.length > 5 ? ` and ${over.length - 5} more` : ""}: a system holds up to ${MOST_REPOSITORIES} repositories. Connect again to start a second system.`);
  return words;
}

// Systems from the repositories that are in no system: [{ installation, one: { repository, name, branch }, pair: { code, digest } }]. With Learn on, the repositories of
// one connection become ONE system (the first makes it, up to MOST_REPOSITORIES); the rest are in `over`.
function makeSystems(req, fresh) {
  const owned = () => req.storage.one("SELECT count(*) AS n FROM membership JOIN system ON system.id = membership.system_id WHERE membership.person_id = ? AND membership.role = ? AND system.removed IS NULL", req.person.id, OWNER).n;
  const made = { added: [], over: [], full: false };
  let grouped = null;
  for (const { installation, one, pair } of fresh) {
    if (grouped !== null && grouped.installation === installation) {
      if (grouped.names.length >= MOST_REPOSITORIES) made.over.push(one.repository);
      else {
        req.storage.run("INSERT INTO system_repository (system_id, repository, branch, added) VALUES (?, ?, ?, ?)", grouped.id, one.repository, one.branch || "main", req.now);
        grouped.names.push(one.repository);
      }
    } else if (owned() >= req.settings.MAX_SYSTEMS) {
      made.full = true;
    } else {
      const name = validName(pySlice(one.name, 80)) ? pySlice(one.name, 80) : "A repository";
      const id = req.storage.one(
        "INSERT INTO system (name, repository, branch, pairing, pairing_digest, created, via, installation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
        name,
        one.repository,
        one.branch || "main",
        pair.code,
        pair.digest,
        req.now,
        VIA_APP,
        installation,
      ).id;
      req.storage.run("INSERT INTO system_repository (system_id, repository, branch, added) VALUES (?, ?, ?, ?)", id, one.repository, one.branch || "main", req.now);
      req.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, ?, ?, '', ?)", id, req.person.id, OWNER, req.now);
      note(req.storage, id, req.person.login, `Connected through Seam's application on ${HOST}.`, req.now);
      scheduleScan(req, id, req.now);
      const names = [one.repository];
      made.added.push({ id, repository: one.repository, names });
      if (req.settings.learn) grouped = { id, installation, names };
    }
  }
  return made;
}

// What still waits in the session: the repositories that are in no system now. Null when nothing waits.
function waiting(req) {
  const kept = req.session.get(CONNECT_WHERE, null);
  if (kept === null || typeof kept !== "object" || !Array.isArray(kept.repositories) || !["string", "number"].includes(typeof kept.installation)) return null;
  const list = kept.repositories
    .filter((one) => one !== null && typeof one === "object" && typeof one.repository === "string" && parseRepository(one.repository) === one.repository && !isJobsRepository(req.settings, one.repository) && !heldElsewhere(req.storage, one.repository, 0))
    .map((one) => ({ repository: one.repository, name: typeof one.name === "string" ? one.name : "", branch: parseBranch(typeof one.branch === "string" ? one.branch : "") ?? "main" }))
    .slice(0, MOST_REPOSITORIES);
  return list.length ? { installation: kept.installation, repositories: list } : null;
}

export const connectedWhere = {
  rule: PERSON,
  // A pairing code for each repository, ready before the view runs, as `add` does; used only for "A new system".
  async prepare(req) {
    if (req.method !== "POST") return;
    req.codes = [];
    for (let at = 0; at < (waiting(req)?.repositories.length ?? 0); at++) {
      const made = newCode(req.random);
      req.codes.push({ code: made, digest: await digest(made) });
    }
  },
  run: methods(BOTH, (req) => {
    if (!req.settings.learn) return notFound();
    const kept = waiting(req);
    if (kept === null) {
      req.session.pop(CONNECT_WHERE, null);
      return redirect("/systems/");
    }
    const rooms = roomFor(req.storage, req.person.id, kept.installation, kept.repositories.map((one) => one.repository));
    const pick = rooms.find((one) => one.likely)?.id ?? "new";
    const show = (problem, status) => req.page(repoPages.connectWhere, { place: "systems", repositories: kept.repositories, rooms, pick, problem }, status);
    if (req.method === "GET") return show("", 200);
    const asked = req.form().get("where", "");
    const room = rooms.find((one) => String(one.id) === asked);
    if (asked !== "new" && room === undefined) return show("Pick one of the choices.", 422);
    const before = saidOf(req, CONNECT_SAID).said;
    req.session.pop(CONNECT_WHERE, null);
    if (room !== undefined) {
      // join keeps its own stretch (it checks and writes in one), so it runs after this request's: the part that waits, as Add another repository does
      const { session } = req;
      req.afterwards = async () => {
        const system = getSystem(req.storage, room.id);
        const failed = [];
        for (const one of kept.repositories) {
          const words = join(req, one.repository, { branch: one.branch, reason: "", staging: "" }, system);
          if (!systemRepositories(req.storage, system).some((row) => row.repository.toLowerCase() === one.repository.toLowerCase())) failed.push(words);
        }
        const joined = kept.repositories.length - failed.length;
        tell(session, "", [before, ...(joined ? [`Seam added ${joined === 1 ? "one repository" : `${joined} repositories`} to ${system.name} and looks at the system again now.`] : []), ...failed].filter(Boolean).join(" "), failed.length ? "error" : "info");
        return redirect(`/systems/${system.id}/`);
      };
      return redirect("/systems/");
    }
    const { added, over, full } = makeSystems(req, kept.repositories.map((one, at) => ({ installation: kept.installation, one, pair: req.codes[at] })));
    const said = [before, ...madeWords(added, over), ...(full ? [FULL_WORDS] : [])].filter(Boolean).join(" ");
    if (added.length === 1) {
      tell(req.session, "", said, "info");
      return redirect(`/systems/${added[0].id}/`);
    }
    say(req.session, CONNECT_SAID, said, "info");
    return redirect("/systems/");
  }),
};

export const setup = {
  rule: SETUP,
  run: methods(GET, (req) => {
    const system = req.system;
    if (system.via === VIA_APP) return redirect(`/systems/${system.id}/`); // SEAM-SPEC-1 (S2): no setup file, and its pairing code is nobody's to see
    const file = setupFileOf(req, system);
    return req.page(pages.setup, {
      file,
      filePath: SETUP_PATH,
      openLink: file ? newFilePage(system.repository, system.branch, SETUP_PATH, file) : "",
      emptyLink: newFilePage(system.repository, system.branch),
      budget: req.settings.FIRST_MONTHLY_BUDGET,
      invited: req.role === INVITED,
      shownInvite: req.role === OWNER ? req.session.pop(SHOWN_INVITE, "") : "",
      inviteDays: req.settings.INVITE_DAYS,
      actionsLink: actionsPage(system.repository),
      wait: Boolean(file) && system.paired === null, // the page checks again by itself (control/static/seam.js)
      go: system.paired !== null && req.role !== INVITED ? `/systems/${system.id}/stage/check-up` : "", // where it goes on to after waiting
    });
  }),
};

// A new invitation code and its digest, made before the view runs.
async function inviteCode(req) {
  if (req.method !== "POST") return;
  req.code = newCode(req.random);
  req.codeDigest = await digest(req.code);
}

function makeInvite(req, role, task) {
  req.storage.run(
    "INSERT INTO invite (system_id, role, task, code_digest, made_by, made, expires) VALUES (?, ?, ?, ?, ?, ?, ?)",
    req.system.id,
    role,
    task,
    req.codeDigest,
    req.person.id,
    req.now,
    req.now + req.settings.INVITE_DAYS * 24 * 3600 * 1000,
  );
  req.session.set(SHOWN_INVITE, req.settings.origin.replace(/\/+$/, "") + `/invite/${req.code}`); // shown once; only its digest is kept
  note(req.storage, req.system.id, req.person.login, role === REVIEWER ? "Made a link to send to a technical reviewer." : "Made a link to send the set-up to someone.", req.now);
}

export const sendSetup = {
  rule: OWNER_ONLY,
  prepare: inviteCode,
  run: methods(POST, (req) => {
    makeInvite(req, INVITED, SETUP_TASK);
    return redirect(`/systems/${req.system.id}/setup`);
  }),
};

export const invite = {
  rule: PERSON,
  async prepare(req) {
    req.inviteDigest = await digest(req.args.code);
  },
  run: methods(BOTH, (req) => {
    const found = req.storage.one(
      "SELECT invite.*, system.name AS system_name, maker.login AS made_by_login FROM invite JOIN system ON system.id = invite.system_id JOIN person AS maker ON maker.id = invite.made_by WHERE invite.code_digest = ? AND invite.taken_by IS NULL AND invite.expires > ? AND system.removed IS NULL",
      req.inviteDigest,
      req.now,
    );
    if (found === null) throw new NotFound();
    if (req.method === "POST") {
      if (req.storage.one("UPDATE invite SET taken_by = ? WHERE id = ? AND taken_by IS NULL RETURNING id", req.person.id, found.id) === null) throw new NotFound();
      const part = req.storage.one("SELECT id, role FROM membership WHERE system_id = ? AND person_id = ?", found.system_id, req.person.id);
      if (part === null) {
        req.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, ?, ?, ?, ?)", found.system_id, req.person.id, found.role, found.task, req.now);
      } else if (part.role === INVITED && found.role === REVIEWER) {
        req.storage.run("UPDATE membership SET role = ?, task = '' WHERE id = ?", REVIEWER, part.id); // an invited person may become the reviewer; nobody else changes
      }
      note(req.storage, found.system_id, req.person.login, found.role === REVIEWER ? "Accepted the invitation as technical reviewer." : "Opened the set-up task they were sent.", req.now);
      if (found.role === REVIEWER) relayReviewers(req.storage, found.system_id, req.now);
      return redirect(found.role === INVITED ? `/systems/${found.system_id}/setup` : `/systems/${found.system_id}/`);
    }
    return req.page(pages.invite, { invite: { systemName: found.system_name, madeBy: found.made_by_login }, reviewer: found.role === REVIEWER, code: req.args.code });
  }),
};

export const home = {
  rule: MEMBERS,
  run: methods(GET, (req) => {
    const system = req.system;
    if (system.via === VIA_APP) return appHomePage(req, system);
    const quick = documentOf(req, system.id, QUICK);
    const now = state(req, system, quick === null ? null : { id: 0 });
    const items = openItems(req, system.id).map((item) => {
      const stays = item.key.startsWith(record.ITEM); // an item about the record itself: answered in Seam, relayed to nobody
      return { ...item, stays, givesUp: stays && item.choices.length === 1 && item.choices[0] === record.ACCEPT ? record.GIVES_UP : "" };
    });
    const ordered = [...items.filter((item) => item.stays), ...items.filter((item) => !item.stays)]; // a record that was rewritten comes before every question of a job
    const waiting =
      req.storage.one("SELECT id FROM work WHERE system_id = ? AND done IS NULL", system.id) !== null ||
      req.storage.one("SELECT id FROM item WHERE system_id = ? AND applied IS NULL AND answer != ''", system.id) !== null;
    const full = documentOf(req, system.id, FULL);
    return req.page(pages.home, {
      place: "home",
      state: now,
      stages: stageLine(req, system, now, ""),
      items: ordered.slice(0, 3),
      relayed: ordered.slice(0, 3).some((item) => !item.stays),
      more: Math.max(0, ordered.length - 3),
      needs: ordered.length + (system.paired === null ? 1 : 0),
      result: quick ? read(quick.body) : null,
      report: full ? readReport(full.body, new Map()) : null,
      waiting: waiting && system.paired !== null,
      startLink: startPage(system.repository, SETUP_PATH),
      refresh: system.paired !== null && quick === null,
      nextStep: nextStepNow(system, quick, full),
      setupUpdate: setupUpdate(req, system),
    });
  }),
};

// SEAM-APP: the home of a system of the application leads with Seam's own scan: what it found,
// new and worst first, when it last looked and when it looks next.
export function appContext(req, system) {
  const app = currentApp(req.storage);
  const scan = req.storage.one("SELECT * FROM scan WHERE system_id = ?", system.id);
  const since = scan !== null && scan.runs > 1 && scan.started !== null ? scan.started : Infinity; // "new": first seen in the latest look, not in the first one
  // SEAM-LEARN-1: in a system of several repositories each entry names its repository, and acts only if it is the first one's
  const repositories = req.settings.learn && !isDemo(req.person) ? systemRepositories(req.storage, system) : [];
  const named = repositories.length > 1 ? new Map([[0, repositories[0].repository], ...repositories.map((one) => [one.id, one.repository])]) : null;
  // The page shell's repository filter (?repository=<id>): only the problems of that one repository.
  const picked = repositories.length > 1 ? repositories.find((one) => one.id === Number(req.query().get("repository", ""))) : undefined;
  const findings = req.storage
    .all("SELECT * FROM finding WHERE system_id = ? AND gone IS NULL ORDER BY (first_seen >= ?) DESC, rank DESC, first_seen DESC, id LIMIT 200", system.id, since === Infinity ? 1e15 : since)
    .filter((row) => picked === undefined || row.repository_id === picked.id || (row.repository_id === 0 && picked.id === repositories[0].id))
    .map((row) => ({ ...row, isNew: row.first_seen >= since, ...(named === null ? {} : { repoName: named.get(row.repository_id) ?? "", acts: row.repository_id === 0 || row.repository_id === repositories[0].id }) }));
  const gone = scan === null || scan.started === null ? 0 : req.storage.one("SELECT count(*) AS n FROM finding WHERE system_id = ? AND gone IS NOT NULL AND gone >= ?", system.id, scan.started).n;
  const critical = findings.filter((one) => one.severity === "critical");
  // SEAM-JOBS-1: the latest fix of each package, beside its entry
  const jobs = new Map(req.storage.all("SELECT * FROM job WHERE system_id = ? AND kind IN ('pin', 'lock') ORDER BY id", system.id).flatMap((row) => keysOf(row).map((key) => [key, row]))); // SEAM-FIXES-2: a group's job shows beside each package it moves
  // SEAM-JOBS-1, slice 3: "Ask for a change": the switch, its latest job, and what the changes cost
  const change = changeOf(req, system, 20); // the latest changes: the ones that the owner asked for show on the home beside the cards
  // SEAM-RECOMMEND-1: the latest change that was started from each card (the id of its finding is in the job's detail), for the card's life cycle
  const changes = new Map();
  for (const row of req.storage.all("SELECT * FROM job WHERE system_id = ? AND kind = 'change' ORDER BY id DESC LIMIT 50", system.id)) {
    const id = JSON.parse(row.detail || "{}").finding;
    if (id > 0 && !changes.has(id)) changes.set(id, row);
  }
  // SEAM-AMPLIFY-1: "Explain this finding": the switch, the kept explanations, and this month's use
  const explain = req.settings.explain && !isDemo(req.person)
    ? { on: true, name: req.settings.explain.name, kept: explanationsOf(req.storage, system.id), used: usage(req.storage, req.person.id, req.now), limits: LIMITS }
    : { on: false, kept: new Map() };
  const model = req.settings.learn ? (req.storage.one("SELECT state FROM system_model WHERE system_id = ?", system.id)?.state ?? null) : null; // SEAM-LEARN-1, slice 3: the line that leads to the model page, once the repositories are linked (before it the page reads as it did)
  const outside = req.settings.learn && !isDemo(req.person) ? outsideOf(req.storage, system) : null; // SEAM-LEARN-1, slice 4: changes made outside Seam, seen by the daily look
  return { now: req.now, demo: isDemo(req.person), repositories, model, learning: req.settings.learn && !isDemo(req.person), modelHref: isDemo(req.person) ? "/demo/model" : `/systems/${system.id}/model`, outside, updating: outside !== null && updating(req.storage, system.id), explain, app, scan, picked: picked?.repository, findings, groups: groupFindings(findings, req.now), jobs, changes, merged: mergedOf(req.storage.all("SELECT * FROM job WHERE system_id = ? AND kind IN ('pin', 'lock', 'change') AND pr_number IS NOT NULL ORDER BY id DESC LIMIT 100", system.id)).slice(0, DONE_MOST), packageKey, pinnable, lockable, lockOn: Boolean(req.settings.jobsRepository), change, gone, critical: critical.length, unfiledCritical: critical.filter((one) => one.issue_number === null && one.acts !== false).length, connect: app ? REPOSITORY_APP.install(app.slug) : "" };
}

// "Ask for a change": the switch, this system's latest changes (newest first), and what the changes cost.
function changeOf(req, system, most) {
  const jobs = req.storage.all("SELECT * FROM job WHERE system_id = ? AND kind = 'change' ORDER BY id DESC LIMIT ?", system.id, most);
  return { on: Boolean(req.settings.aiKey), used: changesUsed(req.storage, req.person.id, req.now), limit: changeLimit(req.person, req.settings), usedWords: personUsed(contactOf(req.storage), changeLimit(req.person, req.settings)), job: jobs[0] ?? null, jobs, spent: aiSpent(req.storage, req.now), caps: MODEL.agents.caps, provider: MODEL.agents.provider, most: REQUEST_MOST };
}

// The page's list: the known problems of one package in one file are one entry, the worst first,
// because a founder acts on a package ("move Django up"), not on thirty advisories of it. What is
// kept is unchanged: each advisory is its own finding, with its own issue. A package's entry names
// the highest of the versions that its problems' fixes ask for; the parts come from the finding's
// own key (vuln:<ecosystem>:<name>:<id>) and from Seam's own sentences, never from outside text.
//
// SEAM-JOBS-1 (O2): a support finding of the package's line folds into its entry, and the entry has
// one target: the highest of its problems' fixes, so that no known problem Seam holds is left below
// it. "Fix this" is offered only when every problem has a fix and the target's line still gets fixes
// (the king's ruling of 2026-12-01); otherwise `person` says in words why the move needs a person.
const VULN_KEY = /^vuln:([^:]+):(.+):([^:]+)$/;
const FIX_VERSION = / to version (\S+) or later\.$/;
const HAS_VERSION = /^(.+) (\S+) has a known security problem \(/;
const firstNumber = (version) => /^[0-9]+/.exec(version)?.[0] ?? version;
export function groupFindings(findings, now = Date.now()) {
  const groups = [];
  const byPackage = new Map();
  const supports = [];
  for (const one of findings) {
    const key = one.kind === "vulnerability" ? VULN_KEY.exec(one.key) : null;
    if (key === null) {
      const entry = { single: one };
      if (one.kind === "support") supports.push(entry);
      groups.push(entry);
      continue;
    }
    const id = `${key[1]}:${key[2]}|${one.place}|${one.repository_id ?? 0}`; // SEAM-LEARN-1: the same package in two repositories is two entries
    let group = byPackage.get(id);
    if (group === undefined) {
      const said = HAS_VERSION.exec(one.what);
      group = { repository_id: one.repository_id ?? 0, repoName: one.repoName, acts: one.acts, ecosystem: key[1], name: key[2], version: said ? said[2] : "", place: one.place, file: one.place, items: [], rank: 0, severity: one.severity, why: one.why, source: one.source, critical: 0, fixVersion: "", unfixed: 0, isNew: false, support: null, line: "", target: "", major: false, person: "" };
      byPackage.set(id, group);
      groups.push(group);
    }
    group.items.push(one);
    if (one.rank > group.rank) Object.assign(group, { rank: one.rank, severity: one.severity, why: one.why });
    if (one.severity === "critical") group.critical += 1;
    if (one.isNew) group.isNew = true;
    const fix = FIX_VERSION.exec(one.fix);
    if (fix === null) group.unfixed += 1;
    else if (group.fixVersion === "" || compareVersions(fix[1], group.fixVersion) > 0) group.fixVersion = fix[1];
  }
  for (const group of byPackage.values()) {
    const line = group.version ? supportOfPackage(group.ecosystem, group.name, group.version, now) : null;
    const entry = line && supports.find((one) => one.single.key.replace(/@r[0-9]+$/, "") === `support:${line.product}:${line.line}` && one.single.place === group.place && (one.single.repository_id ?? 0) === group.repository_id);
    if (entry) {
      group.support = entry.single;
      group.line = line.line;
      entry.folded = true;
      if (entry.single.isNew) group.isNew = true;
    }
    const verdict = group.fixVersion ? supportOfPackage(group.ecosystem, group.name, group.fixVersion, now) : null;
    if (group.unfixed) group.person = `Seam cannot pick a version of ${group.name} free of all its known problems: ${group.unfixed} of them ${group.unfixed === 1 ? "has" : "have"} no fixed version yet. This needs a person.`;
    else if (verdict?.state === "ended") group.person = `Moving ${group.name} to ${group.fixVersion} needs a person: its line ${verdict.line} no longer gets security fixes. ${verdict.next ? `The next line that does is ${verdict.next}.` : "No later line does."}`;
    else {
      group.target = group.fixVersion;
      group.major = group.version !== "" && firstNumber(group.target) !== firstNumber(group.version);
    }
  }
  // a package with one problem reads as that problem, and still carries its package; the order is the worst entry first, and inside
  // one severity the new ones first (POLISH-1: a new High never comes before a Critical)
  const entries = groups.filter((group) => !group.folded).map((group) => (group.single ? group : group.items.length === 1 && group.support === null ? { single: group.items[0], package: group } : group));
  const rankOf = (entry) => (entry.single ? entry.single.rank : entry.rank);
  const newOf = (entry) => (entry.single ? entry.single.isNew : entry.isNew);
  return entries.map((entry, at) => ({ entry, at })).sort((a, b) => rankOf(b.entry) - rankOf(a.entry) || Number(newOf(b.entry)) - Number(newOf(a.entry)) || a.at - b.at).map((one) => one.entry);
}

// F3: the package entry that holds a finding (as the page groups them), or null when the finding is an entry of its own.
export function entryOf(findings, id, now) {
  for (const entry of groupFindings(findings, now)) {
    const group = entry.single ? entry.package : entry;
    if (group?.items?.some((one) => one.id === id)) return group;
  }
  return null;
}

function appHomePage(req, system) {
  const c = appContext(req, system);
  // SEAM-UX-1: the page reloads itself once a minute while a job runs (seam.js never reloads while a field is in use).
  // SEAM-AMPLIFY-1: and every 20 seconds while a look runs, so that its progress bar moves while one watches.
  const looking = c.scan !== null && ["waiting", "running"].includes(c.scan.state);
  const working = looking || req.storage.one("SELECT count(*) AS n FROM job WHERE system_id = ? AND state IN ('waiting', 'running', 'publishing')", system.id).n > 0; // a fix or a change that runs: the page looks again every minute
  const live = system.accessLost === null;
  // The step of consent of a recommended change opens in place on its card (?finding=<id>): the owner's, for a card of a problem that Seam can change. The id is read again here, never trusted.
  const id = Number(req.query().get("finding", ""));
  const card = id > 0 && req.role === OWNER && !isDemo(req.person) ? cardOf(cardsOf(c).cards, id) : null;
  const step = card === null ? null : { id, text: explanationsOf(req.storage, system.id, true).get(findingOf(card).id)?.words ?? draftFor(req.storage, req.settings.learn, system, card) };
  return req.page(appPages.appHome, { place: "home", ...c, step, refresh: looking && live, reload: !looking && working && live, ...saidOf(req), fileAllMost: FILE_ALL_MOST });
}

// views._next_step: the page leads with the next step when the quick check is done and no AI account is connected.
const nextStepNow = (system, quick, full) => quick !== null && !system.aiAccess && full === null;

export const stage = {
  rule: MEMBERS,
  run: methods(GET, (req) => {
    const system = req.system;
    if (system.via === VIA_APP) return redirect(`/systems/${system.id}/`); // SEAM-SPEC-1 (S2): the earlier way's stages are not this system's
    const slug = req.args.slug;
    if (!BY_SLUG.has(slug)) throw new NotFound();
    const quick = documentOf(req, system.id, QUICK);
    const now = state(req, system, quick === null ? null : { id: 0 });
    const context = { place: "", state: now, stages: stageLine(req, system, now, slug), stage: BY_SLUG.get(slug), setupUpdate: slug === "safety-net" || slug === "plan" ? setupUpdate(req, system) : null };
    if (slug === "safety-net") return netPage(req, system, context);
    if (slug === "plan") return planPage(req, system, context);
    if (slug !== "check-up") return req.page(pages.stage, context);
    const items = new Map(req.storage.all("SELECT * FROM item WHERE system_id = ? AND stage = 'check-up' ORDER BY id", system.id).map((row) => [row.key, itemRow(row)]));
    const price = documentOf(req, system.id, QUOTE);
    const full = documentOf(req, system.id, FULL);
    const progress = system.progress;
    return req.page(pages.checkup, {
      ...context,
      report: full ? readReport(full.body, items) : null,
      quote: price ? readQuote(price.body, items) : null,
      running: req.storage.one("SELECT id FROM work WHERE system_id = ? AND job = ? AND done IS NULL", system.id, FULL) !== null,
      result: quick ? read(quick.body) : null,
      progress,
      progressCounts: Object.keys(progress.counts ?? {})
        .sort()
        .map((name) => [name, progress.counts[name]]),
      refresh: system.paired !== null && quick === null,
      startLink: startPage(system.repository, SETUP_PATH),
      waiting: req.storage.one("SELECT id FROM work WHERE system_id = ? AND done IS NULL", system.id) !== null,
      nextStep: nextStepNow(system, quick, full),
    });
  }),
};

export const checkAgain = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const system = req.system;
    if (system.paired !== null && req.storage.one("SELECT id FROM work WHERE system_id = ? AND job = ? AND done IS NULL", system.id, QUICK) === null) {
      req.storage.run("INSERT INTO work (system_id, job, asked) VALUES (?, ?, ?)", system.id, QUICK, req.now);
      note(req.storage, system.id, req.person.login, "Asked for another quick check.", req.now);
    }
    return redirect(`/systems/${system.id}/stage/check-up`);
  }),
};

// SEAM-APP (3): Seam looks at a system of the application again now, unless a look is under way.
export const lookAgain = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const system = req.system;
    const scan = req.storage.one("SELECT state FROM scan WHERE system_id = ?", system.id);
    if (system.via === VIA_APP && system.accessLost === null && scan?.state !== "running") {
      scheduleScan(req, system.id, req.now);
      note(req.storage, system.id, req.person.login, "Asked Seam to look again now.", req.now);
    }
    return redirect(`/systems/${system.id}/`);
  }),
};

// SEAM-APP (4): a finding filed as an issue in the system's repository, by its owner; or every
// critical one not filed yet, at most FILE_ALL_MOST. The rule passes first; the findings are
// claimed in that same stretch, so two presses never file one finding twice; then the host is asked.
function fileAfterwards(req, ids, at) {
  const system = req.system;
  const back = `/systems/${system.id}/#${at}`;
  if (system.via !== VIA_APP || system.accessLost !== null) return redirect(back);
  const claim = req.claimIssue ?? claimFindings;
  const claimed = claim(req.storage, system.id, ids, req.now);
  if (!claimed.length) {
    tell(req.session, at, "That is filed already, or being filed: its link is beside it.", "error");
    return redirect(back);
  }
  const ctx = { storage: req.storage, memory: req.memory, settings: req.settings, fetch: req.fetch, now: req.now, who: req.person.login };
  const session = req.session;
  req.afterwards = async () => {
    const { filed, said } = await fileIssues(ctx, system, claimed);
    if (said) tell(session, at, said, "error");
    else tell(session, at, filed.length === 1 ? `Filed as issue #${filed[0].number} on ${HOST}.` : `Filed ${filed.length} issues on ${HOST}.`);
    return redirect(back);
  };
  return redirect(back);
}

export const fileIssue = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => fileAfterwards(req, [Number(req.args.finding)], `entry-${Number(req.args.finding)}`)),
};

// SEAM-AMPLIFY-1: "Explain this finding", by the owner. The rule passes first; the limits are read and
// the call claimed in that same stretch (explain.claimExplain); then, after the rule, Bedrock is asked,
// with the request's turn let go. Off without the integration's values; never for the demo.
export const explainFinding = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const system = req.system;
    const at = `entry-${Number(req.args.finding)}`;
    const back = `/systems/${system.id}/#${at}`;
    const explain = req.settings.explain;
    if (!explain || typeof req.converse !== "function") return redirect(back);
    const finding = req.storage.one("SELECT * FROM finding WHERE id = ? AND system_id = ? AND gone IS NULL", Number(req.args.finding), system.id);
    if (finding === null) return redirect(back);
    const claimed = claimExplain(req.storage, explain, finding, req.person.id, req.now, contactOf(req.storage));
    if (claimed.said) tell(req.session, at, claimed.said, "error");
    if (!claimed.id) return redirect(back);
    const { storage, session, now } = req;
    const ctx = { converse: req.converse };
    const group = entryOf(req.storage.all("SELECT * FROM finding WHERE system_id = ? AND gone IS NULL ORDER BY id", system.id), finding.id, now); // F3: the whole entry, not its first problem
    const context = !req.settings.learn ? "" : explainContext(req.storage, system.id, systemRepositories(req.storage, system).find((one) => one.id === finding.repository_id)?.repository ?? system.repository, group); // SEAM-LEARN-1, slice 4: only a confirmed model
    req.afterwards = async () => {
      let result = null;
      try {
        result = await askExplain(ctx, explain, finding, group, context);
      } catch {
        result = null;
      }
      storage.transaction(() => finishExplain(storage, claimed.id, result, now));
      if (result === null) tell(session, at, FAILED, "error");
      return redirect(back);
    };
    return redirect(back);
  }),
};

// SEAM-JOBS-1 (slice 1): "Fix this" on a package's entry of requirements.txt, by its owner. The rule
// passes first; the job is claimed in that same stretch (jobs.claimPin: the database refuses a second
// one); then the host is asked, after the rule, as for an issue.
export const fixPackage = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const system = req.system;
    const at = `entry-${Number(req.args.finding)}`;
    const back = `/systems/${system.id}/#${at}`;
    if (system.via !== VIA_APP || system.accessLost !== null) return redirect(back);
    if (req.storage.one("SELECT id FROM finding WHERE id = ? AND system_id = ? AND repository_id NOT IN (0, ?)", Number(req.args.finding), system.id, firstRepositoryId(req.storage, system.id)) !== null) {
      tell(req.session, at, "Seam opens fixes in the first repository of a system only.", "error"); // SEAM-LEARN-1
      return redirect(back);
    }
    const group = pinOf(req.storage, system.id, Number(req.args.finding), req.now);
    const lock = lockable(group); // slice 2: a lock file, by the CI job of the jobs repository
    if (lock && !req.settings.jobsRepository) {
      tell(req.session, at, OFF, "error");
      return redirect(back);
    }
    if (!pinnable(group) && !lock) {
      tell(req.session, at, "Seam cannot fix this building block for you: the words beside it say why.", "error");
      return redirect(back);
    }
    const claimed = claimPin(req.storage, system.id, group, req.person.id, req.now, lock ? "lock" : "pin");
    if (claimed.said) {
      tell(req.session, at, claimed.said, "error");
      return redirect(back);
    }
    if (lock && typeof req.wake === "function") req.wake(claimed.job.next_at); // the alarm ends the job at its deadline (jobs.endLate)
    const ctx = { storage: req.storage, memory: req.memory, settings: req.settings, fetch: req.fetch, now: req.now, who: req.person.login };
    const session = req.session;
    req.afterwards = async () => {
      const done = await (lock ? startLock : runPin)(ctx, system, claimed.job);
      tell(session, at, done.said, kindOf(done));
      return redirect(back);
    };
    return redirect(back);
  }),
};

// SEAM-RECOMMEND-1: the card of this system that needs a person and has this id (recommend.cardOf), or null. The id is read again at every
// step, never trusted from the form.
const personCard = (req, system, id) => cardOf(cardsOf(appContext(req, system)).cards, id);
export const KEPT_TEXT = "change_text"; // the session key of the words of a refused press
export const NO_RECOMMENDATION = "Seam has no recommended change for this problem now. Look at the list again.";

// SEAM-RECOMMEND-1: "Prepare this change", by the owner, from a card that Seam cannot fix by itself. The press, never a page view, is
// the only thing that costs: one review of the draft by Nova (recommend.vet), claimed in the Explain budget like an explanation. The
// vetted text is kept for the finding, so a second press costs nothing. Without Nova, or past a limit, or when any step fails, the page
// of "Ask for a change" opens with the draft, which costs nothing.
export const prepareChange = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const system = req.system;
    const id = Number(req.args.finding);
    if (system.via !== VIA_APP || system.accessLost !== null) return redirect(`/systems/${system.id}/`);
    const card = personCard(req, system, id);
    if (card === null) {
      tell(req.session, "suggests", NO_RECOMMENDATION, "error");
      return redirect(`/systems/${system.id}/`);
    }
    const next = `/systems/${system.id}/?finding=${id}#finding-${id}`; // the step of consent opens on the card, in place
    const explain = req.settings.explain;
    if (!explain || typeof req.converse !== "function") return redirect(next);
    const claimed = claimExplain(req.storage, explain, findingOf(card), req.person.id, req.now, contactOf(req.storage), true);
    if (!claimed.id) return redirect(next); // kept already, or a limit or a running review: the page reads the kept text, or the draft
    const { storage, now } = req;
    const draft = draftFor(storage, req.settings.learn, system, card);
    req.afterwards = async () => {
      let result = null;
      try {
        result = await vet({ converse: req.converse }, explain, findingOf(card), groupOf(card), draft);
      } catch {
        result = null; // the call failed: nothing is kept and nothing is counted
      }
      storage.transaction(() => finishExplain(storage, claimed.id, result, now));
      return redirect(next);
    };
    return redirect(next);
  }),
};

// SEAM-JOBS-1 (slice 3): "Ask for a change", by the owner, with the consent box ticked at every press.
// The rule passes first; the caps are read and the job claimed in that same stretch (jobs.claimChange);
// then, after the rule, the provider and the host are asked (jobs.startChange). Without the operator's
// AI key nothing is claimed and nothing is sent anywhere.
export const askChange = {
  rule: MEMBERS, // the page: the owner and the reviewer, as Home; a press: the owner only
  run: methods(BOTH, (req) => {
    const system = req.system;
    const at = "ask";
    const home = `/systems/${system.id}/`;
    const back = `${home}change#ask`; // the box is on the tab of Ask Seam
    if (system.via !== VIA_APP) return redirect(home);
    if (req.method === "GET") {
      // From a card (?finding=<id>), the step of consent opens on that card, on Home.
      const id = Number(req.query().get("finding", ""));
      if (id > 0) return redirect(`${home}?finding=${id}#finding-${id}`);
      const c = appContext(req, system);
      const busy = c.change.jobs.length > 0 && ACTIVE.includes(c.change.jobs[0].state);
      return req.page(appPages.appAsk, { place: "change", ...c, keptText: req.session.pop(KEPT_TEXT, ""), reload: busy, ...saidOf(req) }); // the page looks again every minute while a request runs, as Home does
    }
    if (req.role !== OWNER) return refuse();
    if (system.accessLost !== null) return redirect(back); // the page says why it is off
    if (!req.settings.aiKey) {
      tell(req.session, at, CHANGE_OFF, "error");
      return redirect(back);
    }
    const form = req.form();
    const request = pyStrip(form.get("request", ""));
    // SEAM-RECOMMEND-1: a change started from a card names the card's finding; the id is read again here, and a forged one starts nothing
    const named = Number(form.get("finding", "0"));
    const card = named > 0 ? personCard(req, system, named) : null;
    if (named > 0 && card === null) {
      tell(req.session, at, NO_RECOMMENDATION, "error"); // a press of a card of Home: the note is there, beside the list
      return redirect(home);
    }
    // One change at a time for a card: while one runs or waits for approval, a second press starts nothing (seen live: two pull
    // requests for one problem). A change that failed or was merged leaves the card free again.
    if (card !== null && card.change && ["running", "ready", "unknown"].includes(changeState(card.change))) {
      tell(req.session, `card-${card.change.id}`, "Seam is already handling this problem. It shows on its card.", "error");
      return redirect(`/systems/${system.id}/#card-${card.change.id}`);
    }
    const again = card === null ? back : `/systems/${system.id}/?finding=${named}#finding-${named}`; // a change that did not start: back to where the text is
    // Seam's own text for this card, unchanged by the person: it passed the review and the screen when Seam made it, so the Nova check
    // is not asked again (seen live: Nova's answer for such a text failed the check, and the founder could not start the change).
    // Any text the person wrote or edited gets the full check.
    const unify = (text) => text.split(String.fromCharCode(13)).join(""); // a browser may send the box with CR LF line ends
    const ours = card === null ? null : explanationsOf(req.storage, system.id, true).get(findingOf(card).id)?.words ?? draftFor(req.storage, req.settings.learn, system, card);
    const seamsOwn = ours !== null && unify(request) === unify(pyStrip(ours));
    if (card === null) req.session.set(KEPT_TEXT, request.slice(0, REQUEST_MOST)); // kept until the change starts: a refused press shows the words again (seen live: the box came back empty)
    if (form.get("consent") !== "yes") {
      tell(req.session, at, "Seam sent nothing: tick the box first, to agree that Seam sends this repository's code and your request to the AI provider.", "error");
      return redirect(again);
    }
    if (request === "" || request.length > REQUEST_MOST) {
      tell(req.session, at, `Seam sent nothing: write what you need, in at most ${REQUEST_MOST} characters.`, "error");
      return redirect(again);
    }
    // SEAM-GUARD-1: before the claim and any spend, the free screen, then one check by Nova (guard.js). A refusal or a failed check
    // claims nothing, so it counts for nothing: no change of the month, no cap. With no check to run, nothing starts (it fails closed).
    const screened = screenRequest(request);
    if (screened !== null) {
      note(req.storage, system.id, "Seam", stoppedWords(screened), req.now);
      tell(req.session, at, refusal(screened), "error");
      return redirect(again);
    }
    const explain = req.settings.explain;
    if (!explain || typeof req.converse !== "function") {
      tell(req.session, at, CHECK_OFF, "error");
      return redirect(again);
    }
    const { storage, session, now } = req;
    const ctx = { storage, memory: req.memory, settings: req.settings, fetch: req.fetch, now, who: req.person.login };
    req.afterwards = async () => {
      let category = null;
      try {
        if (!seamsOwn) ({ category } = await checkRequest({ converse: req.converse }, explain, request));
      } catch {
        tell(session, at, CHECK_FAILED, "error");
        return redirect(again);
      }
      if (category !== null) {
        storage.transaction(() => note(storage, system.id, "Seam", stoppedWords(category), now));
        tell(session, at, refusal(category), "error");
        return redirect(again);
      }
      const claimed = storage.transaction(() => claimChange(storage, system.id, req.person.id, request, now, contactOf(storage), changeLimit(req.person, req.settings), named > 0 ? named : 0));
      if (claimed.said) {
        tell(session, at, claimed.said, "error");
        return redirect(again);
      }
      session.set(KEPT_TEXT, ""); // the change started: nothing to show again
      if (typeof req.wake === "function") req.wake(claimed.job.next_at); // the alarm follows the job (jobs.stepChange)
      const done = await startChange(ctx, system, claimed.job);
      // a request typed in the box stays on this page, as its first row; a change of a card shows on Home, under "Seam is working on"
      tell(session, `card-${claimed.job.id}`, done.started && card === null ? STARTED_WORDS : done.said, kindOf(done));
      return redirect(card === null ? `${home}change#card-${claimed.job.id}` : `${home}#card-${claimed.job.id}`);
    };
    return redirect(again);
  }),
};

export const fileCritical = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const ids = req.storage
      .all("SELECT id FROM finding WHERE system_id = ? AND gone IS NULL AND severity = 'critical' AND issue_number IS NULL ORDER BY rank DESC, first_seen DESC, id LIMIT ?", req.system.id, FILE_ALL_MOST) // claimFindings keeps the first repository's only
      .map((row) => row.id);
    return fileAfterwards(req, ids, "suggests");
  }),
};

export const answerItem = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const system = req.system;
    const row = req.storage.one("SELECT * FROM item WHERE system_id = ? AND id = ? AND answer = ''", system.id, req.args.item);
    const found = row === null ? null : itemRow(row);
    const form = req.form();
    const choice = form.get("choice", "");
    if (found === null || !found.choices.includes(choice)) return refuse("This question is not open, or this is not one of its answers.");
    if (found.key.startsWith(JOURNEY_ITEM)) return refuse("Mark the key journeys together, on the Safety net page."); // refused before anything is written
    if (found.key.startsWith(record.ITEM) && choice === record.ACCEPT && form.get(record.SURE) !== "yes") return refuse("To accept the record as it is, tick the box first.");
    req.storage.run("UPDATE item SET answer = ?, answered_by = ?, answered = ? WHERE id = ? AND answer = ''", choice, req.person.id, req.now, found.id);
    if (found.key.startsWith(record.ITEM)) {
      api.recordAnswered(req.storage, getSystem(req.storage, system.id), found, choice, req.person.login, req.now); // the answer stays in Seam: nothing is relayed
    } else if (found.key.startsWith(PLAN_START) && choice === START_CHOICE) {
      // only the one word starts paid work
      if (!unfinished(req, system.id, PLAN)) req.storage.run("INSERT INTO work (system_id, job, asked) VALUES (?, ?, ?)", system.id, PLAN, req.now);
      note(req.storage, system.id, req.person.login, "Started the plan. Seam relays this to the job; the job holds the limit.", req.now);
    } else if (found.key.startsWith(PLAN_APPROVE) && choice === APPROVE_CHOICE) {
      // only the one word approves, and only this plan
      relayReviewers(req.storage, system.id, req.now);
      note(req.storage, system.id, req.person.login, "Approved the plan. Seam relays this to its job, marked relayed; the budget itself is set only by the change to the settings file that you commit.", req.now);
    } else if (found.key.startsWith(PLAN_CARD)) {
      note(req.storage, system.id, req.person.login, `Chose ${choice} for a part of the plan. Seam relays it, marked as your choice, and reprices at its next start.`, req.now);
    } else if (found.key.startsWith(NET_START_ITEM) && choice === START_CHOICE) {
      if (!unfinished(req, system.id, NET)) req.storage.run("INSERT INTO work (system_id, job, asked) VALUES (?, ?, ?)", system.id, NET, req.now);
      note(req.storage, system.id, req.person.login, "Started the safety net. Seam relays this to the job; the job holds the limit.", req.now);
    } else if (found.key.startsWith(START_ITEM) && choice === START_CHOICE) {
      // Starting work inside the ceiling is the owner's, in Seam: relayed, and marked so in the record.
      if (req.storage.one("SELECT id FROM work WHERE system_id = ? AND job = ? AND done IS NULL", system.id, FULL) === null) {
        req.storage.run("INSERT INTO work (system_id, job, asked) VALUES (?, ?, ?)", system.id, FULL, req.now);
      }
      note(req.storage, system.id, req.person.login, "Started the full check-up. Seam relays this to the job; the job holds the limit.", req.now);
    } else {
      note(req.storage, system.id, req.person.login, "Answered a question from Seam's job. The answer is relayed.", req.now);
    }
    if (form.get("back") === "stage" && BY_SLUG.has(found.stage)) return redirect(`/systems/${system.id}/stage/${found.stage}`);
    return redirect(`/systems/${system.id}/`);
  }),
};

// --- The Safety net and the Plan (views.stage for their slugs, and the forms of their pages).

const stageItems = (req, systemId, stage) => new Map(req.storage.all("SELECT * FROM item WHERE system_id = ? AND stage = ? ORDER BY id", systemId, stage).map((row) => [row.key, itemRow(row)]));
const progressOf = (system, stage) => (system.progress.stage === stage ? system.progress : {});

function netPage(req, system, context) {
  const items = stageItems(req, system.id, "safety-net");
  const price = documentOf(req, system.id, NET_QUOTE);
  const made = documentOf(req, system.id, NET);
  const proposal = documentOf(req, system.id, documents.NET_RECIPE);
  const read = { proposal: proposal ? readNetRecipe(proposal.body, system.repository, system.branch) : null, netQuote: price ? readNetQuote(price.body, items) : null, running: unfinished(req, system.id, NET) };
  return req.page(laterPages.safetyNet, {
    ...context,
    net: made ? readNet(made.body, items) : null,
    ...read,
    steps: !made && (price || proposal) ? netSteps(read.proposal, read.netQuote, read.running, system.repository, system.branch) : [],
    progress: progressOf(system, "safety-net"),
    stopped: stopped(progressOf(system, "safety-net")),
    startLink: startPage(system.repository, SETUP_PATH),
    problem: req.session.pop("net_problem", ""),
  });
}

function planPage(req, system, context) {
  const items = stageItems(req, system.id, "plan");
  const price = documentOf(req, system.id, PLAN_QUOTE);
  const made = documentOf(req, system.id, PLAN);
  const plan = made ? readPlan(made.body, items) : null;
  const reviewers = req.storage.all("SELECT person.login FROM membership JOIN person ON person.id = membership.person_id WHERE membership.system_id = ? AND membership.role = ? ORDER BY membership.id", system.id, REVIEWER).map((row) => row.login);
  let settingsText = "";
  let settingsLink = "";
  if (plan !== null) {
    const budget = made.body.budget;
    try {
      settingsText = renderSettings(budget.settings, budget.plan, budget.step); // a file Seam reads, or nothing
    } catch (error) {
      if (!(error instanceof SettingsError)) throw error;
      settingsText = "";
    }
    if (budget.file) settingsLink = editPage(system.repository, system.branch, SETTINGS_PATH);
    else if (settingsText) settingsLink = newFilePage(system.repository, system.branch, SETTINGS_PATH, settingsText);
  }
  return req.page(laterPages.plan, {
    ...context,
    plan,
    planQuote: price ? readPlanQuote(price.body, items) : null,
    running: unfinished(req, system.id, PLAN),
    progress: progressOf(system, "plan"),
    stopped: stopped(progressOf(system, "plan")),
    startLink: startPage(system.repository, SETUP_PATH),
    reviewers,
    settingsText,
    settingsLink,
    settingsPath: SETTINGS_PATH,
    shownInvite: req.role === OWNER ? req.session.pop(SHOWN_INVITE, "") : "",
    inviteDays: req.settings.INVITE_DAYS,
    problem: req.session.pop("plan_problem", ""),
    goingOn: req.storage.one("SELECT id FROM item WHERE system_id = ? AND substr(key, 1, ?) = ? AND applied IS NULL AND answer != ''", system.id, PLAN_CONTINUED.length, PLAN_CONTINUED) !== null,
  });
}

// views._own_item: an item that the control plane makes itself, already answered, relayed to the job at its next pull.
function ownItem(req, prefix, words, answer) {
  const bytes = req.random(32, "code");
  const key = prefix + Array.from(bytes.slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
  req.storage.run("INSERT INTO item (system_id, key, stage, question, choices, asked, answer, answered_by, answered) VALUES (?, ?, 'plan', ?, ?, ?, ?, ?, ?)", req.system.id, key, words, JSON.stringify([answer]), req.now, answer, req.person.id, req.now);
}

const MINUTE = 60 * 1000;
const recentItem = (req, prefix) => req.storage.one("SELECT id FROM item WHERE system_id = ? AND substr(key, 1, ?) = ? AND answered >= ?", req.system.id, prefix.length, prefix, req.now - MINUTE) !== null;
const thousands = (digits) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const planQuote = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const said = pyStrip(req.form().get("usd", ""));
    const ascii = [...said].every((char) => char.codePointAt(0) < 128);
    if (!ascii || !DOLLARS.test(said) || Number(said.replaceAll(",", "")) > 9_999_999) {
      req.session.set("plan_problem", "Give the quote in whole US dollars, from 1 to 9,999,999: digits only, or with a comma before each group of three, such as 12,500.");
      return redirect(`/systems/${req.system.id}/stage/plan`);
    }
    const digits = said.replaceAll(",", "");
    if (req.storage.one("SELECT count(*) AS n FROM item WHERE system_id = ? AND substr(key, 1, ?) = ?", req.system.id, PLAN_QUOTED.length, PLAN_QUOTED).n >= MOST_QUOTES) {
      req.session.set("plan_problem", "Seam keeps at most 20 quotes for one system.");
    } else {
      ownItem(req, PLAN_QUOTED, "A contractor's quote", digits);
      note(req.storage, req.system.id, req.person.login, `Entered a contractor's quote of $${thousands(String(Number(digits)))} beside the plan. Seam relays it to its job.`, req.now);
    }
    return redirect(`/systems/${req.system.id}/stage/plan`);
  }),
};

export const planStop = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    if (!recentItem(req, PLAN_STOPPED)) {
      ownItem(req, PLAN_STOPPED, "Stop with the plan", STOP_WORDS);
      note(req.storage, req.system.id, req.person.login, "Stopped with the plan. Seam relays this to its job; nothing more is started.", req.now);
    }
    return redirect(`/systems/${req.system.id}/stage/plan`);
  }),
};

export const planContinue = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    if (!recentItem(req, PLAN_CONTINUED)) {
      ownItem(req, PLAN_CONTINUED, "Go on with the plan", CONTINUE_WORDS);
      note(req.storage, req.system.id, req.person.login, "Went on with the plan after stopping. Seam relays this to its job.", req.now);
    }
    return redirect(`/systems/${req.system.id}/stage/plan`);
  }),
};

// views.mark_journeys: exactly three key journeys (or every one, when there are fewer), relayed to the job.
export const markJourneys = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const openItems = req.storage.all("SELECT id FROM item WHERE system_id = ? AND stage = 'safety-net' AND substr(key, 1, ?) = ? AND answer = '' ORDER BY id", req.system.id, JOURNEY_ITEM.length, JOURNEY_ITEM);
    const chosen = new Set(req.form().getList("journey"));
    const wanted = Math.min(KEY_JOURNEYS, openItems.length);
    const keys = new Set(openItems.map((one) => String(one.id)));
    if (!openItems.length || ![...chosen].every((one) => keys.has(one)) || chosen.size !== wanted) {
      req.session.set("net_problem", openItems.length ? `Mark exactly ${wanted} key journey${wanted !== 1 ? "s" : ""}.` : "");
      return redirect(`/systems/${req.system.id}/stage/safety-net`);
    }
    for (const one of openItems) {
      req.storage.run("UPDATE item SET answer = ?, answered_by = ?, answered = ? WHERE id = ? AND answer = ''", chosen.has(String(one.id)) ? KEY_JOURNEY : NOT_KEY, req.person.id, req.now, one.id);
    }
    note(req.storage, req.system.id, req.person.login, `Marked ${wanted} key journey${wanted !== 1 ? "s" : ""}. The marks are relayed to Seam's job.`, req.now);
    return redirect(`/systems/${req.system.id}/stage/safety-net`);
  }),
};

export const aiAccount = {
  rule: OWNER_ONLY,
  run: methods(BOTH, (req) => {
    const system = req.system;
    if (req.method === "POST") {
      const chosen = req.form().get("access", "");
      if (!AI_PATHS.includes(chosen)) return refuse("This is not one of the two ways to connect an AI account.");
      if (system.aiAccess !== chosen) {
        req.storage.run("UPDATE system SET ai_access = ? WHERE id = ?", chosen, system.id);
        note(req.storage, system.id, req.person.login, `Chose how Seam's job reaches the AI account: ${chosen === "key" ? "a key on the secret page" : "no stored key (federation)"}. The setup file changes with it.`, req.now);
      }
      return redirect(`/systems/${system.id}/ai-account`);
    }
    const now = state(req, system);
    return req.page(pages.aiAccount, {
      place: "",
      state: now,
      stages: stageLine(req, system, now),
      file: system.aiAccess ? setupFileOf(req, system) : null,
      filePath: SETUP_PATH,
      editLink: editPage(system.repository, system.branch, SETUP_PATH),
      secret: MODEL.secret,
      variables: MODEL.variables,
      workspace: MODEL.workspaceVariable,
      rule: ruleSubject(subject(system.repository, system.branch)),
      issuer: ISSUER,
      secretsPage: settingsPage(system.repository, "secrets"),
      variablesPage: settingsPage(system.repository, "variables"),
    });
  }),
};

// The log of a system: every line, newest first (at most 500).
const eventsOf = (req) => req.storage.all("SELECT at, who, what, cost FROM event WHERE system_id = ? ORDER BY at DESC, id DESC LIMIT 500", req.system.id).map((row) => ({ ...row, costDollars: formatFixed2(row.cost) }));

export const history = {
  rule: MEMBERS,
  run: methods(GET, (req) => {
    return req.page(req.system.via === VIA_APP ? appPages.appHistory : pages.history, { place: "history", events: eventsOf(req) });
  }),
};

export const systemSettings = {
  rule: MEMBERS,
  run: methods(GET, (req) => {
    const system = req.system;
    const people = req.storage
      .all("SELECT membership.person_id, membership.role, membership.since, person.login FROM membership JOIN person ON person.id = membership.person_id WHERE membership.system_id = ? AND membership.role != ? ORDER BY membership.role, membership.since, membership.id", system.id, INVITED)
      .map((row) => ({ personId: row.person_id, role: row.role, since: row.since, login: row.login, roleDisplay: ROLE_NAMES[row.role] ?? row.role }));
    return req.page(system.via === VIA_APP ? appPages.appSettings : pages.settings, {
      place: "settings",
      change: system.via === VIA_APP ? changeOf(req, system, 20) : undefined, // Limits and cost
      events: system.via === VIA_APP ? eventsOf(req) : undefined, // The full log

      people,
      owner: req.role === OWNER,
      budget: req.settings.FIRST_MONTHLY_BUDGET,
      shownInvite: req.role === OWNER ? req.session.pop(SHOWN_INVITE, "") : "",
      inviteDays: req.settings.INVITE_DAYS,
      fileLink: filePage(system.repository, system.branch, SETUP_PATH),
      filePath: SETUP_PATH,
      problem: req.session.pop("settings_problem", ""),
      learn: learnOn(req) && !isDemo(req.person) ? { repositories: systemRepositories(req.storage, system), most: MOST_REPOSITORIES } : null, // SEAM-LEARN-1
      app: system.via === VIA_APP ? { connect: currentApp(req.storage) ? REPOSITORY_APP.install(currentApp(req.storage).slug) : "" } : null, // SEAM-FIX-1: Remove's words for a system of the application
    });
  }),
};

export const rename = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const name = pyStrip(req.form().get("name", ""));
    if (!validName(name)) req.session.set("settings_problem", "Give the system a name of at most 80 characters, without quotes, braces or dollar signs.");
    else if (name !== req.system.name) {
      req.storage.run("UPDATE system SET name = ? WHERE id = ?", name, req.system.id);
      note(req.storage, req.system.id, req.person.login, "Changed the system's name.", req.now);
    }
    return redirect(`/systems/${req.system.id}/settings`);
  }),
};

export const inviteReviewer = {
  rule: OWNER_ONLY,
  prepare: inviteCode,
  run: methods(POST, (req) => {
    makeInvite(req, REVIEWER, "");
    if (req.form().get("back") === "plan") return redirect(`/systems/${req.system.id}/stage/plan`);
    return redirect(`/systems/${req.system.id}/settings`);
  }),
};

export const remove = {
  rule: OWNER_ONLY,
  run: methods(POST, (req) => {
    const system = req.system;
    if (req.form().get("sure") !== "yes") {
      req.session.set("settings_problem", "To remove Seam, tick the box first.");
      return redirect(`/systems/${system.id}/settings`);
    }
    // SEAM-JOBS-1, slice 3: of a change job only the provider's session id (deleted there by the next alarm) and its cost (the caps count it) stay.
    req.storage.run("UPDATE job SET state = 'failed', step = '', target = 'removed:' || id, detail = '{}', said = '', branch = '', pr_number = NULL, pr_url = '', next_at = NULL, finished = ?, forget_at = ? WHERE system_id = ? AND kind = 'change' AND (session != '' OR cost > 0)", req.now, req.now, system.id);
    if (typeof req.wake === "function") req.wake(req.now);
    // An explanation holds a foreign key to its finding (migration 9): Postgres refuses to delete the finding first.
    req.storage.run("DELETE FROM explanation WHERE finding_id IN (SELECT id FROM finding WHERE system_id = ?)", system.id);
    dropGraphs(req.storage, { systemId: system.id }); // the facts first: they name the graph rows
    for (const table of ["document", "item", "work", "invite", "finding", "scan", "system_model", "system_repository"]) req.storage.run(`DELETE FROM ${table} WHERE system_id = ?`, system.id); // finding and scan: Seam's own look (SEAM-APP), the JavaScript's alone
    req.storage.run("DELETE FROM job WHERE system_id = ? AND NOT (kind = 'change' AND (session != '' OR cost > 0))", system.id);
    req.storage.run("UPDATE system SET removed = ?, progress = '{}', ledger_head = '', ledger_lines = 0, ledger_kept = 0 WHERE id = ?", req.now, system.id);
    return redirect("/systems/");
  }),
};

// --- The repository application (JavaScript only): made by the operator in one step, from a manifest.
//
// Only the operator (the first account on the list) reaches these three addresses, and the table
// holds one application at most: the way back stores it only while none is kept, and only the
// operator may forget it. The state of one making is in the operator's session and is used once.

const appName = (origin) => pySlice(`Seam (${new URL(origin).hostname.split(".")[0]})`, REPOSITORY_APP.nameMost);

export const operatorApp = {
  rule: OPERATOR,
  async prepare(req) {
    if (req.method === "GET") req.app = await credentials(req);
  },
  run: methods(GET, (req) => {
    const row = currentApp(req.storage);
    const links = { appsSettings: REPOSITORY_APP.appsSettings };
    if (row !== null) {
      const app = { name: row.name, owner: row.owner, made: new Date(row.made), page: REPOSITORY_APP.appPage(row.slug), install: REPOSITORY_APP.install(row.slug), keyless: !row.key_box };
      return req.page(pages.operatorApp, { place: "", ...saidOf(req, OPERATOR_SAID), app, unreadable: req.app?.unreadable === true, links });
    }
    const state = newCode(req.random);
    req.session.set(OPERATOR_STATE, state);
    const answer = req.page(pages.operatorApp, { place: "", ...saidOf(req, OPERATOR_SAID), links, form: { action: `${REPOSITORY_APP.register}?${urlencode([["state", state]])}`, manifest: JSON.stringify(manifest(req.settings.origin, appName(req.settings.origin))) } });
    answer.formsTo = HOST_WEB; // the one form of Seam that goes to the host's own page
    return answer;
  }),
};

export const operatorBack = {
  rule: OPERATOR,
  // The state first (used once, whatever happens next); then the host is asked, and the secret sealed.
  async prepare(req) {
    if (req.method !== "GET") return;
    const expected = req.session.pop(OPERATOR_STATE, null);
    const query = req.query();
    const code = query.get("code", "");
    if (typeof expected !== "string" || !code || !sameText(expected, query.get("state", ""))) {
      req.made = { refused: true };
      return;
    }
    try {
      const made = await convert(req.fetch, code, req.settings.SEAM_HOST_TIMEOUT_MS);
      const box = await seal(req.memory, req.settings.secretKey, made.clientSecret, made.clientId, req.random);
      const keyBox = await sealKey(req.memory, req.settings.secretKey, await keptKey(made.pem), made.appId, req.random); // the key, sealed at once (appauth.js)
      req.made = { app: { appId: made.appId, slug: made.slug, name: made.name, owner: made.owner, clientId: made.clientId }, box, keyBox };
    } catch (error) {
      if (!(error instanceof HostError)) throw error;
      console.warn(`the repository application was not kept: ${error.message}`);
      req.made = { failed: error.message };
    }
  },
  run: methods(GET, (req) => {
    const made = req.made;
    if (made.refused) return text(403, "This did not start here, or it was used already. Go back to the operator's page and start again.");
    if (made.failed) {
      say(req.session, OPERATOR_SAID, `Seam kept nothing: ${made.failed}. ${HOST} may have made the application all the same: if it is on your page of applications there, delete it, and start again.`, "error");
    } else if (currentApp(req.storage) !== null) {
      say(req.session, OPERATOR_SAID, `An application is kept already, so Seam kept nothing of this one. Delete it on your page of applications on ${HOST}.`, "error");
    } else {
      const app = made.app;
      req.storage.run("INSERT INTO host_app (id, app_id, slug, name, owner, client_id, secret_box, made_by, made, key_box) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)", app.appId, app.slug, app.name, app.owner, app.clientId, made.box, req.person.id, req.now, made.keyBox);
      say(req.session, OPERATOR_SAID, `Done. People now sign in through ${app.name}, connect their repositories to Seam, and Seam scans them by itself.`, "info");
    }
    return redirect("/operator/repository-app");
  }),
};

export const operatorForget = {
  rule: OPERATOR,
  run: methods(POST, (req) => {
    if (req.form().get("sure") !== "yes") {
      say(req.session, OPERATOR_SAID, "To go back to the first application, tick the box first.", "error");
    } else if (req.storage.one("DELETE FROM host_app WHERE id = 1 RETURNING id") !== null) {
      say(req.session, OPERATOR_SAID, `Seam no longer keeps the application or its key: sign-in uses the first application again, and nothing is scanned. The application is still on ${HOST} until you delete it on your page of applications there; then you can make the new one here.`, "info");
    }
    return redirect("/operator/repository-app");
  }),
};

// --- The terms of use and the privacy policy (SEAM-LEGAL, JavaScript only): for anyone to read;
// and the operator's page for the three things the texts cannot know. Each is a plain text shown
// as text: one line, no control character, bounded; the address to write to is an e-mail address.

const LEGAL_LINE = /^[^\u0000-\u001f\u007f]*$/;
const LEGAL_MAIL = /^[^\s@<>"]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9.-]{0,180}[A-Za-z0-9])?\.[A-Za-z]{2,24}$/;
export const legalOf = (storage) => storage.one("SELECT name, contact, law FROM legal WHERE id = 1");

// The three texts as the operator's form gave them, or the words of what is wrong with one.
export function readLegal(form) {
  const name = pyStrip(form.get("name", ""));
  const contact = pyStrip(form.get("contact", ""));
  const law = pyStrip(form.get("law", ""));
  if (name.length > 120 || law.length > 120 || contact.length > 200 || ![name, contact, law].every((one) => LEGAL_LINE.test(one))) return { problem: "Each of the three is one line: at most 120 letters for the name and the law, 200 for the address." };
  if (contact !== "" && !LEGAL_MAIL.test(contact)) return { problem: "The address to write to is an e-mail address, such as hello@example.com." };
  return { name, contact, law };
}

export const terms = { rule: PUBLIC, run: methods(GET, (req) => req.page(legalPages.terms, { place: "", legal: legalOf(req.storage) })) };
export const privacy = { rule: PUBLIC, run: methods(GET, (req) => req.page(legalPages.privacy, { place: "", legal: legalOf(req.storage), contactOptIn: req.settings.contactOptIn, turnstile: Boolean(req.settings.turnstile), explain: req.settings.explain?.name ?? "", learn: req.settings.learn, learnModel: req.settings.learn ? (req.settings.learnModel?.name ?? "") : "" })) };

export const operatorLegal = {
  rule: OPERATOR,
  run: methods(BOTH, (req) => {
    if (req.method === "GET") return req.page(legalPages.operatorLegal, { place: "", legal: legalOf(req.storage), ...saidOf(req, LEGAL_SAID) });
    const read = readLegal(req.form());
    if (read.problem) {
      say(req.session, LEGAL_SAID, read.problem, "error");
    } else {
      req.storage.run("INSERT INTO legal (id, name, contact, law, set_at) VALUES (1, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, contact = excluded.contact, law = excluded.law, set_at = excluded.set_at", read.name, read.contact, read.law, req.now);
      say(req.session, LEGAL_SAID, read.name && read.contact && read.law ? "Saved. The terms and the privacy policy say it now." : "Saved. The two pages still say what is not filled in.", "info");
    }
    return redirect("/operator/legal");
  }),
};

// --- SEAM-ONBOARD-1: the operator's People, the tour's state, and the tour as one page.

export const people = {
  rule: OPERATOR,
  run: methods(GET, (req) =>
    req.page(pages.people, {
      place: "",
      months: Math.round(SIGN_IN_KEEP_DAYS / 30.4),
      people: req.storage.all("SELECT login, name, joined, last_sign_in, sign_ins FROM person ORDER BY last_sign_in IS NULL, last_sign_in DESC, id"),
      recent: req.storage.all("SELECT person.login, sign_in.at FROM sign_in JOIN person ON person.id = sign_in.person_id ORDER BY sign_in.at DESC, sign_in.id DESC LIMIT 20"),
      refused: req.storage.all("SELECT login, at FROM refused_sign_in ORDER BY at DESC, id DESC LIMIT 20"),
      ...(req.settings.contactOptIn ? { contacts: req.storage.all("SELECT login, contact_email, contact_consent FROM person WHERE contact_email != '' AND contact_consent IS NOT NULL ORDER BY contact_consent DESC, id") } : {}),
    }),
  ),
};

// Back, Next, Done, "Skip the tour", and "Show me around again" in Settings: a step that exists, or one of three words.
export const tour = {
  rule: PERSON,
  run: methods(POST, (req) => {
    const to = req.form().get("to", "");
    if (!/^(?:[0-9]|done|skipped|again)$/.test(to) || Number(to) >= pages.TOUR.length) return text(400, "This step of the tour does not exist.");
    req.storage.run("UPDATE person SET tour = ? WHERE id = ?", to === "again" ? "" : to, req.person.id);
    return redirect(safeNext(req.form().get("back", "")) || "/systems/");
  }),
};

// SEAM-AMPLIFY-1: the public demo. With SEAM_DEMO=1, a visitor is signed in as the demo person and
// sent to the demo system; without it, the address does not exist.
// The demo person's session, and the demo system as the owner's, for the view that renders one of its pages itself.
function enterDemo(req) {
  const { person, system } = ensureDemo(req.storage, req.now, req.settings.learn);
  // A signed-in person who opens the demo keeps their own sign-in in the session, for "Back to your systems" (seen live: the
  // demo signed the founder out). Never the demo person's id, and only the person this session already held.
  const real = req.person !== null && !isDemo(req.person) ? req.person.id : req.session.get(SESSION_RETURN, null);
  req.session.cycle();
  req.session.set(SESSION_PERSON, person);
  if (real !== null) req.session.set(SESSION_RETURN, real);
  req.person = personRow(req.storage.one("SELECT * FROM person WHERE id = ?", person));
  req.system = getSystem(req.storage, system);
  req.role = OWNER;
}

export const demo = {
  rule: PUBLIC,
  run: methods(GET, (req) => {
    if (!req.settings.demo) return notFound();
    // The demo system's page itself, at /demo, not a redirect to it: a client that keeps no cookie (a
    // crawler, the hackathon's AI scoring) reads the demo too. A browser keeps the session for the next page.
    enterDemo(req);
    return home.run(req);
  }),
};

// SEAM-LEARN-1, slice 3 (3.5): the demo's model page at /demo/model, the same way: a client with no cookie reads it too.
// Back from the demo to the person's own sign-in (kept by enterDemo). Without one, the home page.
export const demoLeave = {
  rule: PUBLIC,
  run: methods(POST, (req) => {
    const real = req.session.get(SESSION_RETURN, null);
    const row = real === null ? null : req.storage.one("SELECT id FROM person WHERE id = ?", real);
    if (row === null) return redirect("/");
    req.session.cycle();
    req.session.set(SESSION_PERSON, row.id);
    req.session.set(SESSION_RETURN, null);
    return redirect("/systems/");
  }),
};

export const demoModel = {
  rule: PUBLIC,
  run: methods(GET, (req) => {
    if (!req.settings.demo || !req.settings.learn) return notFound();
    enterDemo(req);
    return modelPage.run(req);
  }),
};

export const howSeamWorks = {
  rule: PERSON,
  run: methods(GET, (req) => req.page(pages.howSeamWorks, { place: "", system: mine(req)[0] ?? null })),
};

// --- The runner's five calls: RUNNER, admitted by the token (api.js), never by a session.

const call = (name) => ({ rule: RUNNER, csrfExempt: true, call: name });
export const runnerPair = call("pair");
export const runnerPull = call("pull");
export const runnerPublish = call("publish");
export const runnerProgress = call("progress");
export const runnerAsk = call("ask");
// SEAM-JOBS-1, slice 2: the lock-file fix job's two calls, admitted by its identity token and its one-time code (jobs.js).
export const fixBegin = { rule: RUNNER, csrfExempt: true, fixCall: "begin" };
export const fixEnd = { rule: RUNNER, csrfExempt: true, fixCall: "end" };

export { notFound };
