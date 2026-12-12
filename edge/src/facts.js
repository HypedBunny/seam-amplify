// The Git host's facts and the model layer's names, read from the modules that runner/githost/ and
// runner/model/ write (the only folders that may name them), and the few functions of
// runner/githost/ that the control plane calls: reading what a person typed, the host's pages,
// the setup file, the claims of a job's identity token, and the sign-in.

import host from "../../runner/githost/edge.mjs";
import model from "../../runner/model/edge.mjs";
import { dumps, isDict, isInt, parse } from "./pyjson.js";
import { pyStrip, quote, quotePlus, urlencode } from "./py.js";

export const HOST = host.name;
// SEAM-FIXES-2: the promise, in the words of the pull request, the pages and the terms (legal.test.js holds them to each other).
export const MERGE_WORDS = `Seam merges a pull request only when an owner or admin presses Yes, put it live, and only if ${HOST} shows the pull request ready to merge.`;
// The same promise in the plain words of the founder's screens, where no pull request shows on the face.
export const MERGE_PLAIN = `Seam puts a change live only when you say yes, and only if ${HOST} shows it ready.`;
export const MODEL = model;
export const SETUP_PATH = host.setup.path;
export const AI_PATHS = host.setup.aiPaths;
export const SETUP_VERSION = host.setup.version; // the version of the file that Seam offers once an AI path is chosen
export const ISSUER = host.identity.issuer;
export const KEYS = host.identity.keys;
export const ALGORITHMS = host.identity.algorithms;
export const VISIBILITY = host.identity.visibility;
export const PRIVATE = host.identity.private;
export const SIGNIN = host.signin;

const whole = (pattern) => new RegExp(`^(?:${pattern})$`, "u");
const REPOSITORY = whole(host.places.repository);
const BRANCH = whole(host.places.branch);
const PLANE = whole(host.setup.plane);
const PAIRING = whole(host.setup.pairing);
const IMAGE = whole(host.setup.image);
const NAME = whole(host.setup.name);
const ACCOUNT = whole(host.places.account);

// places.is_account: the form of a person's account name on the host.
export const isAccount = (text) => typeof text === "string" && ACCOUNT.test(text);

// The least and the most cap of one step of a plan (runner/jobs/architect_plan.bounds), from the model settings.
export const STEP_BOUNDS = Object.freeze([...model.stepBounds]);

// places.parse_repository: owner/name from what a person typed, or null where Python raises.
export function parseRepository(typed) {
  let text = pyStrip(typed);
  for (const prefix of host.places.prefixes) {
    if (text.toLowerCase().startsWith(prefix)) {
      text = text.slice(prefix.length);
      break;
    }
  }
  text = text.replace(/\/+$/, "");
  if (text.endsWith(".git")) text = text.slice(0, -".git".length);
  const name = text.slice(text.lastIndexOf("/") + 1);
  if (!REPOSITORY.test(text) || name === "." || name === "..") return null;
  return text;
}

// places.parse_branch, or null.
export function parseBranch(typed) {
  const text = pyStrip(typed);
  if (!BRANCH.test(text) || text.includes("..") || text.endsWith("/") || text.endsWith(".lock")) return null;
  return text;
}

// setupfile.valid_name
export function validName(name) {
  return NAME.test(name) && name === pyStrip(name);
}

function fill(pieces, values) {
  let out = "";
  for (const piece of pieces) {
    if (typeof piece === "string") {
      out += piece;
      continue;
    }
    const value = values[piece.field];
    out += piece.quote === "path" ? quote(value, "/") : piece.quote === "plus" ? quotePlus(value) : value;
  }
  return out;
}

const pages = host.places.pages;
export const repositoryPage = (repository) => fill(pages.repository, { repository });
export function newFilePage(repository, branch, path = null, content = null) {
  return path === null || content === null ? fill(pages.newFile, { repository, branch }) : fill(pages.newFileFilled, { repository, branch, path, content });
}
export const filePage = (repository, branch, path) => fill(pages.file, { repository, branch, path });
export const startPage = (repository, workflowPath) => fill(pages.start, { repository, file: workflowPath.slice(workflowPath.lastIndexOf("/") + 1) });
export const editPage = (repository, branch, path) => fill(pages.edit, { repository, branch, path });
export const actionsPage = (repository) => fill(pages.actions, { repository });
export function settingsPage(repository, kind) {
  if (kind !== "secrets" && kind !== "variables") throw new Error("not a settings page that Seam knows");
  return fill(pages.settings, { repository, kind });
}

// identity.subject
export function subject(repository, branch) {
  return host.identity.subject.map((piece) => (piece === "repository" ? repository : piece === "branch" ? branch : piece)).join("");
}

// access.rule_subject: the federation rule to register at the AI provider.
export function ruleSubject(subjectText) {
  return { ...model.rule, subject: subjectText };
}

