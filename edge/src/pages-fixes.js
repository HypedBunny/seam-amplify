// The markup of the founder's home (SEAM-EXPERIENCE): Seam asks, Seam works, Seam suggests, and what is done. Each thing is one card
// with the same four steps (Found, Seam is fixing, Ready for you, Live). The face says it in plain words (words.js); everything
// technical (versions, files, advisory ids, the pull request) is behind "What exactly changes?", under "For your developer". It uses
// the parts of the page (sx-btn) and the classes `fx-*` of seam.css. Every text of a package came from outside and is shown as text
// through html.js.

import { headId, changeState, rankOf } from "./fixes.js";
import { findingOf, sentenceOf } from "./recommend.js";
import { MERGE_PLAIN } from "./facts.js";
import { FILE } from "./jobs.js";
import { html } from "./html.js";
import { csrf, icon, plural } from "./pages.js";
import { dateFormat } from "./py.js";
import { blockOf, cardUrgency, doneTitle, partsOf, questionOf, readyLine, subStep, suggestLine, titleOf } from "./words.js";

const mayAct = (f) => (f.role === "owner" || f.role === "admin") && f.system.accessLost === null;
const day = (ms) => dateFormat(new Date(ms), "j M");

// A job's pull request on the host, as a link in a sentence ("pull request #5 on the host"): its number alone when no address is kept (the demo keeps none).
export const prLink = (job, host) => (job.pr_url ? html`<a href="${job.pr_url}" rel="noopener noreferrer">pull request #${job.pr_number} on ${host}</a>` : html`pull request #${job.pr_number} on ${host}`);

// How far a thing is: the same four steps on every item. `at` is the step that it is at. The last step (Live) is a finished step, so all four show as done.
// `stopped` is an item that failed: the steps it reached are done and the step it stopped at shows in the error colour.
const STEPS = ["Found", "Seam is fixing", "Ready for you", "Live"];
export const track = (at, stopped = false) => html`<ol class="fx-track" aria-label="${stopped ? `Not done, stopped at: ${STEPS[at]}` : `How far it is: ${STEPS[at]}`}">${STEPS.map((name, one) => html`<li class="${one < at || (at === STEPS.length - 1 && !stopped) ? "did" : one === at ? (stopped ? "stop" : "now") : ""}">${name}</li>`)}</ol>`;

const SEVERITY = {
  critical: html`<span class="sx-status sx-bad">${icon("bad")}Critical</span>`,
  high: html`<span class="sx-status sx-bad">${icon("bad")}High</span>`,
  moderate: html`<span class="sx-status sx-warn">${icon("warn")}Moderate</span>`,
  low: html`<span class="sx-status sx-info">${icon("idle")}Low</span>`,
};
const sev = (one) => SEVERITY[one] ?? SEVERITY.moderate;
const ver = (v) => html`<span class="sx-ver">${v}</span>`;
const advisory = (one) => one.key.split(":").pop();

// Its issue: the link once filed (an address Seam makes itself); a quiet button before, for an owner.
function issueCell(f, one, words = "Open an issue instead") {
  if (one.acts === false) return "";
  if (one.issue_number > 0) return html`<a href="${one.issue_url}" rel="noopener noreferrer">Issue #${one.issue_number} on ${f.host}</a>`;
  if (one.issue_number === 0) return html`<span class="sx-muted">Being filed as an issue…</span>`;
  if (f.role !== "owner") return "";
  return html`<form method="post" action="/systems/${f.system.id}/findings/${one.id}/issue">${csrf(f)}<button class="sx-btn sx-btn-small sx-btn-quiet" type="submit" aria-label="${words}: ${one.title}">${words}</button></form>`;
}

// "Explain this finding" (explain.js). The kept explanation, marked as the model's; the owner's button while there is none.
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

// Why Seam cannot do a problem by itself, in its own words (or those of the last fix that did not work).
function whyOf(c, card) {
  const entry = card.entries[0];
  const group = entry.single ? entry.package : entry;
  const failed = group && group.acts !== false && c.jobs?.get(c.packageKey(group)); // the jobs are of the first repository
  return failed?.state === "failed" && failed.said ? failed.said : group?.person || (group ? html`Seam cannot prepare this fix${group.fixVersion ? html`. Move ${group.name} to ${ver(group.fixVersion)} or later` : ""}.` : entry.single.what);
}

