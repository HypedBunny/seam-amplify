// What the pages show of a display document: control/systems/result.py and stages.py. Plain
// values only; the pages escape them.

import { strptime } from "./py.js";

export const STAGES = [
  ["check-up", "Check-up", "What you have and what is wrong with it. It starts with a free quick check, with no AI.", "For the full check-up: your own AI account, and your approval of its price."],
  ["safety-net", "Safety net", "Today's behaviour, recorded, that every change is checked against.", "You mark the key journeys: the things people do in your system that must keep working. You confirm your business rules."],
  ["plan", "Plan", "The ordered steps, the path per part (upgrade or rebuild), and the budget.", "You approve the plan and its budget, and you name a reviewer."],
  ["changes", "Changes", "One step at a time: each a small change, reviewed and reversible.", "Your reviewer approves each change. You can stop after any step."],
  ["go-live", "Go live", "Your own pipeline releases the changed system: first to a test copy, then live.", "You approve the live release. You can go back to the previous version."],
  ["upkeep", "Upkeep", "A weekly re-check, routine updates, and a watch on the live system.", "You approve updates. Seam tells you when something needs you."],
].map(([slug, name, does, asks]) => ({ slug, name, does, asks }));
export const SLUGS = STAGES.map((stage) => stage.slug);
export const BY_SLUG = new Map(STAGES.map((stage) => [stage.slug, stage]));

const SERIOUS = 3;
const ATTENTION = 2;
const LIGHTS = { [SERIOUS]: ["bad", "Serious"], [ATTENTION]: ["warn", "Needs attention"] };
const QUIET = ["idle", "Nothing found by the quick check"];

function truthy(value) {
  return value !== null && value !== undefined && value !== "" && value !== 0 && value !== false && !(typeof value === "bigint" && value === 0n);
}

// The technical detail of one finding: version, support date, file and line, advisories, tool.
function detail(finding) {
  const evidence = finding.evidence;
  const parts = [];
  if (truthy(evidence.name)) parts.push([evidence.name, evidence.version].filter(truthy).join(" "));
  if (truthy(evidence.date)) parts.push(`end of support ${evidence.date}`);
  if (truthy(evidence.file)) {
    const where = `${evidence.repo}/${evidence.file}`;
    parts.push(truthy(evidence.line) ? `${where} line ${evidence.line}` : where);
  }
  if (evidence.advisories.length) parts.push(evidence.advisories.slice(0, 12).join(", ") + (evidence.advisories.length > 12 ? " and more" : ""));
  if (truthy(evidence.severity)) parts.push(`rated ${evidence.severity}`);
  parts.push(`shown by ${evidence.tool}`);
  return parts.join(" · ");
}

const big = (value) => Number(value); // a harm is 0 to 3 in a document that passed

// result.read: the quick check's document for the Check-up page and the home.
export function read(body) {
  const findings = body.findings.map((finding) => ({ ...finding, detail: detail(finding), guess: finding.mark === "Guess" }));
  const risks = findings.filter((finding) => big(finding.harm) > 0);
  const facts = findings.filter((finding) => big(finding.harm) === 0);
  const worstOf = new Map(); // the worst harm of each part, in one pass
  for (const finding of findings) worstOf.set(finding.part, Math.max(worstOf.get(finding.part) ?? 0, big(finding.harm)));
  const parts = [];
  for (const finding of findings) {
    if (finding.kind !== "part") continue;
    const worst = worstOf.get(finding.part);
    const [css, word] = LIGHTS[worst] ?? QUIET;
    parts.push({ name: finding.part, text: finding.text, css, word, serious: worst === SERIOUS, attention: worst === ATTENTION });
  }
  return {
    made: strptime(body.made),
    madeText: body.made,
    serious: findings.filter((finding) => big(finding.harm) === SERIOUS).length,
    top: risks.slice(0, 3),
    rest: risks.slice(3),
    facts,
    parts,
    counts: body.counts,
    tools: body.tools,
    total: findings.length,
  };
}

