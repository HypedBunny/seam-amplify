// The words of the founder's screens, in one place: how urgent a thing is, what it is called, the question that Seam asks about it and the
// one plain line of what it means for the business. The cards of the home use these and nothing else, so that a version number, an
// advisory id or a package name never reaches the face of a card: those live in the detail "For your developer" (pages-fixes.js).
// What came from outside (a finding's title) is text for html.js, as everywhere.

import { kindOf, rankOf } from "./fixes.js";
import { packageEntry, packagesOf } from "./jobs.js";
import { pluralize } from "./py.js";
import { findingOf, groupOf } from "./recommend.js";

// Critical is "Urgent", High is "Soon", Moderate and Low are "No rush": one quiet label for a card.
export const URGENCY = Object.freeze({ critical: "Urgent", high: "Soon", moderate: "No rush", low: "No rush" });
export const urgencyOf = (severity) => URGENCY[severity] ?? URGENCY.moderate;
const SEVERITY_OF_RANK = { 4: "critical", 3: "high", 2: "moderate", 1: "low" };
export const cardUrgency = (card) => urgencyOf(SEVERITY_OF_RANK[Math.max(...card.entries.map(rankOf), 0)]);

const plural = (n) => pluralize(n);
export const gaps = (n, urgent) => `${n} ${urgent ? "urgent " : ""}security gap${plural(n)}`;

// The packages that a fix moves ({ name, from, to, problems, critical }), and whether it is a new major version.
export function partsOf(card) {
  if (card.kind === "job") {
    const d = JSON.parse(card.job.detail || "{}");
    return { parts: packagesOf(d), major: d.major === true };
  }
  if (card.kind === "fix") return { parts: card.rec.packages.map(packageEntry), major: card.rec.major };
  return { parts: [], major: false };
}

// What a card is about: gaps (a package problem), support (end of support), library (a CDN library) or alert (the host's own alert).
export const aboutOf = (card) => (card.kind !== "person" ? "gaps" : { "Package problem": "gaps", "End of support": "support", "CDN library": "library", Alert: "alert" }[kindOf(card)]);

// The name of a product that left support, as its finding says it: "Django 2.2 no longer gets security fixes" is "Django". The version is the detail's.
const PRODUCT = /^(.+) \S+ (?:no longer gets|stops getting) security fixes/;
const productOf = (card) => PRODUCT.exec(findingOf(card).title)?.[1] ?? groupOf(card)?.name ?? "Your software";

// How many known problems a card holds, and how many parts they are in.
function counts(card) {
  const { parts } = partsOf(card);
  if (parts.length) return { problems: parts.reduce((sum, one) => sum + (one.problems ?? 0), 0), blocks: parts.length, urgent: parts.some((one) => one.critical > 0) };
  return { problems: card.entries.reduce((sum, entry) => sum + (entry.single ? (entry.package?.items.length ?? 1) : entry.items.length), 0), blocks: card.entries.length, urgent: card.entries.some((entry) => rankOf(entry) >= 4) };
}

// The face of a card: its title.
export function titleOf(card) {
  const about = aboutOf(card);
  if (about === "support") return /no longer gets/.test(findingOf(card).title) ? `${productOf(card)} is out of support` : `${productOf(card)} will soon be out of support`;
  if (about === "library") return "An outdated library on one of your pages";
  if (about === "alert") return findingOf(card).title;
  const { problems, urgent } = counts(card);
  return gaps(problems, urgent);
}
// The building blocks that a card is about, by name ("lodash, minimist"): the quiet label that tells two cards of one title apart. The version stays in the detail.
export function blockOf(card) {
  const names = card.kind === "person" ? card.entries.map((entry) => (entry.single ? entry.package : entry)?.name) : partsOf(card).parts.map((one) => one.name);
  return [...new Set(names.filter(Boolean))].join(", ");
}

// "in 2 building blocks your system uses": for gaps only.
export const whereOf = (card) => (aboutOf(card) === "gaps" ? `In ${counts(card).blocks} building block${plural(counts(card).blocks)} your system uses.` : "");

// The one plain line of a suggestion that Seam can do.
export function suggestLine(card) {
  const about = aboutOf(card);
  if (about === "support") return "It no longer gets security fixes, so new weaknesses stay open. Seam can move your system to a version that still gets them.";
  if (about === "library") return "One of your pages loads a library with a known weakness. Seam can switch the page to a safe version.";
  if (about === "alert") return findingOf(card).why;
  if (card.kind === "person") return `${whereOf(card)} Seam cannot swap it for a safe version on its own. It can make the change, and a person should read it first.`;
  return `${whereOf(card)} Seam can move ${counts(card).blocks === 1 ? "it" : "them"} to safe versions.${partsOf(card).major ? " This is a big move, so a person must test it." : ""}`;
}

// The question of an item whose pull request is ready. `card` is null for a change that the owner asked for in the box.
export function questionOf(card, job) {
  if (card === null || job.kind === "change") {
    const about = card === null ? "" : aboutOf(card);
    if (about === "support") return `Seam moved your system off the old ${productOf(card)}. Can it put this live?`;
    if (about === "library") return "Seam switched the page to a safe version of its library. Can it put this live?";
    if (about === "alert") return "Seam made the change for the secret that was left in the code. Can it put this live?";
    // a change that Seam recommended is not one that the person asked for in their own words (seen live: both read the same)
    if (card !== null) { const { problems, urgent } = counts(card); return `Seam fixed ${gaps(problems, urgent)}. Can it put the fix live?`; }
    return JSON.parse(job.detail || "{}").finding > 0 ? "A fix that Seam recommended is ready. Can Seam put it live?" : "The change you asked for is ready. Can Seam put it live?";
  }
  const { problems, urgent } = counts(card);
  return `Seam fixed ${gaps(problems, urgent)}. Can it put the fix live?`;
}
// What a ready item means for the business, in one line.
export const readyLine = (card, job) =>
  job.kind === "change" || card === null ? "Seam made the change and checked that it is safe. A person can read it first, under the detail." : `Your pages, prices and text do not change.${partsOf(card).major ? " This is a big move, so a person must test it first." : ""}`;

// A merged item, in the list of Done: what Seam did, in few words.
export function doneTitle(job) {
  const d = JSON.parse(job.detail || "{}");
  if (job.kind !== "change") {
    const problems = packagesOf(d).reduce((sum, one) => sum + (one.problems ?? 0), 0);
    return `Fixed ${problems} security gap${plural(problems)}`;
  }
  const asked = typeof d.request === "string" ? d.request : "";
  if (asked) return `Change: ${asked.length > 60 ? `${asked.slice(0, 59)}…` : asked}`;
  return d.finding > 0 ? "A change that Seam recommended" : "A change you asked for";
}

// "Step 1 of 2: making the change" and "Step 2 of 2: checking that it is safe", from the step of the job.
export const subStep = (job) => (["publishing", "ending"].includes(job.step) || job.state === "publishing" ? "Step 2 of 2: checking that it is safe" : "Step 1 of 2: making the change");