// One problem of a card: its words, from outside, as text.
const problemItem = (c, one, name) =>
  html`<li id="entry-${one.id}">${sev(one.severity)}<b>${name ?? one.title}</b><span class="note">${one.why} <span class="sx-small">${one.key.startsWith("vuln:") ? html`Advisory ${advisory(one)}. ` : ""}From ${one.source}.</span></span>${explainWords(c, one.id)}</li>`;

const fileOf = (item) => {
  if (item.card?.kind === "job") return JSON.parse(item.card.job.detail || "{}").file ?? FILE;
  return item.card?.kind === "fix" ? item.card.rec.file : "";
};

// What exactly changes: why, then what a developer needs (the versions, the files, the advisories, the pull request), the ways round, and the promise.
// Opens in place (<details>), and works without scripts.
function detail(f, c, item, summary) {
  const { card, job } = item;
  const d = job ? JSON.parse(job.detail || "{}") : {};
  const { parts } = card ? partsOf(card) : { parts: [] };
  const entries = card?.entries ?? [];
  const items = entries.flatMap((entry) => {
    const group = entry.single ? entry.package : entry;
    return group ? group.items.map((one) => [one, `${group.name} ${group.version}`]) : [[entry.single, undefined]];
  });
  const first = items[0]?.[0];
  const worst = entries.length ? entries.reduce((a, b) => (rankOf(b) > rankOf(a) ? b : a)) : null;
  const why = worst ? (worst.single ?? worst).why : job ? `You asked for it on ${day(job.asked)}.` : "";
  const unfixed = card?.kind === "person" ? entries.map((entry) => (entry.single ? entry.package : entry)).filter(Boolean) : [];
  const files = job?.kind === "lock" ? [d.file, d.manifest].filter(Boolean) : job?.kind === "pin" ? [FILE] : [];
  return html`<details class="fx-more"><summary>${summary}</summary><div class="fx-detail">
<div><h4>Why</h4><p>${why}</p></div>
<div><h4>For your developer</h4>
${(entries[0]?.single ? entries[0].package : entries[0])?.repoName && html`<p class="note">In the repository ${(entries[0].single ? entries[0].package : entries[0]).repoName}.</p>`}
${card?.kind === "person" && findingOf(card).acts !== false && !card.change ? html`<p class="note">${whyOf(c, card)}</p><p class="note">What Seam would change: ${sentenceOf(card)}</p>` : ""}${card?.change?.state === "failed" && card.change.said.includes(" It said: ") ? html`<p class="note">The AI agent said: ${card.change.said.split(" It said: ").slice(1).join(" It said: ")}</p>` : ""}
${parts.length ? html`<table class="ls-parts"><thead><tr><th scope="col">Part</th><th scope="col">Now</th><th scope="col">After</th><th scope="col">File</th></tr></thead><tbody>${parts.map((one) => html`<tr><td>${one.name}</td><td class="sx-ver">${one.from}</td><td class="sx-ver">${one.to}</td><td><code>${fileOf(item)}</code></td></tr>`)}</tbody></table>` : unfixed.length ? html`<dl class="ls-facts">${unfixed.map((one) => html`<dt>Part</dt><dd>${one.name} ${ver(one.version)}</dd><dt>Move to</dt><dd>${one.fixVersion ? ver(one.fixVersion) : "No fixed version yet"}</dd><dt>Found in</dt><dd>${one.place}</dd>`)}</dl>` : entries.some((entry) => entry.single && !entry.package) ? html`<dl class="ls-facts">${entries.map((entry) => entry.single && !entry.package && html`<dt>Found in</dt><dd>${entry.single.place}</dd><dt>Advisory</dt><dd>${entry.single.source}</dd>`)}</dl>` : ""}
${files.length ? html`<p class="note">${files.length} file${plural(files.length)} change${files.length === 1 ? "s" : ""}: ${files.map((one) => html`<code>${one}</code> `)}</p>` : ""}${items.length ? html`<h4>The ${items.length} known problem${plural(items.length)}</h4><ul class="ls-items">${items.map(([one, name]) => problemItem(c, one, name))}</ul>` : ""}
${entries.map((entry) => entry.support && html`<p class="note">Its line ${entry.line} no longer gets security fixes.</p>`)}
${job?.pr_number > 0 ? html`<p class="note">${prLink(job, f.host)}${job.branch ? html`, branch <code>${job.branch}</code>` : ""}.</p>` : ""}
${first ? html`<div class="fx-ways">${viaIssue(f, c, card) ? "" : issueCell(f, first)}${explainCell(f, c, first)}</div>${f.role === "owner" || f.role === "admin" || first.issue_number > 0 ? html`<p class="sx-small sx-muted">Everyone who can read the issues of ${f.system.repository} on ${f.host} can read an issue.</p>` : ""}` : ""}
</div>
<p class="sx-small sx-muted fx-promise">${MERGE_PLAIN}</p></div></details>`;
}

