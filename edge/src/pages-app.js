// The pages of a system that came in through Seam's application (SEAM-APP, JavaScript only): its
// home leads with Seam's own scan. A system of the setup file keeps the pages of pages.js, as they
// were, so the comparison with Django holds them equal. Every text of a finding came from outside
// (the advisory service, the host): it is shown as text, through html.js, and never in an address.

import { html } from "./html.js";
import { ACTIVE, changeState, homeOf, mergedAt } from "./fixes.js";
import { MODEL } from "./facts.js";
import { base, csrf, firstSteps, icon, inviteLink, LIGHT, more, plural, speak } from "./pages.js";
import { dateFormat } from "./py.js";
import { outsideWords } from "./update.js";
import { askCard, consentWords, doneList, failWords, group, suggestCard, suggestTitle, track, workingCard } from "./pages-fixes.js";
import { subStep, urgencyOf } from "./words.js";
import { CHANGE_OFF } from "./jobs.js";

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
const money = (cents) => `$${(cents / 100).toFixed(2)}`;
const short = (ms) => dateFormat(new Date(ms), "j M");

// Slice 4: "Your code changed outside Seam: N files in M commits", with Sync for the owner. Also on the system's home (pages-app.js).
export const syncLine = (f, c) =>
  c.outside
    ? html`<p class="sx-changeline" role="status"><span>${outsideWords(c.outside)}</span>${f.role === "owner" ? html`<span class="sx-sync"><form method="post" action="/systems/${f.system.id}/model/sync">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit"${c.updating ? " disabled" : ""}>Sync</button></form></span>` : html`<span class="sx-muted">Its owner brings them in.</span>`}</p>`
    : "";

const today = (a, b) => dateFormat(new Date(a), "j M Y") === dateFormat(new Date(b), "j M Y"); // ("Y-m-d" is not a format of dateFormat: it compared the year only)
const DAY = 24 * 60 * 60 * 1000;
const hm = (ms) => dateFormat(new Date(ms), "H:i");
const dayWord = (at, now) => (today(at, now) ? "today" : today(at, now + DAY) ? "tomorrow" : today(at, now - DAY) ? "yesterday" : `on ${short(at)}`);

// The one line under the verdict: when Seam looked, and when it looks next.
export const lookWords = (scan, now) =>
  scan?.finished ? `Seam checked your software ${dayWord(scan.finished, now)} at ${hm(scan.finished)}.${scan.next_at ? ` It checks again ${dayWord(scan.next_at, now)}.` : ""}` : "";

// The verdict: one sentence, by state. `asks` are the things that wait for a yes, `working` the things Seam makes, `open` the urgent suggestions.
export function verdictOf({ asks, working, open }) {
  const things = (n) => (n === 1 ? "1 thing" : `${n} things`);
  if (asks) return { text: `${things(asks)} ${asks === 1 ? "is" : "are"} waiting for your yes.`, short: `${things(asks)} ${asks === 1 ? "is" : "are"} waiting for your yes.`, you: true };
  if (working) return { text: `Nothing needs you. Seam is working on ${things(working)}.`, short: `Seam is working on ${things(working)}.`, you: false };
  if (open) return { text: `Nothing is waiting for your yes. Seam can fix ${things(open)}.`, short: `Seam can fix ${things(open)}.`, you: true };
  return { text: "All good. Nothing needs you.", short: "All good.", you: false };
}

// Home leads to the tab of Ask Seam with one quiet row (the box is on that tab). Only the owner asks for a change.
const askRow = (f) => (f.role === "owner" ? html`<a class="fx-card fx-go" href="/systems/${f.system.id}/change"><span>Need something changed? <b>Ask Seam</b></span><span aria-hidden="true">&rarr;</span></a>` : "");

