// The page shell of Seam's application: one light bar at the top (the brand, the four places of a system, the system's name with the
// switcher to the other systems, and the account), and the page below it. The four stages of the platform are a picture for the landing
// page and the sign-in page (STAGES, stageMap) and no longer the navigation: Home holds the checking, the changes and the history.
// pages.js `base` calls this when the frame has a shell (shell-data.js); every page's own body goes in the main column.

import { html } from "./html.js";

const csrf = (f) => html`<input type="hidden" name="csrfmiddlewaretoken" value="${f.csrf()}">`;

const I = (paths) => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  user: I(html`<circle cx="8" cy="5.5" r="2.7"/><path d="M2.5 14c.7-2.8 2.9-4.3 5.5-4.3s4.8 1.5 5.5 4.3"/>`),
  down: I(html`<path d="M4 6l4 4 4-4"/>`),
};

// The four stages of the platform, in the order of the product, as the landing page and the sign-in page draw them. state: live | building | next.
export const STAGES = [
  { name: "Check", state: "live", items: [{ label: "Security check" }] },
  { name: "Fix and change", state: "live", items: [{ label: "Ask for a change" }] },
  { name: "Learn the application", state: "building", learn: true, items: [{ label: "Your system" }] },
  { name: "Look after it", state: "next", items: [] },
];
// The stage that Learn builds is live when SEAM_LEARN is on (shell-data.js).
export const stagesOf = (learn) => (learn ? STAGES.map((stage) => (stage.learn ? { ...stage, state: "live" } : stage)) : STAGES);
export const STATE = { live: "", building: "Being built", next: "Coming next" }; // a stage that is live carries no tag

// The four stages as a picture, without links: the landing page and the sign-in page draw them so.
export const stageMap = (learn = false) =>
  html`<ol class="sh-stages">${stagesOf(learn).map(
    (stage) => html`<li class="sh-stage is-${stage.state}"><p class="sh-stage-head"><span class="sh-stop" aria-hidden="true"></span><span class="sh-stage-name">${stage.name}</span>${STATE[stage.state] && html`<span class="sh-state">${STATE[stage.state]}</span>`}</p><ul class="sh-items">${stage.items.map((item) => html`<li><span class="sh-link ${stage.state === "live" ? "" : "is-off"}"><span class="sh-label">${item.label}</span></span></li>`)}</ul></li>`,
  )}</ol>`;

// The four places of a system, in the bar: Home, Ask Seam, Your system and Settings. A place that does not exist yet (Your system, with Learn off) is text.
function places(f, c) {
  const system = f.system && f.role !== "invited" ? f.system : null;
  if (system === null) return "";
  const shell = f.shell;
  const place = c.place ?? "";
  const tab = (href, label, here, tail = "") => html`<a class="sh-tab" href="${href}"${here && html` aria-current="page"`}>${label}${tail}</a>`;
  const need = shell.needing ? html`<span class="sh-count is-bad">${shell.needing}<span class="sx-vh"> need you</span></span>` : "";
  const inApp = shell.repositories.length > 0;
  const mine = inApp && shell.learn ? tab(`/systems/${system.id}/model`, "Your system", place === "model") : inApp ? html`<span class="sh-tab is-off">Your system<span class="sx-vh"> (being built)</span></span>` : "";
  const ask = inApp ? tab(`/systems/${system.id}/change`, "Ask Seam", place === "change") : "";
  // SEAM-HOST-1: "Look after it", hosting (beta): the operator only, as the owner or an admin of this system (hosting.js checks it again)
  const care = inApp && shell.hosting ? tab(`/systems/${system.id}/look-after`, "Look after it", place === "look-after", html` <span class="sx-tag">Beta</span>`) : "";
  return html`<nav class="sh-nav" aria-label="Seam">${tab(`/systems/${system.id}/`, "Home", place === "home", need)}${ask}${mine}${care}${tab(`/systems/${system.id}/settings`, "Settings", place === "settings")}</nav>`;
}

// The system selector, top right: a menu that opens in place, without script.
function selector(f) {
  const shell = f.shell;
  const system = f.system && f.role !== "invited" ? f.system : null;
  return html`<details class="sh-pop sh-sel"><summary class="sh-sum"><span class="sh-sum-text"><span class="sh-sum-lbl">System</span><span class="sh-sum-val">${system ? system.name : shell.systems.length ? "Choose a system" : "No system yet"}</span></span>${ICONS.down}</summary>
<div class="sh-menu"><ul class="sh-menu-list" aria-label="Your systems">${shell.systems.map((one) => html`<li><a href="/systems/${one.id}/"${system && one.id === system.id && html` aria-current="true"`}>${one.name}</a></li>`)}</ul><div class="sh-menu-foot"><a href="/systems/">All systems</a>${shell.demo ? html`<a href="/try">Use your own repositories</a>` : html`<a href="/systems/add">Connect a repository</a>`}</div></div></details>`;
}

const account = (f) =>
  html`<details class="sh-pop sh-acct"><summary class="sh-sum sh-sum-icon" aria-label="Account of ${f.person.login}">${ICONS.user}</summary><div class="sh-menu"><p class="sh-menu-name">Signed in as <b>${f.person.login}</b></p><div class="sh-menu-foot sh-menu-first"><a href="/how-seam-works">How Seam works</a>${f.shell.operator ? html`<a href="/operator/repository-app">Seam's application</a><a href="/operator/people">People who signed in</a><a href="/operator/support">Support requests${f.shell.support ? ` (${f.shell.support})` : ""}</a>` : ""}<a href="/terms">Terms of use</a><a href="/privacy">Privacy policy</a></div><form method="post" action="/sign-out" class="sx-out">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">Sign out</button></form></div></details>`;

// The whole page. `top` is a strip above the body (the earlier way's set-up steps); `plain` leaves out the places of the bar.
export function shellPage(f, c, { title, top, plain, body, notes, toasts, tail, card }) {
  const person = f.person;
  const shell = f.shell;
  const showPlaces = person !== null && !plain && f.role !== "invited";
  const main = body.text.includes("<main") ? body : html`<main>${body}</main>`;
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="preload" href="/static/schibsted-grotesk.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/static/seam.css">
<link rel="stylesheet" href="/static/page.css">
<link rel="icon" type="image/png" sizes="32x32" href="/static/icon-32.png">
<link rel="apple-touch-icon" sizes="256x256" href="/static/icon-256.png">
<script src="/static/seam.js" defer></script>
</head>
<body class="sh-body"${c.refresh && html` data-refresh="20"`}${c.wait && html` data-refresh="5" data-refresh-most="120"`}${c.reload && html` data-refresh="60"`}${c.go && html` data-go="${c.go}"`}>
<div class="seam-ui"><a class="sh-skip" href="#content">Skip to the main content</a>${toasts}
<div class="sh${showPlaces ? "" : " is-plain"}" id="sh">
<header class="sh-top"><a class="sx-brand" href="${person ? "/systems/" : "/"}"><img class="sx-logo" src="/static/seam-mark.png" width="34" height="34" alt=""><span class="sx-word">seam</span></a>
${showPlaces ? places(f, c) : ""}
<div class="sh-topend">${person ? html`${selector(f)}${account(f)}` : html`${shell.demoOn && html`<a class="sh-toplink" href="/demo">Demo</a>`}<a class="sh-toplink" href="/terms">Terms</a><a class="sh-toplink" href="/privacy">Privacy</a>`}</div></header>
<div class="sh-col"><div class="sh-content" id="content" tabindex="-1">
${notes}${top || ""}${main}${tail}
</div></div>
</div>${card}</div>
</body>
</html>
`;
}
