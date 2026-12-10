// The pages of a system that came in through Seam's application (SEAM-APP, JavaScript only): its
// home leads with Seam's own scan. A system of the setup file keeps the pages of pages.js, as they
// were, so the comparison with Django holds them equal. Every text of a finding came from outside
// (the advisory service, the host): it is shown as text, through html.js, and never in an address.

import { html } from "./html.js";
import { ACTIVE, needsYou } from "./fixes.js";
import { mergeState } from "./merge.js";
import { base, csrf, firstSteps, icon, more, plural, where } from "./pages.js";
import { dateFormat } from "./py.js";
import { outsideWords } from "./update.js";
import { approveLink, changeTitle, fixCards, kindLine } from "./pages-fixes.js";

const when = (ms) => dateFormat(new Date(ms), "j M Y, H:i");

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
// "Ask for a change" (SEAM-JOBS-1, slice 3), a page of its own, in the lighter screens (release 1): one line of intro, the box with
// its hint inside, the consent beside the box (in full: it is a legal text), and this system's changes. What it costs and how it
// is made sit behind "Details".
export const consentWords = (provider, days) => `I agree that Seam sends this repository's code and my request to ${provider}, which makes the change. It keeps them until Seam deletes them, ${days} days after the job ends.`;
const money = (cents) => `$${(cents / 100).toFixed(2)}`;
const requestOf = (job) => {
  try {
    const words = JSON.parse(job.detail || "{}").request;
    return typeof words === "string" ? words : "";
  } catch {
    return "";
  }
};
const stepWords = (job, ch) => (job.step === "start" ? "Seam is starting this change." : job.step === "publishing" ? "Seam is checking the change and opening its pull request." : `The AI agent is making this change now. Seam looks every minute and stops it at ${ch.caps.minutes} minutes.`);
const short = (ms) => dateFormat(new Date(ms), "j M");

// One change of the list: what was asked, how it ended, and when. A pull request that waits has the way to approve it.
function changeItem(f, job) {
  const asked = requestOf(job);
  const said = job.said ? job.said.split(" It said: ") : [];
  const merged = job.state === "done" && mergeState(job) === "merged";
  const status = ACTIVE.includes(job.state) ? html`<span class="sx-status sx-wait">${icon("wait")}Running</span>` : merged ? html`<span class="sx-status sx-good">${icon("good")}Merged</span>` : job.state === "done" ? html`<span class="sx-status sx-info">${icon("open")}Pull request</span>` : html`<span class="sx-status sx-idle">${icon("idle")}No pull request</span>`;
  const end = ACTIVE.includes(job.state)
    ? ""
    : job.state === "done"
      ? html`<p class="sx-small">${pullRequest(job, f.host)}</p><div class="ls-acts">${approveLink(f, job)}</div>`
      : html`<p class="sx-small sx-muted">${said[0] || "Seam made no pull request."}</p>${said.length > 1 ? html`<details class="sx-detail"><summary>${icon("open")}What the AI agent said</summary><div class="sx-wi-more"><p>${said.slice(1).join(" It said: ")}</p></div></details>` : ""}`;
  return html`<li class="ls-hrow"><b>${asked ? (asked.length > 160 ? `${asked.slice(0, 159)}…` : asked) : changeTitle("", JSON.parse(job.detail || "{}").issue)}</b>${status}<time class="when" datetime="${new Date(job.asked).toISOString()}">${short(job.asked)}</time><div>${end}</div></li>`;
}