// setupfile.render: the setup file, filled in, or null where Python raises ValueError. The minute
// is worked out from the pairing code's SHA-256, which the system keeps already (its pairing_digest).
export function renderSetup({ plane, pairing, pairingDigest, name, branch, image, budget, ai = null }) {
  if (!PLANE.test(plane) || !PAIRING.test(pairing) || !IMAGE.test(image) || !validName(name)) return null;
  if (!Number.isInteger(budget) || budget < 0 || budget > host.setup.budgetMost) return null;
  const parsed = parseBranch(branch);
  if (parsed === null) return null;
  const variant = ai === null ? host.setup.variants.quick : host.setup.variants[ai];
  if (variant === undefined) return null;
  const values = {
    branch: dumps(parsed),
    minute: String(parseInt(pairingDigest.slice(0, 8), 16) % 60),
    plane: dumps(plane),
    pairing: dumps(pairing),
    name: dumps(name),
    budget: String(budget),
    image: dumps(image),
  };
  let out = "";
  for (const piece of variant) {
    if (typeof piece === "string") out += piece;
    else if (piece.field !== undefined) out += values[piece.field];
    else out += model.names[piece.model];
  }
  return out;
}

// identity.job_identity: what the claims of a job's token say, or a thrown Error with Python's words.
export function jobIdentity(claims) {
  const text = (name) => {
    const value = claims[name];
    if (typeof value !== "string" || value === "") throw new Error(`the token has no claim ${name}`);
    return value;
  };
  const repository = text("repository");
  const ref = text("ref");
  const prefix = host.identity.branchPrefix;
  const branch = text("ref_type") === "branch" && ref.startsWith(prefix) ? ref.slice(prefix.length) : null;
  const before = repository + "/";
  const after = "@" + ref;
  const whole = text("workflow_ref");
  // Python: whole[len(before):-len(after)] when it starts and ends so; an empty middle is None.
  const workflow = whole.startsWith(before) && whole.endsWith(after) ? whole.slice(before.length, Math.max(before.length, whole.length - after.length)) : null;
  const seen = Object.hasOwn(claims, VISIBILITY) ? claims[VISIBILITY] : undefined;
  return {
    repository,
    repositoryId: text("repository_id"),
    branch,
    workflow: workflow || null,
    run: `${text("run_id")}-${text("run_attempt")}`,
    visibility: typeof seen === "string" ? seen : "",
  };
}

// The sign-in: signin.Provider of runner/githost/, over `fetch`. No scope is asked for; the token
// of the exchange is used once, to read the account's number and name, and is then dropped.
export class SignInError extends Error {}

async function ask(fetcher, address, init) {
  let reply;
  try {
    reply = await fetcher(address, { ...init, redirect: "manual", signal: AbortSignal.timeout(15000) });
  } catch (error) {
    throw new SignInError(`no answer from the host (${error.name})`);
  }
  if (reply.status >= 300) throw new SignInError(`the host refused (status ${reply.status})`);
  const bytes = new Uint8Array(await reply.arrayBuffer()).subarray(0, 256 * 1024);
  let answer;
  try {
    answer = parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)).value;
  } catch (error) {
    throw new SignInError(`no answer from the host (${error.name})`);
  }
  if (!isDict(answer)) throw new SignInError("the host's answer has another shape");
  return answer;
}