// The home of a system of the application: one sentence (the verdict), what Seam asks, the way to Ask Seam, what Seam makes, what it suggests, what is done.
export function appHome(f, c) {
  const system = f.system;
  const host = f.host;
  const scan = c.scan;
  const findings = c.findings ?? [];
  const looking = scan !== null && (scan.state === "waiting" || scan.state === "running");
  const looked = scan !== null && scan.finished !== null;
  const owner = f.role === "owner" && system.accessLost === null;
  const home = homeOf(c);
  const modelAsk = c.model === "ready" && f.role === "owner";
  const asks = home.asks.length + (modelAsk ? 1 : 0);
  const verdict = verdictOf({ asks, working: home.working.length, open: home.open });
  const said = scan === null ? [] : JSON.parse(scan.said || "[]");
  const now = c.now ?? Date.now();
  let head;
  if (system.accessLost !== null) {
    head = html`<h1>${system.name}</h1><p class="sx-note" role="alert">This repository is no longer given to Seam on ${host}, so Seam stopped looking at it. To start again, <a href="${c.connect}" rel="noopener noreferrer">pick it again on ${host}'s own page</a>.</p>`;
  } else if (looking) {
    head = html`<h1>${system.name}</h1><section class="sx-verdict is-looking" aria-labelledby="verdict"><div class="sx-verdict-text"><h2 id="verdict">Seam is looking at this system</h2><p role="status"><span class="sx-status sx-wait">${icon("wait")}Looking now</span> ${progressWords(host, scan)} What Seam finds appears here in a few minutes.${c.repositories?.length ? ` Seam is looking at: ${c.repositories.map((one) => one.repository).join(", ")}.` : ""}${c.learning ? " Next Seam learns how your system fits together." : ""}${scan.error ? html` One step did not work this time; Seam tries it again at ${hm(scan.next_at)}.` : ""}</p>${progressBar(scan)}</div></section>`;
  } else if (looked) {
    head = html`<div class="fx-state"><div class="fx-light${verdict.you ? " you" : ""}">${verdict.you ? LIGHT.you : LIGHT.good}</div><div><h1>${verdict.text}</h1><div class="fx-line"><p>${scan.error ? html`<span class="sx-status sx-warn">${icon("warn")}Look not finished</span> ` : ""}${lookWords(scan, now)}</p>${owner ? html`<form class="fx-again" method="post" action="/systems/${system.id}/look-again">${csrf(f)}<button class="sx-btn sx-btn-quiet" type="submit">Look again</button></form>` : ""}</div></div></div>`;
  } else {
    head = html`<h1>${system.name}</h1><p class="ls-sub"><span class="sx-status sx-idle">${icon("idle")}Not looked yet</span> Seam looks at it soon.</p>`;
  }
  const live = looked && system.accessLost === null;
  const askCards = [...home.asks.map((one) => askCard(f, c, one)), modelAsk && html`<section class="fx-card is-ask" id="model-card" aria-labelledby="model-q"><h3 class="fx-q" id="model-q">Seam drew a map of your system. Is it right?</h3><p class="fx-plain">Seam uses the map only after you say yes.</p><div class="fx-acts"><a class="sx-btn sx-btn-primary" href="${c.modelHref}">Is this your system?</a></div></section>`].filter(Boolean);
  const watch = home.watch;
  const SUGGEST_FIRST = 3; // a founder reads three suggestions; the rest wait behind one fold (seen live: a list of 14)
  const titles = home.suggests.map(suggestTitle);
  const suggests = home.suggests.map((one, at) => suggestCard(f, c, one, titles.filter((title) => title === titles[at]).length > 1));
  return base(f, c, {
    title: html`${system.name} · Seam`,
    body: html`<main class="sx-body fx">
  ${c.picked && html`<p class="sx-note ls-note" role="status">This shows the problems of ${c.picked} only. <a href="/systems/${system.id}/">Show all</a></p>`}
  ${system.accessLost === null && !looked && firstSteps(3)}
  ${head}
  ${scan?.error && system.accessLost === null && !looking && html`<p class="sx-note ls-note" role="status">${scan.error}</p>`}
  ${live && group("Seam asks you", "asks", askCards)}
  ${live && askRow(f)}
  ${live && group("Seam is working on", "working", home.working.map((one) => workingCard(f, c, one)))}
  ${live && group("Seam suggests", "suggests", [...suggests.slice(0, SUGGEST_FIRST), suggests.length > SUGGEST_FIRST ? more(`Show ${suggests.length - SUGGEST_FIRST} more that Seam can do`, html`<div class="fx-grp">${suggests.slice(SUGGEST_FIRST)}</div>`) : "", watch.length ? more(`Seam is watching ${watch.length} more`, html`<ul class="ls-items">${watch.map((entry) => (entry.single ? html`<li><b>${entry.single.title}</b><span class="note">${urgencyOf(entry.single.severity)}</span></li>` : html`<li><b>${entry.name}</b><span class="note">${urgencyOf(entry.severity)}. ${entry.items.length} known problem${plural(entry.items.length)}.</span></li>`))}</ul>`, true) : ""])}
  ${live && doneList(f, c.merged ?? [])}
  ${(c.learning && looked && (c.model === "learning" || c.model === null)) || c.outside ? html`<ul class="ls-calm">${c.learning && looked && (c.model === "learning" || c.model === null) ? html`<li>${icon("wait")}<span>Seam is learning how your system fits together. <a href="${c.modelHref}">See how far it is</a></span></li>` : ""}${c.outside ? html`<li>${icon("wait")}<span>${syncLine(f, c)}</span></li>` : ""}</ul>` : ""}
  ${scan === null ? "" : more("What Seam checked", html`<dl class="ls-facts">${(c.repositories?.length ?? 0) > 1 ? c.repositories.map((one) => html`<dt>Repository</dt><dd><code>${one.repository}</code>, branch ${one.branch}. <a href="/systems/${system.id}/?repository=${one.id}">Show its problems only</a></dd>`) : html`<dt>Repository</dt><dd><code>${system.repository}</code>${system.branch && html`, branch ${system.branch}`}</dd>`}${said.length ? html`<dt>Read</dt><dd><ul>${said.map((line) => html`<li>${line}</li>`)}</ul></dd>` : ""}</dl>${owner && c.unfiledCritical > 0 ? html`<div><h3>Other ways</h3><form method="post" action="/systems/${system.id}/findings/critical/issues">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">File every critical problem as an issue (${Math.min(c.unfiledCritical, c.fileAllMost)})</button></form><p class="sx-small sx-muted">An issue can be read by everyone who can read this repository's issues on ${host}.</p></div>` : ""}`, true)}
</main>`,
  });
}