export function appChange(f, c) {
  const system = f.system;
  const ch = c.change;
  const rec = c.recommended; // SEAM-RECOMMEND-1: from a card, the box holds the text that Seam prepared and vetted
  const jobs = ch.jobs;
  const active = jobs.length > 0 && ACTIVE.includes(jobs[0].state);
  let ask;
  if (!ch.on) ask = html`<p class="sx-note">This Seam has not switched on changes yet: its operator has not put in the AI key. Ask this Seam's operator to put it in.</p>`;
  else if (system.accessLost !== null) ask = html`<p class="sx-note">This repository is no longer given to Seam on ${f.host}, so Seam cannot change it.</p>`;
  else if (active) ask = html`<p class="sx-ask-busy" role="status"><span class="sx-status sx-wait">${icon("wait")}A change is running</span> ${stepWords(jobs[0], ch)} You can ask for the next change when it ends.</p>`;
  else if (f.role !== "owner") ask = html`<p class="sx-small sx-muted">Only the owner of this system can ask for a change.</p>`;
  else if (ch.used >= ch.limit) ask = html`<p class="sx-note" role="status">${ch.usedWords}</p>`;
  else
    ask = html`<form method="post" action="/systems/${system.id}/change" class="ls-ask">${csrf(f)}${rec && html`<input type="hidden" name="finding" value="${rec.id}">`}<label for="change-request" class="ls-label">${rec ? "The change that Seam recommends. You can edit it." : "What do you need changed?"}</label><textarea id="change-request" name="request" rows="7" maxlength="${ch.most}" required placeholder="For example: Add a page that lists our opening hours.">${rec ? rec.text : ""}</textarea>
<label class="sx-consent"><input type="checkbox" name="consent" value="yes" required><span>${consentWords(ch.provider, ch.caps.keepDays)}</span></label>
<div class="ls-acts"><button class="sx-btn sx-btn-primary" type="submit">${rec ? "Make this change" : "Ask for a change"}</button>${rec ? html`<a class="sx-btn sx-btn-quiet" href="/systems/${system.id}/#finding-${rec.id}">Back to the security check</a>` : ""}<span class="ls-counter">${ch.used} of ${ch.limit} this month</span></div></form>`;
  return base(f, c, {
    title: html`Ask for a change · ${system.name} · Seam`,
    body: html`<main class="sx-body ls">
  ${where(f, "Ask for a change")}
  <h1>Ask for a change</h1>
  <p class="ls-lead">${rec ? "Seam prepared this change for you. Read it, then send it. Seam makes the change, and you approve it." : "Say what you need, in your own words. Seam prepares it, and you approve it."}</p>
  ${c.said && html`<p class="sx-note ls-note" role="status">${c.said}</p>`}
  ${ask}
  <section class="ls-history" aria-labelledby="ask-log"><h2 id="ask-log">Your changes</h2>${jobs.length ? html`<ol>${jobs.map((job) => changeItem(f, job))}</ol>` : html`<p class="sx-small sx-muted">No change asked yet. Each change you ask for shows here, newest first.</p>`}</section>
  ${more(
    "Details",
    html`<dl class="ls-facts"><dt>Who pays</dt><dd>The operator of this Seam pays. One change costs at most ${money(ch.caps.job)}.</dd><dt>Limits</dt><dd>Today: ${money(ch.spent.today)} of ${money(ch.caps.day)}. In all: ${money(ch.spent.all)} of ${money(ch.caps.all)}.${active ? ` A change that is running counts as ${money(ch.caps.job)} until it ends; then Seam shows what it really cost.` : ""}</dd><dt>Your changes</dt><dd>Each person can ask for ${ch.limit} changes a month.</dd>${jobs.some((job) => !ACTIVE.includes(job.state) && job.cost > 0) ? html`<dt>What they cost</dt><dd><ul>${jobs.filter((job) => !ACTIVE.includes(job.state) && job.cost > 0).map((job) => html`<li>${short(job.asked)}: ${money(job.cost)}</li>`)}</ul></dd>` : ""}<dt>How it is made</dt><dd>An AI agent of ${ch.provider} makes the change in a sandbox that can only read this repository. Seam writes the changed files on a branch of its own.</dd></dl>`,
    true,
  )}
</main>`,
  });
}

// Slice 4: "Your code changed outside Seam: N files in M commits", with Sync for the owner. Also on the system's home (pages-app.js).
export const syncLine = (f, c) =>
  c.outside
    ? html`<p class="sx-changeline" role="status"><span>${outsideWords(c.outside)}</span>${f.role === "owner" ? html`<span class="sx-sync"><form method="post" action="/systems/${f.system.id}/model/sync">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit"${c.updating ? " disabled" : ""}>Sync</button></form></span>` : html`<span class="sx-muted">Its owner brings them in.</span>`}</p>`
    : "";


// The home of a system of the application (the lighter screens): what needs a person, as cards; the rest is watched or behind Details.
const today = (a, b) => dateFormat(new Date(a), "j M Y") === dateFormat(new Date(b), "j M Y"); // ("Y-m-d" is not a format of dateFormat: it compared the year only)

// When the next daily look runs, in one short line: "Seam checks again tomorrow at 05:38."
export const nextWords = (scan, now) => {
  if (!scan?.next_at) return "";
  const when = today(scan.next_at, now) ? "today" : today(scan.next_at, now + 24 * 60 * 60 * 1000) ? "tomorrow" : `on ${short(scan.next_at)}`;
  return `Seam checks again ${when} at ${dateFormat(new Date(scan.next_at), "H:i")}.`;
};

