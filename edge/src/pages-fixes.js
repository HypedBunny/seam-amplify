// The markup of the lighter screens for fixes (release 1): the cards of a system's home, one for each thing that needs a person, and
// the screen where an owner or an admin presses "Approve and merge". The outcome comes first, in few words; the detail sits behind
// "Details". It uses the parts of the page (sx-status, sx-btn) and the classes `ls-*` of seam.css. Every text of a package came from
// outside and is shown as text through html.js.

import { ACTIVE, cardsOf, changeState, headId, kindOf, needsYou, rankOf, severityOf } from "./fixes.js";
import { findingOf, sentenceOf } from "./recommend.js";
import { MERGE_WORDS } from "./facts.js";
import { FILE, packageEntry, packagesOf } from "./jobs.js";
import { mergeable, mergeState } from "./merge.js";
import { html } from "./html.js";
import { base, csrf, icon, more, plural } from "./pages.js";
import { dateFormat } from "./py.js";

const mayAct = (f) => (f.role === "owner" || f.role === "admin") && f.system.accessLost === null;
const day = (ms) => dateFormat(new Date(ms), "j M");
const dayTime = (ms) => dateFormat(new Date(ms), "j M, H:i");

// A job's pull request on the host, as a link inside a sentence ("pull request #5 on the host"): its number alone when no address is kept (the demo keeps none).
export const prLink = (job, host) => (job.pr_url ? html`<a href="${job.pr_url}" rel="noopener noreferrer">pull request #${job.pr_number} on ${host}</a>` : html`pull request #${job.pr_number} on ${host}`);
// The life cycle of a change that was started from a card, in one line: what happens now, with the link once there is a pull request.
function changeLine(f, job) {
  const state = changeState(job);
  if (state === "running") return html`Seam is making this change. It started ${dayTime(job.asked)}.`;
  if (state === "merged") return html`Merged on ${day(JSON.parse(job.detail || "{}").merged.at)}: ${prLink(job, f.host)}.`;
  if (state === "failed") return html`Not done: ${(job.said || "Seam made no pull request.").split(" It said: ")[0]}`;
  return html`Ready: ${prLink(job, f.host)}.`;
}

const SEVERITY = {
  critical: html`<span class="sx-status sx-bad">${icon("bad")}Critical</span>`,
  high: html`<span class="sx-status sx-bad">${icon("bad")}High</span>`,
  moderate: html`<span class="sx-status sx-warn">${icon("warn")}Moderate</span>`,
  low: html`<span class="sx-status sx-info">${icon("idle")}Low</span>`,
};
const sev = (one) => SEVERITY[one] ?? SEVERITY.moderate;

const ver = (v) => html`<span class="sx-ver">${v}</span>`;
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
const advisory = (one) => one.key.split(":").pop();
const isNew = (entry) => (entry.single ? entry.single.isNew : entry.isNew);

const KIND_NOUN = { "Package problem": ["package problem", "package problems"], "End of support": ["end of support", "end of support"], "CDN library": ["CDN library", "CDN libraries"], Alert: ["alert", "alerts"] };
// "2 package problems, 1 end of support." The kinds of the cards that need a person, in a fixed order; "" when there is none.
export function kindLine(cards) {
  const parts = Object.entries(KIND_NOUN).map(([kind, [one, many]]) => [cards.filter((card) => kindOf(card) === kind).length, one, many]).filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  return parts.length ? `${parts.join(", ")}.` : "";
}
const kindChip = (one) => html`<span class="ls-kind">${kindOf(one)}</span>`;

// What a card says it does, from the packages it moves: [{ name, from, to, problems }].
function titleOf(parts, major) {
  const problems = parts.reduce((sum, one) => sum + (one.problems ?? 0), 0);
  if (parts.length === 1) return major ? `Move ${parts[0].name} to a new major version` : `Update ${parts[0].name} to close ${problems} problem${plural(problems)}`;
  return `Update ${parts.length} parts to close ${problems} problems`;
}
const lineOf = (parts) => (parts.length === 1 ? html`${parts[0].name} ${ver(parts[0].from)} to ${ver(parts[0].to)}.` : html`${list(parts.map((one) => one.name))}, grouped in one fix.`);