// result.dollars: money for a person, "$0.14"; whole dollars without cents; never rounded down to nothing.
export function dollars(millionths) {
  const value = Number(millionths);
  if (value > 0 && value < 5000) return "under $0.01";
  if (value % 1_000_000 === 0) return `$${Math.floor(value / 1_000_000)}`;
  return `$${formatFixed2(value)}`;
}

// f"{value / 1_000_000:.2f}": both round the float's exact binary value, but where it lies exactly
// half way (an odd number of eighths: .125, .375, ...) Python goes to the even cent and toFixed up.
export function formatFixed2(millionths) {
  const value = millionths / 1_000_000;
  const eighths = value * 8;
  if (Number.isInteger(eighths) && eighths % 2 === 1) {
    const lower = Math.floor(value * 100);
    const cents = lower % 2 === 0 ? lower : lower + 1;
    return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
  }
  return value.toFixed(2);
}

export function readQuote(body, items) {
  const item = items.get(body.item);
  return {
    made: strptime(body.made),
    madeText: body.made,
    low: dollars(body.low),
    high: dollars(body.high),
    limit: dollars(body.limit),
    free: Number(body.limit) === 0,
    enough: body.enough,
    budgetLeft: dollars(body.budget_left),
    minutes: body.minutes,
    counts: body.counts,
    pricesAsOf: body.prices_as_of,
    pricesVerified: body.prices_verified,
    item: item !== undefined && !item.answer ? item : null,
    started: item !== undefined && Boolean(item.answer),
  };
}

const WORDS = { [SERIOUS]: ["bad", "Serious"], [ATTENTION]: ["warn", "Needs attention"], 1: ["idle", "Worth knowing"] };
export const LEFT_OUT = {
  hidden: "hidden files",
  vendored: "other people's code",
  lockfile: "lists of add-ons that a tool read",
  data: "data files",
  uploads: "uploads and stored files",
  "key-file": "key files",
  generated: "generated files",
  "not-text": "files that are not text",
  "too-large": "very large files",
  link: "links",
  "odd-name": "files with a name that cannot be shown",
  excluded: "files your settings leave out",
};

// Python's sorted() of text keys: by code point.
function byCodePoint(a, b) {
  const x = Array.from(a);
  const y = Array.from(b);
  for (let at = 0; at < Math.min(x.length, y.length); at++) {
    const difference = x[at].codePointAt(0) - y[at].codePointAt(0);
    if (difference !== 0) return difference;
  }
  return x.length - y.length;
}

export function readReport(body, items) {
  const risks = body.risks.map((risk) => {
    const [css, word] = WORDS[big(risk.harm)];
    return { ...risk, css, word, serious: big(risk.harm) === SERIOUS, attention: big(risk.harm) === ATTENTION, guess: risk.mark === "Guess", read: risk.mark === "Read", count: risk.evidence.length };
  });
  const questions = body.questions.map((one) => ({ text: one.text, item: items.get(one.id) ?? null }));
  const confirm = items.get(body.confirm) ?? null;
  const openQuestions = questions.filter((one) => one.item !== null && !one.item.answer).length;
  const counts = body.counts;
  return {
    made: strptime(body.made),
    madeText: body.made,
    summary: body.summary,
    parts: body.parts,
    risks,
    serious: risks.filter((risk) => risk.serious).length,
    guesses: risks.filter((risk) => risk.guess).length,
    unknowns: body.unknowns,
    questions,
    openQuestions,
    confirm,
    confirmed: confirm !== null && Boolean(confirm.answer),
    needs: openQuestions > 0 || (confirm !== null && !confirm.answer),
    spent: dollars(body.cost.spent),
    limit: dollars(body.cost.limit),
    counts,
    leftOut: Object.keys(body.left_out)
      .sort(byCodePoint)
      .map((reason) => [Object.hasOwn(LEFT_OUT, reason) ? LEFT_OUT[reason] : reason, body.left_out[reason]]),
    models: body.models,
    tools: body.tools,
    stored: Number(counts.modules_stored) > 0 && Number(counts.calls) === 0,
  };
}