// --- Ask Seam: its own tab. A real text box that always shows for the owner; when Seam cannot take a request now, the box is off and one line says why.

const EXAMPLES = ["Add a page with our opening hours", "Change the phone number in the footer", "Make the contact form send to a new address"];
const DEMO_ASK = "This is the demo, with made-up data. You cannot ask Seam for a change here.";

// Why the box is off now, or "" when it is on. The words of the month's limit and of the switch are the ones of jobs.js.
function askReason(f, c) {
  const ch = c.change;
  if (c.demo) return DEMO_ASK;
  if (f.system.accessLost !== null) return "Seam has lost access to this repository, so it cannot make a change. Home says how to start again.";
  if (!ch.on) return `${CHANGE_OFF} Ask this Seam's operator to put it in.`;
  if (ch.jobs.length > 0 && ACTIVE.includes(ch.jobs[0].state)) return "Seam is making a change now. You can ask for the next one when it is ready.";
  if (ch.used >= ch.limit) return ch.usedWords;
  return "";
}

// One request of the person: its words (they are dropped when a change ends), how far it is, and its state in plain words. A request that is ready is answered on Home.
function requestRow(f, job) {
  const d = JSON.parse(job.detail || "{}");
  const state = changeState(job);
  const words = typeof d.request === "string" && d.request !== "" ? (d.request.length > 140 ? `${d.request.slice(0, 139)}…` : d.request) : `The change asked on ${short(job.asked)}`;
  const [at, line] =
    state === "running" ? [1, html`Seam is working on it. ${subStep(job)}.`]
    : state === "merged" ? [3, `Live since ${short(mergedAt(job))}.`]
    : state === "failed" ? [1, html`Not done: ${failWords(job)}`]
    : [2, html`Ready for you. <a href="/systems/${f.system.id}/#card-${job.id}">Answer it on Home</a>`];
  return html`<li id="card-${job.id}"><p class="fx-t">${words}</p>${track(at, state === "failed")}<p class="fx-s">${line}</p></li>`;
}

