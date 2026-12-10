// The page shell of Seam's application: a top bar, a left column of navigation, and the page in the main
// column. The left column shows the whole platform as four stages, with the stages that do not exist
// yet marked as such, and, inside a system, its repositories. pages.js `base` calls this when the frame
// has a shell (shell-data.js); every page's own body is unchanged and goes in the main column.
//
// Each stage below is one line to change when a stage grows a page: give the item a `to`.

import { html } from "./html.js";

const csrf = (f) => html`<input type="hidden" name="csrfmiddlewaretoken" value="${f.csrf()}">`;

const I = (paths) => html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true">${paths}</svg>`;
const ICONS = {
  systems: I(html`<rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="9" y="2.5" width="4.5" height="4.5" rx="1"/><rect x="2.5" y="9" width="4.5" height="4.5" rx="1"/><rect x="9" y="9" width="4.5" height="4.5" rx="1"/>`),
  plus: I(html`<path d="M8 3v10M3 8h10"/>`),
  check: I(html`<path d="M8 1.8l5 1.8v4.1c0 3-2.1 5.2-5 6.5-2.9-1.3-5-3.5-5-6.5V3.6z"/><path d="M5.8 8l1.7 1.7 3-3.2"/>`),
  fix: I(html`<circle cx="4" cy="3.8" r="1.5"/><circle cx="4" cy="12.2" r="1.5"/><path d="M4 5.3v5.4M12 12.2V7.5a2.5 2.5 0 0 0-2.5-2.5H7.5M9.2 2.8L7.3 5l1.9 2.2"/>`),
  change: I(html`<path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/><path d="M5.5 6h5M5.5 8h3"/>`),
  structure: I(html`<path d="M8 2l6 3-6 3-6-3z"/><path d="M2 8l6 3 6-3M2 11l6 3 6-3"/>`),
  graph: I(html`<circle cx="4" cy="4" r="1.6"/><circle cx="12" cy="4" r="1.6"/><circle cx="8" cy="12" r="1.6"/><path d="M5.5 4h5M4.9 5.4l2.2 5.2M11.1 5.4L8.9 10.6"/>`),
  pipelines: I(html`<path d="M2 5h9M9 2.8L11.2 5 9 7.2M14 11H5M7 8.8L4.8 11 7 13.2"/>`),
  hosting: I(html`<path d="M4.5 12h7a3 3 0 0 0 .4-6A4 4 0 0 0 4.3 6 3 3 0 0 0 4.5 12z"/>`),
  infrastructure: I(html`<rect x="2.5" y="3" width="11" height="4" rx="1"/><rect x="2.5" y="9" width="11" height="4" rx="1"/><path d="M5 5h.01M5 11h.01"/>`),
  upgrades: I(html`<path d="M8 13V3M4 7l4-4 4 4"/>`),
  history: I(html`<circle cx="8" cy="8" r="6.5"/><path d="M8 4.5V8l2.5 1.5"/>`),
  settings: I(html`<path d="M3 5h10M3 11h10M6 3.2v3.6M10 9.2v3.6"/>`),
  repo: I(html`<circle cx="4.5" cy="3.8" r="1.5"/><circle cx="4.5" cy="12.2" r="1.5"/><circle cx="11.5" cy="5.5" r="1.5"/><path d="M4.5 5.3v5.4M11.5 7c0 2.4-2.4 2.8-7 3.2"/>`),
  user: I(html`<circle cx="8" cy="5.5" r="2.7"/><path d="M2.5 14c.7-2.8 2.9-4.3 5.5-4.3s4.8 1.5 5.5 4.3"/>`),
  down: I(html`<path d="M4 6l4 4 4-4"/>`),
  menu: I(html`<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>`),
  close: I(html`<path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/>`),
};

