// The settings: the values that control/settings.py reads from the environment, read from the
// Worker's values and secrets, with the same refusals. Nothing here names the Git host: its
// issuer, its keys and its sign-in come from facts.js.
//
// What changed against Django's: there is no database address (the database is the Durable
// Object's own). SEAM_SECRET_KEY stays, and is refused when missing, as Django refuses it: the
// sessions table keeps each session key only as its HMAC under this key (session.js).

import { readTurnstile } from "./turnstile.js";
import { readExplain } from "./explain.js";
import { ISSUER, KEYS } from "./facts.js";
import { pyStrip } from "./py.js";

export class NotSetUp extends Error {}

const NUMBER = /^[1-9][0-9]{0,19}$/;

// accounts/allowed.parse: account numbers separated by commas.
export function parseAllowed(text) {
  const numbers = text
    .split(",")
    .map((part) => pyStrip(part))
    .filter((part) => part !== "");
  if (!numbers.every((number) => NUMBER.test(number))) {
    throw new NotSetUp("SEAM_ALLOWED_ACCOUNTS holds something that is not an account number: give the numbers, separated by commas");
  }
  return new Set(numbers);
}

// The numbers that Django keeps in its settings module, not in the environment. A test may
// change them, as Django's tests change its settings; the Worker never does.
export const DEFAULTS = {
  SEAM_MAX_OPEN_ITEMS: 50,
  SEAM_RATE_CALLS: 120,
  SEAM_RATE_WINDOW: 60,
  SEAM_TOKEN_LEEWAY: 30,
  SEAM_CI_ISSUER: ISSUER,
  SEAM_CI_KEYS: KEYS,
  MAX_SYSTEMS: 50,
  INVITE_DAYS: 7,
  FIRST_MONTHLY_BUDGET: 40,
  // The most bytes of one publish on the free plan: past it, publishing a document or showing it
  // could pass the plan's 10 ms of CPU. Measured (edge/tests/measure.mjs, STATUS.md): at 64 KiB
  // the publish and the Check-up page took under 3 ms median, 7.8 ms at worst, with the smallest
  // findings the record takes (277 of them) and with ordinary ones (138). Django has no such bound;
  // the comparison lifts it (null: no bound). Documents in parts, or the paid plan, would lift it.
  SEAM_MAX_DOCUMENT_BYTES: 65536,
  // The repository application (hostapp.js): how long one call to the Git host may take, and how
  // many repositories one page of the list shows (measured: edge/tests/measure.mjs, STATUS.md).
  SEAM_HOST_TIMEOUT_MS: 10000,
  SEAM_REPOSITORIES_PAGE: 50,
  // SEAM-LEARN-1, slice 2 (learn.js, design D8): the time one step of Learn may take, and one tick's for all of them.
  LEARN_STEP_MS: 10000,
  LEARN_TICK_MS: 25000,
};

const cache = new WeakMap();
// A developer's machine has a key of its own, made at the first request that needs it: the Worker's
// runtime refuses random values in a module's top level (a rule of the provider, which its local
// runtime holds to: hosting/tests/test_workerd.py).
let developerKey = null;
const developer = () => (developerKey ??= Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join(""));

// The settings of one set of values. `tuning` is for tests only (see DEFAULTS).
export function readSettings(values, tuning = undefined) {
  if (tuning === undefined && cache.has(values)) return cache.get(values);
  const text = (name) => (typeof values[name] === "string" ? values[name] : "");
  const debug = text("SEAM_DEBUG") === "1";
  let secretKey = text("SEAM_SECRET_KEY");
  if (!secretKey) {
    if (!debug) throw new NotSetUp("SEAM_SECRET_KEY is not set: it comes from the secret store");
    secretKey = developer(); // a developer's machine: new at every start
  }
  const origin = (text("SEAM_ORIGIN") || (debug ? "http://127.0.0.1:8000" : "")).replace(/\/+$/, "");
  if (!origin.startsWith("https://") && !debug) throw new NotSetUp("SEAM_ORIGIN is not set to the https address of this control plane");
  const settings = {
    ...DEFAULTS,
    ...(tuning ?? {}),
    debug,
    secretKey,
    origin,
    audience: origin,
    allowed: parseAllowed(text("SEAM_ALLOWED_ACCOUNTS")),
    operator: [...parseAllowed(text("SEAM_ALLOWED_ACCOUNTS"))][0] ?? null, // the first number on the list: the one account that may set up the repository application
    runnerImage: text("SEAM_RUNNER_IMAGE"),
    // SEAM-JOBS-1, slice 2: the operator's private repository whose one workflow fixes lock files ("owner/name").
    // Optional: without it, or not in form, "Fix this" of a lock file says the Seam has not switched it on.
    jobsRepository: /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/.test(text("SEAM_JOBS_REPOSITORY")) ? text("SEAM_JOBS_REPOSITORY") : "",
    // SEAM-JOBS-1, slice 3: the operator's AI key switches "Ask for a change" on. Optional; never shown, logged or kept.
    aiKey: text("SEAM_AI_KEY"),
    // SEAM-HOST-1: the hosting beta (hosting.js) is on when this names the role of hosted apps (hosting-roles.sh): its account is where they run.
    hostingAccount: /^arn:aws:iam::(\d{12}):role\/seam-hosted-apps$/.exec(text("SEAM_HOSTING_ROLE"))?.[1] ?? "",
    // SEAM-AMPLIFY-1: the public demo at /demo (edge/src/demo.js). Optional; off unless "1".
    demo: text("SEAM_DEMO") === "1",
    // SEAM-AMPLIFY-1: the landing page at / (pages-landing.js), and sign-in for any account of the Git host.
    landing: text("SEAM_LANDING") === "1",
    openSignIn: text("SEAM_OPEN_SIGN_IN") === "1",
    // SEAM-AMPLIFY-1: a person may give an e-mail address and agree to be written to (pages-contact.js).
    contactOptIn: text("SEAM_CONTACT_OPT_IN") === "1",
    // SEAM-AMPLIFY-1: Cloudflare Turnstile before the sign-in (turnstile.js), or null.
    turnstile: readTurnstile(text),
    // SEAM-AMPLIFY-1: "Explain this finding" by Amazon Nova through the Bedrock integration (explain.js), or null.
    explain: readExplain(text),
    // SEAM-LEARN-1, slice 3: the model that builds the model of a system (understand.js), through a second Bedrock integration
    // (LEARN_BEDROCK_REGION and LEARN_BEDROCK_MODEL_ID, `--prefix LEARN`), or null: with it null, Learn's ask step is off and says so.
    learnModel: readExplain(text, "LEARN_BEDROCK"),
    // SEAM-LEARN-1: a system of up to five repositories (repos.js). Off unless "1": every page and every look is as before.
    learn: text("SEAM_LEARN") === "1",
    behindProxy: text("SEAM_BEHIND_PROXY") === "1",
    values,
  };
  Object.freeze(settings);
  if (tuning === undefined) cache.set(values, settings);
  return settings;
}

// accounts/allowed.allowed: the account may sign in and use the pages.
export function allowed(settings, number) {
  // SEAM-AMPLIFY-1: with SEAM_OPEN_SIGN_IN=1 any account of the Git host may sign in (an account is a
  // number); the first number on SEAM_ALLOWED_ACCOUNTS stays the operator.
  if (settings.openSignIn) return typeof number === "string" && /^[0-9]{1,20}$/.test(number);
  if (settings.allowed.size === 0) return settings.debug;
  return typeof number === "string" && settings.allowed.has(number);
}