// A card of a person that holds a card of a problem and no change started from it: Seam cannot do it, or the change is off.
const viaIssue = (f, c, card) => card?.kind === "person" && card.change === undefined && f.role === "owner" && !c.change?.on && !c.demo && f.system.accessLost === null;

// The press of "Yes, put it live": the merge, in place. The answer comes back to this card, as a toast.
function yesButtons(f, job, title) {
  return html`<form method="post" action="/systems/${f.system.id}/jobs/${job.id}/merge">${csrf(f)}<button class="sx-btn sx-btn-primary" type="submit" aria-label="Yes, put it live: ${title}">Yes, put it live</button></form><form method="post" action="/systems/${f.system.id}/jobs/${job.id}/later">${csrf(f)}<input type="hidden" name="when" value="later"><button class="sx-btn" type="submit" aria-label="Not now: ${title}">Not now</button></form>`;
}

const eyebrow = (card) => (card === null ? "" : html`<p class="fx-urg">${cardUrgency(card)}</p>`);

// Seam asks you: a pull request that is ready. Roles: an owner or an admin answers; a reviewer sees the question and how far it is.
export function askCard(f, c, item) {
  const { card, job } = item;
  const state = changeState(job);
  const question = questionOf(card, job);
  const acts = state === "unknown" ? html`<span class="sx-small sx-muted">Seam did not record the commit of this change, so it cannot put it live. A person can do it on ${f.host}.</span>` : mayAct(f) ? yesButtons(f, job, question) : html`<span class="sx-small sx-muted">An owner or an admin answers this.</span>`;
  return html`<section class="fx-card is-ask" id="card-${job.id}" aria-labelledby="q-${job.id}">${eyebrow(card)}<h3 class="fx-q" id="q-${job.id}">${question}</h3><p class="fx-plain">${readyLine(card, job)}</p>${track(2)}<div class="fx-acts">${acts}${detail(f, c, item, "What exactly changes?")}</div></section>`;
}

// Seam is working on: a fix or a change that Seam makes now.
export function workingCard(f, c, item) {
  const { card, job } = item;
  return html`<section class="fx-card" id="card-${job.id}" aria-labelledby="w-${job.id}"><div class="fx-row"><h3 class="fx-t" id="w-${job.id}">${card ? titleOf(card) : doneTitle(job)}</h3><p class="fx-s">${subStep(job)}. Nothing for you to do.</p></div>${track(1)}</section>`;
}

// The step that asks for the consent, in place on the card of a recommended change: the vetted text, plainly, the agreement and "Yes, start".
function consentStep(f, c, card, step) {
  const ch = c.change;
  return html`<form method="post" action="/systems/${f.system.id}/change" class="fx-step">${csrf(f)}<input type="hidden" name="finding" value="${step.id}"><input type="hidden" name="request" value="${step.text}">
<p class="fx-plain">Seam will ask an AI agent to make this change. You can read it first:</p><blockquote class="fx-text">${step.text}</blockquote>
<label class="sx-consent"><input type="checkbox" name="consent" value="yes" required><span>${consentWords(ch.provider, ch.caps.keepDays)}</span></label>
<div class="fx-acts"><button class="sx-btn sx-btn-primary" type="submit">Yes, start</button><a class="sx-btn sx-btn-quiet" href="/systems/${f.system.id}/#finding-${step.id}">Not now</a><span class="fx-count">${ch.used} of ${ch.limit} this month</span></div></form>`;
}
// The agreement that the owner gives before Seam sends the code and a request to the AI provider. It is a legal text: the same words in every place.
export const consentWords = (provider, days) => `I agree that Seam sends this repository's code and my request to ${provider}, which makes the change. It keeps them until Seam deletes them, ${days} days after the job ends.`;