// The new security problems, first: those first seen in the latest look (never in the first look, which has nothing to compare with), worst first, each with the day Seam found it.
const NEW_MOST = 5;
function newProblems(c, scan) {
  const found = (c.findings ?? []).filter((one) => one.isNew && one.kind === "vulnerability");
  if (found.length === 0) {
    return html`<p class="ls-newline">${scan.runs > 1 ? `No new security problems in Seam's look of ${short(scan.started)}. Seam checks every day.` : "Seam checks every day for new security problems."}</p>`;
  }
  const name = (one) => /^vuln:[^:]+:(.+):[^:]+$/.exec(one.key)?.[1] ?? one.title;
  return html`<section class="ls-new" aria-labelledby="new-title"><h2 id="new-title">${found.length} new security problem${plural(found.length)} ${found.length === 1 ? "was" : "were"} published since your last look.</h2><ul class="ls-items">${found.slice(0, NEW_MOST).map((one) => html`<li>${one.severity === "critical" || one.severity === "high" ? icon("bad") : icon("warn")}<b>${name(one)}</b><span class="note">${one.title}. Found ${short(one.first_seen)}.</span></li>`)}</ul>${found.length > NEW_MOST ? html`<p class="sx-small sx-muted">And ${found.length - NEW_MOST} more, below.</p>` : ""}</section>`;
}

