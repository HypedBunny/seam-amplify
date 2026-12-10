// The pages, written as the templates of control/templates/ render them, markup and spaces alike,
// so that control/static/ serves them unchanged. Each function takes the frame (what every page
// knows: the Git host's name, the person, the system, the role, and the form token) and the
// view's values, and gives a fragment of `html`: every value in it is text.

import { DEMO_HOST_ID, DEMO_SIGNED_IN, DEMO_WORDS } from "./demo.js";
import { contactBody, contactCard } from "./pages-contact.js";
import { MERGE_WORDS, MODEL, REPOSITORY_APP } from "./facts.js";
import { html } from "./html.js";
import { shellPage, stageMap } from "./shell.js";
import { dateFormat, pluralize, quote } from "./py.js";

const SVG = {
  tick: (cls) => html`<svg class="sx-i${cls ? html` ${cls}` : ""}" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>`,
  cross: (cls) => html`<svg class="sx-i${cls ? html` ${cls}` : ""}" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>`,
  send: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 8.2l11-5.2-4.4 11-2.1-4.4z"/></svg>`,
  bad: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.3 1.5h5.4l3.8 3.8v5.4l-3.8 3.8H5.3l-3.8-3.8V5.3z"/><path d="M8 4.8v3.6M8 11v.1"/></svg>`,
  warn: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2l6.5 11.5h-13z"/><path d="M8 6.5v3.2M8 11.6v.1"/></svg>`,
  good: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M5 8.3l2 2 4-4.3"/></svg>`,
  wait: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.5V8l2.5 1.5"/></svg>`,
  idle: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke-dasharray="2 2"/></svg>`,
  checked: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="3"/><path d="M5 8.3l2 2 4-4.3"/></svg>`,
  open: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4"/></svg>`,
  plus: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>`,
  download: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5v8M4.5 7.5L8 11l3.5-3.5M3 13.5h10"/></svg>`,
  account: () => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.5" r="2.7"/><path d="M2.5 14c.7-2.8 2.9-4.3 5.5-4.3s4.8 1.5 5.5 4.3"/></svg>`,
};

// {% include "_icon.html" with i=... %}: the template ends with a new line, and so does its output.
// Each icon is made once: a page with thousands of findings writes the same few fragments.
const ICONS = new Map();
export const icon = (i, cls = "") => {
  const key = `${i} ${cls}`;
  let made = ICONS.get(key);
  if (made === undefined) {
    made = html`${SVG[i](cls)}
`;
    ICONS.set(key, made);
  }
  return made;
};

// A disclosure of the lighter screens: the detail one press away. `flat` is the one at the foot of a page, outside a card.
export const more = (summary, body, flat = false) => html`<details class="ls-more${flat ? " ls-flat" : ""}"><summary>${icon("open")}${summary}</summary><div class="ls-more-body">${body}</div></details>`;

export const csrf = (f) => html`<input type="hidden" name="csrfmiddlewaretoken" value="${f.csrf()}">`;
export const plural = (count, arg) => pluralize(count, arg);
// The first line of a screen, as Home speaks it: a sign (the light), one sentence, and a quiet line under it.
const SIGN = (paths) => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
export const LIGHT = {
  you: SIGN(html`<path d="M12 7v6"/><path d="M12 17h.01"/>`),
  good: SIGN(html`<path d="M5 12.5l4.5 4.5L19 7.5"/>`),
  house: SIGN(html`<path d="M4 9l8-5 8 5v10H4z"/><path d="M10 19v-5h4v5"/>`),
  gear: SIGN(html`<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>`),
  log: SIGN(html`<path d="M5 6h14M5 12h14M5 18h9"/>`),
  plus: SIGN(html`<path d="M12 5v14M5 12h14"/>`),
  ask: SIGN(html`<path d="M5 5h14v10h-8l-4 4v-4H5z"/>`),
};
export const speak = (sign, title, line = "") => html`<div class="fx-state"><div class="fx-light${sign === "you" ? " you" : ""}">${LIGHT[sign]}</div><div><h1>${title}</h1>${line && html`<p>${line}</p>`}</div></div>`;
const dmy = (when) => dateFormat(when, "j M Y");
const hm = (when) => dateFormat(when, "H:i");


// The demo's banner on every page, and on Home what to try (the visitor presses nothing that writes): at most three things.
const DEMO_STEPS = Object.freeze(["Press What exactly is this? on a card to see the detail.", "Open Ask Seam to see where you ask for a change.", "Open Your system to see the tools your system depends on."]);
const demoNote = (f, c) => html`<div class="fx-notes"><div class="fx-demo" role="note"><p>${f.canReturn ? DEMO_SIGNED_IN : DEMO_WORDS}</p>${f.canReturn ? html`<form method="post" action="/demo/leave" class="sx-inline">${csrf(f)}<button class="sx-btn" type="submit">Back to your systems</button></form>` : html`<a class="sx-btn" href="/">Back to the home page</a>`}</div>
${c.place === "home" && html`<section class="fx-card fx-try" aria-labelledby="try-title"><h2 class="fx-q" id="try-title">What to try</h2><ol>${DEMO_STEPS.map((step) => html`<li>${step}</li>`)}</ol><div class="fx-acts"><a class="sx-btn sx-btn-primary" href="/try">Use your own repositories</a></div></section>
`}</div>`;

// The message that a press left (views.js `tell`), as one toast above the page. It is in the page, so it shows without scripts: seam.js
// only adds the close button and, for an info, the 10 seconds. An error is red with role "alert" and stays until it is closed. It links to
// the element it is about when this page has that element.
const toast = (c, body) => {
  if (!c.said) return "";
  const error = c.saidKind === "error";
  const here = Boolean(c.saidAt) && body.text.includes(` id="${c.saidAt}"`);
  return html`<div class="sx-toasts"><div id="sx-toast" class="sx-toast${error ? " is-error" : ""}" role="${error ? "alert" : "status"}"${error ? "" : html` data-seconds="10"`}><p>${c.said}${here && html` <a href="#${c.saidAt}">Show where</a>`}</p><button class="sx-toast-close" type="button" aria-label="Close this message" hidden><svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg></button></div></div>`;
};

export function base(f, c, { title, top, nav, body }) {
  const toasts = toast(c, body);
  if (f.shell) {
    const notes = html`${f.person && f.person.hostId === DEMO_HOST_ID && demoNote(f, c)}${c.contactAsk === true && contactCard(f)}`;
    return shellPage(f, c, { title, top: top && html`<div class="sh-strip">${top}</div>`, plain: nav === "", body, notes, toasts, tail: tourNote(f, c), card: tourCard(f, c) });
  }
  const person = f.person;
  const system = f.system;
  const place = c.place ?? "";
  const topBlock =
    top !== undefined
      ? top
      : person && html`<a class="sx-switch" href="/systems/"><span class="sx-switch-txt"><span class="sx-switch-org">${person.login}</span><span class="sx-switch-sys">${system ? system.name : "All systems"}</span></span></a>`;
  const navBlock =
    nav !== undefined
      ? nav
      : person &&
        html`<nav class="sx-nav" aria-label="Places"><a href="/systems/"${place === "systems" && html` aria-current="page"`}>Systems</a>${system && f.role !== "invited" && html`<a href="/systems/${system.id}/"${place === "home" && html` aria-current="page"`}>Home</a>${system.via === "app" && (f.role === "owner" || f.role === "reviewer") && html`<a href="/systems/${system.id}/change"${place === "change" && html` aria-current="page"`}>Ask for a change</a>`}<a href="/systems/${system.id}/history"${place === "history" && html` aria-current="page"`}>History</a><a href="/systems/${system.id}/settings"${place === "settings" && html` aria-current="page"`}>Settings</a>`}</nav>`;
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="/static/seam.css">
<link rel="stylesheet" href="/static/page.css">
<link rel="icon" type="image/png" sizes="32x32" href="/static/icon-32.png">
<link rel="apple-touch-icon" sizes="256x256" href="/static/icon-256.png">
<script src="/static/seam.js" defer></script>
</head>
<body${c.refresh && html` data-refresh="20"`}${c.wait && html` data-refresh="5" data-refresh-most="120"`}${c.reload && html` data-refresh="60"`}${c.go && html` data-go="${c.go}"`}>
<div class="seam-ui">${toasts}<section class="sx-screen"><div class="sx-frame">
<header class="sx-top"><span class="sx-brand"><img class="sx-logo" src="/static/seam-mark.png" width="34" height="34" alt=""><span class="sx-word">seam</span></span>
${topBlock}
<div class="sx-top-end">${person && html`<span class="sx-chip"><span class="sx-chip-lbl">This month</span><b>$0</b></span><form method="post" action="/sign-out" class="sx-out">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">${icon("account")}Sign out</button></form>`}</div></header>
${navBlock}
${person && person.hostId === DEMO_HOST_ID && demoNote(f, c)}${c.contactAsk === true && contactCard(f)}${body}${tourNote(f, c)}
</div></section>${tourCard(f, c)}</div>
</body>
</html>
`;
}

// --- The first-time tour (SEAM-ONBOARD-1): one step at a time on the real pages, with the repository
// application only (f.tour is null otherwise: the old way has no tour). A page holds the steps that
// belong to it, when one of them is the stored step or a later one; a step of a system's page belongs
// there after Seam's first look. The page script shows the first from the stored one whose element is
// on the page; the earlier ones are there for Back. Back, Next and Skip
// post the form: the policy lets a page call nothing, and the state is the person's, on the server.
export const TOUR = Object.freeze([
  { title: "Seam speaks first", places: ["home"], afterLook: true, target: ".fx-state h1", words: () => "The first line says if something waits for your yes. Seam looks again every day." },
  { title: "Seam asks you", places: ["home"], afterLook: true, target: "#asks", words: (host) => `Press Yes, put it live for a fix that is ready. Nothing goes live until an owner or admin says yes, or a person puts it live on ${host}.` },
  { title: "Ask Seam", places: ["home"], afterLook: true, target: '.sh-nav a[href$="/change"]', words: () => "Open the Ask Seam tab to ask for a change in your own words. Seam makes it, checks it, and asks you before it goes live." },
  { title: "Seam suggests", places: ["home"], afterLook: true, target: "#suggests", words: () => "Press Let Seam do it on a suggestion. Seam makes the change, and it asks you again before it goes live." },
  { title: "Your system", places: ["home"], afterLook: true, target: '.sh-nav a[href$="/model"]', words: () => "Your system shows what you run and the tools it depends on. Settings holds the people, the limits and the full log." },
]);

// The steps of this page, and the first from the stored one on; null when the page has no step for now.
function tourHere(f, c) {
  if (f.tour === null || f.tour === undefined) return null;
  const here = TOUR.map((step, n) => ({ ...step, n })).filter((step) => step.places.includes(c.place) && (!step.afterLook || (c.scan?.finished ?? null) !== null));
  const next = here.find((step) => step.n >= f.tour); // the earlier steps of the page stay, for Back
  return next === undefined ? null : { here, next };
}

// Without scripts the card stays hidden: this note, in the page's frame, leads to the tour as one page.
const tourNote = (f, c) => (tourHere(f, c) === null ? "" : html`<noscript><p class="sx-note sx-tour-note">New to Seam? <a href="/how-seam-works">Read how Seam works</a>.</p></noscript>`);

// The card: outside the page's size container, so that it is fixed to the screen.
function tourCard(f, c) {
  const found = tourHere(f, c);
  if (found === null) return "";
  const { here, next } = found;
  return html`<form method="post" action="/tour" id="sx-tour" class="sx-tour" role="dialog" aria-modal="false" aria-labelledby="tour-${next.n}" data-at="${f.tour}" data-last="${TOUR.length - 1}" hidden>${csrf(f)}<input type="hidden" name="back" value="${f.path}">
${here.map((step) => html`<div class="sx-tour-step" data-step="${step.n}" data-target="${step.target}" hidden><p class="sx-tour-count">Step ${step.n + 1} of ${TOUR.length}</p><h2 id="tour-${step.n}" tabindex="-1">${step.title}</h2><p>${step.words(f.host)}</p></div>`)}
<div class="sx-actions"><button class="sx-btn sx-btn-quiet sx-btn-small" type="submit" name="to" value="" data-tour-back>Back</button><button class="sx-btn sx-btn-small sx-tour-next" type="submit" name="to" value="" data-tour-next>Next</button><button class="sx-btn sx-btn-quiet sx-btn-small" type="submit" name="to" value="skipped" data-tour-skip>Skip the tour</button></div></form>`;
}

// The tour as one page, for a browser without scripts and for anyone who wants it again: the same steps, with links.
export function howSeamWorks(f, c) {
  const s = c.system;
  const home = s ? [[`/systems/${s.id}/`, `Open ${s.name}`]] : [["/systems/", "Connect a repository first, on Your systems"]];
  const links = [home, s ? [[`/systems/${s.id}/#asks`, "Open what Seam asks you"]] : home, s ? [[`/systems/${s.id}/change`, "Open Ask Seam"]] : home, s ? [[`/systems/${s.id}/#suggests`, "Open what Seam suggests"]] : home, s ? [[`/systems/${s.id}/model`, "Open Your system"], [`/systems/${s.id}/settings`, "Open Settings"]] : home];
  return base(f, c, {
    title: "How Seam works · Seam",
    body: html`<main class="sx-body fx">
  ${speak("house", "How Seam works.", `The tour of Seam in ${TOUR.length} steps, on one page. Each step says where to find it.`)}
  <form method="post" action="/tour" class="sx-tour-again">${csrf(f)}<input type="hidden" name="back" value="${s ? `/systems/${s.id}/` : "/systems/"}"><button class="sx-btn sx-btn-primary" type="submit" name="to" value="again">Start the tour again</button></form>
  <section class="fx-grp" id="steps" aria-labelledby="steps-h"><h2 class="fx-h" id="steps-h">The steps</h2><ol class="fx-steps">${TOUR.map((step, n) => html`<li class="fx-card"><h3 class="fx-t">${step.title}</h3><p class="fx-plain">${step.words(f.host)}</p>${links[n].length ? html`<p class="fx-acts">${links[n].map(([href, words]) => html`<a href="${href}">${words}</a>`)}</p>` : ""}</li>`)}</ol></section>
</main>`,
  });
}