// The parts of a card, whatever its kind: the table, the problems one by one, and the ways round.
function partsOf(card) {
  if (card.kind === "job") return { parts: packagesOf(JSON.parse(card.job.detail || "{}")), major: JSON.parse(card.job.detail || "{}").major === true };
  if (card.kind === "fix") return { parts: card.rec.packages.map(packageEntry), major: card.rec.major };
  return { parts: [], major: false };
}
const fileOf = (card) => {
  if (card.kind === "job") {
    const d = JSON.parse(card.job.detail || "{}");
    return d.file ?? FILE;
  }
  return card.kind === "fix" ? card.rec.file : "";
};

// The note of a press, inside the card that was pressed (its anchor is the entry of a finding).
const noteAt = (c, ...ids) => (c.said && ids.includes(c.saidAt) ? html`<p class="sx-note ls-note" role="status">${c.said}</p>` : "");

// Its issue: the link once filed (an address Seam makes itself); a quiet button before, for an owner.
function issueCell(f, one) {
  if (one.acts === false) return "";
  if (one.issue_number > 0) return html`<a href="${one.issue_url}" rel="noopener noreferrer">Issue #${one.issue_number} on ${f.host}</a>`;
  if (one.issue_number === 0) return html`<span class="sx-muted">Being filed as an issue…</span>`;
  if (f.role !== "owner") return "";
  return html`<form method="post" action="/systems/${f.system.id}/findings/${one.id}/issue">${csrf(f)}<button class="sx-btn sx-btn-small sx-btn-quiet" type="submit" aria-label="Open an issue instead: ${one.title}">Open an issue instead</button></form>`;
}

// SEAM-AMPLIFY-1: "Explain this finding" (explain.js). The kept explanation, marked as the model's; the owner's button while there is none.
function explainWords(c, id) {
  const row = c.explain?.kept?.get(id);
  if (!row) return "";
  return html`<div class="sx-explain"><p class="sx-explain-by">Explained by ${c.explain.name}. It can be wrong, so check it before you act.</p>${row.words
    .split(/\n\s*\n/)
    .map((one) => one.trim())
    .filter(Boolean)
    .map((one) => html`<p>${one}</p>`)}</div>`;
}
function explainCell(f, c, one) {
  if (!c.explain?.on || f.role !== "owner" || c.explain.kept.has(one.id)) return "";
  const { used, limits } = c.explain;
  return html`<form class="sx-explain-ask" method="post" action="/systems/${f.system.id}/findings/${one.id}/explain">${csrf(f)}<button class="sx-btn sx-btn-small sx-btn-quiet" type="submit" aria-label="Explain this finding: ${one.title}">Explain this</button><span class="sx-small sx-muted">${used.count} of ${limits.personCount} this month</span></form>`;
}

// Why Seam cannot fix a problem by itself, in its own words (or those of the last fix that did not work).
function whyOf(c, card) {
  const entry = card.entries[0];
  const group = entry.single ? entry.package : entry;
  const failed = group && group.acts !== false && c.jobs?.get(c.packageKey(group)); // the jobs are of the first repository
  return failed?.state === "failed" && failed.said ? failed.said : group?.person || (group ? html`Seam cannot prepare this fix${group.fixVersion ? html`. Move ${group.name} to ${ver(group.fixVersion)} or later` : ""}.` : entry.single.what);
}

// One problem of a card: its words, from outside, as text.
const problemItem = (c, one, name) =>
  html`<li id="entry-${one.id}">${sev(one.severity)}<b>${name ?? one.title}</b><span class="note">${one.why} <span class="sx-small">${one.key.startsWith("vuln:") ? html`Advisory ${advisory(one)}. ` : ""}From ${one.source}.</span></span>${explainWords(c, one.id)}</li>`;

