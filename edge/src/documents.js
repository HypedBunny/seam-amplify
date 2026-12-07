// The shape of what the runner may send: control/api/documents.py, with the record's shape of a
// finding (runner/record/findings.py). Anything else is refused whole. Every check is the Python
// one, on values read as Python reads them (pyjson.js): an integer is not a number with a
// fraction, a length counts code points, "printable" and "digit" are Python's.

import { isAccount, STEP_BOUNDS } from "./facts.js";
import { DIGIT, isPrintable, pyLen } from "./py.js";
import { isBool, isDict, isInt, isStr, parse, PyFloat, sameKeys as sameSet } from "./pyjson.js";
import { SLUGS } from "./result.js";
import { render as renderSettings } from "./seamfile.js";

export const QUICK = "checkup.quick";
export const QUOTE = "checkup.quote";
export const FULL = "checkup.full";
export const BRANCH = "branch";
export const RUN = "run";
const QUOTE_COUNTS = ["modules", "modules_to_read", "files", "left_out", "masked", "calls"];
export const REPORT_COUNTS = ["modules", "modules_read", "modules_stored", "modules_unread", "files", "left_out", "masked", "claims", "claims_dropped", "claims_reread", "calls"];
const COUNTS = ["repositories", "files", "parts", "packages", "packages_not_looked_up", "vulnerabilities", "secrets", "left_out"];
export const MAX_FINDINGS = 5000;
export const NET_QUOTE = "safetynet.quote";
export const NET = "safetynet.run";
export const NET_RECIPE = "safetynet.propose"; // Seam's proposal of a start recipe (M5 part C)
const NET_FOUND = ["", "python-sqlite", "laravel-mysql"];
const MOST_RECIPE = 16 * 1024; // the proposal's text: a few lines of JSON
const MOST_HOSTS_TEXT = 8 * 1024; // seam.yml's new text, beside the hosts a start needs
const PRICE_FIELDS = ["version", "kind", "made", "ledger", "low", "high", "limit", "budget_left", "enough", "counts", "item", "prices_as_of", "prices_verified"];
const RECIPE_FIELDS = ["version", "kind", "made", "ledger", "found", "text", "notes"];
const HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
// documents._lines: a text of whole printable lines, empty or ending with a new line.
const wholeLines = (value, most) => isStr(value) && pyLen(value) <= most && (value === "" || (value.endsWith("\n") && value.slice(0, -1).split("\n").every((line) => isPrintable(line))));
// documents._hosts: the hosts a start needs, those seam.yml does not allow yet, whether the file is there, and its new text.
function hostsOk(value) {
  if (!sameKeys(value, ["needed", "missing", "file", "text"]) || !isBool(value.file) || !wholeLines(value.text, MOST_HOSTS_TEXT)) return false;
  const lists = [value.needed, value.missing];
  if (!lists.every((one) => Array.isArray(one) && one.length <= 12 && one.every((host) => isStr(host) && HOST.test(host)))) return false;
  return value.missing.every((host) => value.needed.includes(host)) && new Set(value.needed).size === value.needed.length;
}
export const PLAN_QUOTE = "plan.quote";
export const PLAN = "plan.run";
const NET_QUOTE_COUNTS = ["pages", "files", "most_tables", "calls"];
const NET_CASES = ["proposed", "dropped", "kept", "flaky", "failing", "broken", "vacuous"];
const NET_PLACES = ["flaky", "failing", "broken", "vacuous"];
const NET_CHECKS = ["started", "unattended", "cases", "stable", "covering", "strong", "quotes", "vocabulary"];
const TOUCHES = ["money", "tax", "access"];
const OUTCOMES = ["Upgrade", "Rebuild", "Leave as is", "Retire"];
const PLAN_TESTS = ["successor", "risks", "costs", "behaviour", "hire"];
const POINTS = ["upgrade", "rebuild", "none"];
const STATES = ["ended", "ending", "supported", "unknown"];
const RISKS = ["ordinary", "data", "careful"];
const STEP_TOUCHES = ["money", "tax", "access", "data", "sign-in", "workflow"];
const NET_COUNTS = ["assisted", "kept", "proposed", "runs", "scored", "noticed"];
const LINE = /^[0-9][0-9A-Za-z.]{0,19}$/; // a release line, as "5.5" or "24"
const RULE_ID = /^R[0-9a-f]{10}$/;