// --- The landing page and the plain page of an account off the list.

// What follows the sign-in, in the founder's order (the sign-in page, in the application's way).
export const nextSteps = (host) => [`Sign in with ${host}.`, "Pick your repositories.", "Seam looks and learns. You decide."];

export function landing(f, c) {
  const inner = html`<div class="sx-head"><h1>${c.app ? `Sign in with ${f.host} to start.` : "Find out how old and how safe your system is."}</h1><p class="sx-lead">${c.app ? "Then you pick the repositories of your system. Seam looks at them at once." : "About ten minutes."}</p></div>
  ${c.problem && html`<p class="sx-note">${c.problem}</p>`}
  ${
    c.turnstile
      ? html`<form method="post" action="/sign-in/start" class="sx-actions sx-signin-check">${csrf(f)}${c.next && html`<input type="hidden" name="next" value="${c.next}">`}<div class="cf-turnstile" data-sitekey="${c.turnstile}" data-action="signin"></div><button class="sx-btn sx-btn-primary" type="submit">Start with ${f.host}</button></form><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`
      : html`<div class="sx-actions"><a class="sx-btn sx-btn-primary" href="/sign-in/start${c.next && html`?next=${quote(c.next, "")}`}">Start with ${f.host}</a></div>`
  }
  <p class="sx-small sx-muted">${c.app ? html`Seam asks ${f.host} who you are and stores no password. On the repositories you pick, Seam's application reads the code and what each system is built from, and files issues and opens pull requests when you ask. ${MERGE_WORDS}` : html`Seam asks ${f.host} who you are. Seam stores no password, and never gets your code from ${f.host}: at most, if you choose, it sees the names of the repositories you show it.`}</p>`;
  return base(f, c, {
    title: "Seam: how old and how safe is your system?",
    // With the page shell, the sign-in page also shows the platform's four stages, as the product's left column draws them.
    body: f.shell
      ? html`<main class="sx-body sh-signin"><div class="sh-signin-main">
  ${inner}
</div>${c.app ? html`<div class="sh-sign sh-next" role="group" aria-labelledby="next-title"><h2 id="next-title">What happens next</h2><ol>${nextSteps(f.host).map((step) => html`<li>${step}</li>`)}</ol></div>` : html`<div class="sh-sign" role="group" aria-label="The four stages of Seam">${stageMap(f.shell.learn)}</div>`}</main>`
      : html`<div class="sx-body">
  ${inner}
</div>`,
  });
}

export function notListed(f, c) {
  return base(f, c, {
    title: "Seam: this account may not use this Seam",
    body: html`<div class="sx-body">
  <div class="sx-head"><h1>This account may not use this Seam.</h1></div>
  <p>Only the ${f.host} accounts that the owner of this Seam has put on its list may sign in. This account is not on it${c.wasIn && " any more, so you have been signed out"}.</p>
  <p>If it should be, tell the owner this account's number on ${f.host}: <b>${c.number}</b>. The number, not the name, goes on the list.</p>
</div>`,
  });
}

// --- The Systems list, adding a system, and code elsewhere.

// SEAM-UX-1: the first run as three steps, the current one marked in words (2: connect, 3: the first look).
export const firstSteps = (now) =>
  html`<ol class="fx-track is-three" aria-label="Your first steps">${["Sign in", "Pick your repositories", "Seam looks and learns"].map((name, at) => html`<li class="${at + 1 < now ? "did" : at + 1 === now ? "now" : ""}"${at + 1 === now && html` aria-current="step"`}>${name}</li>`)}</ol>`;

const problems = (look) => (look.critical ? html`<span class="sx-status sx-bad">${icon("bad")}${look.critical} critical, ${look.problems} problem${plural(look.problems)}</span>` : look.problems ? html`<span class="sx-status sx-warn">${icon("warn")}${look.problems} problem${plural(look.problems)}</span>` : html`<span class="sx-status sx-good">${icon("good")}No known problem</span>`);

// Your systems, with Seam's application kept: Seam speaks first, then one card for each system with the verdict of its Home in short and
// the one way in. The old way (no application) keeps the list below, byte for byte.
function fleet(f, c) {
  const rows = c.rows;
  const needs = (row) => (row.look ? row.look.things > 0 : row.needs > 0);
  const waits = (row) => (row.look ? row.look.waiting > 0 : false);
  const line = (row) => (row.look ? row.look.line : row.needs ? "Open it to see what to do." : `Check-up: ${row.state.toLowerCase()}.`);
  const card = (row) => html`<section class="fx-card${waits(row) ? " is-ask" : ""}" aria-labelledby="sys-${row.system.id}"><div class="fx-row"><h3 class="fx-t" id="sys-${row.system.id}"><a href="/systems/${row.system.id}/">${row.system.name}</a></h3><p class="fx-s">${line(row)}</p><div class="fx-act"><a class="sx-btn${waits(row) ? " sx-btn-primary" : ""}" href="/systems/${row.system.id}/" aria-label="Open ${row.system.name}">Open</a></div></div></section>`;
  const head = rows.length ? (c.needing ? speak("you", `${c.needing} of ${rows.length} system${plural(rows.length)} ${rows.length === 1 ? "needs" : "need"} you.`) : speak("good", "All good. Nothing needs you.")) : speak("plus", "Connect your first system.", "Seam reads what your system is built from and checks it every day.");
  return base(f, c, {
    title: "Your systems · Seam",
    body: html`<main class="sx-body fx">
  ${head}
  ${rows.length ? html`<section class="fx-grp" id="systems" aria-labelledby="systems-h"><h2 class="fx-h" id="systems-h">Your systems</h2>${rows.map(card)}</section>
  <p class="fx-see"><a class="sx-btn sx-btn-quiet" href="/systems/add">${icon("plus")}Add a system</a></p>` : html`${firstSteps(2)}${promisePanel(f, c.connect)}
  <p class="fx-see"><a class="sx-btn sx-btn-quiet" href="/systems/add">${icon("plus")}Add a system by hand</a></p>`}
</main>`,
  });
}