// The four stages of the platform, in the order of the product. state: live | building | next.
// An item with `to` is a link. An item without it is a place that does not exist yet: it is shown, and it says so.
export const STAGES = [
  { name: "Check", state: "live", items: [{ icon: "check", label: "Security check", place: "home", to: (s) => `/systems/${s}/` }] },
  { name: "Fix and change", state: "live", items: [{ icon: "change", label: "Ask for a change", place: "change", to: (s) => `/systems/${s}/change`, change: true }] },
  { name: "Learn the application", state: "building", learn: true, items: [{ icon: "structure", label: "Your system", place: "model", to: (s) => `/systems/${s}/model` }] },
  { name: "Look after it", state: "next", items: [] },
];
// The stage that Learn builds is live when SEAM_LEARN is on (shell-data.js), and a place that does not exist yet when it is off.
export const stagesOf = (learn) => (learn ? STAGES.map((stage) => (stage.learn ? { ...stage, state: "live" } : stage)) : STAGES);
export const STATE = { live: "", building: "Being built", next: "Coming next" }; // a stage that is live carries no tag

// current: "page" for the page that is open; "true" for the repository chosen as a filter of it.
const link = (href, icon, label, { current = false, tail = "", cls = "" } = {}) =>
  html`<a class="sh-link${cls && html` ${cls}`}" href="${href}"${current && html` aria-current="${current}"`}><span class="sh-tile">${ICONS[icon]}</span><span class="sh-label">${label}</span>${tail}</a>`;

const count = (n) => (n ? html`<span class="sh-count is-bad">${n}<span class="sx-vh"> need you</span></span>` : "");

// The four stages as a picture, without links: the landing page and the sign-in page draw them so.
export const stageMap = (learn = false) =>
  html`<ol class="sh-stages">${stagesOf(learn).map(
    (stage) => html`<li class="sh-stage is-${stage.state}"><p class="sh-stage-head"><span class="sh-stop" aria-hidden="true"></span><span class="sh-stage-name">${stage.name}</span>${STATE[stage.state] && html`<span class="sh-state">${STATE[stage.state]}</span>`}</p><ul class="sh-items">${stage.items.map((item) => html`<li><span class="sh-link ${stage.state === "live" ? "" : "is-off"}"><span class="sh-label">${item.label}</span></span></li>`)}</ul></li>`,
  )}</ol>`;

// The left column.
function side(f, c) {
  const shell = f.shell;
  const system = f.system && f.role !== "invited" ? f.system : null;
  const place = c.place ?? "";
  const inApp = system !== null && shell.repositories.length > 0;
  const asks = inApp && (f.role === "owner" || f.role === "admin" || f.role === "reviewer");
  const off = (item) => html`<li><span class="sh-link is-off"><span class="sh-tile">${ICONS[item.icon]}</span><span class="sh-label">${item.label}</span></span></li>`;
  const stageItem = (stage) => (item) => {
    if (system === null) return ""; // the list of systems: the stages are a picture, with no place to open
    if (item.to === undefined || !inApp || (stage.learn && !shell.learn)) return off(item); // a place that does not exist yet, or no system chosen yet
    if (item.change && !asks) return "";
    return html`<li>${link(item.to(system.id), item.icon, item.label, { current: item.place !== undefined && item.place === place && "page", tail: item.place === "home" ? count(shell.needing) : "" })}</li>`;
  };
  const stages = html`<ol class="sh-stages" aria-label="The stages of Seam">${stagesOf(shell.learn).map(
    (stage) => html`<li class="sh-stage is-${stage.state}"><p class="sh-stage-head"><span class="sh-stop" aria-hidden="true"></span><span class="sh-stage-name">${stage.name}</span>${STATE[stage.state] && html`<span class="sh-state">${STATE[stage.state]}</span>`}</p><ul class="sh-items">${stage.items.map(stageItem(stage))}</ul></li>`,
  )}</ol>`;
  let middle;
  if (inApp) {
    middle = html`<div class="sh-sys"><p class="sh-sysname">${system.name}</p></div>
${stages}`;
  } else if (system !== null) {
    middle = html`<div class="sh-sys"><p class="sh-sysname">${system.name}</p></div><ul class="sh-list"><li>${link(`/systems/${system.id}/`, "check", "Home", { current: place === "home" && "page" })}</li></ul>`; // a system of the earlier way
  } else {
    middle = html`<ul class="sh-list">
<li>${link("/systems/", "systems", "Your systems", { current: place === "systems" && "page", tail: html`<span class="sh-count">${shell.systems.length}<span class="sx-vh"> systems</span></span>` })}</li>
<li>${shell.demo ? link("/try", "plus", "Use your own repositories") : link("/systems/add", "plus", "Connect a repository")}</li>
</ul>
${stages}`;
  }
  return html`<nav class="sh-nav" aria-label="Seam"><div class="sh-scroll">
${middle}
</div><div class="sh-pinned">
${system !== null ? html`<ul class="sh-list"><li>${link("/systems/", "systems", "Your systems", { current: place === "systems" && "page", tail: html`<span class="sh-count">${shell.systems.length}<span class="sx-vh"> systems</span></span>` })}</li><li>${link(`/systems/${system.id}/history`, "history", "History", { current: place === "history" && "page" })}</li><li>${link(`/systems/${system.id}/settings`, "settings", "Settings", { current: place === "settings" && "page" })}</li></ul>` : ""}
</div></nav>`;
}