const TIME = new RegExp(`^${DIGIT}{4}-${DIGIT}{2}-${DIGIT}{2}T${DIGIT}{2}:${DIGIT}{2}:${DIGIT}{2}Z$`, "u");
const DAY = new RegExp(`^${DIGIT}{4}-${DIGIT}{2}-${DIGIT}{2}$`, "u");
const HASH = /^[0-9a-f]{64}$/;
const KEY = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const ID = /^[0-9a-f]{16}$/;

export class BadShape extends Error {}

// Whether every dict seen since the last document() had its keys in sorted order: then a document
// that came in the canonical form can be kept as the text it came in.
let sorted = true;
function inOrder(value) {
  const keys = Object.keys(value);
  for (let at = 1; at < keys.length; at++) if (keys[at - 1] > keys[at]) return (sorted = false);
  return true;
}
function sameKeys(value, fields) {
  if (!sameSet(value, fields)) return false;
  inOrder(value);
  return true;
}
const dictOf = (value, most) => isDict(value) && Object.keys(value).length <= most && (inOrder(value), true);
const bad = (why) => {
  throw new BadShape(why);
};

const number = (value) => isInt(value) && value >= 0 && value < 1e9;
const within = (value, limit) => value.length <= limit || pyLen(value) <= limit; // code points are never more than code units
const text = (value, limit) => isStr(value) && value.length > 0 && within(value, limit) && isPrintable(value);
const matches = (pattern, value) => isStr(value) && pattern.test(value);
const money = (value) => isInt(value) && value >= 0 && value < 1e12;

// documents.ledger: (head, lines, kept, held)
export function ledger(value) {
  if (!sameKeys(value, ["head", "lines", "kept", "held"])) bad("ledger");
  if (!matches(HASH, value.head) || !number(value.lines) || value.lines < 1) bad("ledger");
  if (!isStr(value.kept) || (value.kept !== BRANCH && value.kept !== RUN)) bad("ledger: where the record is kept");
  let held = value.held;
  if (held !== null) {
    if (!sameKeys(held, ["lines", "head"]) || !number(held.lines) || held.lines < 1 || !matches(HASH, held.head)) bad("ledger: the line that the control plane holds");
    held = [Number(held.lines), held.head];
  }
  return { head: value.head, lines: Number(value.lines), kept: value.kept, held };
}

function stamp(value) {
  if (!isInt(value.version) || value.version != 1) bad("document: version");
  if (!matches(TIME, value.made) || !matches(HASH, value.ledger)) bad("document: made or ledger");
}

const counts = (value, fields) => sameKeys(value, fields) && Object.values(value).every(number);
const texts = (value, most, limit) => Array.isArray(value) && value.length <= most && value.every((one) => text(one, limit));

function quote(value) {
  if (!sameKeys(value, ["version", "kind", "made", "ledger", "low", "high", "limit", "budget_left", "enough", "counts", "minutes", "item", "prices_as_of", "prices_verified"])) bad("document: wrong fields");
  stamp(value);
  const prices = [value.low, value.high, value.limit, value.budget_left];
  if (!prices.every(money) || !(value.low <= value.high && value.high <= value.limit)) bad("document: the price");
  if (!isBool(value.enough) || !isBool(value.prices_verified) || !number(value.minutes)) bad("document: the price");
  if (!counts(value.counts, QUOTE_COUNTS) || !matches(KEY, value.item)) bad("document: counts or item");
  if (!matches(DAY, value.prices_as_of)) bad("document: the day of the prices");
  return value;
}