// What the owner can press on a suggestion of a person card (a change that Seam makes from a recommendation).
function personAction(f, c, card) {
  const state = card.change && changeState(card.change);
  if (f.system.accessLost !== null) return "";
  const found = findingOf(card);
  if (found.acts === false) return html`<span class="sx-small sx-muted">Seam opens issues and fixes in the first repository of a system only.</span>`;
  if (f.role !== "owner") return html`<span class="sx-small sx-muted">The owner of this system decides.</span>`;
  const ch = c.change;
  if (viaIssue(f, c, card)) return issueCell(f, found, "Open an issue for your developer");
  if (ch.job && ["waiting", "running", "publishing"].includes(ch.job.state)) return html`<span class="sx-small sx-muted">Seam is making another change. You can start this one when it ends.</span>`;
  if (ch.used >= ch.limit) return html`<span class="sx-small sx-muted">${ch.usedWords}</span>`;
  const label = state === "failed" ? "Try again" : "Let Seam do it";
  return html`<form method="post" action="/systems/${f.system.id}/findings/${headId(card.entries[0])}/prepare">${csrf(f)}<button class="sx-btn" type="submit" aria-label="${label}: ${titleOf(card)}">${label}</button></form>`;
}

// Why a fix or a change did not work, in the words of Seam (the agent's own words follow " It said: " and live in the detail).
export const failWords = (job) => (job.said || "Seam made no pull request.").split(" It said: ")[0];

// Seam suggests: what Seam found and can do. A fix that needs no AI starts at once; a recommended change opens the step of consent.
// The title of a suggestion, as the founder reads it.
export const suggestTitle = ({ card, job }) => (card ? titleOf(card) : doneTitle(job));

// `named`: another suggestion has the same title, so the building block's name follows the title as a quiet label.
export function suggestCard(f, c, item, named = false) {
  const { card, job, waits, failed } = item;
  const id = job ? `card-${job.id}` : card.kind === "person" ? `finding-${headId(card.entries[0])}` : `fix-${card.rec.id}`;
  const title = card ? titleOf(card) : doneTitle(job);
  const stepOpen = card?.kind === "person" && c.step && c.step.id === headId(card.entries[0]) && f.role === "owner";
  let line;
  if (waits) line = "Ready when you are. Seam asks again tomorrow.";
  else if (failed) line = html`Not done: ${failWords(job)}`;
  else line = card ? suggestLine(card) : "";
  let action = "";
  if (waits) action = mayAct(f) ? html`<form method="post" action="/systems/${f.system.id}/jobs/${job.id}/later">${csrf(f)}<input type="hidden" name="when" value="now"><button class="sx-btn" type="submit" aria-label="Look at it now: ${title}">Look at it now</button></form>` : "";
  else if (card === null) action = failed ? html`<a href="/systems/${f.system.id}/change">Ask again</a>` : "";
  else if (card.kind === "fix") {
    action = mayAct(f)
      ? html`<form method="post" action="/systems/${f.system.id}/fixes">${csrf(f)}<input type="hidden" name="fix" value="${card.rec.id}"><button class="sx-btn" type="submit" aria-label="${failed ? "Try again" : "Let Seam do it"}: ${title}">${failed ? "Try again" : "Let Seam do it"}</button></form>`
      : html`<span class="sx-small sx-muted">An owner or an admin starts it.</span>`;
  } else action = personAction(f, c, card);
  return html`<section class="fx-card" id="${id}" aria-labelledby="s-${id}"><div class="fx-row"><h3 class="fx-t" id="s-${id}">${title}${card && html` <span class="fx-urg">${cardUrgency(card)}</span>`}${named && card && blockOf(card) && html` <span class="fx-block">${blockOf(card)}</span>`}</h3><p class="fx-s">${line}</p>${stepOpen ? "" : html`<div class="fx-act">${action}</div>`}</div>${stepOpen ? consentStep(f, c, card, c.step) : ""}${card ? detail(f, c, item, "What exactly is this?") : failed && job.said.includes(" It said: ") ? html`<details class="fx-more"><summary>What the AI agent said</summary><div class="fx-detail"><p>${job.said.split(" It said: ").slice(1).join(" It said: ")}</p></div></details>` : ""}</section>`;
}

// The cards, by group. Each group is a section with its own title; a group with no card is not drawn.
export const group = (title, id, cards) => (cards.length ? html`<section class="fx-grp" id="${id}" aria-labelledby="${id}-h"><h2 class="fx-h" id="${id}-h">${title}</h2>${cards}</section>` : "");

// Done: the latest merged fixes and changes, newest first, each with its day. The full log is History.
export function doneList(f, done) {
  if (done.length === 0) return "";
  return html`<section class="fx-grp" id="done" aria-labelledby="done-h"><h2 class="fx-h" id="done-h">Done</h2><div class="fx-card"><ul class="fx-done">${done.map(({ job, at }) => html`<li id="card-${job.id}"><b>${doneTitle(job)}</b><span>${day(at)}</span></li>`)}</ul></div><p class="fx-see"><a href="/systems/${f.system.id}/history">See everything</a></p></section>`;
}