// The system selector, top right: a menu that opens in place, without script.
function selector(f) {
  const shell = f.shell;
  const system = f.system && f.role !== "invited" ? f.system : null;
  return html`<details class="sh-pop sh-sel"><summary class="sh-sum"><span class="sh-sum-text"><span class="sh-sum-lbl">System</span><span class="sh-sum-val">${system ? system.name : shell.systems.length ? "Choose a system" : "No system yet"}</span></span>${ICONS.down}</summary>
<div class="sh-menu"><ul class="sh-menu-list" aria-label="Your systems">${shell.systems.map((one) => html`<li><a href="/systems/${one.id}/"${system && one.id === system.id && html` aria-current="true"`}>${one.name}</a></li>`)}</ul><div class="sh-menu-foot"><a href="/systems/">All systems</a>${shell.demo ? html`<a href="/try">Use your own repositories</a>` : html`<a href="/systems/add">Connect a repository</a>`}</div></div></details>`;
}

const account = (f) =>
  html`<details class="sh-pop sh-acct"><summary class="sh-sum sh-sum-icon" aria-label="Account of ${f.person.login}">${ICONS.user}</summary><div class="sh-menu"><p class="sh-menu-name">Signed in as <b>${f.person.login}</b></p><div class="sh-menu-foot sh-menu-first"><a href="/how-seam-works">How Seam works</a>${f.shell.operator ? html`<a href="/operator/repository-app">Seam's application</a><a href="/operator/people">People who signed in</a>` : ""}<a href="/terms">Terms of use</a><a href="/privacy">Privacy policy</a></div><form method="post" action="/sign-out" class="sx-out">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">Sign out</button></form></div></details>`;

// The whole page. `top` is a strip above the body (the earlier way's set-up steps); `plain` leaves out the left column.
export function shellPage(f, c, { title, top, plain, body, notes, toasts, tail, card }) {
  const person = f.person;
  const shell = f.shell;
  const showSide = person !== null && !plain && f.role !== "invited";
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
<div class="sh${showSide ? "" : " is-plain"}" id="sh">
<header class="sh-top"><div class="sh-brandcell">${showSide ? html`<a class="sh-burger" id="sh-burger" href="#sh-side" aria-controls="sh-side"><span class="sx-vh">Menu</span>${ICONS.menu}</a>` : ""}<a class="sx-brand" href="${person ? "/systems/" : "/"}"><img class="sx-logo" src="/static/seam-mark.png" width="34" height="34" alt=""><span class="sx-word">seam</span></a></div>
<div class="sh-topend">${person ? html`${selector(f)}${account(f)}` : html`${shell.demoOn && html`<a class="sh-toplink" href="/demo">Demo</a>`}<a class="sh-toplink" href="/terms">Terms</a><a class="sh-toplink" href="/privacy">Privacy</a>`}</div></header>
${showSide ? html`<div class="sh-side" id="sh-side"><a class="sh-closer" href="#content"><span class="sx-vh">Close the menu</span>${ICONS.close}</a>${side(f, c)}</div><a class="sh-scrim" href="#content" tabindex="-1" aria-hidden="true"></a>` : ""}
<div class="sh-col"><div class="sh-content" id="content" tabindex="-1">
${notes}${top || ""}${main}${tail}
</div></div>
</div>${card}</div>
</body>
</html>
`;
}