function report(value) {
  if (!sameKeys(value, ["version", "kind", "made", "ledger", "summary", "parts", "risks", "unknowns", "questions", "confirm", "counts", "left_out", "cost", "models", "tools", "checks", "findings"])) bad("document: wrong fields");
  stamp(value);
  const { parts, risks, questions } = value;
  if (!text(value.summary, 1500) || !texts(value.unknowns, 12, 400) || !texts(value.models, 5, 100) || !texts(value.tools, 20, 100)) bad("document: summary, unknowns, models or tools");
  if (!Array.isArray(parts) || parts.length > 12 || !parts.every((part) => sameKeys(part, ["name", "does"]) && text(part.name, 80) && (part.does === "" || text(part.does, 300)))) bad("document: parts");
  if (!Array.isArray(risks) || risks.length > 60) bad("document: risks");
  for (const risk of risks) {
    const good =
      sameKeys(risk, ["id", "text", "detail", "harm", "mark", "evidence"]) &&
      matches(ID, risk.id) &&
      text(risk.text, 400) &&
      (risk.detail === "" || text(risk.detail, 1200)) &&
      isInt(risk.harm) &&
      [1, 2, 3].some((harm) => harm == risk.harm) &&
      ["Checked", "Read", "Guess"].includes(risk.mark) &&
      Array.isArray(risk.evidence) &&
      risk.evidence.length > 0 &&
      risk.evidence.length <= MAX_FINDINGS &&
      risk.evidence.every((one) => matches(ID, one));
    if (!good) bad("document: a risk has another shape");
  }
  if (!Array.isArray(questions) || questions.length > 3 || !questions.every((one) => sameKeys(one, ["id", "text"]) && matches(KEY, one.id) && text(one.text, 400))) bad("document: questions");
  if (!matches(KEY, value.confirm) || !counts(value.counts, REPORT_COUNTS)) bad("document: confirm or counts");
  const { left_out: leftOut, cost, checks } = value;
  if (!dictOf(leftOut, 20) || !Object.entries(leftOut).every(([name, count]) => KEY.test(name) && number(count))) bad("document: left_out");
  if (!sameKeys(cost, ["spent", "limit"]) || !Object.values(cost).every(money)) bad("document: cost");
  if (!dictOf(checks, 12) || !Object.entries(checks).every(([name, result]) => KEY.test(name) && (result === "pass" || result === "fail"))) bad("document: checks");
  findings(value.findings);
  if (value.findings.some((finding) => finding.mark === "Checked" || finding.kind !== "claim")) bad("document: the full check-up publishes only what AI read");
  return value;
}

// --- The record's shape of a finding (findings._fault), and what Python's canonical() refuses.

const MARKS = ["Checked", "Read", "Guess"];
const KINDS = ["part", "version", "support", "vulnerability", "secret", "claim"];
const SEVERITIES = ["critical", "high", "moderate", "low"];
const FINDING = ["id", "kind", "mark", "harm", "text", "part", "evidence"];
const EVIDENCE = ["tool", "repo", "file", "line", "name", "version", "date", "advisories", "severity", "fingerprint"];
const plainDay = new RegExp(`^${DIGIT}{4}-${DIGIT}{2}-${DIGIT}{2}$`, "u");
// Python writes the findings in canonical form before it reads them back (documents._findings),
// and a text with half of a surrogate pair cannot be written as UTF-8: refused there, so here too.
const recordText = (value, limit) => isStr(value) && value.length > 0 && within(value, limit) && !/[\n\r\0]/.test(value) && value.isWellFormed();
const optional = (value, limit) => value === null || recordText(value, limit);

function fault(plain) {
  if (!sameKeys(plain, FINDING)) return true;
  const evidence = plain.evidence;
  if (!sameKeys(evidence, EVIDENCE)) return true;
  return !(
    matches(ID, plain.id) &&
    KINDS.includes(plain.kind) &&
    MARKS.includes(plain.mark) &&
    isInt(plain.harm) &&
    [0, 1, 2, 3].some((harm) => harm == plain.harm) &&
    recordText(plain.text, 400) &&
    recordText(plain.part, 1024) &&
    recordText(evidence.tool, 100) &&
    recordText(evidence.repo, 100) &&
    optional(evidence.file, 1024) &&
    (evidence.line === null || (isInt(evidence.line) && evidence.line >= 0)) &&
    optional(evidence.name, 256) &&
    optional(evidence.version, 100) &&
    (evidence.date === null || matches(plainDay, evidence.date)) &&
    Array.isArray(evidence.advisories) &&
    evidence.advisories.every((one) => recordText(one, 100)) &&
    (evidence.severity === null || SEVERITIES.includes(evidence.severity)) &&
    (evidence.fingerprint === null || matches(HASH, evidence.fingerprint))
  );
}

function findings(list) {
  if (!Array.isArray(list) || list.length > MAX_FINDINGS) bad("document: findings");
  if (list.some(fault)) bad("document: a finding has another shape");
}

// --- The Safety net (M5): its price and its record, as control/api/documents.py checks them.

const itemKey = (value, prefix) => value === "" || (matches(KEY, value) && value.startsWith(prefix));
const plain = (value, limit) => value === "" || text(value, limit);
const has = (list, value) => list.includes(value); // Python's `in` on a tuple of texts

function netQuote(value) {
  if (!sameKeys(value, PRICE_FIELDS) && !sameKeys(value, [...PRICE_FIELDS, "hosts"])) bad("document: wrong fields"); // a runner released before SEAM-NET sends no hosts
  stamp(value);
  const prices = [value.low, value.high, value.limit, value.budget_left];
  if (!prices.every(money) || !(value.low <= value.high && value.high <= value.limit)) bad("document: the price");
  if (!isBool(value.enough) || !isBool(value.prices_verified) || !counts(value.counts, NET_QUOTE_COUNTS)) bad("document: the price");
  if (!matches(KEY, value.item) || !value.item.startsWith("safetynet.start.")) bad("document: item");
  if (!matches(DAY, value.prices_as_of)) bad("document: the day of the prices");
  if (Object.hasOwn(value, "hosts") && !hostsOk(value.hosts)) bad("document: hosts");
  return value;
}

