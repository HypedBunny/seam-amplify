// The pages of a system that came in through Seam's application (SEAM-APP, JavaScript only): its
// home leads with Seam's own scan. A system of the setup file keeps the pages of pages.js, as they
// were, so the comparison with Django holds them equal. Every text of a finding came from outside
// (the advisory service, the host): it is shown as text, through html.js, and never in an address.

import { html } from "./html.js";
import { base, csrf, firstSteps, icon, plural, promise } from "./pages.js";
import { dateFormat } from "./py.js";

const SEVERITY = {
  critical: html`<span class="sx-status sx-bad">${icon("bad")}Critical</span>`,
  high: html`<span class="sx-status sx-bad">${icon("bad")}High</span>`,
  moderate: html`<span class="sx-status sx-warn">${icon("warn")}Moderate</span>`,
  low: html`<span class="sx-status sx-info">${icon("idle")}Low</span>`,
};

const when = (ms) => dateFormat(new Date(ms), "j M Y, H:i");

// SEAM-UX-1: the note of a press shows inside the element pressed (its anchor), not at the top.
const noteAt = (c, ...ids) => (c.said && ids.includes(c.saidAt) ? html`<p class="sx-note" role="status">${c.said}</p>` : "");

// Where a look is, in a founder's words.
// A job's pull request: a link to it, or its number alone when no address is kept (the demo keeps none).
const pullRequest = (job, host) =>
  job.pr_url ? html`<a href="${job.pr_url}" rel="noopener noreferrer">Pull request #${job.pr_number} on ${host}</a>` : html`Pull request #${job.pr_number} on ${host}`;

// SEAM-AMPLIFY-1: how far a look is, as one of five stages of its real steps, for the bar on the page.
const STAGE_OF = { start: 1, sbom: 1, locks: 1, pages: 1, support: 2, advisories: 3, details: 3, alerts: 4, finish: 5 };
export const stageOf = (scan) => STAGE_OF[scan?.step] ?? 1;
export function progressBar(scan) {
  const n = stageOf(scan);
  return html`<div class="sx-lookbar is-at-${n}" role="progressbar" aria-label="How far Seam's look is" aria-valuemin="0" aria-valuemax="5" aria-valuenow="${n}" aria-valuetext="Step ${n} of 5"><span class="sx-lookbar-fill"></span></div><p class="sx-small sx-muted">Step ${n} of 5</p>`;
}

export function progressWords(host, scan) {
  const cursor = JSON.parse(scan.cursor || "{}");
  const count = Array.isArray(cursor.packages) ? cursor.packages.length : 0;
  return {
    start: `Asking ${host} what this system is built from.`,
    sbom: `Waiting for ${host}'s list of what this system is built from.`,
    locks: "Reading the system's lock files.",
    pages: "Reading the libraries its pages load from a CDN.",
    support: "Checking the support dates of what it runs on.",
    advisories: `Checking ${count} package${count === 1 ? "" : "s"} against the open advisory database${cursor.at ? ` (${cursor.at} done)` : ""}.`,
    details: `Reading the advisories found (${Array.isArray(cursor.todo) ? cursor.todo.length : 0} left).`,
    alerts: `Reading ${host}'s own alerts.`,
    finish: "Finishing.",
  }[scan.step] ?? "Starting.";
}

// SEAM-UX-3: the system's page is a worklist. Each entry is one row: its rank, what it is and how
// bad, the one move, and, in a column of its own at the right, the one action (or its result).

// A version, set in the monospace face, so that a move reads as a move at a glance.
const ver = (v) => html`<span class="sx-ver">${v}</span>`;