export function appHome(f, c) {
  const system = f.system;
  const host = f.host;
  const scan = c.scan;
  const findings = c.findings ?? [];
  const looking = scan !== null && (scan.state === "waiting" || scan.state === "running");
  const looked = scan !== null && scan.finished !== null;
  const owner = f.role === "owner" && system.accessLost === null;
  const { cards, watch, placed, html: cardsHtml } = fixCards(f, c);
  const placedHere = Boolean(c.saidAt) && placed.includes(c.saidAt);
  const modelAsk = c.model === "ready";
  // a change waiting for Approve and merge; one that was started from a card waits on that card (SEAM-RECOMMEND-1), and counts there
  const ready = c.change?.job && c.change.job.state === "done" && mergeState(c.change.job) === "ready" && !cards.some((card) => card.change?.id === c.change.job.id) ? c.change.job : null;
  const needing = cards.filter(needsYou).length + (modelAsk && f.role === "owner" ? 1 : 0) + (ready ? 1 : 0);
  const preparing = cards.filter((card) => card.kind === "job" && card.job.state === "running").length; // not "Nothing needs you" while Seam makes a fix
  const making = Boolean(c.change?.job && ACTIVE.includes(c.change.job.state)); // nor while it makes a change
  const merged = c.lastMerge ?? 0;
  const said = scan === null ? [] : JSON.parse(scan.said || "[]");
  let head;
  if (system.accessLost !== null) {
    head = html`<h1>${system.name}</h1><p class="sx-note" role="alert">This repository is no longer given to Seam on ${host}, so Seam stopped looking at it. To start again, <a href="${c.connect}" rel="noopener noreferrer">pick it again on ${host}'s own page</a>.</p>`;
  } else if (looking) {
    head = html`<h1>${system.name}</h1><section class="sx-verdict is-looking" aria-labelledby="verdict"><div class="sx-verdict-text"><h2 id="verdict">Seam is looking at this system</h2><p role="status"><span class="sx-status sx-wait">${icon("wait")}Looking now</span> ${progressWords(host, scan)} What Seam finds appears here in a few minutes.${c.repositories?.length ? ` Seam is looking at: ${c.repositories.map((one) => one.repository).join(", ")}.` : ""}${c.learning ? " Next Seam learns how your system fits together." : ""}${scan.error ? html` One step did not work this time; Seam tries it again at ${dateFormat(new Date(scan.next_at), "H:i")}.` : ""}</p>${progressBar(scan)}</div></section>`;
  } else if (looked) {
    head = html`<h1>${needing ? `${needing} thing${plural(needing)} ${needing === 1 ? "needs" : "need"} you.` : preparing ? `Seam is preparing ${preparing === 1 ? "a fix" : `${preparing} fixes`}.` : making ? "Seam is making your change." : findings.length ? "Nothing needs you." : "No known problem."}</h1><p class="ls-sub">${watch.length ? `Seam is watching the other ${watch.length}.` : "Seam looks again every day."}</p><div class="ls-meta"><span>${scan.error ? html`<span class="sx-status sx-warn">${icon("warn")}Look not finished</span> ` : ""}Looked ${today(scan.finished, c.now ?? Date.now()) ? "today" : short(scan.finished)} at ${dateFormat(new Date(scan.finished), "H:i")}. ${nextWords(scan, c.now ?? Date.now())}</span>${owner ? html`<form method="post" action="/systems/${system.id}/look-again">${csrf(f)}<button class="sx-btn sx-btn-quiet" type="submit">Look again</button></form>` : ""}</div>`;
  } else {
    head = html`<h1>${system.name}</h1><p class="ls-sub"><span class="sx-status sx-idle">${icon("idle")}Not looked yet</span> Seam looks at it soon.</p>`;
  }
  return base(f, c, {
    title: html`${system.name} · Seam`,
    body: html`<main class="sx-body ls">
  ${where(f, "Security check")}
  ${c.said && !placedHere && html`<p class="sx-note ls-note" role="status">${c.said}</p>`}
  ${c.picked && html`<p class="sx-note ls-note" role="status">These are the problems of ${c.picked} only. <a href="/systems/${system.id}/">Show every repository</a></p>`}
  ${system.accessLost === null && !looked && firstSteps(3)}
  ${head}
  ${scan?.error && system.accessLost === null && !looking && html`<p class="sx-note ls-note" role="status">${scan.error}</p>`}
  ${ready && html`<section class="ls-card" aria-labelledby="card-change"><h2 id="card-change">${changeTitle(requestOf(ready), JSON.parse(ready.detail || "{}").issue)}</h2><p class="ls-line">The change is ready in pull request #${ready.pr_number}.</p><div class="ls-acts">${approveLink(f, ready)}</div></section>`}
  ${looked && system.accessLost === null && newProblems(c, scan)}
  ${kindLine(cards.filter(needsYou)) && html`<p class="ls-kinds">${kindLine(cards.filter(needsYou))} Worst first.</p>`}
  ${cardsHtml}
  ${modelAsk ? html`<section class="ls-card" aria-labelledby="model-card"><h2 id="model-card">Check that this is your system.</h2><p class="ls-line">Seam drew a map of how this system fits together. No action of Seam uses it until ${f.role === "owner" ? "you confirm it" : "its owner confirms it"}.</p><p class="ls-chips"><span class="sx-status sx-warn">${icon("warn")}Please check</span></p><div class="ls-acts">${f.role === "owner" ? html`<a class="sx-btn${needing === 1 ? " sx-btn-primary" : ""}" href="${c.modelHref}">Is this your system?</a>` : ""}</div></section>` : ""}
  <ul class="ls-calm">${merged ? html`<li>${icon("wait")}<span>Last merge on ${short(merged)}. <a href="/systems/${system.id}/history">History</a></span></li>` : ""}${c.learning && looked && (c.model === "learning" || c.model === null) ? html`<li>${icon("wait")}<span>Seam is learning how your system fits together. <a href="${c.modelHref}">See how far it is</a></span></li>` : ""}${c.outside ? html`<li>${icon("wait")}<span>${syncLine(f, c)}</span></li>` : ""}${looked ? html`<li>${icon("idle")}<span>Hosting providers and threats: <b>Coming next</b>, in Look after it.</span></li>` : ""}</ul>
  ${watch.length ? more(`Seam is watching ${watch.length} more`, html`<ul class="ls-items">${watch.map((entry) => (entry.single ? html`<li>${entry.single.severity === "low" ? icon("idle") : icon("warn")}<b>${entry.single.title}</b>${entry.single.isNew && html`<span class="sx-tag">New</span>`}<span class="note">${entry.single.fix}</span></li>` : html`<li><b>${entry.name} ${entry.version}</b>${entry.isNew && html`<span class="sx-tag">New</span>`}<span class="note">${entry.items.length} known problem${plural(entry.items.length)}. ${entry.fixVersion ? html`Move to ${entry.fixVersion} or later.` : "No fixed version yet."}</span></li>`))}</ul>`, true) : ""}
  ${scan === null ? "" : more("What Seam checked", html`<dl class="ls-facts">${(c.repositories?.length ?? 0) > 1 ? c.repositories.map((one) => html`<dt>Repository</dt><dd><code>${one.repository}</code>, branch ${one.branch}. <a href="/systems/${system.id}/?repository=${one.id}">Show its problems only</a></dd>`) : html`<dt>Repository</dt><dd><code>${system.repository}</code>${system.branch && html`, branch ${system.branch}`}</dd>`}${looked && scan.next_at ? html`<dt>Looks next</dt><dd>${when(scan.next_at)}, and every day after.</dd>` : ""}${said.length ? html`<dt>Read</dt><dd><ul>${said.map((line) => html`<li>${line}</li>`)}</ul></dd>` : ""}</dl>${owner && c.unfiledCritical > 0 ? html`<div><h3>Other ways</h3><form method="post" action="/systems/${system.id}/findings/critical/issues">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">File every critical problem as an issue (${Math.min(c.unfiledCritical, c.fileAllMost)})</button></form><p class="sx-small sx-muted">An issue can be read by everyone who can read this repository's issues on ${host}.</p></div>` : ""}`, true)}
</main>`,
  });
}