// documents._net_recipe: Seam's proposal of a start recipe, the text to commit (or none), and what Seam could not tell.
function netRecipe(value) {
  if (!sameKeys(value, RECIPE_FIELDS) && !sameKeys(value, [...RECIPE_FIELDS, "hosts"])) bad("document: wrong fields"); // a runner released before SEAM-NET sends no hosts
  stamp(value);
  if (!NET_FOUND.includes(value.found) || !texts(value.notes, 8, 300)) bad("document: the proposal");
  const body = value.text;
  if (!isStr(body) || pyLen(body) > MOST_RECIPE || (body !== "" && (!body.endsWith("\n") || !body.slice(0, -1).split("\n").every((line) => isPrintable(line))))) bad("document: the proposal's text");
  if (body !== "") {
    let parsed = null;
    try {
      parsed = parse(body).value;
    } catch {
      parsed = null;
    }
    if (!isDict(parsed) || !isInt(parsed.version) || Number(parsed.version) !== 1) bad("document: the proposal's text");
  }
  if (Object.hasOwn(value, "hosts") && !hostsOk(value.hosts)) bad("document: hosts");
  return value;
}

function net(value) {
  const fields = ["version", "kind", "made", "ledger", "started", "journeys", "cases", "set_aside", "runs", "flake_rate", "mutation", "aimed", "stopped", "rules", "cost", "models", "checks"];
  if (!sameKeys(value, fields)) bad("document: wrong fields");
  stamp(value);
  const started = value.started;
  if (!sameKeys(started, ["ok", "assisted", "steps", "failed"]) || !isBool(started.ok) || !texts(started.assisted, 12, 300) || !texts(started.steps, 20, 200)) bad("document: the start");
  if (!(started.failed === "" || text(started.failed, 600))) bad("document: the start");
  const journeys = value.journeys;
  if (!Array.isArray(journeys) || journeys.length > 40) bad("document: journeys");
  for (const one of journeys) {
    const good = sameKeys(one, ["name", "cases", "kept", "lines", "ran", "item"]) && text(one.name, 120) && ["cases", "kept", "lines"].every((key) => number(one[key])) && isBool(one.ran) && itemKey(one.item, "safetynet.j.") && one.item !== "";
    if (!good) bad("document: a journey has another shape");
  }
  if (!counts(value.cases, NET_CASES) || !number(value.runs) || !counts(value.flake_rate, ["not_passed", "of"])) bad("document: cases or runs");
  const setAside = Array.isArray(value.set_aside) && value.set_aside.length <= 40 ? value.set_aside : [null];
  for (const one of setAside) {
    const good = sameKeys(one, ["id", "title", "journey", "place", "runs_failed"]) && matches(KEY, one.id) && text(one.title, 160) && text(one.journey, 120) && has(NET_PLACES, one.place) && number(one.runs_failed);
    if (!good) bad("document: a case set aside has another shape");
  }
  const mutation = value.mutation;
  const tallies = ["sampled", "scored", "unscored", "noticed"];
  if (!sameKeys(mutation, [...tallies, "met"]) || !tallies.every((key) => number(mutation[key])) || !isBool(mutation.met)) bad("document: mutation");
  if (Number(mutation.scored) + Number(mutation.unscored) !== Number(mutation.sampled) || mutation.noticed > mutation.scored) bad("document: mutation");
  const aimed = value.aimed; // the round aimed at what the first suite missed (M5 part C), or null
  const aimedTallies = ["seed", "asked", "proposed", "kept", "sampled", "scored", "unscored", "noticed"];
  if (
    aimed !== null &&
    (!sameKeys(aimed, [...aimedTallies, "met"]) ||
      !aimedTallies.every((key) => number(aimed[key])) ||
      !isBool(aimed.met) ||
      Number(aimed.scored) + Number(aimed.unscored) !== Number(aimed.sampled) ||
      Number(aimed.noticed) > Number(aimed.scored) ||
      Number(aimed.kept) > Number(aimed.proposed))
  )
    bad("document: aimed");
  if (!(value.stopped === "" || text(value.stopped, 400))) bad("document: stopped");
  const rules = value.rules;
  if (!Array.isArray(rules) || rules.length > 60) bad("document: rules");
  for (const one of rules) {
    const good =
      sameKeys(one, ["id", "text", "mark", "touches", "where", "line", "item"]) &&
      matches(RULE_ID, one.id) &&
      text(one.text, 300) &&
      has(["Read", "Guess"], one.mark) &&
      Array.isArray(one.touches) &&
      one.touches.every((kind) => has(TOUCHES, kind)) &&
      text(one.where, 400) &&
      number(one.line) &&
      itemKey(one.item, "safetynet.r.");
    if (!good) bad("document: a rule has another shape");
  }
  const { cost, checks } = value;
  if (!sameKeys(cost, ["spent", "limit"]) || !Object.values(cost).every(money) || !texts(value.models, 5, 100)) bad("document: cost or models");
  if (!sameKeys(checks, NET_CHECKS) || !Object.values(checks).every((result) => result === "pass" || result === "fail")) bad("document: checks");
  return value;
}