// One finding: as an entry of its own (top) or as one problem inside a package's fold.
const findingRow = (f, c, one, at, group = null, top = false, lead = false) =>
  top
    ? html`<li id="entry-${one.id}" class="sx-wi"><span class="sx-wi-rank" aria-hidden="true">${at + 1}</span><div class="sx-wi-main"><div class="sx-wi-title"><h3>${one.title}</h3>${SEVERITY[one.severity] ?? SEVERITY.moderate}${one.isNew && html`<span class="sx-tag">New</span>`}</div>
<p>${one.what}</p>
<p class="sx-wi-move"><b>What to do:</b> ${one.fix}</p>
${noteAt(c, `entry-${one.id}`)}${failedOf(c, group)}${group?.person && html`<p class="sx-wi-person">${group.person}</p>`}${explainWords(c, one.id)}
<details class="sx-detail"><summary>${icon("open")}Why it matters</summary><div class="sx-wi-more"><p>${one.why}</p><p class="sx-muted">${one.place && html`In ${one.place} · `}From ${one.source}</p></div></details></div>
<div class="sx-wi-act">${fixCell(f, c, group)}${issueCell(f, one)}${explainCell(f, c, one)}</div></li>
`
    : html`<li${lead ? "" : html` id="entry-${one.id}"`} class="sx-wp"><div class="sx-wp-main"><div class="sx-wi-title">${SEVERITY[one.severity] ?? SEVERITY.moderate}<span class="sx-wp-title">${one.title}</span>${one.isNew && html`<span class="sx-tag">New</span>`}</div><p class="sx-muted">${one.fix}</p>${lead ? "" : noteAt(c, `entry-${one.id}`)}</div><div class="sx-wp-act">${lead ? html`<span class="sx-small sx-muted">Its issue: beside the entry</span>` : issueCell(f, one)}</div></li>
`;

// The latest fix of a package that did not work: in words, beside a status that is not colour alone.
function failedOf(c, group) {
  const job = group && c.packageKey ? c.jobs?.get(c.packageKey(group)) : null;
  if (refusedNow(c, job)) return html`<p class="sx-wi-failed">${job.said}</p>`; // "Not done" is in the action column
  return job?.state === "failed" ? html`<p class="sx-wi-failed"><span class="sx-status sx-bad">${icon("bad")}Not done</span> ${job.said}</p>` : "";
}

// POLISH-1: a fix refused until a person changes the repository (the step REFUSED of jobs.js) takes the
// action column in place of "Fix this", which would give the same refusal; the next look gives it back.
const refusedNow = (c, job) => job?.state === "failed" && job.step === "refused" && !(c.scan?.finished > job.finished);

// "Fix this" of a package's entry (SEAM-JOBS-1): its latest fix, or the owner's button, or words
// that say why there is none. Never a button that does nothing.
function fixCell(f, c, group) {
  if (!group || !c.packageKey) return "";
  const job = c.jobs?.get(c.packageKey(group));
  if (job?.state === "running") return html`<p class="sx-wi-state" role="status"><span class="sx-status sx-wait">${icon("wait")}Making the fix</span><span class="sx-small sx-muted">Seam is making this fix now. It usually takes one to five minutes. Its pull request shows here when it is ready.</span></p>`;
  if (job?.state === "done") return html`<p class="sx-wi-state"><span class="sx-status sx-good">${icon("good")}Fix opened</span>${pullRequest(job, f.host)}</p>`;
  if (refusedNow(c, job)) return html`<p class="sx-wi-state"><span class="sx-status sx-bad">${icon("bad")}Not done</span><span class="sx-small sx-muted">Why is beside it. Fix this comes back after Seam's next look.</span></p>`;
  if (group.person) return html`<p class="sx-wi-state"><span class="sx-status sx-warn">${icon("warn")}Needs a person</span></p>`;
  if (f.role !== "owner") return "";
  const lock = c.lockable(group);
  if (lock && !c.lockOn) return html`<p class="sx-small sx-muted">This Seam has not switched on fixes of lock files yet.</p>`;
  if ((!c.pinnable(group) && !lock) || f.system.accessLost !== null) return "";
  const label = group.major ? "Fix this (a new major version)" : "Fix this";
  return html`<form method="post" action="/systems/${f.system.id}/findings/${group.items[0].id}/fix">${csrf(f)}<button class="sx-btn sx-btn-act" type="submit" aria-label="${label}: ${group.name}${group.version && html` ${group.version}`}">${label}</button></form>`;
}