function details(f, c, card) {
  const { parts } = partsOf(card);
  const entries = card.entries;
  const items = entries.flatMap((entry) => {
    const group = entry.single ? entry.package : entry;
    return group ? group.items.map((one) => [one, `${group.name} ${group.version}`]) : [[entry.single, undefined]];
  });
  const first = items[0]?.[0];
  const unfixed = card.kind === "person" ? entries.map((entry) => (entry.single ? entry.package : entry)).filter(Boolean) : [];
  return more(
    "Details",
    html`${card.kind === "person" && findingOf(card).acts !== false && !card.change ? html`<p class="note">${whyOf(c, card)}</p>` : ""}${card.change?.state === "failed" && card.change.said.includes(" It said: ") ? html`<p class="note">The AI agent said: ${card.change.said.split(" It said: ").slice(1).join(" It said: ")}</p>` : ""}${parts.length ? html`<table class="ls-parts"><thead><tr><th scope="col">Part</th><th scope="col">Now</th><th scope="col">After</th><th scope="col">File</th></tr></thead><tbody>${parts.map((one) => html`<tr><td>${one.name}</td><td class="sx-ver">${one.from}</td><td class="sx-ver">${one.to}</td><td><code>${fileOf(card)}</code></td></tr>`)}</tbody></table>` : card.kind === "person" ? html`<dl class="ls-facts">${unfixed.map((one) => html`<dt>Part</dt><dd>${one.name} ${ver(one.version)}</dd><dt>Move to</dt><dd>${one.fixVersion ? ver(one.fixVersion) : "No fixed version yet"}</dd><dt>Found in</dt><dd>${one.place}</dd>`)}${entries.map((entry) => entry.single && !entry.package && html`<dt>Found in</dt><dd>${entry.single.place}</dd><dt>Advisory</dt><dd>${entry.single.source}</dd>`)}</dl>` : ""}
${items.length ? html`<div><h3>The ${items.length} problem${plural(items.length)}</h3><ul class="ls-items">${items.map(([one, name]) => problemItem(c, one, name))}</ul></div>` : ""}
${entries.map((entry) => entry.support && html`<p class="note">Its line ${entry.line} no longer gets security fixes.</p>`)}
${card.kind === "job" ? html`<dl class="ls-facts"><dt>Pull request</dt><dd>${card.job.pr_url ? html`<a href="${card.job.pr_url}" rel="noopener noreferrer">Pull request ${card.job.pr_number} on ${f.host}</a>` : html`Pull request ${card.job.pr_number} on ${f.host}`}</dd></dl>` : ""}
${first ? html`<div><h3>Other ways</h3><div class="ls-acts">${viaIssue(f, c, card) ? "" : issueCell(f, first)}${explainCell(f, c, first)}</div>${f.role === "owner" || f.role === "admin" || first.issue_number > 0 ? html`<p class="sx-small sx-muted">Everyone who can read the issues of ${f.system.repository} on ${f.host} can read an issue.</p>` : ""}</div>` : ""}`,
  );
}

// The action of a pull request of Seam that waits for a yes: approve (a link to the screen where it is decided), or the words why not.
function jobActions(f, job, press, running) {
  const state = changeState(job);
  if (state === "running") return html`<span class="sx-small sx-muted">${running}</span>`;
  if (state === "merged") {
    const d = JSON.parse(job.detail || "{}");
    return html`<span class="sx-small sx-muted">Merged ${d.merged.by ? html`by ${d.merged.by} ` : ""}on ${day(d.merged.at)}. Seam looks again soon.</span>`;
  }
  if (state === "unknown") return html`<span class="sx-small sx-muted">Seam did not record the commit of this pull request, so it cannot merge it. A person can merge it on ${f.host}.</span>`;
  return mayAct(f) ? html`<a class="${press}" href="/systems/${f.system.id}/jobs/${job.id}/approve">Approve and merge</a>` : html`<span class="sx-small sx-muted">An owner or an admin approves it.</span>`;
}

// A card of a person whose one visible action is an issue: this Seam makes no changes, so there is no change to prepare.
const viaIssue = (f, c, card) => card.kind === "person" && card.change === undefined && f.role === "owner" && !c.change?.on && !c.demo && f.system.accessLost === null;