// --- The Plan (M6).

const range = (value) => sameKeys(value, ["likely", "high"]) && money(value.likely) && money(value.high) && value.likely <= value.high;
const line = (value) => matches(LINE, value);

// Python's `value == {"recorded": False}`: False equals 0 and 0.0 in Python.
const notRecorded = (value) => sameKeys(value, ["recorded"]) && (value.recorded === false || (isInt(value.recorded) && Number(value.recorded) === 0) || (value.recorded instanceof PyFloat && value.recorded.value === 0));

function planNet(value) {
  if (notRecorded(value)) return;
  if (!sameKeys(value, ["recorded", "started", ...NET_COUNTS, "met", "stable", "covering"]) || value.recorded !== true) bad("document: the safety net");
  if (!["started", "met", "stable", "covering"].every((key) => isBool(value[key])) || !NET_COUNTS.every((key) => number(value[key]))) bad("document: the safety net");
  if (value.noticed > value.scored || value.kept > value.proposed) bad("document: the safety net");
}

function planPart(part, full) {
  const fields = ["id", "name", "language", "built_on", "state", "dead", "target", "rungs", "tests", "points", "recommend", "offered"];
  if (full) fields.push("chosen", "chosen_by", "why", "planned", "item", "cards", "second", "rebuild_plan");
  if (!sameKeys(part, fields) || !matches(ID, part.id)) bad("document: a part has another shape");
  if (!text(part.name, 160) || !text(part.language, 40) || !plain(part.built_on, 160) || !has(STATES, part.state) || !isBool(part.dead)) bad("document: a part has another shape");
  const rungs = part.rungs;
  if (!Array.isArray(rungs) || rungs.length > 30 || !rungs.every(line) || !(part.target === "" || line(part.target))) bad("document: a part's release lines");
  const tests = part.tests;
  if (!Array.isArray(tests) || tests.length !== PLAN_TESTS.length || !tests.every((test, at) => isDict(test) && test.test === PLAN_TESTS[at])) bad("document: the five tests");
  tests.forEach((test, number) => {
    const owner = number >= 3; // the last two are the owner's answers: each has its item
    const good =
      sameKeys(test, ["test", "points", "words", "item", "relayed"]) &&
      has(POINTS, test.points) &&
      text(test.words, 400) &&
      isBool(test.relayed) &&
      (owner ? itemKey(test.item, ["plan.q.b.", "plan.q.h."][number - 3]) && test.item !== "" : test.item === "" && test.relayed === false);
    if (!good) bad("document: a test has another shape");
  });
  const offered = part.offered;
  if (!Array.isArray(offered) || offered.length < 2 || offered.length > 3 || offered[0] !== "Upgrade" || offered[1] !== "Rebuild" || !offered.every((one) => has(OUTCOMES, one)) || new Set(offered).size !== offered.length) bad("document: the cards offered");
  if (!isInt(part.points) || Number(part.points) !== tests.filter((test) => test.points === "rebuild").length || !has(offered, part.recommend)) bad("document: the recommendation");
  if (!full) return;
  if (!has(offered, part.chosen) || !has(["code", "owner"], part.chosen_by) || (part.chosen_by === "code" && part.chosen !== part.recommend)) bad("document: the chosen card");
  if (!plain(part.why, 600) || !isBool(part.planned) || !isBool(part.rebuild_plan) || !itemKey(part.item, "plan.card.") || part.item === "") bad("document: a part has another shape");
  const cards = part.cards;
  if (!Array.isArray(cards) || cards.length !== offered.length || !cards.every((card, at) => isDict(card) && card.outcome === offered[at])) bad("document: the cards");
  for (const card of cards) planCard(card);
  const second = part.second;
  if (second !== null) {
    const good = sameKeys(second, ["lens", "smaller", "scope", "keep", "concerns"]) && text(second.lens, 60) && has(["yes", "no", "unsure"], second.smaller) && plain(second.scope, 400) && texts(second.keep, 6, 200) && texts(second.concerns, 6, 200);
    if (!good) bad("document: the second opinion");
  }
}