const MOST_ROWS = 10;
export function appAsk(f, c) {
  const system = f.system;
  const ch = c.change;
  const mine = ch.jobs.filter((job) => job.asked_by === f.person.id && !(JSON.parse(job.detail || "{}").finding > 0)); // a change that came from a card is that card's, on Home
  const why = f.role === "owner" ? askReason(f, c) : "Only the owner of this system can ask for a change.";
  const form = html`<form method="post" action="/systems/${system.id}/change" class="fx-card fx-ask" id="ask">${csrf(f)}<fieldset${why && html` disabled`}>
<label for="ask-text" class="fx-label">What do you need changed?</label>
<textarea id="ask-text" name="request" rows="5" maxlength="${ch.most}" required>${c.keptText || ""}</textarea>
<div class="fx-eg"><span>For example</span><ul class="fx-chips">${EXAMPLES.map((one) => html`<li class="fx-chip">${one}</li>`)}</ul></div>
<label class="sx-consent"><input type="checkbox" name="consent" value="yes" required><span>${consentWords(ch.provider, ch.caps.keepDays)}</span></label>
<div class="fx-acts"><button class="sx-btn sx-btn-primary" type="submit">Ask Seam</button><span class="fx-count">${ch.used} of ${ch.limit} this month</span></div></fieldset></form>`;
  return base(f, c, {
    title: html`Ask Seam · ${system.name} · Seam`,
    body: html`<main class="sx-body fx">
  ${speak("ask", "Ask Seam for a change.", "Say what you need in your own words. Seam makes it, checks it, and asks you before it goes live.")}
  ${why && html`<p class="sx-note" role="status">${why}</p>`}
  ${f.role === "owner" && form}
  ${mine.length ? html`<section class="fx-grp" id="requests" aria-labelledby="requests-h"><h2 class="fx-h" id="requests-h">Your requests</h2><div class="fx-card"><ol class="fx-reqs">${mine.slice(0, MOST_ROWS).map((job) => requestRow(f, job))}</ol></div><p class="fx-see"><a href="/systems/${system.id}/history">See everything</a></p></section>` : f.role !== "owner" ? "" : html`<section class="fx-grp" id="requests" aria-labelledby="requests-h"><h2 class="fx-h" id="requests-h">Your requests</h2><p class="fx-plain">You asked for nothing here yet. What you ask shows here, with how far it is. What Seam suggested is on <a href="/systems/${system.id}/">Home</a>.</p></section>`}
</main>`,
  });
}

// --- Settings and the full log, in the style of Home.

// Limits and cost: what a change costs, the money caps and the changes a month, for an owner of a Seam that makes changes.
function limits(f, c) {
  const ch = c.change;
  if (f.role !== "owner" || !ch?.on) return "";
  const active = ch.jobs.length > 0 && ACTIVE.includes(ch.jobs[0].state);
  const costed = ch.jobs.filter((job) => !ACTIVE.includes(job.state) && job.cost > 0);
  return html`<section class="fx-grp" id="limits" aria-labelledby="limits-h"><h2 class="fx-h" id="limits-h">Limits and cost</h2><div class="fx-card"><dl class="ls-facts"><dt>Who pays</dt><dd>The operator of this Seam pays. One change costs at most ${money(ch.caps.job)}.</dd><dt>Changes a month</dt><dd>Each person can ask for ${ch.limit} changes a month. You used ${ch.used}.</dd><dt>Money limits</dt><dd>Today: ${money(ch.spent.today)} of ${money(ch.caps.day)}. In all: ${money(ch.spent.all)} of ${money(ch.caps.all)}.${active ? ` A change that is running counts as ${money(ch.caps.job)} until it ends; then Seam shows what it really cost.` : ""}</dd>${costed.length ? html`<dt>What changes cost</dt><dd><ul>${costed.map((job) => html`<li>${short(job.asked)}: ${money(job.cost)}</li>`)}</ul></dd>` : ""}<dt>How a change is made</dt><dd>An AI agent of ${ch.provider} makes the change in a sandbox that can only read your code. Seam writes the changed files on a branch of its own.</dd></dl></div></section>`;
}