// The one action of a card that Seam cannot fix by itself (SEAM-RECOMMEND-1), by where its change is. The founder never writes a request:
// the press opens "Ask for a change" with the text that Seam prepared. The way round is an issue, behind Details; it is the one visible
// action only when this Seam makes no changes.
function personActions(f, c, card) {
  const job = card.change;
  const state = job && changeState(job);
  if (state === "running" || state === "merged" || f.system.accessLost !== null) return "";
  if (state === "ready" || state === "unknown") return jobActions(f, job, "sx-btn sx-btn-primary", "");
  const item = findingOf(card);
  if (item.acts === false) return "";
  if (f.role !== "owner") return html`<span class="sx-small sx-muted">The owner of this system prepares it.</span>`;
  const ch = c.change;
  if (viaIssue(f, c, card)) return issueCell(f, item);
  if (ch.job && ACTIVE.includes(ch.job.state)) return html`<span class="sx-small sx-muted">Seam is making another change. You can prepare this one when it ends.</span>`;
  if (ch.used >= ch.limit) return html`<span class="sx-small sx-muted">${ch.usedWords}</span>`;
  const label = state === "failed" ? "Try again" : "Prepare this change";
  return html`<form method="post" action="/systems/${f.system.id}/findings/${headId(card.entries[0])}/prepare">${csrf(f)}<button class="sx-btn sx-btn-primary" type="submit" aria-label="${label}: ${item.title}">${label}</button></form>`;
}

// The one action of a card: approve (a link to the screen where it is decided), prepare, or a word.
function actions(f, c, card, lead) {
  const press = lead ? "sx-btn sx-btn-primary" : "sx-btn";
  if (card.kind === "job") return jobActions(f, card.job, press, "Seam is making this fix now. It usually takes one to five minutes.");
  if (card.kind === "fix") {
    if (!mayAct(f)) return html`<span class="sx-small sx-muted">An owner or an admin prepares it.</span>`;
    const label = "Prepare fix";
    return html`<form method="post" action="/systems/${f.system.id}/fixes">${csrf(f)}<input type="hidden" name="fix" value="${card.rec.id}"><button class="${press}" type="submit" aria-label="${label}: ${titleOf(card.rec.packages.map(packageEntry), card.rec.major)} (${card.rec.file})">${label}</button></form>`;
  }
  return personActions(f, c, card);
}

// The chip of a card of a person, by where its change is: [class, icon, words].
const STAGE = {
  "": ["sx-warn", "warn", "Change recommended"],
  running: ["sx-wait", "wait", "Making the change"],
  ready: ["sx-good", "good", "Change ready"],
  unknown: ["sx-good", "good", "Change ready"],
  merged: ["sx-good", "good", "Merged"],
  failed: ["sx-bad", "bad", "Not done"],
};