export const signIn = {
  begin(settings, state, back) {
    const id = settings[SIGNIN.clientId];
    if (!id) throw new SignInError("sign-in is not set up yet: the sign-in application is not registered");
    // prompt=select_account (AJ, 12 Dec 2026): Sign out ends only Seam's session, and the host still remembers its account,
    // so the next sign-in went back to the same account. The host now asks which account, every time.
    return SIGNIN.authorize + "?" + urlencode([["client_id", id], ["redirect_uri", back], ["state", state], ["scope", SIGNIN.scope], ["allow_signup", "false"], ["prompt", "select_account"]]);
  },
  async finish(settings, fetcher, code, back) {
    const id = settings[SIGNIN.clientId];
    const secret = settings[SIGNIN.clientSecret];
    if (!id || !secret) throw new SignInError("sign-in is not set up yet: the sign-in application is not registered");
    const form = urlencode([["client_id", id], ["client_secret", secret], ["code", code], ["redirect_uri", back]]);
    const headers = { Accept: "application/json", "User-Agent": "seam-control-plane" };
    const exchanged = await ask(fetcher, SIGNIN.exchange, { method: "POST", body: form, headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" } });
    const token = exchanged.access_token;
    if (typeof token !== "string" || token === "") throw new SignInError("the host did not accept the sign-in");
    const account = await ask(fetcher, SIGNIN.account, { method: "GET", headers: { ...headers, Authorization: `Bearer ${token}` } });
    const number = account.id;
    const name = account.login;
    if (!isInt(number) || typeof name !== "string" || name === "") throw new SignInError("the host's answer does not name an account");
    return [String(number), name, typeof account.name === "string" ? account.name : ""]; // SEAM-ONBOARD-1: the display name, if the account has one; nothing else of it
  },
};

// --- The repository application (runner/githost/repositories.py): its addresses, its manifest and its one rule.

export const HOST_WEB = host.web;
const app = host.repositoryApp;
export const REPOSITORY_APP = Object.freeze({
  register: app.register,
  appsSettings: app.appsSettings,
  installations: app.installations,
  accept: app.accept,
  raw: app.raw,
  nameMost: app.nameMost,
  conversion: (code) => fill(app.conversion, { code }),
  install: (slug) => fill(app.install, { slug }),
  appPage: (slug) => fill(app.appPage, { slug }),
  repositories: (installation) => fill(app.repositories, { installation }),
  // SEAM-APP: the application's own calls, and what a page says of its access.
  api: app.api,
  apiVersion: Object.freeze([...app.apiVersion]),
  accessTokens: (installation) => fill(app.accessTokens, { installation }),
  sbomRequest: (repository) => fill(app.sbomRequest, { repository }),
  sbomFetch: (repository) => fill(app.sbomFetch, { repository }),
  dependencyAlerts: (repository) => fill(app.dependencyAlerts, { repository }),
  secretAlerts: (repository) => fill(app.secretAlerts, { repository }),
  contents: (repository, path) => fill(app.contents, { repository, path }),
  issues: (repository) => fill(app.issues, { repository }),
  issuePage: (repository, number) => fill(app.issuePage, { repository, number: String(number) }),
  issueComments: (repository, number) => fill(app.issueComments, { repository, number: String(number) }), // page D24
  // SEAM-JOBS-1: what "Fix this" calls
  repository: (repository) => fill(app.repository, { repository }),
  ref: (repository, ref) => fill(app.ref, { repository, ref }),
  branches: (repository) => fill(app.branches, { repository }), // page D25
  refs: (repository) => fill(app.refs, { repository }),
  refDelete: (repository, ref) => fill(app.refDelete, { repository, ref }),
  pulls: (repository) => fill(app.pulls, { repository }),
  pullPage: (repository, number) => fill(app.pullPage, { repository, number: String(number) }),
  // SEAM-FIXES-2: "Yes, put it live" (merge.js): one pull request (page D28), and its merge (D29)
  pull: (repository, number) => fill(app.pull, { repository, number: String(number) }),
  pullMerge: (repository, number) => fill(app.pullMerge, { repository, number: String(number) }),
  merge: Object.freeze({ ...app.merge }),
  fix: Object.freeze({ ...app.fix }),
  // SEAM-JOBS-1, slice 2: what "Fix this" of a lock file calls, and the jobs repository's one workflow
  installation: (repository) => fill(app.installation, { repository }),
  dispatches: (repository) => fill(app.dispatches, { repository }),
  compare: (repository, range) => fill(app.compare, { repository, range }),
  gitCommit: (repository, sha) => fill(app.gitCommit, { repository, sha }), // page D23
  gitCommits: (repository) => fill(app.gitCommits, { repository }), // page D23
  gitTrees: (repository) => fill(app.gitTrees, { repository }), // page D22
  tarball: (repository, ref) => fill(app.tarball, { repository, ref }), // page D27
  changeRead: Object.freeze({ ...app.changeRead }),
  branchRead: Object.freeze({ ...app.branchRead }), // SEAM-LEARN-1: which branch is live (branch.js)
  repositoryPage: (repository) => fill(app.repositoryPage, { repository }),
  agentResource: app.agentResource,
  lock: Object.freeze({ ...app.lock }),
  dispatch: Object.freeze({ ...app.dispatch }),
  fixJob: Object.freeze({ ...app.fixJob, manifests: Object.freeze({ ...app.fixJob.manifests }) }),
  permissions: Object.freeze({ ...app.permissions }),
  plain: Object.freeze({ ...app.plain }),
  never: app.never,
  scan: Object.freeze({ ...app.scan }),
  fileIssue: Object.freeze({ ...app.fileIssue }),
  branchPrefix: app.branchPrefix,
});

// repositories.manifest(origin, name): the exported manifest with its two markers filled in.
export function manifest(origin, name) {
  const filled = (value) => {
    if (typeof value === "string") return value.replaceAll("QQORIGINQQ", origin).replaceAll("QQNAMEQQ", name);
    if (Array.isArray(value)) return value.map(filled);
    if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, filled(inner)]));
    return value;
  };
  return filled(app.manifest);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// repositories.problems: what is more than the least, in a manifest or in what the host says it made.
export function appProblems(made) {
  const found = [];
  const permissions = Object.hasOwn(made, "default_permissions") ? made.default_permissions : made.permissions;
  if (permissions === null || typeof permissions !== "object" || Array.isArray(permissions) || !same(Object.entries(permissions).sort(), Object.entries(app.permissions).sort())) {
    found.push("the permissions are not Seam's six");
  }
  const events = Object.hasOwn(made, "default_events") ? made.default_events : made.events;
  if (!Array.isArray(events) || !same(events, app.events)) found.push("the application subscribes to events");
  const hook = made.hook_attributes;
  if (hook !== undefined && hook !== null && hook.active !== false) found.push("the webhook is not switched off");
  if ((made.request_oauth_on_install ?? false) !== false) found.push("the host would authorize at installation, with a state Seam did not make");
  return found;
}
