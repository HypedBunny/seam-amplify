// Recommended, grouped fixes (SEAM-FIXES-2). Seam recommends fixes and groups the compatible ones; it never
// opens one by itself. An owner or an admin approves one recommendation with one press, and Seam opens ONE
// pull request that moves every package of it.
//
// The recommendation is computed from the page's own package entries (views.groupFindings), never stored: the
// press carries only its id, a hash of its members, and the server computes the list again and finds the id. A
// forged or stale id finds nothing, so a group with a new major version cannot be pressed even by a hand-made
// form. `claimRecommendation` holds the same rule once more, at the claim.
//
//   - the packages of one lock file whose target is not a new major version form one group;
//   - a package with a new major version stands alone;
//   - a package that needs a person (no fix, or a line that ended) is not recommended: its entry says why;
//   - exact pins of one requirements.txt whose target is not a new major version form one group
//     (the Worker edits the lines itself);
//   - a package that has a fix running or open (a single fix or a group) is not recommended again.

import { claimPin, FILE, lockable, packageEntry, packageKey, pinnable, REFUSED, targetOf } from "./jobs.js";
import { mergeState } from "./merge.js";
import { sha256Text } from "./sha256.js";

export const LOCK_FILE = { npm: "package-lock.json", Packagist: "composer.lock" };
export const CHANGED = "The recommended fixes changed since you looked. Look at them again.";
export const NOT_TOGETHER = "Seam does not move these packages together, so it started nothing.";

// A package that has a job that holds it: running or done, or refused until a person changes the repository.
const held = (job, scan) => job !== undefined && (job.state === "running" || job.state === "done" || (job.state === "failed" && job.step === REFUSED && !(scan?.finished > job.finished)));

const idOf = (packages) => sha256Text(packages.map(targetOf).sort().join("|")).slice(0, 16);

// The page's package entries and its latest job of each package: the recommendations, most urgent first.
// `lockOn`: this Seam has a jobs repository (lock files can be fixed at all).
export function recommend(groups, jobs, scan, lockOn) {
  const found = new Map(); // "kind:file" -> the packages that are not a new major version
  const alone = [];
  for (const entry of groups) {
    const group = entry.single ? entry.package : entry;
    if (!group || group.single || group.acts === false || !group.target || group.person || held(jobs.get(packageKey(group)), scan)) continue;
    const kind = lockable(group) ? "lock" : pinnable(group) ? "pin" : "";
    if (kind === "" || (kind === "lock" && !lockOn)) continue;
    const file = kind === "lock" ? LOCK_FILE[group.ecosystem] : FILE;
    if (group.major) {
      alone.push({ kind, file, packages: [group], major: true });
      continue;
    }
    const key = `${kind}:${file}`;
    if (!found.has(key)) found.set(key, { kind, file, packages: [], major: false });
    found.get(key).packages.push(group);
  }
  return [...found.values(), ...alone].map((one) => ({ ...one, id: idOf(one.packages) }));
}

// The claim, in the person's synchronous stretch (the rule has passed): one job for the recommendation, or the words why not.
// A group of more than one package is refused when any package is a new major version, needs a person, or lies in another file.
export function claimRecommendation(storage, systemId, recommendation, personId, now) {
  const { packages, kind, file } = recommendation;
  if (packages.length === 1) return claimPin(storage, systemId, packages[0], personId, now, kind);
  const first = packages[0];
  const together = packages.every((one) => one.ecosystem === first.ecosystem && !one.major && !one.person && one.target && one.acts !== false && (kind === "lock" ? lockable(one) : pinnable(one)));
  if (!together || (kind === "lock" ? LOCK_FILE[first.ecosystem] : FILE) !== file) return { said: NOT_TOGETHER };
  return claimPin(storage, systemId, first, personId, now, kind, { target: `group:${file}:${idOf(packages)}`, packages: packages.map(packageEntry) });
}

// The cards of a system's home (the lighter screens): what needs a person comes first, as one card for a fix that is ready to
// approve, one for a fix to prepare, one for a problem that Seam cannot fix alone; a fix that runs or is merged is a card that
// asks for nothing; the lower problems are only watched. Computed from the page's own entries, never stored.
const packageOf = (entry) => (entry.single ? entry.package : entry);
export const headId = (entry) => (entry.single ? entry.single.id : entry.items[0].id);
export const severityOf = (entry) => (entry.single ? entry.single.severity : entry.severity);
export const rankOf = (entry) => (entry.single ? entry.single.rank : entry.rank);
export const ACTIVE = ["waiting", "running", "publishing"];
// Where a change of a card is: "running", "ready" (its pull request waits for a yes), "unknown" (no commit was recorded), "merged" or "failed".
export const changeState = (job) => (ACTIVE.includes(job.state) ? "running" : job.state === "done" ? mergeState(job) : "failed");
const waiting = (state) => state === "ready" || state === "unknown";
// A card needs a person, except one whose change runs or is merged: that card only tells how it goes.
const needsYou = (card) => card.kind === "fix" || (card.kind === "person" && (card.change === undefined || !["running", "merged"].includes(changeState(card.change)))) || (card.kind === "job" && card.job.state === "done" && mergeState(card.job) !== "merged");

// The kind of a card, for the security view: the kind of its worst entry, in the founder's words (the page of a CDN library is an HTML file).
export function kindOf(one) {
  const worst = one.entries.reduce((a, b) => (rankOf(b) > rankOf(a) ? b : a));
  const item = worst.single ?? worst.items[0];
  if (item.kind === "support") return "End of support";
  if (item.kind === "secret") return "Alert";
  return /\.html?$/.test(item.place) ? "CDN library" : "Package problem";
}