function card(f, c, one, at) {
  const lead = at === 0 && needsYou(one);
  const entry = one.entries[0];
  const group = entry.single ? entry.package : entry;
  const worst = one.entries.reduce((a, b) => (rankOf(b) > rankOf(a) ? b : a));
  const ids = one.entries.flatMap((e) => (e.single ? [e.single] : e.items).map((x) => `entry-${x.id}`));
  let title;
  let line;
  let chips;
  if (one.kind === "person") {
    title = group ? html`${group.name} ${ver(group.version)} has ${group.items.length} known problem${plural(group.items.length)}` : entry.single.title;
    const stage = one.change && changeState(one.change);
    const asks = findingOf(one).acts !== false; // Seam changes the first repository of a system only
    line = !asks ? whyOf(c, one) : one.change ? changeLine(f, one.change) : html`<b>Seam recommends:</b> ${sentenceOf(one)}`;
    const status = STAGE[stage ?? ""] ?? STAGE[""];
    chips = html`${kindChip(one)}${sev(severityOf(worst))}<span class="sx-status ${asks ? status[0] : "sx-warn"}">${icon(asks ? status[1] : "warn")}${asks ? status[2] : "Needs a person"}</span>${one.entries.some(isNew) && html`<span class="sx-tag">New</span>`}`;
  } else {
    const { parts, major } = partsOf(one);
    title = titleOf(parts, major);
    line = html`${lineOf(parts)}${major ? " A new major version can break the system, so a person must test it." : ""}`;
    const state =
      one.kind === "fix"
        ? html`<span class="sx-status sx-idle">${icon("wait")}Fix not prepared</span>`
        : one.job.state === "running"
          ? html`<span class="sx-status sx-wait">${icon("wait")}Making the fix</span>`
          : mergeState(one.job) === "merged"
            ? html`<span class="sx-status sx-good">${icon("good")}Merged</span>`
            : html`<span class="sx-status sx-good">${icon("good")}Fix ready</span>`;
    chips = html`${kindChip(one)}${sev(severityOf(worst))}${state}${one.entries.some(isNew) && html`<span class="sx-tag">New</span>`}`;
  }
  // the latest try of this fix that did not work: in words, beside a status that is not colour alone
  const tried = one.kind === "fix" ? one.rec.packages.map((p) => c.jobs?.get(c.packageKey(p))).find((job) => job?.state === "failed" && job.said) : undefined;
  return html`<section class="ls-card"${one.kind === "person" ? html` id="finding-${findingOf(one).id}"` : ""} aria-labelledby="card-${at}"><h2 id="card-${at}">${title}</h2><p class="ls-line">${line}</p>${one.kind === "job" && one.job.state === "done" && one.job.pr_number > 0 && html`<p class="ls-line">${mergeState(one.job) === "merged" ? "Merged" : "Ready"}: ${prLink(one.job, f.host)}.</p>`}${tried && html`<p class="ls-line"><span class="sx-status sx-bad">${icon("bad")}Not done</span> ${tried.said}</p>`}${group?.repoName && html`<p class="ls-line">In the repository ${group.repoName}.${group.acts === false ? " Seam opens issues and fixes in the first repository of a system only." : ""}</p>`}<p class="ls-chips">${chips}</p>${noteAt(c, ...ids)}<div class="ls-acts">${actions(f, c, one, lead)}</div>${details(f, c, one)}</section>
`;
}

// The cards, and the ids that a note of a press may be placed at.
export function fixCards(f, c) {
  const { cards, watch } = cardsOf(c);
  const placed = [...cards.flatMap((one) => one.entries.flatMap((e) => (e.single ? [e.single] : e.items).map((x) => `entry-${x.id}`))), "recommended", "problems"];
  return { cards, watch, placed, html: html`<div id="problems">${noteAt(c, "recommended", "problems")}${cards.map((one, at) => card(f, c, one, at))}</div>` };
}