// The known problems of one package, as one entry: the worst of them leads, the move that the
// highest of their fixes asks for, and each problem inside a fold, with its own issue.
const packageRow = (f, c, group, at) => html`<li id="entry-${group.items[0].id}" class="sx-wi"><span class="sx-wi-rank" aria-hidden="true">${at + 1}</span><div class="sx-wi-main"><div class="sx-wi-title"><h3>${group.name}${group.version && html` ${ver(group.version)}`}</h3>${SEVERITY[group.severity] ?? SEVERITY.moderate}${group.isNew && html`<span class="sx-tag">New</span>`}</div>
<p>${group.items.length} known security problems${group.critical ? html`, <b>${group.critical} of them critical</b>` : ""}${group.place && html` <span class="sx-muted">in ${group.place}</span>`}</p>
<p class="sx-wi-move">${group.fixVersion ? html`<b>Move to</b> ${ver(group.fixVersion)} <span class="sx-muted">or later</span>${group.unfixed ? html`<span class="sx-muted">. ${group.unfixed} of them ${group.unfixed === 1 ? "has" : "have"} no fixed version yet.</span>` : ""}` : html`<b>No fixed version yet:</b> watch it, or replace it.`}</p>
${group.support && html`<p class="sx-wi-line">${group.support.title.includes("no longer") ? `Its line ${group.line} no longer gets security fixes.` : `Its line ${group.line} stops getting security fixes soon.`}</p>`}
${noteAt(c, ...group.items.map((one) => `entry-${one.id}`))}${failedOf(c, group)}${group.person && html`<p class="sx-wi-person">${group.person}</p>`}${explainWords(c, group.items[0].id)}
<details class="sx-detail"${group.items.slice(1).some((one) => c.saidAt === `entry-${one.id}`) && html` open`}><summary>${icon("open")}The ${group.items.length} problems, one by one</summary><div class="sx-wi-more"><p>${group.why} <span class="sx-muted">From ${group.source}.</span> <span class="sx-ev">${icon("checked")}Checked</span></p><ol class="sx-wp-list">${group.items.map((one, inner) => findingRow(f, c, one, inner, null, false, inner === 0))}</ol></div></details></div>
<div class="sx-wi-act">${fixCell(f, c, group)}${issueCell(f, group.items[0])}${explainCell(f, c, group.items[0])}</div></li>
`;

// SEAM-AMPLIFY-1: "Explain this finding" (explain.js). The kept explanation, under the entry's move,
// marked as the model's; and the owner's button while there is none. Nothing when the feature is off.
function explainWords(c, id) {
  const row = c.explain?.kept?.get(id);
  if (!row) return "";
  const paragraphs = row.words.split(/\n\s*\n/).map((one) => one.trim()).filter(Boolean);
  return html`<div class="sx-explain"><p class="sx-explain-by">Explained by ${c.explain.name}. It can be wrong, so check it before you act.</p>${paragraphs.map((one) => html`<p>${one}</p>`)}</div>`;
}
function explainCell(f, c, one) {
  if (!c.explain?.on || f.role !== "owner" || c.explain.kept.has(one.id)) return "";
  const { used, limits } = c.explain;
  return html`<form class="sx-explain-ask" method="post" action="/systems/${f.system.id}/findings/${one.id}/explain">${csrf(f)}<button class="sx-btn sx-btn-small sx-btn-quiet" type="submit" aria-label="Explain this finding: ${one.title}">Explain this</button><span class="sx-small sx-muted">${used.count} of ${limits.personCount} this month</span></form>`;
}

// Its issue: the link once filed (an address Seam makes itself); the owner's button before.
function issueCell(f, one) {
  if (one.issue_number > 0) return html`<p class="sx-small"><a href="${one.issue_url}" rel="noopener noreferrer">Issue #${one.issue_number} on ${f.host}</a></p>`;
  if (one.issue_number === 0) return html`<p class="sx-small sx-muted">Being filed as an issue…</p>`;
  if (f.role !== "owner") return "";
  return html`<form method="post" action="/systems/${f.system.id}/findings/${one.id}/issue">${csrf(f)}<button class="sx-btn sx-btn-small sx-btn-quiet" type="submit" aria-label="Open an issue: ${one.title}">Open an issue</button></form>`;
}