function planCard(card) {
  const fields = ["outcome", "steps", "stops", "ai", "review", "ci", "weeks", "from_seam", "stack", "rung", "after"];
  if (!sameKeys(card, fields) || !["ai", "review", "ci", "weeks"].every((key) => range(card[key])) || !isBool(card.from_seam)) bad("document: a card has another shape");
  if (!plain(card.stack, 200) || !(card.rung === "" || line(card.rung))) bad("document: a card has another shape");
  const after = card.after;
  if (!Array.isArray(after) || after.length > 30 || !after.every(line)) bad("document: a card has another shape");
  const steps = card.steps;
  if (!Array.isArray(steps) || steps.length > 12) bad("document: the steps");
  steps.forEach((step, at) => {
    const good =
      sameKeys(step, ["n", "goal", "checks", "cap", "likely", "risk", "touches"]) &&
      isInt(step.n) &&
      Number(step.n) === at + 1 &&
      text(step.goal, 300) &&
      texts(step.checks, 5, 200) &&
      money(step.cap) &&
      money(step.likely) &&
      step.likely <= step.cap &&
      has(RISKS, step.risk) &&
      Array.isArray(step.touches) &&
      step.touches.every((one) => has(STEP_TOUCHES, one)) &&
      new Set(step.touches).size === step.touches.length;
    if (!good) bad("document: a step has another shape");
  });
  const stops = card.stops;
  const inOrderOnce = (list) => list.every((stop, at) => at === 0 || list[at - 1] < stop);
  if (!Array.isArray(stops) || !stops.every((stop) => isInt(stop) && stop >= 1 && stop <= steps.length) || !inOrderOnce(stops.map(Number))) bad("document: the stopping points");
}

function planQuote(value) {
  const fields = ["version", "kind", "made", "ledger", "low", "high", "limit", "budget_left", "enough", "calls", "planned", "item", "prices_as_of", "prices_verified", "parts", "net"];
  if (!sameKeys(value, fields)) bad("document: wrong fields");
  stamp(value);
  if (![value.low, value.high, value.limit, value.budget_left].every(money) || !(value.low <= value.high && value.high <= value.limit)) bad("document: the price");
  if (!["enough", "planned", "prices_verified"].every((key) => isBool(value[key])) || !isInt(value.calls) || !(value.calls >= 0 && value.calls <= 2)) bad("document: the price");
  if (!itemKey(value.item, "plan.start.") || value.item === "" || !matches(DAY, value.prices_as_of)) bad("document: item or day");
  const parts = value.parts;
  if (!Array.isArray(parts) || parts.length > 12) bad("document: parts");
  for (const part of parts) planPart(part, false);
  planNet(value.net);
  return value;
}

// documents._settings_text: the values of the repository's seam.yml must make a file Seam would read.
function settingsText(settings) {
  const fields = ["name", "record_branch", "monthly_budget_usd", "runner_image", "exclude"];
  if (!(sameKeys(settings, fields) || sameKeys(settings, [...fields, "allow"]))) return false;
  try {
    renderSettings(settings, 1, 1);
  } catch {
    return false;
  }
  return true;
}

const sameRange = (a, b) => Number(a.likely) === Number(b.likely) && Number(a.high) === Number(b.high);
const ceilDollars = (millionths) => Math.ceil(millionths / 1_000_000);