// The full log: every line, newest first, with the download. The same on Settings and on its own page.
const logList = (c) =>
  c.events.length
    ? html`<ol class="fx-log">${c.events.map((event) => html`<li><span>${event.what}</span><span class="fx-when">${dateFormat(new Date(event.at), "j M Y, H:i")} UTC · ${event.who} · ${event.cost ? html`$${event.costDollars}` : "no cost"}</span></li>`)}</ol>`
    : html`<p class="fx-plain">Nothing has happened yet.</p>`;
const download = html`<button class="sx-btn" type="button" data-print>${icon("download")}Download all</button>`;

export function appHistory(f, c) {
  return base(f, c, {
    title: html`The full log · ${f.system.name} · Seam`,
    body: html`<main class="sx-body fx">
  ${speak("log", "The full log.", "Everything done here, by whom, at what cost. Newest first.")}
  <div class="fx-acts">${download}<a class="sx-btn sx-btn-quiet" href="/systems/${f.system.id}/settings">Back to Settings</a></div>
  <section class="fx-card" aria-label="Every line of the log">${logList(c)}</section>
</main>`,
  });
}

const fold = (summary, body) => html`<details class="fx-more"><summary>${summary}</summary><div class="fx-detail">${body}</div></details>`;
const set = (title, line, extra = "") => html`<div class="fx-set"><div class="fx-row"><h3 class="fx-t">${title}</h3><div class="fx-s">${line}</div></div>${extra}</div>`;

// What Seam keeps, in words that the code of Seam makes true: graphs and facts, never the source code (the privacy page has the full list).
const KEEPS = "Seam keeps what it found, and its picture of your system: names and paths, never your source code. It also keeps the first 1,500 characters of each README.";

function repositoriesCard(f, c) {
  const system = f.system;
  const rows = c.learn?.repositories ?? [];
  const list = c.learn
    ? html`<ul class="fx-people">${rows.map((one) => html`<li><b>${one.repository}</b><span class="fx-s">Branch ${one.branch}${one.reason && html` · ${one.reason}`}${one.staging && html` · Staging branch: ${one.staging}`}</span>${c.owner && one.id > 0 ? html`<div class="fx-acts">${fold("Change branch", html`<form method="post" action="/systems/${system.id}/settings/repositories/${one.id}/branch" class="sx-form">${csrf(f)}<label for="branch-${one.id}">Which branch is live in production?</label><input id="branch-${one.id}" name="branch" type="text" maxlength="100" required value="${one.branch}"><button class="sx-btn sx-btn-small" type="submit">Save</button></form>`)}${rows.length > 1 ? html`<form method="post" action="/systems/${system.id}/settings/repositories/${one.id}/remove">${csrf(f)}<button class="sx-btn sx-btn-small sx-btn-danger" type="submit" aria-label="Remove ${one.repository} from this system">Remove</button></form>` : ""}</div>` : ""}</li>`)}</ul>${c.owner && system.accessLost === null && rows.length < c.learn.most ? html`<p><a class="sx-btn sx-btn-small" href="/systems/connected?add=${system.id}">Add another repository</a></p>` : ""}`
    : html`<p class="fx-s">${system.repository}</p>`;
  return set("Repositories", list, fold("What Seam keeps", html`<p>Seam reads what this system is built from through its application on ${f.host}. ${KEEPS}</p>${c.learn && html`<p>A system holds one to ${c.learn.most} repositories. Seam reads each one in its look, and an issue or a fix is made in the first one.</p>`}`));
}