// "Ask for a change" (SEAM-JOBS-1, slice 3), a page of its own (SEAM-UX-3, the owner's ruling): the
// box, the consent and the caps at the button, and this system's changes, newest first, each dated.
export const consentWords = (provider, days) => `I agree that Seam sends this repository's code and my request to ${provider}, which makes the change. It keeps them until Seam deletes them, ${days} days after the job ends.`;
const money = (cents) => `$${(cents / 100).toFixed(2)}`;
const ACTIVE = ["waiting", "running", "publishing"];
const requestOf = (job) => {
  try {
    const words = JSON.parse(job.detail || "{}").request;
    return typeof words === "string" ? words : "";
  } catch {
    return "";
  }
};
const stepWords = (job, ch) => (job.step === "start" ? "Seam is starting this change." : job.step === "publishing" ? "Seam is checking the change and opening its pull request." : `The AI agent is making this change now. Seam looks every minute and stops it at ${ch.caps.minutes} minutes.`);

// One change of the list: when it was asked, its state, what was asked, and how it ended.
function changeItem(f, ch, job) {
  const asked = requestOf(job);
  const said = job.said ? job.said.split(" It said: ") : [];
  const status = ACTIVE.includes(job.state) ? html`<span class="sx-status sx-wait">${icon("wait")}Running</span>` : job.state === "done" ? html`<span class="sx-status sx-good">${icon("good")}Pull request</span>` : html`<span class="sx-status sx-idle">${icon("idle")}No pull request</span>`;
  const end = ACTIVE.includes(job.state)
    ? "" // its cap is said beside the spent line
    : job.state === "done"
      ? html`<p>${pullRequest(job, f.host)} · It cost ${money(job.cost)}.</p>`
      : html`<p>${said[0] || "Seam made no pull request."}${said.length < 2 && job.cost > 0 ? ` It cost ${money(job.cost)}.` : ""}</p>${said.length > 1 ? html`<details class="sx-detail"><summary>${icon("open")}What the AI agent said</summary><div class="sx-wi-more"><p>${said.slice(1).join(" It said: ")}</p></div></details><p class="sx-small sx-muted">It cost ${money(job.cost)}.</p>` : ""}`;
  return html`<li class="sx-log-item"><p class="sx-log-when"><time datetime="${new Date(job.asked).toISOString()}">${when(job.asked)}</time>${status}</p>${asked && html`<p class="sx-log-what">${asked.length > 160 ? `${asked.slice(0, 159)}…` : asked}</p>`}${end}</li>`;
}

export function appChange(f, c) {
  const system = f.system;
  const ch = c.change;
  const jobs = ch.jobs;
  const active = jobs.length > 0 && ACTIVE.includes(jobs[0].state);
  const caps = html`<p class="sx-small sx-muted">One change costs this Seam's operator at most ${money(ch.caps.job)}. Spent on changes today: ${money(ch.spent.today)} of ${money(ch.caps.day)}. In all: ${money(ch.spent.all)} of ${money(ch.caps.all)}.${active ? ` A change that is running counts as ${money(ch.caps.job)} until it ends; then Seam shows what it really cost.` : ""}</p>`; // POLISH-1: said beside the spent line
  let ask;
  if (!ch.on) ask = html`<p class="sx-note">This Seam has not switched on changes yet: its operator has not put in the AI key. Ask this Seam's operator to put it in.</p>`;
  else if (ch.operatorOnly) ask = html`<p class="sx-note">On this public Seam, only its operator can ask for a change. Fix this, Explain this and the daily look still work for you.</p>`;
  else if (system.accessLost !== null) ask = html`<p class="sx-note">This repository is no longer given to Seam on ${f.host}, so Seam cannot change it.</p>`;
  else if (active) ask = html`<p class="sx-ask-busy" role="status"><span class="sx-status sx-wait">${icon("wait")}A change is running</span> ${stepWords(jobs[0], ch)} You can ask for the next change when it ends.</p>${caps}`;
  else if (f.role !== "owner") ask = html`<p class="sx-small sx-muted">Only the owner of this system can ask for a change.</p>`;
  else
    ask = html`<form method="post" action="/systems/${system.id}/change" class="sx-ask-form">${csrf(f)}<label for="change-request" class="sx-ask-label">What do you need changed?</label><p class="sx-small sx-muted" id="change-hint">For example: "Add a page that lists our opening hours".</p><textarea id="change-request" name="request" rows="7" maxlength="${ch.most}" required aria-describedby="change-hint"></textarea>
<div class="sx-commit"><label class="sx-consent"><input type="checkbox" name="consent" value="yes" required><span>${consentWords(ch.provider, ch.caps.keepDays)}</span></label>${caps}<button class="sx-btn sx-btn-primary" type="submit">Ask for a change</button></div></form>`;
  return base(f, c, {
    title: html`Ask for a change · ${system.name} · Seam`,
    body: html`<main class="sx-body">
  <div class="sx-head"><p class="sx-eyebrow">${system.repository}</p><h1>Ask for a change</h1></div>
  ${c.said && html`<p class="sx-note" role="status">${c.said}</p>`}
  <div class="sx-ask">
  <section class="sx-ask-main" aria-labelledby="ask-how"><h2 id="ask-how" class="sx-vh">How a change is made</h2><ol class="sx-how"><li><b>You say what you need,</b> in your own words, as you would to a developer.</li><li><b>An AI agent makes it</b> in a sandbox of the AI provider, ${ch.provider}, that can only read this repository.</li><li><b>Seam opens a pull request.</b> Seam checks which files the agent changed and writes them on a branch of its own. A person reviews and merges: Seam never merges.</li></ol>${ask}</section>
  <section class="sx-ask-log" aria-labelledby="ask-log"><h2 id="ask-log">Changes of this system</h2>${jobs.length ? html`<ol class="sx-log">${jobs.map((job) => changeItem(f, ch, job))}</ol>` : html`<p class="sx-small sx-muted">No change asked yet. Each change you ask for shows here, newest first, with the date and what it cost.</p>`}</section>
  </div>
</main>`,
  });
}