// documents._plan_sums: a document whose numbers do not add up is refused whole.
function planSums(value) {
  const [least, most] = STEP_BOUNDS;
  let ai = { likely: 0, high: 0 };
  let steps = 0;
  let largest = 0;
  const developer = [];
  for (const part of value.parts) {
    for (const card of part.cards) {
      const sums = { likely: card.steps.reduce((sum, step) => sum + Number(step.likely), 0), high: card.steps.reduce((sum, step) => sum + Number(step.cap), 0) };
      if (!sameRange(card.ai, sums)) bad("document: a card's AI is not the sum of its steps");
      if (!card.steps.every((step) => least <= step.cap && step.cap <= most)) bad("document: a step's cap is outside the settings' bounds");
    }
    const chosen = part.cards.find((card) => card.outcome === part.chosen);
    if (!chosen.from_seam) {
      developer.push(part.name);
      continue;
    }
    ai = { likely: ai.likely + Number(chosen.ai.likely), high: ai.high + Number(chosen.ai.high) };
    steps += chosen.steps.length;
    largest = Math.max(largest, ...chosen.steps.map((step) => Number(step.cap)));
  }
  const said = value.statement;
  if (!sameRange(said.ai, ai) || Number(said.steps) !== steps || said.developer.length !== developer.length || !said.developer.every((name, at) => name === developer[at])) bad("document: the statement is not the sum of the chosen cards");
  const budget = { plan: ceilDollars(ai.high), step: ceilDollars(largest) };
  if (Number(said.budget.plan) !== budget.plan || Number(said.budget.step) !== budget.step || Number(value.budget.plan) !== budget.plan || Number(value.budget.step) !== budget.step) bad("document: the plan budget is not the chosen cards' high figure");
  if (said.stop !== null && said.stop.step > steps) bad("document: the next safe stop is past the last step");
}

const TIME_TEXT = TIME;

export function planDocument(value, sums = planSums) {
  const fields = ["version", "kind", "made", "ledger", "parts", "statement", "budget", "approval", "requote", "reviewer", "stopped", "net", "unsure", "second_note", "cut", "cost", "models", "checks"];
  if (!sameKeys(value, fields)) bad("document: wrong fields");
  stamp(value);
  const parts = value.parts;
  if (!Array.isArray(parts) || parts.length > 12) bad("document: parts");
  for (const part of parts) planPart(part, true);
  if (new Set(parts.map((part) => part.id)).size !== parts.length) bad("document: parts");
  const said = value.statement;
  const statementFields = ["ai", "ci", "review", "weeks", "hosting", "upkeep", "githost", "stop", "budget", "after", "quote", "developer", "steps"];
  if (!sameKeys(said, statementFields) || !["ai", "ci", "review", "weeks", "hosting", "upkeep"].every((key) => range(said[key])) || !has(["maybe", "not-needed"], said.githost) || !number(said.steps)) bad("document: the statement");
  if (said.stop !== null && !(sameKeys(said.stop, ["step", "part", "after"]) && number(said.stop.step) && said.stop.step >= 1 && text(said.stop.part, 160) && text(said.stop.after, 300))) bad("document: the next safe stop");
  if (!(sameKeys(said.budget, ["plan", "step"]) && Object.values(said.budget).every(number))) bad("document: the plan budget");
  const after = said.after;
  if (!(sameKeys(after, ["rungs", "likely", "high"]) && number(after.rungs) && money(after.likely) && money(after.high) && after.likely <= after.high)) bad("document: the rungs after");
  const quote = said.quote;
  if (quote !== null && !(sameKeys(quote, ["usd", "by", "at"]) && isInt(quote.usd) && quote.usd >= 1 && quote.usd <= 9_999_999 && text(quote.by, 100) && matches(TIME_TEXT, quote.at))) bad("document: the contractor's quote");
  if (!texts(said.developer, 12, 160)) bad("document: the statement");
  const budget = value.budget;
  if (!sameKeys(budget, ["plan", "step", "now_plan", "now_step", "enough", "file", "settings"]) || !["plan", "step", "now_plan", "now_step"].every((key) => number(budget[key]))) bad("document: the budget change");
  if (!isBool(budget.enough) || !isBool(budget.file) || budget.enough !== (budget.now_plan >= budget.plan && budget.now_step >= budget.step) || Number(budget.plan) !== Number(said.budget.plan) || Number(budget.step) !== Number(said.budget.step)) bad("document: the budget change");
  if (!settingsText(budget.settings)) bad("document: the settings file");
  const approval = value.approval;
  if (!(sameKeys(approval, ["item", "approved", "by"]) && itemKey(approval.item, "plan.approve.") && approval.item !== "" && isBool(approval.approved) && (!approval.approved ? approval.by === "" : text(approval.by, 100)))) bad("document: the approval");
  const requote = value.requote;
  if (requote !== null && !(sameKeys(requote, ["was", "now"]) && money(requote.was) && money(requote.now) && requote.now > requote.was)) bad("document: the re-quote");
  const reviewer = value.reviewer;
  if (!(sameKeys(reviewer, ["named", "login"]) && isBool(reviewer.named) && (reviewer.named ? isAccount(reviewer.login) : reviewer.login === ""))) bad("document: the reviewer");
  if (!isBool(value.stopped) || !texts(value.unsure, 8, 300) || !(value.second_note === "" || matches(KEY, value.second_note))) bad("document: stopped, unsure or the second opinion");
  planNet(value.net);
  if (!counts(value.cut, ["parts", "steps", "caps", "texts", "figures", "missing"])) bad("document: cut");
  const cost = value.cost;
  if (!(sameKeys(cost, ["spent", "calls"]) && money(cost.spent) && number(cost.calls)) || !texts(value.models, 5, 100)) bad("document: cost or models");
  const checks = value.checks;
  if (!sameKeys(checks, ["planned", "caps", "second", "net"]) || !Object.values(checks).every((result) => result === "pass" || result === "fail")) bad("document: checks");
  sums(value);
  return value;
}