export function systems(f, c) {
  if (c.ready) return fleet(f, c);
  const rows = c.rows;
  const wrap = c.ready ? "main" : "div"; // a landmark on the pages of the application; the old way reads as before
  return base(f, c, {
    title: "Your systems · Seam",
    body: html`<${wrap} class="sx-body">
  <div class="sx-section-head">
    <div class="sx-head"><h1>Your systems</h1><div class="sx-summary">${c.needing ? html`<span><b>${c.needing} need${plural(c.needing, "s,")} you</b></span>` : ""}<span class="sx-muted">${rows.length} system${plural(rows.length)} · ${dateFormat(c.today, "l j M Y")}</span></div></div>
    ${
      c.ready
        ? html`<div class="sx-actions">${rows.length ? html`<a class="sx-btn sx-btn-primary" href="${c.connect}" rel="noopener noreferrer">${icon("plus")}Connect Seam to your repositories</a>` : ""}<a class="sx-btn" href="/systems/connected">Check what ${f.host} gives Seam</a><a class="sx-btn sx-btn-quiet" href="/systems/add">Add a system by hand</a></div>
    <p class="sx-small sx-muted">If Seam's application is installed on ${f.host} already and your repository is still picked there, ${f.host} does not send you back to Seam. Then press Check what ${f.host} gives Seam: Seam reads the repositories you gave it and adds the ones it does not have.</p>`
        : c.connect
          ? html`<div class="sx-actions"><a class="sx-btn sx-btn-primary" href="${c.connect}" rel="noopener noreferrer">${icon("plus")}Connect a repository</a><a class="sx-btn" href="/systems/add">Add a system</a></div>`
          : html`<a class="sx-btn" href="/systems/add">${icon("plus")}Add a system</a>`
    }
  </div>
  ${c.ready && !rows.length && firstSteps(2)}${c.ready && (rows.length ? html`<details class="sx-detail"><summary>${icon("open")}What Seam can and cannot do with this access</summary><div class="sx-detail-body">${promise()}</div></details>` : promisePanel(f, c.connect))}${
    rows.length
      ? html`<ul class="sx-sys-list">
    <li class="sx-sys sx-sys-head" aria-hidden="true"><span>System</span><span>Stage</span><span>Health</span><span>This month</span><span></span></li>
    ${rows.map(
      (row) => html`<li class="sx-sys">
      <div class="sx-sys-name"><a href="/systems/${row.system.id}/">${row.system.name}</a><span class="sx-small sx-muted">${row.system.repository}</span></div>
      ${
        row.look
          ? html`<div class="sx-sys-cell"><span class="sx-sys-lbl">Stage</span><span>Security · ${row.look.lost ? `no longer given to Seam on ${f.host}` : row.look.looking ? "looking now" : row.look.finished ? `last looked ${dateFormat(new Date(row.look.finished), "j M Y, H:i")}` : "not looked yet"}</span></div>
      <div class="sx-sys-cell"><span class="sx-sys-lbl">Health</span>${row.look.lost ? html`<span class="sx-status sx-idle">${icon("idle")}Not watched</span>` : row.look.finished && !row.look.looking ? problems(row.look) : html`<span class="sx-status sx-good">${icon("good")}Watched every day</span>`}</div>`
          : html`<div class="sx-sys-cell"><span class="sx-sys-lbl">Stage</span><span>Check-up · ${row.state.toLowerCase()}</span></div>
      <div class="sx-sys-cell"><span class="sx-sys-lbl">Health</span><span class="sx-status sx-idle">${icon("idle")}Not watched yet</span></div>`
      }
      <div class="sx-sys-cell"><span class="sx-sys-lbl">This month</span><span><b>$0</b> <span class="sx-muted">free</span></span></div>
      <div class="sx-sys-go">${row.look?.critical ? html`<span class="sx-needs-tag">Needs you: ${row.look.critical} critical problem${plural(row.look.critical)}</span>` : row.needs ? html`<span class="sx-needs-tag">Needs you: ${row.needs}</span>` : html`<span class="sx-small sx-muted">Nothing needed</span>`}</div></li>`,
    )}
  </ul>`
      : c.ready
        ? ""
        : html`<p class="sx-note">You have no system in Seam yet. Add one to get its free quick check.</p>`
  }
  ${c.ready && html`<p class="sx-small sx-muted">Seam's daily look, its issues and "Fix this" cost you nothing. "Ask for a change" is paid by this Seam's operator.</p>`}${(!c.ready || rows.some((row) => !row.look)) && html`<p class="sx-small sx-muted">The quick check is free. AI work, in later stages, is paid to your own AI provider; Seam never sees or marks up that bill.</p>`}
</${wrap}>`,
  });
}

// The typed address: the form of control/templates/add.html, as it is. `primary`: its button is the page's one primary button.
const typedForm = (f, values, primary = true) => html`<form method="post" action="/systems/add" class="sx-panel sx-form">${csrf(f)}
    <label for="name">What should we call this system?</label><input id="name" name="name" type="text" maxlength="80" required value="${values.name}">
    <label for="repository">Where is its code? Give the repository's address on ${f.host}.</label><input id="repository" name="repository" type="text" maxlength="200" required value="${values.repository}">
    <label for="branch">Its main branch</label><input id="branch" name="branch" type="text" maxlength="100" required value="${values.branch}">
    <div class="sx-actions"><button class="sx-btn${primary ? html` sx-btn-primary` : ""}" type="submit">Next: the promise</button><a class="sx-btn sx-btn-quiet" href="/systems/elsewhere">My code isn't on ${f.host}</a></div>
  </form>`;

// The typed address under More, where the list comes first (JavaScript only).
const typedUnderMore = (f, values, open) => html`<details class="sx-detail"${open && html` open`}><summary>${icon("open")}More: give the repository's address yourself</summary><div class="sx-detail-body">
  ${typedForm(f, values, false)}
  </div></details>`;

export function add(f, c) {
  const values = c.values;
  if (c.ready) {
    // SEAM-APP: connecting comes first; the setup file stays, under the earlier way, for those who want it.
    return base(f, c, {
      title: "Add a system · Seam",
      body: html`<main class="sx-body fx">
  ${speak("plus", "Add a system.", "Seam makes one system of the repositories you pick, looks at it at once, and then looks every day. For a second system, connect again.")}
  ${c.problem && html`<p class="sx-note" role="alert">${c.problem}</p>`}
  ${promisePanel(f, c.connect)}
  <div class="fx-card"><details class="fx-more"><summary>${f.host} did not send you back to Seam?</summary><div class="fx-detail"><p>If Seam's application is installed on ${f.host} already and your repository is still picked there, ${f.host} does not send you back to Seam. Then press <a href="/systems/connected">Check what ${f.host} gives Seam</a>: Seam reads the repositories you gave it and adds the ones it does not have.</p></div></details>
  <details class="fx-more"${c.problem && html` open`}><summary>The earlier way: add a setup file to the repository yourself</summary><div class="fx-detail">
  <p>Seam then runs inside your own ${f.host}, from a file you commit, and scans nothing by itself.</p>
  <div class="sx-actions"><a class="sx-btn" href="/systems/add/choose">Choose from my repositories</a></div>
  ${typedForm(f, values, false)}
  </div></details></div>
</main>`,
    });
  }
  return base(f, c, {
    title: "Add a system · Seam",
    body: c.connect
      ? html`<div class="sx-body">
  <div class="sx-head"><h1>Add a system</h1><p class="sx-lead">Choose one of your repositories on ${f.host}. Seam reads the code where it is, inside your own ${f.host}; Seam's website never holds it.</p></div>
  ${c.problem && html`<p class="sx-note" role="alert">${c.problem}</p>`}
  <div class="sx-actions"><a class="sx-btn sx-btn-primary" href="/systems/add/choose">Choose from my repositories</a><a class="sx-btn" href="${c.connect}" rel="noopener noreferrer">Connect a repository</a></div>
  <p class="sx-small sx-muted">"Connect" opens ${f.host}'s own page, where you choose which repositories Seam may see. Seam sees their names, never their code.</p>
  ${typedUnderMore(f, values, Boolean(c.problem))}
  <p class="sx-small sx-muted">One system has one repository in this first version.</p>
</div>`
      : html`<div class="sx-body">
  <div class="sx-head"><h1>Add a system</h1><p class="sx-lead">Seam reads the code where it is, inside your own ${f.host}. Seam's website never holds your code.</p></div>
  ${c.problem && html`<p class="sx-note" role="alert">${c.problem}</p>`}
  ${typedForm(f, values)}
  <p class="sx-small sx-muted">Seam does not look at your ${f.host} to find this: it has no permission there. One system has one repository in this first version.</p>
</div>`,
  });
}

// The list of repositories that a person let Seam see (JavaScript only). Every name is the host's
// text: shown as text, never in an address but as a field of a form that /systems/add checks again.
export function choose(f, c) {
  const listed = c.listed ?? { installations: [], chosen: null, repositories: [], page: 1, more: false };
  const chosen = listed.chosen;
  const host = f.host;
  return base(f, c, {
    title: "Choose a repository · Seam",
    body: html`<div class="sx-body">
  <div class="sx-head"><h1>Choose a repository</h1><p class="sx-lead">These are the repositories you let Seam see on ${host}. Seam sees their names, never their code.</p></div>
  ${c.problem && html`<p class="sx-note" role="alert">${c.problem}</p>`}
  ${listed.installations.length > 1 && html`<nav class="sx-nav" aria-label="Accounts">${listed.installations.map((one) => html`<a href="/systems/add/choose?installation_id=${one.id}"${chosen && one.id === chosen.id && html` aria-current="page"`}>${one.login}</a>`)}</nav>`}
  ${
    listed.repositories.length
      ? html`<ul class="sx-sys-list">
    ${listed.repositories.map(
      (one, at) => html`<li class="sx-sys"><form method="post" action="/systems/add" class="sx-form">${csrf(f)}<input type="hidden" name="name" value="${one.name.slice(0, 80)}"><input type="hidden" name="repository" value="${one.repository}">
      <div class="sx-sys-name"><b>${one.name}</b><span class="sx-small sx-muted">${one.repository} · ${one.private ? "private" : "public"}</span></div>
      <details><summary class="sx-small">More</summary><label for="branch-${at}">Its main branch</label><input id="branch-${at}" name="branch" type="text" maxlength="100" value="${one.branch}"></details>
      <div class="sx-actions"><button class="sx-btn" type="submit">Choose</button></div></form></li>`,
    )}
  </ul>`
      : !c.problem && html`<p class="sx-note">You have not let Seam see any repository${chosen && html` of ${chosen.login}`} yet. Press Connect, choose them on ${host}'s own page, and you come back here.</p>`
  }
  ${(listed.page > 1 || listed.more) && html`<div class="sx-actions">${listed.page > 1 && html`<a class="sx-btn sx-btn-small" href="/systems/add/choose?installation_id=${chosen.id}&amp;page=${listed.page - 1}">Back</a>`}${listed.more && html`<a class="sx-btn sx-btn-small" href="/systems/add/choose?installation_id=${chosen.id}&amp;page=${listed.page + 1}">More repositories</a>`}</div>`}
  ${c.connect && html`<div class="sx-actions"><a class="sx-btn${listed.repositories.length ? "" : html` sx-btn-primary`}" href="${c.connect}" rel="noopener noreferrer">${listed.repositories.length ? html`Choose more or fewer on ${host}` : "Connect a repository"}</a></div>`}
  ${typedUnderMore(f, c.values, false)}
</div>`,
  });
}

// The operator's page of the repository application (JavaScript only).
const CAN_READ = (host) => html`<h2>What Seam can and cannot do with it</h2>
  <ul class="sx-stack-s">
    <li>${icon("tick", "sx-yes")}<span>Seam acts only on the repositories each person picks on ${host}'s own page, and only for a person who signed in here: an installation that Seam cannot tie to a signed-in person is never used. It reads what each system is built from, and files issues and opens pull requests when the person asks.</span></li>
    <li>${icon("cross", "sx-no")}<span>Seam cannot change any setting, member, workflow or secret. ${MERGE_WORDS} Each job gets a token of its own, for one repository and the least it needs, that lasts at most an hour and is never kept.</span></li>
  </ul>`;

// SEAM-APP: the one button of connecting, in the style of a question card: what to do, the button with the terms line, and the
// permissions, plain, behind "What Seam can and cannot do".
const promisePanel = (f, connect) => html`<section class="fx-grp" aria-labelledby="connect-h"><h2 class="fx-h" id="connect-h">Seam asks you</h2><section class="fx-card is-ask" aria-labelledby="connect-q"><h3 class="fx-q" id="connect-q">Which repositories make up your system?</h3>
  <p class="fx-plain">Pick up to 5 that belong to one system. Press the button, pick them on ${f.host}'s own page, and press Install. You come back here, and Seam starts to look.</p>
  <div class="fx-acts"><a class="sx-btn sx-btn-primary" href="${connect}" rel="noopener noreferrer">Connect Seam to your repositories</a></div>
  ${agreeLine}
  <details class="fx-more"><summary>What Seam can and cannot do</summary><div class="fx-detail">${promise(false)}<p>You can take this access away at any time on ${f.host}, for one repository or for all: Seam then says so and stops.</p></div></details>
</section></section>`;

// SEAM-APP: what Seam's application may do, a sentence for each permission, and what it never does.
const agreeLine = html`<p class="sx-small">By connecting, you agree to Seam's <a href="/terms">terms of use</a> and its <a href="/privacy">privacy policy</a>.</p>`;
export const promise = (agree = true) =>
  html`<ul class="sx-stack-s sx-can" aria-label="What Seam can do">${Object.keys(REPOSITORY_APP.permissions).map((scope) => html`<li>${icon("tick", "sx-yes")}<span>${REPOSITORY_APP.plain[scope]}</span></li>`)}</ul>
  <ul class="sx-stack-s sx-can" aria-label="What Seam cannot do"><li>${icon("cross", "sx-no")}<span>${REPOSITORY_APP.never}</span></li></ul>
  ${agree && agreeLine}`;

// SEAM-ONBOARD-1: the operator's page of who signed in and when. Times are UTC.
export function people(f, c) {
  const at = (ms) => (ms === null ? "Not since this record began" : `${dmy(new Date(ms))}, ${hm(new Date(ms))}`);
  const line = (row, cls) => html`<li class="${cls}"><b>${row.login}</b> <span class="sx-muted">${at(row.at)}</span></li>`;
  return base(f, c, {
    title: "People · Seam",
    body: html`<main class="sx-body">
  <div class="sx-head"><h1>People</h1><p class="sx-lead">Who signed in to this Seam and when, in UTC. Seam keeps each sign-in for ${c.months} months, as the <a href="/privacy">privacy policy</a> says.</p></div>
  <div class="sx-panel sx-people-wrap"><table class="sx-people-table"><caption class="sx-vh">Each person who signed in</caption><thead><tr><th scope="col">Login</th><th scope="col">Name</th><th scope="col">First sign-in</th><th scope="col">Last sign-in</th><th scope="col">Sign-ins</th></tr></thead><tbody>${c.people.map((row) => html`<tr><td>${row.login}</td><td>${row.name}</td><td>${at(row.joined)}</td><td>${at(row.last_sign_in)}</td><td>${row.sign_ins}</td></tr>`)}</tbody></table></div>
  <h2>The last 20 sign-ins</h2>
  ${c.recent.length ? html`<ol class="sx-stack-s">${c.recent.map((row) => line(row, "sx-signin"))}</ol>` : html`<p class="sx-muted">None yet.</p>`}
  <h2>Refused sign-ins</h2>
  <p class="sx-small sx-muted">Accounts that tried to sign in and are not on this Seam's list. The last 20.</p>
  ${c.refused.length ? html`<ol class="sx-stack-s">${c.refused.map((row) => line(row, "sx-refused"))}</ol>` : html`<p class="sx-muted">None.</p>`}
${c.contacts !== undefined && html`  <h2>Who agreed to be e-mailed</h2>
  <p class="sx-small sx-muted">Each person gave the address and ticked the box themselves; each may withdraw at /contact, and Seam then deletes the address.</p>
  ${c.contacts.length ? html`<ol class="sx-stack-s">${c.contacts.map((row) => html`<li class="sx-contact"><b>${row.login}</b> ${row.contact_email} <span class="sx-muted">since ${dmy(new Date(row.contact_consent))}</span></li>`)}</ol>` : html`<p class="sx-muted">No one yet.</p>`}
`}</main>`,
  });
}

export function operatorApp(f, c) {
  const host = f.host;
  const app = c.app;
  return base(f, c, {
    title: "Seam's application · Seam",
    body: html`<div class="sx-body">
  <div class="sx-head"><h1>Seam's application on ${host}</h1><p class="sx-lead">One application on ${host}, made by you in one step. Founders install it on their account and pick their repositories; Seam then scans them by itself, every day, and files what it finds as issues, and opens pull requests that fix it, when they ask.</p></div>
  <p class="sx-small"><a href="/operator/people">People: who signed in to this Seam and when</a></p>
  ${
    app
      ? html`<div class="sx-panel sx-stack-s"><p><b>On.</b> The application ${app.name}, owned by ${app.owner} on ${host}, kept since ${dmy(app.made)}. <a href="${app.page}" rel="noopener noreferrer">Its page on ${host}</a>.</p>
    ${c.unreadable && html`<p class="sx-note" role="alert">Its secret no longer opens with this Seam's key (SEAM_SECRET_KEY was changed), so sign-in uses the first application and Seam cannot act as the application. Forget it below, delete it on ${host}, and make it again.</p>`}
    ${app.keyless && html`<p class="sx-note" role="alert">This is the earlier application, made only to list repositories: Seam holds no key of it, so it cannot scan or file issues. To replace it: forget it below, delete it on <a href="${c.links.appsSettings}" rel="noopener noreferrer">your page of applications</a>, then make the new one from this page. People who installed the earlier one install the new one.</p>`}
    <p>Founders connect their repositories on <a href="${app.install}" rel="noopener noreferrer">${host}'s own page</a>, and sign in through it.</p></div>
  ${CAN_READ(host)}
  <p class="sx-small"><a href="/operator/legal">Who you are, in the terms of use and the privacy policy</a></p>
  <h2>Forget it, to go back or to make it again</h2>
  <p>Seam forgets this application and its key: sign-in uses the first application again, and nothing is scanned. The application stays on ${host} until you delete it on <a href="${c.links.appsSettings}" rel="noopener noreferrer">your page of applications</a>; deleting it there also takes it off every repository it was given. Then you can make the new one here.</p>
  <form method="post" action="/operator/repository-app/forget" class="sx-form">${csrf(f)}<label><input type="checkbox" name="sure" value="yes"> I want Seam to forget this application.</label><div class="sx-actions"><button class="sx-btn" type="submit">Forget the application</button></div></form>`
      : html`<h2>What it asks for, and why</h2>
  ${promise()}
  ${CAN_READ(host)}
  <p>The button opens ${host}'s own page with the application filled in, under your account. You may change its name there: names are unique on ${host}. Press its button to create it; ${host} sends you back here, and Seam keeps the application's name, its client and the client's secret, and its private key, each sealed with this Seam's own key. The private key is never shown, logged or sent anywhere: Seam uses it only to sign a token of ten minutes at most, which it trades for a token of one repository and one job.</p>
  <form method="post" action="${c.form.action}"><input type="hidden" name="manifest" value="${c.form.manifest}"><div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit">Create it on ${host}</button></div></form>
  <p class="sx-small sx-muted">If something goes wrong on the way back, Seam keeps nothing; look on <a href="${c.links.appsSettings}" rel="noopener noreferrer">your page of applications</a> and delete what is there before you start again.</p>`
  }
</div>`,
  });
}

export function elsewhere(f, c) {
  return base(f, c, {
    title: html`Code that is not on ${f.host} · Seam`,
    body: html`<div class="sx-body">
  <div class="sx-head"><h1>Seam works on code that is on ${f.host}.</h1><p class="sx-lead">If your code is somewhere else, or on an account you no longer control, this is a hand-over.</p></div>
  <ol class="sx-panel sx-stack-s">
    <li>Ask whoever looks after your code to put a copy of it in a repository on ${f.host} that you control.</li>
    <li>Ask them for the repository's address.</li>
    <li>Come back and <a href="/systems/add">add the system</a> with that address.</li>
  </ol>
  <p class="sx-small sx-muted">Seam cannot fetch code from anywhere, and never holds a copy of it.</p>
</div>`,
  });
}

// --- An invitation, the set-up page, and the link shown once.

export function invite(f, c) {
  const found = c.invite;
  return base(f, c, {
    title: "You were asked to help · Seam",
    nav: "",
    body: html`<div class="sx-body">
  <div class="sx-head"><p class="sx-eyebrow">${found.systemName}</p>
  ${
    c.reviewer
      ? html`<h1>${found.madeBy} asks you to be the technical reviewer of this system.</h1><p class="sx-lead">The reviewer is the technical person who approves code changes. You will see what Seam found. You approve nothing about money.</p>
  `
      : html`<h1>${found.madeBy} asks you to set up Seam for this system.</h1><p class="sx-lead">It is one task: commit one file on ${f.host}. You will see that task and nothing else of the system.</p>`
  }</div>
  <form method="post" action="/invite/${quote(c.code, "/~:@!$&'()*+,;=")}">${csrf(f)}<div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit">${c.reviewer ? "Accept" : "Open the task"}</button></div></form>
</div>`,
  });
}

export const inviteLink = (c) =>
  html`${c.shownInvite && html`<div class="sx-note" id="invite-link"><p><b>Send this link to them.</b> It opens this one task for the first person who signs in with it, and nothing else. It works for ${c.inviteDays} days. Seam shows it only once.</p><p class="sx-copy"><code data-copy-text>${c.shownInvite}</code><button class="sx-btn sx-btn-small" type="button" data-copy>Copy</button></p></div>`}
`;

export function setup(f, c) {
  const system = f.system;
  const host = f.host;
  return base(f, c, {
    title: html`The promise · ${system.name} · Seam`,
    top: !c.invited && html`<div class="sx-progress" aria-label="Setting up, step ${system.paired !== null ? "4" : "3"} of 4"><span>${icon("tick")}Sign in</span><span>${icon("tick")}Your system</span><span class="on" aria-current="step">3 · The promise</span><span>4 · Set up</span></div>`,
    nav: "",
    body: html`<div class="sx-body">
  <div class="sx-head">
    <p class="sx-eyebrow">${system.name} · ${system.repository}</p>
    <h1>${system.paired !== null ? html`Seam is added to ${system.name}.` : html`Add Seam to ${system.name}.`}</h1>
    <p class="sx-lead">Seam works inside your ${host}. Its website never holds your code.</p>
  </div>
  <div class="sx-cols">
    <div class="sx-stack">
      <div class="sx-price"><b>This check is free.</b><span class="sx-muted">It uses about 5 to 15 of your ${host} minutes.</span></div>
      ${
        system.paired !== null
          ? html`<p class="sx-done-note">${icon("good")}Setup file committed. The quick check runs inside your ${host}.</p>
      ${!c.invited && html`<div class="sx-actions"><a class="sx-btn sx-btn-primary" href="/systems/${system.id}/">See the result</a></div>`}
      `
          : c.file
            ? html`<div class="sx-actions">
        <a class="sx-btn sx-btn-primary" href="${c.openLink}" rel="noopener noreferrer">Add Seam to this repository</a>
        ${!c.invited && html`<form method="post" action="/systems/${system.id}/setup/send">${csrf(f)}<button class="sx-btn" type="submit">${icon("send")}Send this to someone</button></form>`}
      </div>
      ${inviteLink(c)}
      <p class="sx-small sx-muted">${host} opens its own page with Seam's file already filled in. Press its green button, Commit changes, and come back here. Seam's website writes nothing to your ${host}, and this first file lets Seam's job read and change nothing. The file also sets a first monthly AI budget of $${c.budget}, which you can change at any time.</p>
      <div class="sx-panel sx-stack-s" aria-live="polite">
        <p class="sx-calm"><span class="sx-status sx-wait">${icon("wait")}Waiting</span><span>Seam is waiting for the first job of ${system.repository} to start. This page checks again by itself every few seconds for ten minutes, and goes on by itself when the job has started.</span></p>
        <p class="sx-small"><a href="/systems/${system.id}/setup">Check again</a></p>
        <details class="sx-detail"><summary>${icon("open")}Nothing after a few minutes?</summary><div class="sx-detail-body"><ul class="sx-stack-s">
          <li>The file is not saved yet. On ${host}'s page, press the green button, Commit changes.</li>
          <li>${host} did not start the job. Its Actions, the part of ${host} that runs jobs, may be switched off for this repository, or the account's billing may have stopped them. <a href="${c.actionsLink}" rel="noopener noreferrer">Open this repository's Actions page</a> to see what ${host} says.</li>
          <li>The file was saved on another branch. Seam's job runs on the branch ${system.branch}.</li>
          <li>The job started, then stopped at once: on its log, at the step "Initialize containers", ${host} says "manifest unknown". ${host} could not fetch Seam's runner, because the runner's package is not public yet. That step is not yours: whoever runs this Seam for you (its operator) makes the package public on ${host}. Nothing in your repository needs to change.</li></ul>
          <p>Seam cannot see ${host}'s reason: it is not allowed to look at your repository's jobs.</p></div></details>
      </div>
      <details class="sx-detail"><summary>${icon("open")}What this adds</summary><div class="sx-detail-body"><p>One file, ${c.filePath}, and nothing else. It:</p><ul class="sx-stack-s">
          <li>starts Seam's job when the branch ${system.branch} changes, every four hours, and when you start it by hand;</li>
          <li>runs the job on ${host}'s own machines, in your account, where your code already is;</li>
          <li>names this Seam's address and this system's pairing code, so that what the job finds reaches this page and nowhere else;</li>
          <li>sets a first monthly AI budget of $${c.budget}.</li></ul>
        <p>If ${host} opens an empty page, make a new file named <span data-copy-text>${c.filePath}</span> on <a href="${c.emptyLink}" rel="noopener noreferrer">this page</a> and paste this text into it.</p><pre id="setup-file">${c.file}</pre><button class="sx-btn sx-btn-small" type="button" data-copy="setup-file">Copy the file</button></div></details>
      `
            : html`<p class="sx-note">Seam's runner has not been released yet, so there is no setup file to commit. Nothing is needed from you now.</p>`
      }
      ${system.paired === null && !c.invited && html`<p class="sx-small sx-muted"><a href="/systems/${system.id}/">Go to this system's home</a>.</p>`}
    </div>
    <div class="sx-aside">
      <h3>If you go further</h3>
      <p class="sx-small">Seam's own fee is not set yet. You will see it before anything is charged.</p>
      <p class="sx-small sx-muted">AI work is paid to your own AI provider. You see every price before it is spent.</p>
    </div>
  </div>
  <div class="sx-promise">
    <div><h2>Seam will</h2><ul class="sx-stack-s">
      <li>${icon("tick", "sx-yes")}<span>Do its work in a job that runs inside your own ${host}.</span></li>
      <li>${icon("tick", "sx-yes")}<span>Keep its record inside your own ${host}, from the full check-up on. Seam's website keeps a copy of the findings so it can show them to you; it never holds your code.</span></li>
      <li>${icon("tick", "sx-yes")}<span>Suggest changes you approve.</span></li></ul></div>
    <div><h2>Seam will never</h2><ul class="sx-stack-s">
      <li>${icon("cross", "sx-no")}<span>Change your code without your approval.</span></li>
      <li>${icon("cross", "sx-no")}<span>See your customers' data.</span></li>
      <li>${icon("cross", "sx-no")}<span>Hold any permission on your ${host}, except to see the names of the repositories you choose to show it.</span></li>
      <li>${icon("cross", "sx-no")}<span>Touch your live site. Only your own pipeline can, after your approval.</span></li>
      <li>${icon("cross", "sx-no")}<span>Keep your code on its servers.</span></li></ul></div>
  </div>
</div>`,
  });
}

// --- The stage line, a finding, and the system's home.

export const stages = (f, c) =>
  html`<div class="sx-stageband"><ol class="sx-stages" aria-label="Stages">${c.stages.map(
    (one) => html`<li class="${one.now ? "is-now" : "is-future"}"${one.now && html` aria-current="step"`}><span class="sx-st-dot">${one.number}</span><a class="sx-st-name" href="/systems/${f.system.id}/stage/${one.stage.slug}">${one.stage.name}</a><span class="sx-st-sub">${one.sub}</span></li>`,
  )}</ol></div>
`;

const finding = (item, rank) => html`<li><div class="sx-row-top">${rank && html`<span class="sx-rank">${rank}</span>`}<span class="sx-risk">${item.text}</span>${item.guess ? html`<span class="sx-ev sx-ev-guess">Guess — please confirm</span>` : html`<span class="sx-ev">${icon("checked")}${item.mark}</span>`}</div>
<p class="sx-small sx-muted">In ${item.part}</p>
<details class="sx-detail"><summary>${icon("open")}Technical detail</summary><div class="sx-detail-body">${item.detail}</div></details></li>
`;

const serious = (count, otherwise) => (count ? html`Your system has ${count} serious risk${plural(count)}.` : otherwise);

// _setup_update.html: the repository still holds an earlier setup file; the new text, and the file's own edit page.
export const setupUpdate = (f, c) =>
  c.setupUpdate
    ? html`<div class="sx-needs">
  <span class="sx-needs-tag">Needs you</span>
  <h2>Update Seam's setup file to Seam's newest job.</h2>
  <p>Your repository still holds an earlier version of Seam's setup file, and with it an earlier version of Seam's job. The new version runs the full check-up, the Safety net and the Plan, one after the other, and can propose how to start a system built on Laravel for the Safety net. It asks for no new permission.</p>
  ${
    f.role === "owner"
      ? html`<p class="sx-small">Open the setup file on ${f.host} (${c.setupUpdate.path}), replace its text with this, and press Commit.</p>
  <pre id="setup-update">${c.setupUpdate.text}</pre><div class="sx-actions"><a class="sx-btn sx-btn-primary" href="${c.setupUpdate.editLink}" rel="noopener noreferrer">Open the setup file on ${f.host}</a><button class="sx-btn sx-btn-small" type="button" data-copy="setup-update">Copy the new text</button></div>
  `
      : html`<p class="sx-small sx-muted">The owner of this system updates the setup file.</p>`
  }
</div>`
    : "";

// The next step, said first: the quick check is done and no AI account is connected for the full check-up.
const nextStep = (f, c) =>
  c.nextStep
    ? html`<div class="sx-needs">
  <span class="sx-needs-tag">Your next step</span>
  <h2>The quick check is done. Next, the full check-up reads your code and tells you, in plain words, what puts your business at risk and what to do first.</h2>
  <p>It uses your own account with an AI provider: you pay the provider directly, and Seam takes nothing from that bill. Seam shows you the price before anything is spent, and nothing starts until you press Start.</p>
  ${
    f.role === "owner"
      ? html`<div class="sx-actions"><a class="sx-btn sx-btn-primary" href="/systems/${f.system.id}/ai-account">Connect your AI account</a></div>
  `
      : html`<p class="sx-small sx-muted">The owner of this system connects the AI account.</p>`
  }
</div>`
    : "";

export function home(f, c) {
  const system = f.system;
  const host = f.host;
  const progress = system.progress;
  let needs;
  if (system.paired === null) {
    needs = html`
    <div class="sx-row-split"><span class="sx-needs-tag">Needs you · ${c.needs}</span><span class="sx-small sx-muted">About 2 minutes</span></div>
    <h2>Set up Seam in your ${host}.</h2>
    <p>Seam has prepared one setup file. You open it on ${host}, already filled in, and press Commit, or send it to someone.</p>
    <div class="sx-actions"><a class="sx-btn sx-btn-primary" href="/systems/${system.id}/setup">Set up Seam in my ${host}</a></div>
    <p class="sx-small sx-muted">This check is free. It reads your code and changes nothing.</p>
  `;
  } else if (c.items.length) {
    needs = html`
    <div class="sx-row-split"><span class="sx-needs-tag">Needs you · ${c.needs}</span></div>
    ${c.items.map(
      (item, at) => html`<div class="sx-subneed"><h2>${item.question}</h2>
      ${item.givesUp && html`<p>${item.givesUp}</p>`}
      ${
        f.role === "owner"
          ? html`<form method="post" action="/systems/${system.id}/needs/${item.id}">${csrf(f)}${item.givesUp && html`<p><label><input type="checkbox" name="sure" value="yes" required> I know why the record changed, and I accept it as it is now.</label></p>`}<div class="sx-actions">${item.choices.map(
              (choice, number) => html`<button class="sx-btn${at === 0 && number === 0 && !item.stays && " sx-btn-primary"}" type="submit" name="choice" value="${choice}">${choice}</button>`,
            )}</div></form>
      `
          : html`<p class="sx-small sx-muted">Only the owner can answer this.</p>`
      }
      ${item.stays && html`<p class="sx-small sx-muted">This answer stays in Seam and is written into History. Seam's website cannot read your repository: it remembers the last line of the record, so that a rewrite is noticed.</p>`}</div>`,
    )}
    ${c.more > 0 && html`<p class="sx-small sx-muted">and ${c.more} more</p>`}
    ${c.relayed && html`<p class="sx-small sx-muted">Seam relays your answer to its job and marks it "relayed" in the record.</p>`}
  `;
  } else {
    needs = html`
    <div class="sx-row-split"><span class="sx-needs-tag">Nothing needed from you</span></div>
  `;
  }
  let section;
  if (c.report) {
    const report = c.report;
    section = html`
        <div class="sx-section-head"><h2>${serious(report.serious, "The check-up found no serious risk.")}</h2><a class="sx-small" href="/systems/${system.id}/stage/check-up">The check-up report</a></div>
        <ol class="sx-rows">${report.risks.slice(0, 3).map(
          (risk, at) => html`<li><div class="sx-row-top"><span class="sx-rank">${at + 1}</span><span class="sx-risk">${risk.text}</span>${risk.guess ? html`<span class="sx-ev sx-ev-guess">Guess — please confirm</span>` : html`<span class="sx-ev">${icon("checked")}${risk.mark}</span>`}</div></li>`,
        )}</ol>
      `;
  } else if (c.result) {
    const result = c.result;
    section = html`
        <div class="sx-section-head"><h2>${serious(result.serious, "The quick check found no serious risk.")}</h2><a class="sx-small" href="/systems/${system.id}/stage/check-up">The quick check result</a></div>
        ${
          result.top.length
            ? html`<ol class="sx-rows">${result.top.map((item, at) => finding(item, at + 1))}</ol>
        `
            : html`<p class="sx-muted">The quick check uses tools only. It cannot see everything: the full check-up reads the code.</p>`
        }
      `;
  } else if (system.paired !== null) {
    section = html`
        <div class="sx-section-head"><h2>${progress.failed ? "The quick check failed." : html`The quick check is running inside your ${host}.`}</h2></div>
        <p class="sx-calm"><span class="sx-status sx-wait">${icon("wait")}${progress.failed ? "Failed" : "Waiting"}</span><span>${progress.step ? progress.step : "Findings appear here when it is done."}</span></p>
      `;
  } else {
    section = html`
        <div class="sx-section-head"><h2>Nothing is known about this system yet.</h2></div>
        <p class="sx-muted">The quick check starts by itself when the setup file is committed. It uses tools only and runs no code from the repository.</p>
      `;
  }
  return base(f, c, {
    title: html`${system.name} · Seam`,
    body: html`<div class="sx-body">${setupUpdate(f, c)}${nextStep(f, c)}
  <div class="sx-needs">
  ${needs}
  ${c.waiting && html`<p class="sx-small sx-muted">Seam starts within 4 hours. To start now, <a href="${c.startLink}" rel="noopener noreferrer">press Run on ${host}</a>.</p>`}
  </div>
</div>
${stages(f, c)}
<div class="sx-body">
  <div class="sx-cols">
    <div class="sx-stack">
      <div class="sx-section">
      ${section}
      </div>
    </div>
    <aside class="sx-aside">
      <h3>Money</h3>
      <p class="sx-money-big">${c.report ? c.report.spent : "$0"} <span>spent</span></p>
      <dl class="sx-kv">
        <dt>Quick check</dt><dd>Free</dd>
        <dt>AI</dt><dd>${c.report ? html`${c.report.spent} for the full check-up, paid to your AI provider` : "None used"}</dd>
      </dl>
      <p class="sx-payee"><span>AI, in later stages, is paid to your AI provider, not to Seam. You see every price before it is spent.</span></p>
    </aside>
  </div>
</div>`,
  });
}

// --- A stage that has not started, and the Check-up stage with its price and its report.

export function stage(f, c) {
  const one = c.stage;
  return base(f, c, {
    title: html`${one.name} · ${f.system.name} · Seam`,
    body: html`${stages(f, c)}
<div class="sx-body">
  <div class="sx-head"><p class="sx-eyebrow">${one.name} · <span class="sx-status sx-idle">${icon("idle")}Not started</span></p><h1>${one.name} has not started.</h1><p class="sx-lead">It comes after the stages before it. Nothing is needed from you now.</p></div>
  <div class="sx-two">
    <div class="sx-section"><h2>What this stage will do</h2><p>${one.does}</p></div>
    <div class="sx-section"><h2>What it will ask of you</h2><p>${one.asks}</p></div>
  </div>
  <p class="sx-small sx-muted">You see every price before anything is spent.</p>
</div>`,
  });
}

export const dateText = (when, format, raw) => (when === null ? raw : dateFormat(when, format));

function quoteCard(f, c) {
  const quote = c.quote;
  const system = f.system;
  const host = f.host;
  const counts = quote.counts;
  let action;
  if (!quote.enough) {
    action = html`<p class="sx-note">The monthly budget in your repository leaves ${quote.budgetLeft}, which does not cover this limit. Nothing will start. The budget changes only by a change that you merge.</p>
    `;
  } else if (quote.started) {
    action = html`<p class="sx-calm"><span class="sx-status sx-wait">${icon("wait")}Started</span><span>${c.progress.step ? c.progress.step : html`Seam's job runs it at its next start.`}</span></p>
      <p class="sx-small sx-muted">Seam starts within 4 hours. To start now, <a href="${c.startLink}" rel="noopener noreferrer">press Run on ${host}</a>.</p>
    `;
  } else if (quote.item && f.role === "owner") {
    action = html`<form method="post" action="/systems/${system.id}/needs/${quote.item.id}">${csrf(f)}<input type="hidden" name="back" value="stage"><div class="sx-actions"><button class="sx-btn sx-btn-primary" type="submit" name="choice" value="Start">Start — up to ${quote.limit}</button><a class="sx-btn sx-btn-quiet" href="/systems/${system.id}/">Not now</a></div></form>
      <p class="sx-small sx-muted">Seam relays your start to its job and marks it "relayed" in the record. The job holds the limit itself; Seam cannot raise it.</p>
    `;
  } else if (quote.item) {
    action = html`<p class="sx-small sx-muted">Only the owner can start this.</p>`;
  } else {
    action = "";
  }
  return html`<div class="sx-head">
  <p class="sx-eyebrow">Check-up · ${dateText(quote.made, "j M Y", quote.madeText)}</p>
  <h1>The full check-up uses AI. Here is the price first.</h1>
  <p class="sx-lead">You pay the AI provider directly, at their price; Seam never sees or marks up that bill.</p>
</div>
<div class="sx-cols">
  <div class="sx-quote">
    <div class="sx-row-split"><h2>Full check-up</h2><span class="sx-status sx-info">${icon("wait")}Estimate</span></div>
    <dl class="sx-quote-lines">
      <div><dt>AI cost</dt><dd>${quote.low} to ${quote.high} <span>· paid to your AI provider</span></dd></div>
      <div><dt>Limit</dt><dd>Seam stops and asks if it reaches ${quote.limit}.</dd></div>
      <div><dt>Seam's fee</dt><dd>Not set yet <span>· nothing is charged by Seam today</span></dd></div>
      <div><dt>Your time</dt><dd>About 20 minutes <span>answering questions</span></dd></div>
      <div><dt>${host} minutes</dt><dd>About ${quote.minutes}</dd></div>
      <div><dt>How long</dt><dd>20 to 60 minutes <span>· you can leave</span></dd></div>
    </dl>
    <p class="sx-note">This is our first estimate for your system; it can be wide. It is a range, not a fixed price: the limit is what is guaranteed.${!quote.pricesVerified && html` The AI prices are those of ${quote.pricesAsOf} and have not yet been checked against your provider's own list.`}</p>
    ${action}
  </div>
  <aside class="sx-stack">
    <div class="sx-aside">
      <h3>Your AI account</h3>
      <p class="sx-small">The job needs your own account with the AI provider. ${f.role === "owner" && html`<a href="/systems/${system.id}/ai-account">Connect your AI account</a>, or send that step to someone.`}</p>
      <p class="sx-small sx-muted">A key is pasted into ${host}, not into Seam. Seam never sees it.</p>
    </div>
    <div class="sx-section sx-plain">
      <h3>What you get</h3>
      <ul class="sx-stack-s sx-small"><li>A one-paragraph summary of your system</li><li>Risks ranked by harm to your business</li><li>What we could not work out</li><li>Up to 3 questions only you can answer</li></ul>
    </div>
    <div class="sx-section sx-plain">
      <h3>What is sent to the AI provider</h3>
      <p class="sx-small">${counts.files} file${plural(counts.files)} of your code, in ${counts.modules} part${plural(counts.modules)}. Not sent: ${counts.left_out} file${plural(counts.left_out)} left out by rule (other people's code, data, uploads, keys)${counts.masked ? html`, and ${counts.masked} line${plural(counts.masked)} that hold${plural(counts.masked, "s,")} a secret the quick check found` : ""}.</p>
    </div>
  </aside>
</div>
`;
}

function reportCard(f, c) {
  const report = c.report;
  const system = f.system;
  const counts = report.counts;
  const owner = f.role === "owner";
  let needs;
  if (report.needs) {
    needs = html`<div class="sx-needs">
  <span class="sx-needs-tag">Needs you</span>
  <h2>${report.openQuestions ? html`Answer ${report.openQuestions} question${plural(report.openQuestions)}, then confirm this is your system — about 3 minutes.` : "Confirm that this is your system."}</h2>
  <div>${report.questions.map(
    (question) =>
      question.item &&
      html`<div class="sx-q"><p>${question.text}</p>
    ${
      question.item.answer
        ? html`<p class="sx-small sx-muted">You answered: ${question.item.answer}. Relayed to Seam's job.</p>
    `
        : owner
          ? html`<form method="post" action="/systems/${system.id}/needs/${question.item.id}">${csrf(f)}<input type="hidden" name="back" value="stage"><div class="sx-actions">${question.item.choices.map((choice) => html`<button class="sx-btn sx-btn-small" type="submit" name="choice" value="${choice}">${choice}</button>`)}</div></form>
    `
          : html`<p class="sx-small sx-muted">Only the owner can answer this.</p>`
    }</div>`,
  )}</div>
  ${
    report.confirm &&
    !report.confirm.answer &&
    (owner
      ? html`<form method="post" action="/systems/${system.id}/needs/${report.confirm.id}">${csrf(f)}<input type="hidden" name="back" value="stage"><div class="sx-actions">${report.confirm.choices.map((choice) => html`<button class="sx-btn sx-btn-primary" type="submit" name="choice" value="${choice}">${choice}</button>`)}<span class="sx-small sx-muted">Only you know which parts are still used.</span></div></form>`
      : html`<p class="sx-small sx-muted">Only the owner can confirm this.</p>`)
  }
  <p class="sx-small sx-muted">Seam relays each answer to its job and marks it "relayed" in the record.</p>
</div>`;
  } else if (report.confirmed) {
    needs = html`<p class="sx-done-note">${icon("good")}You confirmed that this is your system. The answer is relayed to Seam's job.</p>`;
  } else {
    needs = "";
  }
  const level = (risk) => (risk.serious ? icon("bad") : risk.attention ? icon("warn") : icon("idle"));
  return html`${needs}
<div class="sx-head">
  <p class="sx-eyebrow">Full check-up · done ${dateText(report.made, "j M Y", report.madeText)} at ${dateText(report.made, "H:i", report.madeText)} UTC</p>
  <h1>${serious(report.serious, "The check-up found no serious risk.")}</h1>
</div>
<div class="sx-cols">
  <div class="sx-stack">
    <div class="sx-section">
      <div class="sx-section-head"><h2>Summary</h2><span class="sx-small sx-muted">AI ${report.spent} of up to ${report.limit}, paid to your AI provider</span></div>
      <p>${report.summary}</p>
      <p class="sx-small sx-muted">Written by AI from the findings below. The risks, their marks and their order are set by Seam's own rules.</p>
    </div>
    <div class="sx-section sx-plain">
      <div class="sx-section-head"><h2>Risks, ranked by harm to the business</h2><span class="sx-small sx-muted">${report.risks.length} risk${plural(report.risks.length)}</span></div>
      <ol class="sx-rows">${report.risks.map(
        (risk) => html`
        <li><div class="sx-row-top"><span class="sx-status sx-${risk.css}">${level(risk)}${risk.word}</span>${risk.guess ? html`<span class="sx-ev sx-ev-guess">Guess — please confirm</span>` : html`<span class="sx-ev">${icon("checked")}${risk.mark}</span>`}</div>
        <p class="sx-risk">${risk.text}</p>
        <details class="sx-detail"><summary>${icon("open")}Technical detail</summary><div class="sx-detail-body">${risk.detail} ${risk.read ? "Read by AI; a tool checked the quote." : risk.guess ? "Read by AI; a second reading could not confirm it." : "Shown by a tool."} Rests on ${risk.count} finding${plural(risk.count)}.</div></details></li>`,
      )}
      </ol>
      <div class="sx-actions"><button class="sx-btn" type="button" data-print>${icon("download")}Download as PDF</button></div>
    </div>
  </div>
  <aside class="sx-stack">
    ${
      report.parts.length
        ? html`<div class="sx-aside">
      <h3>The parts</h3>
      <dl class="sx-kv">${report.parts.map((part) => html`<dt>${part.name}</dt><dd>${part.does}</dd>`)}</dl>
    </div>`
        : ""
    }
    <div class="sx-section sx-plain">
      <h3>What we could not work out</h3>
      ${report.unknowns.length ? html`<ul class="sx-stack-s sx-small">${report.unknowns.map((unknown) => html`<li>${unknown}</li>`)}</ul>` : html`<p class="sx-small sx-muted">Nothing was listed.</p>`}
    </div>
    <div class="sx-section sx-plain">
      <h3>What the full check-up did</h3>
      <dl class="sx-kv">
        <dt>Read by AI</dt><dd>${counts.files} file${plural(counts.files)} in ${counts.modules} part${plural(counts.modules)}${counts.modules_stored ? html` (${counts.modules_stored} unchanged since last time, not read again)` : ""}</dd>
        <dt>Not sent</dt><dd>${counts.left_out} file${plural(counts.left_out)} left out by rule${counts.masked ? html`; ${counts.masked} line${plural(counts.masked)} with a secret` : ""}</dd>
        <dt>Checked</dt><dd>${counts.claims} thing${plural(counts.claims)} AI said about the code, each quote checked by a tool${counts.claims_dropped ? html`; ${counts.claims_dropped} dropped because the quote was not in the file` : ""}</dd>
        <dt>Cost</dt><dd>${report.spent} of AI${report.stored && " (nothing changed: nothing was read again)"}</dd>
      </dl>
      <details class="sx-detail"><summary>${icon("open")}Technical detail</summary><div class="sx-detail-body">${counts.calls} AI call${plural(counts.calls)}${report.models.map((model, at, all) => html`${at === 0 && " · "}${model}${at < all.length - 1 && ", "}`)} · ${report.tools.map((tool, at, all) => html`${tool}${at < all.length - 1 && " · "}`)}${report.leftOut.map(([reason, count], at, all) => html`${at === 0 && " · left out: "}${count} ${reason}${at < all.length - 1 && ", "}`)}</div></details>
    </div>
  </aside>
</div>
`;
}

export function checkup(f, c) {
  const system = f.system;
  const host = f.host;
  const result = c.result;
  const progress = c.progress;
  let quick;
  if (result) {
    const counts = result.counts;
    const level = (part) => (part.serious ? icon("bad") : part.attention ? icon("warn") : icon("idle"));
    quick = html`
  ${(c.report || c.quote) && html`<div class="sx-section sx-plain"><h2>What the quick check found</h2><p class="sx-small sx-muted">Tools only, no AI. ${c.report && "The report above groups these findings and puts them into plain words."}</p></div>`}
  <p class="sx-done-note">${icon("good")}Setup file committed. The quick check ran inside your ${host}.</p>
  <div class="sx-head">
    <p class="sx-eyebrow">Quick check · done ${dateText(result.made, "j M Y", result.madeText)} at ${dateText(result.made, "H:i", result.madeText)} UTC · no AI used · free</p>
    <h1>${serious(result.serious, "The quick check found no serious risk.")}</h1>
    ${result.top.length ? html`<p class="sx-lead">${result.top[0].text}</p>` : html`<p class="sx-lead">The quick check uses tools only. It cannot see everything: the full check-up reads the code.</p>`}
  </div>
  ${
    result.parts.length
      ? html`<div class="sx-three">${result.parts.map(
          (part) => html`
    <div class="sx-part"><div class="sx-row-split"><span class="sx-part-name">${part.name}</span><span class="sx-status sx-${part.css}">${level(part)}${part.word}</span></div><p class="sx-small sx-muted">${part.text}</p></div>`,
        )}
  </div>`
      : ""
  }
  <div class="sx-cols">
    <div class="sx-stack">
      ${
        result.top.length
          ? html`<div class="sx-section">
        <h2>The top ${result.top.length === 3 ? "three risks" : result.top.length === 2 ? "two risks" : "risk"}</h2>
        <ol class="sx-rows">${result.top.map((item, at) => finding(item, at + 1))}</ol>
        <div class="sx-actions">
          <button class="sx-btn" type="button" data-print>${icon("download")}Download as PDF</button>
          ${f.role === "owner" && html`<form method="post" action="/systems/${system.id}/check-again">${csrf(f)}<button class="sx-btn sx-btn-quiet" type="submit"${c.waiting && " disabled"}>${c.waiting ? "Another quick check is waiting" : "Run the quick check again"}</button></form>`}
        </div>
        ${!c.quote && !c.report && html`<p class="sx-small sx-muted">The full check-up reads the code with AI. Its price appears here before anything is spent.</p>`}
      </div>`
          : ""
      }
      ${result.rest.length ? html`<div class="sx-section sx-plain"><h2>The other risks</h2><ol class="sx-rows">${result.rest.map((item, at) => finding(item, at + 4))}</ol></div>` : ""}
      ${result.facts.length ? html`<div class="sx-section sx-plain"><h2>What your system is made of</h2><ol class="sx-rows">${result.facts.map((item) => finding(item, ""))}</ol></div>` : ""}
    </div>
    <aside class="sx-aside">
      <h3>What the quick check did</h3>
      <dl class="sx-kv">
        <dt>Read</dt><dd>${counts.repositories} repositor${plural(counts.repositories, "y,ies")}, ${counts.files} file${plural(counts.files)}</dd>
        <dt>Found</dt><dd>${counts.parts} part${plural(counts.parts)}, ${counts.packages} add-on${plural(counts.packages)}, ${counts.vulnerabilities} known flaw${plural(counts.vulnerabilities)}</dd>
        <dt>Cost</dt><dd>Free</dd>
        <dt>Saved to</dt><dd>${system.ledgerKept ? html`Your own ${host}: Seam's record, on a branch of its own in your repository. Seam's website keeps a copy of the findings to show them here.` : html`Nowhere yet. The result is shown here; it is not stored in your ${host}.`}</dd>
      </dl>
      <p class="sx-small sx-muted">Tools only. No AI was used and nothing was changed.</p>
      ${(Number(counts.packages_not_looked_up) !== 0 || Number(counts.left_out) !== 0) && html`<p class="sx-small sx-muted">Not checked: ${counts.packages_not_looked_up} add-on${plural(counts.packages_not_looked_up)} that the public data does not cover, and ${counts.left_out} thing${plural(counts.left_out)} with a name too long or too odd to show.</p>`}
      <details class="sx-detail"><summary>${icon("open")}Technical detail</summary><div class="sx-detail-body">${result.tools.map((tool, at, all) => html`${tool}${at < all.length - 1 && " · "}`)}</div></details>
      <h3>What later stages need</h3>
      <ul class="sx-stack-s sx-small">
        <li>Your own AI account, from the full check-up.</li>
        <li>A technical reviewer, from Changes.</li>
        <li>${host}'s paid plan, if the repository is private, so changes can be protected.</li>
      </ul>
    </aside>
  </div>
`;
  } else if (system.paired !== null) {
    const inner = progress.failed
      ? html`
  <div class="sx-head"><p class="sx-eyebrow">Quick check · no AI · free</p><h1>The quick check failed.</h1>
  <p class="sx-lead">${progress.step}</p></div>
  <p class="sx-small sx-muted">Seam's job tries again at its next start, within 4 hours. To start now, <a href="${c.startLink}" rel="noopener noreferrer">press Run on ${host}</a>.</p>
`
      : html`
  <div class="sx-head"><p class="sx-eyebrow">Quick check · no AI · free</p><h1>The quick check is running inside your ${host}.</h1>
  <p class="sx-lead">${progress.step ? progress.step : "Findings appear here when it is done."}</p></div>
  ${c.progressCounts.length ? html`<dl class="sx-facts">${c.progressCounts.map(([name, count]) => html`<div><dt>${name}</dt><dd>${count}</dd></div>`)}</dl>` : ""}
  <p class="sx-small sx-muted">Seam starts within 4 hours. To start now, <a href="${c.startLink}" rel="noopener noreferrer">press Run on ${host}</a>.</p>
`;
    quick = html`
${inner}
`;
  } else {
    quick = html`
  <div class="sx-head"><p class="sx-eyebrow">Quick check · no AI · free</p><h1>Nothing is known about this system yet.</h1>
  <p class="sx-lead">The quick check starts by itself when the setup file is committed.</p></div>
  <div class="sx-actions"><a class="sx-btn sx-btn-primary" href="/systems/${system.id}/setup">Set up Seam in my ${host}</a></div>
`;
  }
  const showQuote = c.quote && !c.quote.free && (!c.report || c.quote.item || c.running);
  return base(f, c, {
    title: html`Check-up · ${system.name} · Seam`,
    body: html`${stages(f, c)}
<div class="sx-body">
${nextStep(f, c)}${c.report && reportCard(f, c)}
${showQuote && quoteCard(f, c)}
${quick}
  <div class="sx-section sx-plain"><h2>What this stage does</h2><p>${c.stage.does}</p><p class="sx-muted">${c.stage.asks}</p></div>
</div>`,
  });
}

// --- Connecting the AI account.

export function aiAccount(f, c) {
  const system = f.system;
  const host = f.host;
  const chosen = system.aiAccess;
  return base(f, c, {
    title: html`Connect your AI account · ${system.name} · Seam`,
    body: html`${stages(f, c)}
<div class="sx-body">
  <div class="sx-head">
    <p class="sx-eyebrow">Check-up · about 5 minutes</p>
    <h1>Connect your AI account</h1>
    <p class="sx-lead">The full check-up uses AI. You pay the AI provider directly, at their price; Seam never sees or marks up that bill.</p>
  </div>
  ${
    chosen &&
    html`<div class="sx-needs">
    <span class="sx-needs-tag">Last step</span>
    <h2>Commit the new version of the setup file.</h2>
    <p>You chose: ${chosen === "key" ? html`a key on ${host}'s secret page` : "no stored key"}. The file now hands Seam's job ${chosen === "key" ? "that key" : "the three identifiers"}, for the one step that runs the check-up.</p>
    <p>This version also lets Seam's job keep its record inside your repository, on a branch of its own that holds no code, so that a later check-up does not pay again for what has not changed. For that, one permission of the job changes from read to write. ${host} has no permission for a single branch: the file itself says what the job could reach with it. Seam's job writes to that one branch and nowhere else, and ${host} lets no job change a workflow file.</p>
    ${
      c.file
        ? html`<p class="sx-small">Open <a href="${c.editLink}" rel="noopener noreferrer">the setup file on ${host}</a> (${c.filePath}), replace its text with this, and press Commit.</p>
    <pre id="setup-file">${c.file}</pre><div class="sx-actions"><button class="sx-btn sx-btn-small" type="button" data-copy="setup-file">Copy the file</button><a class="sx-btn sx-btn-small" href="/systems/${system.id}/stage/check-up">Back to the price</a></div>
    `
        : html`<p class="sx-note">Seam's runner has not been released yet, so there is no setup file to commit.</p>`
    }
  </div>`
  }
  <div class="sx-cols">
    <div class="sx-stack">
      <div class="sx-section">
        <div class="sx-section-head"><h2>No stored key</h2><span class="sx-status sx-info">Recommended</span></div>
        <p>Your ${host} shows the AI provider who it is, each time a job runs, and gets access for a few minutes. Nothing secret is kept anywhere, so nothing can leak or need replacing.</p>
        <ol class="sx-stack-s">
          <li><b>Create an account with your AI provider.</b></li>
          <li><b>Add a card.</b></li>
          <li><b>Set a monthly limit: we suggest $50 for now.</b> <span class="sx-small sx-muted">Enough for the check-up. We'll tell you before a later stage needs more.</span></li>
          <li><b>At the provider, let jobs of this one repository in.</b> <span class="sx-small sx-muted">This step is technical: you can hand it to someone.</span></li>
          <li><b>Put the three identifiers the provider shows on ${host}'s variables page.</b> <span class="sx-small sx-muted">Use these names:</span> ${c.variables.map((name, at, all) => html`<code>${name}</code>${at < all.length - 1 && ", "}`)}. <a href="${c.variablesPage}" rel="noopener noreferrer">Open ${host}'s variables page</a></li>
        </ol>
        <details class="sx-detail"><summary>${icon("open")}Technical detail: what to register at the provider</summary><div class="sx-detail-body">An issuer: <code>${c.issuer}</code>. A service account. A rule for that service account that matches the subject <code>${c.rule.subject}</code> exactly and the audience <code>${c.rule.audience}</code>, with the scope <code>${c.rule.scope}</code> and a token life of ${c.rule.token_lifetime_seconds} seconds. The rule names this repository and this branch and nothing wider. If the rule covers several workspaces, also set <code>${c.workspace}</code>.</div></details>
        <form method="post" action="/systems/${system.id}/ai-account">${csrf(f)}<div class="sx-actions"><button class="sx-btn${chosen !== "key" && " sx-btn-primary"}" type="submit" name="access" value="federation"${chosen === "federation" && " disabled"}>${chosen === "federation" ? "Chosen" : "Use no stored key"}</button></div></form>
      </div>
      <div class="sx-section">
        <div class="sx-section-head"><h2>A key on ${host}'s secret page</h2><span class="sx-small sx-muted">Simple</span></div>
        <ol class="sx-stack-s">
          <li><b>Create an account with your AI provider.</b></li>
          <li><b>Add a card.</b></li>
          <li><b>Set a monthly limit: we suggest $50 for now.</b></li>
          <li><b>Create a key, and keep the page open.</b></li>
          <li><b>Open ${host}'s secret page and paste the key there.</b> <span class="sx-small sx-muted">Use this name for it:</span> <code>${c.secret}</code>. <a href="${c.secretsPage}" rel="noopener noreferrer">Open ${host}'s secret page</a></li>
        </ol>
        <p class="sx-fee">${icon("checked")}<span>You paste the key into ${host}, not into Seam. Seam never sees it.</span></p>
        <form method="post" action="/systems/${system.id}/ai-account">${csrf(f)}<div class="sx-actions"><button class="sx-btn" type="submit" name="access" value="key"${chosen === "key" && " disabled"}>${chosen === "key" ? "Chosen" : "Use a key"}</button></div></form>
      </div>
    </div>
    <aside class="sx-aside">
      <h3>What it will cost</h3>
      <p class="sx-small">You see the full price of the check-up before anything starts, on the Check-up page.</p>
      <h3>What is sent</h3>
      <p class="sx-small">Your code goes to the AI provider under your own account's terms. Seam leaves out other people's code, data files, uploads and keys, and the secrets that the quick check found.</p>
      <h3>Not built yet</h3>
      <p class="sx-small sx-muted">A test call that says "Your AI account works", and sending this step to someone. Until then, the first full check-up is the test: the job says so if it is not let in, and spends nothing.</p>
    </aside>
  </div>
</div>`,
  });
}

// --- History and Settings.

export function history(f, c) {
  return base(f, c, {
    title: html`History · ${f.system.name} · Seam`,
    body: html`<div class="sx-body">
  <div class="sx-section-head"><div class="sx-head"><h1>History</h1><p class="sx-muted">Everything done, by whom, at what cost. Newest first.</p></div>
  <button class="sx-btn" type="button" data-print>${icon("download")}Download all</button></div>
  ${
    c.events.length
      ? html`<ol class="sx-panel sx-rows">${c.events.map(
          (event) => html`
    <li><div class="sx-row-split"><span class="sx-row-top"><span>${event.what}</span></span><span class="sx-small sx-muted">${dateFormat(new Date(event.at), "j M Y, H:i")} UTC · ${event.who} · ${event.cost ? html`$${event.costDollars}` : "free"}</span></div></li>`,
        )}
  </ol>`
      : html`<p class="sx-note">Nothing has happened yet.</p>`
  }
</div>`,
  });
}

// SEAM-LEARN-1: the repositories of a system, each with the branch Seam reads and why, and the owner's two buttons.
function repositoriesLine(f, c) {
  const system = f.system;
  const rows = c.learn.repositories;
  return html`<ul class="sx-people">${rows.map(
    (one) => html`<li><b>${one.repository}</b><span>${one.branch}${one.reason && html` · ${one.reason}`}</span>${one.staging && html`<span class="sx-small sx-muted">Staging branch: ${one.staging}</span>`}${
      c.owner && one.id > 0
        ? html`<details class="sx-detail"><summary class="sx-btn sx-btn-small">Change branch</summary><form method="post" action="/systems/${system.id}/settings/repositories/${one.id}/branch" class="sx-form">${csrf(f)}<label for="branch-${one.id}">Which branch is live in production?</label><input id="branch-${one.id}" name="branch" type="text" maxlength="100" required value="${one.branch}"><button class="sx-btn sx-btn-small" type="submit">Save</button></form></details>${rows.length > 1 ? html`<form method="post" action="/systems/${system.id}/settings/repositories/${one.id}/remove">${csrf(f)}<button class="sx-btn sx-btn-small sx-btn-danger" type="submit" aria-label="Remove ${one.repository} from this system">Remove</button></form>` : ""}`
        : ""
    }</li>`,
  )}</ul><details class="sx-detail"><summary>${icon("open")}Details</summary><div class="sx-wi-more sx-stack-s"><span class="sx-small sx-muted">A system holds one to ${c.learn.most} repositories. Seam reads each one in its look, and an issue or a fix is made in the first one.</span><span class="sx-small sx-muted">Seam reads what this system is built from through its application on ${f.host}, and keeps none of your code: only what it found.</span></div></details>`; // the owner's direction of 2026-12-09: the outcome first, the detail behind Details
}

export function settings(f, c) {
  const system = f.system;
  const host = f.host;
  const owner = c.owner;
  return base(f, c, {
    title: html`Settings · ${system.name} · Seam`,
    body: html`<div class="sx-body">
  <div class="sx-head"><h1>Settings</h1><p class="sx-muted">Who and what is connected. Eight settings, all on this page.</p></div>
  ${c.problem && html`<p class="sx-note" role="alert">${c.problem}</p>`}
  ${inviteLink(c)}
  <ol class="sx-panel sx-setlist">
    <li class="sx-set"><span class="sx-set-name"><span class="sx-set-num">1</span>System name</span><div class="sx-set-val"><span>${system.name}</span></div>
      ${owner ? html`<details class="sx-detail"><summary class="sx-btn sx-btn-small">Change</summary><form method="post" action="/systems/${system.id}/settings/name" class="sx-form">${csrf(f)}<label for="name">What should we call this system?</label><input id="name" name="name" type="text" maxlength="80" required value="${system.name}"><button class="sx-btn sx-btn-small" type="submit">Save</button></form></details>` : html`<span></span>`}</li>
    <li class="sx-set"><span class="sx-set-name"><span class="sx-set-num">2</span>People and roles</span><div class="sx-set-val"><ul class="sx-people">${c.people.map(
      (part) => html`<li><b>${part.roleDisplay}</b><span>${part.personId === f.person.id ? "You" : part.login}</span><span class="sx-small sx-muted">${part.role === "owner" ? "approve money, business rules and going live" : html`${part.role === "admin" ? "approves fixes and merges" : `approves code changes on ${host}`} · accepted ${dateFormat(new Date(part.since), "j M")}`}</span>${owner && system.via === "app" && (part.role === "reviewer" || part.role === "admin") ? html`<form method="post" action="/systems/${system.id}/settings/role">${csrf(f)}<input type="hidden" name="person" value="${part.personId}"><button class="sx-btn sx-btn-small" type="submit" name="role" value="${part.role === "admin" ? "reviewer" : "admin"}" aria-label="${part.role === "admin" ? "Make reviewer" : "Make admin"}: ${part.login}">${part.role === "admin" ? "Make reviewer" : "Make admin"}</button></form>` : ""}</li>`,
    )}</ul></div>
      ${owner ? html`<form method="post" action="/systems/${system.id}/settings/invite">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">Invite someone</button></form>` : html`<span></span>`}</li>
    <li class="sx-set"><span class="sx-set-name"><span class="sx-set-num">3</span>Repositories</span><div class="sx-set-val">${c.learn ? repositoriesLine(f, c) : html`<span>${system.repository}</span>`}${c.learn ? "" : c.app ? html`<span class="sx-small sx-muted">Seam reads what this system is built from through its application on ${host}, and keeps none of your code: only what it found.</span>` : html`<span class="sx-small sx-muted">Seam works inside your ${host}; its website never holds your code. In AI stages, code goes to your own AI provider under your account's terms.</span>`}</div>${c.learn && owner && f.system.accessLost === null && c.learn.repositories.length < c.learn.most ? html`<a class="sx-btn sx-btn-small" href="/systems/connected?add=${system.id}">Add another repository</a>` : html`<span></span>`}</li>
    <li class="sx-set"><span class="sx-set-name"><span class="sx-set-num">4</span>AI account</span><div class="sx-set-val">${c.app ? html`<span class="sx-row-top"><span class="sx-status sx-idle">${icon("idle")}Not needed</span><span>Seam's daily look uses no AI</span></span><span class="sx-small sx-muted">Seam asks for no AI account and no key for this system. "Ask for a change" uses the AI account of this Seam's operator, with ${MODEL.agents.provider}.</span>` : html`<span class="sx-row-top"><span class="sx-status sx-idle">${icon("idle")}Not needed yet</span><span>The quick check uses no AI</span></span><span class="sx-small sx-muted">From the full check-up on, you paste the key into ${host}, not into Seam. Seam never sees it.</span>`}</div><span></span></li>
    <li class="sx-set"><span class="sx-set-name"><span class="sx-set-num">5</span>Budget</span><div class="sx-set-val">${c.app ? html`<span>No budget · $0 used</span><span class="sx-small sx-muted">Seam's daily look, the issues it files and "Fix this" cost nothing. "Ask for a change" is paid by this Seam's operator, at most $${(MODEL.agents.caps.job / 100).toFixed(2)} a change.</span>` : html`<span>First monthly budget $${c.budget}, written in the setup file · $0 used</span><span class="sx-small sx-muted">The monthly budget covers watching and upkeep; a plan budget covers Changes. Seam stops and asks at either. Changing one opens a change on ${host} for you to accept.</span>`}</div><span></span></li>
    <li class="sx-set"><span class="sx-set-name"><span class="sx-set-num">6</span>Messages</span><div class="sx-set-val"><span class="sx-row-top"><span class="sx-status sx-idle">${icon("idle")}Not needed yet</span><span>Seam sends no messages yet</span></span><span class="sx-small sx-muted">Later: email, weekly; at once only for a live problem, a spending limit reached, or work blocked for a day.</span></div><span></span></li>
    <li class="sx-set"><span class="sx-set-name"><span class="sx-set-num">7</span>Cloud access</span><div class="sx-set-val"><span class="sx-row-top"><span class="sx-status sx-idle">${icon("idle")}Not needed yet</span><span>Seam never gets a key to your cloud</span></span>${c.app ? "" : html`<span class="sx-small sx-muted">From Go live, your cloud's alarms tell Seam only their name and whether they went off, and your own pipeline checks the key journeys on the live site with a made-up account that you hold. Only your pipeline can change your live system.</span>`}</div><span></span></li>
    <li class="sx-set"><span class="sx-set-name"><span class="sx-set-num">8</span>Remove Seam</span><div class="sx-set-val">${
      c.app
        ? html`<span>Seam stops looking at this repository and deletes its copy of the findings.</span><span class="sx-small sx-muted">The repository stays given to Seam's application on ${host} until you take it out there, on ${c.app.connect ? html`<a href="${c.app.connect}" rel="noopener noreferrer">the application's page on ${host}</a>` : html`the application's page on ${host}`} (Configure). While it stays given, Check what ${host} gives Seam, on Your systems, brings it back as a new system, looked at from the start.</span>`
        : html`<span>${system.ledgerKept ? html`Delete one file. Seam's record stays in your repository, on its own branch, until you delete that branch.` : "Delete one file. There is nothing else to remove."}</span><span class="sx-small sx-muted">Two steps. First, delete <a href="${c.fileLink}" rel="noopener noreferrer">${c.filePath}</a> on ${host}: Seam's job then never runs again. Second, press Remove Seam here: Seam's website deletes its copy of the findings at once and takes no more calls from the job.</span>`
    }</div>
      ${owner ? html`<details class="sx-detail"><summary class="sx-btn sx-btn-small sx-btn-danger">Remove Seam</summary><form method="post" action="/systems/${system.id}/settings/remove" class="sx-form">${csrf(f)}<label><input type="checkbox" name="sure" value="yes" required> Delete Seam's copy of the findings of ${system.name}. This cannot be undone.</label><button class="sx-btn sx-btn-small sx-btn-danger" type="submit">Remove Seam</button></form></details>` : html`<span></span>`}</li>
  </ol>${c.app && html`
  <div class="sx-panel sx-stack-s"><h2>New to Seam?</h2><form method="post" action="/tour" class="sx-tour-again">${csrf(f)}<input type="hidden" name="back" value="/systems/${system.id}/"><button class="sx-btn sx-btn-small" type="submit" name="to" value="again">Show me around again</button></form><p class="sx-small"><a href="/how-seam-works">How Seam works</a>: the same steps, on one page.</p></div>`}
</div>`,
  });
}

// SEAM-AMPLIFY-1: e-mail from the operator, by consent (pages-contact.js).
export function contact(f, c) {
  return base(f, c, { title: "E-mail from Seam · Seam", body: contactBody(f, c) });
}