// On the system's page: one way into the change page, and one short line while a change runs or after it.
function changeLine(f, c) {
  const ch = c.change;
  if (!ch || (f.role !== "owner" && f.role !== "reviewer")) return "";
  const job = ch.job;
  const to = `/systems/${f.system.id}/change`;
  if (job && ACTIVE.includes(job.state)) return html`<p class="sx-changeline" role="status"><span class="sx-status sx-wait">${icon("wait")}A change is running</span><a href="${to}">See the change</a></p>`;
  const ended = job && `asked ${when(job.asked)}: ${job.state === "done" ? `pull request #${job.pr_number}.` : "no pull request."}`;
  if (f.role !== "owner") return job ? html`<p class="sx-changeline"><span class="sx-muted">The last change, ${ended}</span><a href="${to}">See the changes</a></p>` : ""; // a reviewer reads, and asks nothing
  const last = job && html`<span class="sx-muted">Your last change, ${ended}</span>`;
  return html`<p class="sx-changeline"><span>Need something else changed in this repository?</span>${last}<a href="${to}">Ask for a change</a></p>`;
}

export function appHome(f, c) {
  const system = f.system;
  const host = f.host;
  const scan = c.scan;
  const findings = c.findings ?? [];
  const looking = scan !== null && (scan.state === "waiting" || scan.state === "running");
  const looked = scan !== null && scan.finished !== null;
  const groups = c.groups ?? findings.map((one) => ({ single: one }));
  c.lead = new Set(groups.filter((entry) => !entry.single).map((entry) => entry.items[0].id)); // an entry's anchor is on the entry, not on its first row
  const placed = Boolean(c.saidAt) && ["problems", ...groups.flatMap((entry) => (entry.single ? [entry.single] : entry.items).map((one) => `entry-${one.id}`))].includes(c.saidAt);
  // The verdict: the one number that says how urgent this system is, then the state of the look.
  const big = c.critical ? [c.critical, "critical"] : [findings.length, findings.length === 1 ? "problem" : "problems"];
  const parts = groups.length < findings.length ? html`${c.critical ? "," : ""} in ${groups.length} part${plural(groups.length)}` : "";
  let verdict;
  if (system.accessLost !== null) {
    verdict = html`<p class="sx-note" role="alert">This repository is no longer given to Seam on ${host}, so Seam stopped looking at it. To start again, <a href="${c.connect}" rel="noopener noreferrer">pick it again on ${host}'s own page</a>.</p>`;
  } else if (looking) {
    verdict = html`<section class="sx-verdict is-looking" aria-labelledby="verdict"><div class="sx-verdict-text"><h2 id="verdict">Seam is looking at this system</h2><p role="status"><span class="sx-status sx-wait">${icon("wait")}Looking now</span> ${progressWords(host, scan)} What Seam finds appears here in a few minutes.${scan.error ? html` One step did not work this time; Seam tries it again at ${dateFormat(new Date(scan.next_at), "H:i")}.` : ""}</p>${progressBar(scan)}</div></section>`;
  } else if (looked) {
    verdict = html`<section class="sx-verdict${c.critical ? " is-bad" : findings.length ? " is-warn" : " is-good"}" aria-labelledby="verdict"><p class="sx-verdict-num"><span class="sx-big">${big[0]}</span><span>${big[1]}</span></p><div class="sx-verdict-text"><h2 id="verdict">${findings.length ? html`${findings.length} problem${plural(findings.length)}${c.critical ? html`, ${c.critical} of them critical` : ""}${parts}` : "No known problem in what Seam could read"}</h2><p>${scan.error ? html`<span class="sx-status sx-warn">${icon("warn")}Look not finished</span>` : html`<span class="sx-status sx-good">${icon("good")}Looked</span>`} Last looked ${when(scan.finished)}. Next look ${when(scan.next_at)}, and every day after.</p></div>${f.role === "owner" && html`<form method="post" action="/systems/${system.id}/look-again">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">Look again now</button></form>`}</section>`;
  } else {
    verdict = html`<p class="sx-calm"><span class="sx-status sx-idle">${icon("idle")}Not looked yet</span><span>Seam looks at it soon.</span></p>`;
  }
  const said = scan === null ? [] : JSON.parse(scan.said || "[]");
  const owner = f.role === "owner" && system.accessLost === null;
  return base(f, c, {
    title: html`${system.name} · Seam`,
    body: html`<main class="sx-body">
  <div class="sx-head"><p class="sx-eyebrow">${system.repository}</p><h1>${system.name}</h1></div>
  ${c.said && !placed && html`<p class="sx-note" role="status">${c.said}</p>`}
  ${system.accessLost === null && !looked && firstSteps(3)}
  ${verdict}
  ${scan?.error && system.accessLost === null && !looking && html`<p class="sx-note" role="status">${scan.error}</p>`}
  ${changeLine(f, c)}
  ${findings.length ? html`<section class="sx-work" id="problems" aria-labelledby="work">
  <div class="sx-work-head"><h2 id="work">What to do, most urgent first</h2>${owner ? html`<ul class="sx-rules"><li><b>Fix this</b> opens a pull request for a person to review and merge. Seam never merges.</li><li><b>An issue</b> can be read by everyone who can read this repository's issues on ${host}.</li></ul>` : ""}${owner && c.unfiledCritical > 0 && html`<form method="post" action="/systems/${system.id}/findings/critical/issues">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">File every critical problem as an issue (${Math.min(c.unfiledCritical, c.fileAllMost)})</button></form>`}</div>
  ${noteAt(c, "problems")}
  <ol class="sx-worklist">${groups.map((entry, at) => (entry.single ? findingRow(f, c, entry.single, at, entry.package, true) : packageRow(f, c, entry, at)))}</ol>
  ${c.gone ? html`<p class="sx-small sx-muted">${c.gone} problem${plural(c.gone)} found before ${c.gone === 1 ? "is" : "are"} gone since.</p>` : ""}
  </section>` : ""}
  ${said.length ? html`<section class="sx-read" aria-labelledby="read"><h2 id="read">What Seam could and could not read</h2><ul class="sx-stack-s">${said.map((line) => html`<li>${line}</li>`)}</ul></section>` : ""}
  <div class="sx-foot-folds"><details class="sx-detail"><summary>${icon("open")}How "Fix this" works</summary><div class="sx-wi-more"><p>Seam opens the pull request on a branch of its own. It moves an exact version in requirements.txt itself, and a package of package-lock.json or composer.lock with npm or Composer in a job of its own, which runs none of your code.</p></div></details><details class="sx-detail"><summary>${icon("open")}What Seam can and cannot do with this access</summary><div class="sx-detail-body">${promise()}</div></details></div>
</main>`,
  });
}