// documents.document: one display document. Only the kinds that this build knows pass. `notes.sorted`
// says afterwards whether every dict in it had its keys in sorted order.
export function document(value, notes = {}) {
  sorted = true;
  try {
    return documentOf(value);
  } finally {
    notes.sorted = sorted;
  }
}

function documentOf(value) {
  const kind = isDict(value) ? value.kind : undefined;
  if (kind === PLAN_QUOTE) return planQuote(value);
  if (kind === PLAN) return planDocument(value);
  if (kind === NET_QUOTE) return netQuote(value);
  if (kind === NET) return net(value);
  if (kind === NET_RECIPE) return netRecipe(value);
  if (kind === QUOTE) return quote(value);
  if (kind === FULL) return report(value);
  if (kind !== QUICK) bad("document: unknown kind");
  if (!sameKeys(value, ["version", "kind", "made", "ledger", "tools", "counts", "findings"]) || !isInt(value.version) || value.version != 1) bad("document: wrong fields");
  if (!matches(TIME, value.made) || !matches(HASH, value.ledger)) bad("document: made or ledger");
  if (!Array.isArray(value.tools) || value.tools.length > 20 || !value.tools.every((tool) => text(tool, 100))) bad("document: tools");
  if (!isDict(value.counts) || !counts(value.counts, COUNTS)) bad("document: counts");
  findings(value.findings);
  return value;
}

// documents.progress
export function progress(value) {
  if (!isDict(value)) bad("progress");
  const plain = sameKeys(value, ["stage", "step", "counts"]);
  const failed = sameKeys(value, ["stage", "step", "counts", "failed"]);
  if (!(plain || failed) || (failed && value.failed !== true)) bad("progress");
  if (!SLUGS.includes(value.stage) || !text(value.step, 120) || !isDict(value.counts) || Object.keys(value.counts).length > 12) bad("progress");
  if (!Object.entries(value.counts).every(([name, count]) => KEY.test(name) && number(count))) bad("progress: counts");
  return value;
}

// documents.item
const START_ITEMS = ["checkup.full.start.", "safetynet.start.", "plan.start."]; // an item that starts paid work
const APPROVE_ITEMS = ["plan.approve."]; // an item that approves a plan
const OWN_ITEMS = ["plan.quote.", "plan.reviewer.", "plan.stop.", "plan.continue."]; // items the control plane makes itself
const onlyChoice = (choices, word) => Array.isArray(choices) && choices.length === 1 && choices[0] === word;
const startsWithOne = (value, prefixes) => isStr(value) && prefixes.some((prefix) => value.startsWith(prefix));

export function item(value) {
  if (!sameKeys(value, ["id", "stage", "question", "choices"])) bad("item");
  if (startsWithOne(value.id, START_ITEMS) && !onlyChoice(value.choices, "Start")) bad("item: a question that starts paid work has exactly the one answer Start");
  if (startsWithOne(value.id, APPROVE_ITEMS) && !onlyChoice(value.choices, "Approve")) bad("item: a question that approves a plan has exactly the one answer Approve");
  if (startsWithOne(value.id, OWN_ITEMS)) bad("item: Seam makes this kind of item itself, from the owner's own form");
  if (!matches(KEY, value.id) || !SLUGS.includes(value.stage) || !text(value.question, 400)) bad("item");
  const choices = value.choices;
  if (!Array.isArray(choices) || choices.length < 1 || choices.length > 3 || !choices.every((choice) => text(choice, 80)) || new Set(choices).size !== choices.length) bad("item: choices");
  return value;
}

// documents.done
// documents.setup_version: the setup file's version that a pull says, version 3 on.
export const MOST_SETUP = 99;
export function setupVersion(value) {
  if (!isInt(value) || value < 1 || value > MOST_SETUP) bad("setup");
  return Number(value);
}

export function done(value) {
  if (!Array.isArray(value) || value.length > 100 || !value.every((key) => matches(KEY, key))) bad("done");
  return value;
}