export function appSettings(f, c) {
  const system = f.system;
  const host = f.host;
  const owner = c.owner;
  const people = html`<ul class="fx-people">${c.people.map((part) => html`<li><b>${part.personId === f.person.id ? "You" : part.login}</b><span class="fx-s">${part.roleDisplay} · ${part.role === "owner" ? "approves money, business rules and going live" : part.role === "admin" ? "approves fixes and changes" : `approves code changes on ${host}`}</span>${owner && (part.role === "reviewer" || part.role === "admin") ? html`<form method="post" action="/systems/${system.id}/settings/role">${csrf(f)}<input type="hidden" name="person" value="${part.personId}"><button class="sx-btn sx-btn-small" type="submit" name="role" value="${part.role === "admin" ? "reviewer" : "admin"}" aria-label="${part.role === "admin" ? "Make reviewer" : "Make admin"}: ${part.login}">${part.role === "admin" ? "Make reviewer" : "Make admin"}</button></form>` : ""}</li>`)}</ul>${owner ? html`<form method="post" action="/systems/${system.id}/settings/invite">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">Invite someone</button></form>` : ""}`;
  return base(f, c, {
    title: html`Settings · ${system.name} · Seam`,
    body: html`<main class="sx-body fx">
  ${speak("gear", "Settings.", `Who and what is connected to ${system.name}.`)}
  ${c.problem && html`<p class="sx-note" role="alert">${c.problem}</p>`}
  ${inviteLink(c)}
  <section class="fx-grp" id="system" aria-labelledby="system-h"><h2 class="fx-h" id="system-h">This system</h2><div class="fx-card">
    ${set("Name", system.name, owner ? fold("Change", html`<form method="post" action="/systems/${system.id}/settings/name" class="sx-form">${csrf(f)}<label for="name">What should we call this system?</label><input id="name" name="name" type="text" maxlength="80" required value="${system.name}"><button class="sx-btn sx-btn-small" type="submit">Save</button></form>`) : "")}
    ${set("People", people)}
    ${repositoriesCard(f, c)}
  </div></section>
  ${limits(f, c)}
  <section class="fx-grp" id="log" aria-labelledby="log-h"><h2 class="fx-h" id="log-h">The full log</h2><div class="fx-card"><div class="fx-row"><p class="fx-s">Everything done here, by whom, at what cost. Newest first.</p><div class="fx-act">${download}</div></div>${fold("Show every line", logList(c))}</div></section>
  <section class="fx-grp" id="needs" aria-labelledby="needs-h"><h2 class="fx-h" id="needs-h">What Seam does not need</h2><div class="fx-card">
    ${set("AI account", `Seam's daily look uses no AI, and it asks for no AI account and no key. A change uses the AI account of this Seam's operator, with ${MODEL.agents.provider}.`)}
    ${set("Messages", "Seam sends no messages yet. Later: e-mail, weekly; at once only for a live problem, a spending limit reached, or work blocked for a day.")}
    ${set("Cloud access", "Seam never gets a key to your cloud.")}
  </div></section>
  <section class="fx-grp" id="remove" aria-labelledby="remove-h"><h2 class="fx-h" id="remove-h">Remove Seam</h2><div class="fx-card">
    <p class="fx-plain">Seam stops looking at this repository and deletes its copy of the findings. The repository stays given to Seam's application on ${host} until you take it out there, on ${c.app.connect ? html`<a href="${c.app.connect}" rel="noopener noreferrer">the application's page on ${host}</a>` : html`the application's page on ${host}`} (Configure). While it stays given, Check what ${host} gives Seam, on Your systems, brings it back as a new system, looked at from the start.</p>
    ${owner ? fold("Remove Seam", html`<form method="post" action="/systems/${system.id}/settings/remove" class="sx-form">${csrf(f)}<label><input type="checkbox" name="sure" value="yes" required> Delete Seam's copy of the findings of ${system.name}. This cannot be undone.</label><button class="sx-btn sx-btn-small sx-btn-danger" type="submit">Remove Seam</button></form>`) : ""}
  </div></section>
  <section class="fx-grp" id="tour" aria-labelledby="tour-h"><h2 class="fx-h" id="tour-h">New to Seam?</h2><div class="fx-card"><div class="fx-row"><p class="fx-s"><a href="/how-seam-works">How Seam works</a>: the same steps, on one page.</p><div class="fx-act"><form method="post" action="/tour" class="sx-tour-again">${csrf(f)}<input type="hidden" name="back" value="/systems/${system.id}/"><button class="sx-btn" type="submit" name="to" value="again">Show me around again</button></form></div></div></div></section>
</main>`,
  });
}