// The screen of one pull request of Seam: what changes, in three lines, and the one decision. A fix, a group or a change.
export function approve(f, c) {
  const job = c.job;
  const d = JSON.parse(job.detail || "{}");
  const state = mergeState(job);
  const parts = job.kind === "change" ? [] : packagesOf(d);
  const major = d.major === true;
  const asked = job.kind === "change" ? (d.request ?? "") : "";
  // a change started from a card is named by Seam's recommendation for that card, not by its issue
  const fromCard = job.kind === "change" && d.finding ? (c.groups ?? []).find((entry) => (entry.single ? [entry.single] : entry.items ?? []).some((one) => one.id === d.finding)) : undefined;
  const title = fromCard ? sentenceOf({ kind: "person", entries: [fromCard] }).replace(/\.$/, "") : job.kind === "change" ? changeTitle(asked, d.issue) : titleOf(parts, major);
  const groups = (c.groups ?? []).map((entry) => (entry.single ? entry.package : entry)).filter((group) => group && parts.some((one) => one.name === group.name && one.from === group.version));
  const items = groups.flatMap((group) => group.items.map((one) => [one, `${group.name} ${group.version}`]));
  const files = job.kind === "lock" ? [d.file, d.manifest].filter(Boolean) : job.kind === "pin" ? [FILE] : [];
  const press = html`<form method="post" action="/systems/${f.system.id}/jobs/${job.id}/merge">${csrf(f)}<input type="hidden" name="back" value="approve"><button class="sx-btn sx-btn-primary" type="submit" aria-label="Approve and merge: pull request #${job.pr_number}">Approve and merge</button></form>`;
  return base(f, c, {
    title: html`${title} · ${f.system.name} · Seam`,
    body: html`<main class="sx-body ls">
  <a class="ls-back" href="/systems/${f.system.id}/">Back to ${f.system.name}</a>
  <h1>${title}</h1>
  ${c.said && html`<p class="sx-note ls-note" role="status">${c.said}</p>`}
  <p class="ls-chips">${state === "merged" ? html`<span class="sx-status sx-good">${icon("good")}Merged</span>` : ""}<span class="sx-status sx-idle">${icon("open")}Pull request ${job.pr_number}</span></p>
  <ul class="ls-list">${parts.map((one) => html`<li>${icon("tick")}<span>${one.name} moves from ${ver(one.from)} to ${ver(one.to)}.</span></li>`)}${files.length ? html`<li>${icon("tick")}<span>${files.length} file${plural(files.length)} change${files.length === 1 ? "s" : ""}. Your pages, prices and text do not.</span></li>` : ""}${job.kind === "change" ? html`<li>${icon("tick")}<span>An AI agent made this change. Read the pull request on ${f.host} to see what it changes.</span></li>` : ""}</ul>
  <section class="ls-decide" aria-label="Decision"><div class="ls-acts">${state === "ready" && mayAct(f) ? press : state === "merged" ? html`<a class="sx-btn" href="/systems/${f.system.id}/">Back to ${f.system.name}</a>` : html`<span class="sx-small sx-muted">${state === "unknown" ? `Seam did not record the commit of this pull request, so it cannot merge it. A person can merge it on ${f.host}.` : "An owner or an admin approves it."}</span>`}</div><p class="sx-small sx-muted">${MERGE_WORDS}</p></section>
  ${more(
    "Details",
    html`${parts.length ? html`<table class="ls-parts"><thead><tr><th scope="col">Part</th><th scope="col">Now</th><th scope="col">After</th><th scope="col">File</th></tr></thead><tbody>${parts.map((one) => html`<tr><td>${one.name}</td><td class="sx-ver">${one.from}</td><td class="sx-ver">${one.to}</td><td><code>${d.file ?? FILE}</code></td></tr>`)}</tbody></table>` : ""}
${items.length ? html`<div><h3>The ${items.length} problem${plural(items.length)}</h3><ul class="ls-items">${items.map(([one, name]) => html`<li>${sev(one.severity)}<b>${name}</b><span class="note">${one.why} <span class="sx-small">Advisory ${advisory(one)}.</span></span></li>`)}</ul></div>` : ""}
<dl class="ls-facts"><dt>Made on</dt><dd>Branch <code>${job.branch}</code>. ${job.kind === "change" ? "Seam wrote the changed files on a branch of its own." : "Seam moved the versions in a job of its own, which runs none of your code."}</dd><dt>Who can approve</dt><dd>An owner or an admin of this system.</dd><dt>On ${f.host}</dt><dd>${job.pr_url ? html`<a href="${job.pr_url}" rel="noopener noreferrer">Open pull request ${job.pr_number}</a>` : html`Pull request ${job.pr_number}`}</dd></dl>`,
    true,
  )}
</main>`,
  });
}

// Beside a change of "Ask for a change": the one way to its screen of approval.
// A change's name: its words while it runs; after it ends Seam keeps only the issue that holds them (endChange).
export const changeTitle = (asked, issue) => (asked ? `Change: ${asked.length > 80 ? `${asked.slice(0, 79)}…` : asked}` : issue ? `The change asked in issue #${issue}` : "A change");

export function approveLink(f, job) {
  if (!mayAct(f) || !mergeable(job)) return "";
  const state = mergeState(job);
  if (state === "merged") return html`<span class="sx-status sx-good">${icon("good")}Merged</span>`;
  if (state === "unknown") return html`<span class="sx-small sx-muted">Seam did not record this pull request's commit, so it cannot merge it. A person can merge it on ${f.host}.</span>`;
  return html`<a class="sx-btn sx-btn-small" href="/systems/${f.system.id}/jobs/${job.id}/approve">Approve and merge</a>`;
}