export function cardsOf(c) {
  const groups = c.groups ?? [];
  const cards = [];
  const byJob = new Map();
  const placed = new Set();
  for (const entry of groups) {
    const group = packageOf(entry);
    const job = group && group.acts !== false ? c.jobs?.get(c.packageKey(group)) : undefined; // the jobs are of the first repository
    if (job === undefined || (job.state !== "running" && job.state !== "done")) continue;
    if (!byJob.has(job.id)) {
      byJob.set(job.id, { kind: "job", job, entries: [] });
      cards.push(byJob.get(job.id));
    }
    byJob.get(job.id).entries.push(entry);
    placed.add(headId(entry));
  }
  for (const rec of recommend(groups, c.jobs ?? new Map(), c.scan, c.lockOn)) {
    cards.push({ kind: "fix", rec, entries: groups.filter((entry) => rec.packages.includes(packageOf(entry))) });
    for (const one of rec.packages) placed.add(one.items[0].id);
  }
  const watch = [];
  for (const entry of groups) {
    if (placed.has(headId(entry))) continue;
    if (packageOf(entry)?.person || ["critical", "high"].includes(severityOf(entry))) cards.push({ kind: "person", entries: [entry], change: (entry.single ? [entry.single] : entry.items).map((one) => c.changes?.get(one.id)).find(Boolean) }); // the change that was started from this card, when there is one
    else watch.push(entry);
  }
  const top = (card) => Math.max(...card.entries.map(rankOf), 0);
  const ready = (card) => (card.kind === "job" ? needsYou(card) : card.change !== undefined && waiting(changeState(card.change))); // a fix or a change that waits for a yes comes first
  cards.sort((a, b) => Number(needsYou(b)) - Number(needsYou(a)) || Number(ready(b)) - Number(ready(a)) || top(b) - top(a));
  return { cards, watch };
}

// "Not now": the person pressed it at `later` (a time kept in the job's detail); the item waits until Seam's next daily look ends.
export const snoozed = (job, scan) => {
  const at = JSON.parse(job.detail || "{}").later;
  return at > 0 && !(scan?.finished > at);
};
export const mergedAt = (job) => JSON.parse(job.detail || "{}").merged?.at ?? 0;
// Where the pull request of an item is: "ask" (ready, for a yes), "later" (ready, after "Not now"), "running", "merged" or "failed".
const stageOf = (job, scan) => {
  const state = changeState(job);
  return waiting(state) ? (snoozed(job, scan) ? "later" : "ask") : state;
};

// What the home of a system shows, in four groups. An item is { card, job }: `card` is the card of a problem (null for a change that the
// owner asked for in the box), `job` is its pull request when it has one. Computed from the page's own entries and the jobs, never stored.
//   asks      a pull request that is ready, for a yes (not one that waits after "Not now")
//   working   a fix or a change that Seam makes now
//   suggests  what Seam found and can do, worst first; an item after "Not now" (`waits`); an item that did not work (`failed`)
//   watch     the low problems, folded
export function homeOf(c) {
  const { cards, watch } = cardsOf(c);
  const out = { asks: [], working: [], suggests: [], watch, open: 0 };
  const scan = c.scan;
  const placed = new Set();
  for (const card of cards) {
    const job = card.kind === "job" ? card.job : card.change;
    if (job !== undefined) placed.add(job.id);
    const at = job === undefined ? "" : stageOf(job, scan);
    if (at === "merged" && !(card.kind === "person" && scan?.finished > mergedAt(job))) continue; // it shows under Done (a change that left its problem open shows again after the next look)
    if (at === "ask") out.asks.push({ card, job });
    else if (at === "running") out.working.push({ card, job });
    else if (at === "later") out.suggests.push({ card, job, waits: true });
    else if (at === "failed") out.suggests.push({ card, job, failed: true });
    else {
      const tried = card.kind === "fix" ? card.rec.packages.map((one) => c.jobs?.get(c.packageKey(one))).find((one) => one?.state === "failed" && one.said) : undefined;
      out.suggests.push(tried === undefined ? { card, job: undefined } : { card, job: tried, failed: true });
    }
  }
  // the changes that the owner asked for in the box (and any change whose problem is gone): each once, before the cards
  const mine = { asks: [], working: [], suggests: [] };
  for (const job of c.change?.jobs ?? []) {
    if (placed.has(job.id)) continue;
    const at = stageOf(job, scan);
    if (at === "ask") mine.asks.push({ card: null, job });
    else if (at === "running") mine.working.push({ card: null, job });
    else if (at === "later") mine.suggests.push({ card: null, job, waits: true });
    else if (at === "failed" && job === c.change.jobs[0] && !(scan?.finished > job.finished)) mine.suggests.push({ card: null, job, failed: true });
  }
  for (const group of ["asks", "working", "suggests"]) out[group].unshift(...mine[group]);
  out.open = out.suggests.filter((one) => !one.waits && !one.failed && one.card && Math.max(...one.card.entries.map(rankOf), 0) >= 3).length; // the suggestions that matter now (High or Critical): the verdict says Seam can fix them
  return out;
}

// The merged pull requests of a system, newest first, for Done: { job, at }. Fixes and changes alike.
export const mergedOf = (rows) =>
  rows
    .map((job) => ({ job, at: mergedAt(job) }))
    .filter((one) => one.at > 0)
    .sort((a, b) => b.at - a.at);
