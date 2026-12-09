// The model page of a system, "Is this your system?" (SEAM-LEARN-1, slice 3, 3.4; built in views-model.js). Plain markup from the existing
// helpers: a heading, sections, lists and two forms, and one picture, the map, which the server draws as an SVG with classes of seam.css
// (no inline style, no script). Every text in it came from the host or from Amazon Nova: it is shown as text, through html.js.

import { dollars, LIMITS } from "./explain.js";
import { html } from "./html.js";
import { base, csrf, icon, more, where } from "./pages.js";
import { syncLine } from "./pages-app.js";
import { dateFormat } from "./py.js";
import { CORRECTION_MOST } from "./understand.js";

const day = (ms) => dateFormat(new Date(ms), "j M");
const cut = (text, most) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);

// --- The map: one band for each repository, one box for each part, one line for each link between two. Repositories are stacked, so
// that the map reads at the width of a phone. A link leaves the band's left edge at the height of its part and goes down a lane.
const WIDTH = 420;
const BAND_X = 64;
const PART = { width: 166, height: 34, gap: 6, row: 42 };
const LANES = 6;

export function mapOf(repos, links, confirmed) {
  let y = 4;
  const bands = [];
  const anchor = new Map(); // part id -> y of its row's middle
  const bandOf = new Map(); // repository short name -> y of its header
  for (const repo of repos) {
    const rows = Math.max(1, Math.ceil(repo.parts.length / 2));
    const height = 26 + rows * PART.row + 2;
    const boxes = repo.parts.map((part, at) => {
      const [x, top] = [BAND_X + 8 + (at % 2) * (PART.width + PART.gap), y + 26 + Math.floor(at / 2) * PART.row];
      anchor.set(part.id, top + PART.height / 2);
      return { part, x, top };
    });
    bandOf.set(repo.short, y + 12);
    bands.push({ repo, y, height, boxes });
    y += height + 12;
  }
  const lines = links.map((one, at) => {
    const from = anchor.get(one.fromPart) ?? bandOf.get(one.from.repo) ?? 0;
    const to = anchor.get(one.toPart) ?? bandOf.get(one.to.repo) ?? 0;
    return { from, to, lane: BAND_X - 8 - (at % LANES) * 8 };
  });
  const linked = new Set(links.flatMap((one) => [one.fromPart, one.toPart]));
  const summary = `${repos.length} repositor${repos.length === 1 ? "y" : "ies"}, ${repos.reduce((sum, one) => sum + one.parts.length, 0)} parts and ${links.length} link${links.length === 1 ? "" : "s"} between repositories. The parts and the links are listed in words below.`;
  return html`<svg class="sx-map" viewBox="0 0 ${WIDTH} ${y}" role="img" aria-labelledby="map-title map-desc">
<title id="map-title">Map of this system</title><desc id="map-desc">${summary}</desc>
<defs><marker id="sx-map-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path class="sx-map-arrow" d="M0 0L8 4L0 8z"/></marker></defs>
${bands.map((band) => html`<g class="sx-map-band"><rect class="sx-map-band-box" x="${BAND_X}" y="${band.y}" width="${WIDTH - BAND_X - 4}" height="${band.height}" rx="8"/><text class="sx-map-head" x="${BAND_X + 8}" y="${band.y + 17}">${cut(band.repo.repository, 44)}</text>${band.boxes.length ? "" : html`<text class="sx-map-text" x="${BAND_X + 8}" y="${band.y + 46}">Not read yet</text>`}${band.boxes.map((box) => html`<g class="sx-map-part${linked.has(box.part.id) ? " is-linked" : ""}"><rect x="${box.x}" y="${box.top}" width="${PART.width}" height="${PART.height}" rx="6"/><text class="sx-map-text" x="${box.x + 8}" y="${box.top + 21}">${cut(box.part.name || box.part.label, 22)}</text></g>`)}</g>`)}
${lines.map((one) => html`<path class="sx-map-link${confirmed ? "" : " is-inferred"}" d="M${BAND_X} ${one.from} H${one.lane} V${one.to} H${BAND_X - 1}" marker-end="url(#sx-map-arrow)"/>`)}
</svg>`;
}

// --- The page (the lighter screens): the purpose, the map and the one decision first; everything else behind "Details".

const sourceList = (c, ids) => html`<ul class="sx-sources">${ids.map((id) => html`<li><span class="sx-ver">${c.labels[id] ?? id}</span></li>`)}</ul>`;

// The state, as the one chip under the purpose.
function chip(f, c) {
  const row = c.row;
  if (c.state === "reading") return html`<span class="sx-status sx-wait">${icon("wait")}Reading</span>`;
  if (c.state === "linking") return html`<span class="sx-status sx-wait">${icon("wait")}Linking</span>`;
  if (row.state === "confirmed") return html`<span class="sx-status sx-good">${icon("good")}Confirmed by ${f.person?.login === c.confirmedBy ? "you" : c.confirmedBy} on ${day(row.confirmed)}</span>`;
  if (row.state === "ready") return html`<span class="sx-status sx-warn">${icon("warn")}Please check</span>`;
  return html`<span class="sx-status sx-wait">${icon("wait")}Writing</span>`;
}

// What Seam is doing, when there is no model to show yet.
function waiting(c) {
  const row = c.row;
  if (c.state === "reading") return html`<p class="ls-line" role="status">Seam reads the code. The page shows how far it is.</p>`;
  if (c.state === "linking") return html`<p class="ls-line" role="status">Seam links the repositories now.</p>`;
  if (row.state === "learning") return c.off ? html`<p class="sx-note ls-note" role="status">${c.offWords}</p>` : html`<p class="ls-line" role="status">${row.said || "Seam draws the map now. Look again in a moment."}</p>`;
  return "";
}

// The one decision: Yes, or Correct it. A confirmed model has Sync instead of Yes, and says it is up to date.
function actions(f, c) {
  const row = c.row;
  if (!c.owner || row === null) return f.role === "reviewer" || f.role === "admin" ? html`<p class="sx-small sx-muted ls-note">Only the owner can confirm or correct this map.</p>` : "";
  const confirm = row.state === "ready" ? html`<form method="post" action="/systems/${f.system.id}/model/confirm">${csrf(f)}<button class="sx-btn sx-btn-primary" type="submit">Yes, this is my system</button></form>` : "";
  if (row.state === "learning") return c.stopped && !c.off ? html`<div class="ls-acts"><form method="post" action="/systems/${f.system.id}/model/correct">${csrf(f)}<button class="sx-btn" type="submit">Try again</button></form></div>` : "";
  const correct = html`<details class="ls-correct"><summary>Correct it</summary><form method="post" action="/systems/${f.system.id}/model/correct">${csrf(f)}<label for="model-correction" class="sx-small">${row.state === "ready" ? "What is wrong or missing?" : "Something changed, or is wrong? Say what."}</label><textarea id="model-correction" name="correction" rows="4" maxlength="${CORRECTION_MOST}" required></textarea><button class="sx-btn" type="submit"${c.off ? " disabled" : ""}>Ask again with my words</button></form></details>`;
  const sync = row.state === "confirmed" ? html`<form method="post" action="/systems/${f.system.id}/model/sync">${csrf(f)}<button class="sx-btn" type="submit"${c.updating ? " disabled" : ""}>Sync</button></form><span class="sx-small sx-muted">Changed the code outside Seam? Press Sync.</span>` : "";
  return html`<div class="ls-acts" aria-label="Confirm or correct the map">${confirm}${sync}${correct}</div>`;
}

export function model(f, c) {
  const system = f.system;
  const row = c.row;
  const inferred = row?.state === "confirmed" ? html`<span class="sx-status sx-good">${icon("good")}Confirmed</span>` : html`<span class="sx-status sx-info">${icon("idle")}Inferred</span>`;
  const ready = row !== null && row.state !== "learning";
  const parted = c.repos.some((one) => one.parts.length);
  const confirmed = row?.state === "confirmed";
  const state = confirmed ? (c.updating ? html`<span class="sx-status sx-wait">${icon("wait")}Updating</span>` : c.outside ? "" : html`<span class="sx-status sx-good">${icon("good")}Up to date</span>`) : "";
  return base(f, c, {
    title: html`${confirmed ? "Your system" : "Is this your system?"} · ${system.name} · Seam`,
    body: html`<main class="sx-body sx-model ls">
  ${where(f, "Your system")}
  <h1>${confirmed ? "This is your system." : "Is this your system?"}</h1>
  ${c.said && html`<p class="sx-note ls-note" role="status">${c.said}</p>`}
  ${ready && html`<p class="ls-purpose">${row.purpose}</p>`}
  <p class="ls-chips">${chip(f, c)}</p>
  ${waiting(c)}
  ${parted && html`<div class="ls-mapbox" id="model-map">${mapOf(c.repos, c.links, confirmed)}</div>${confirmed ? "" : html`<p class="ls-key">Dashed lines are links that Seam guessed.</p>`}`}
  ${c.changes.length > 0 && html`<section class="ls-details-open" aria-labelledby="model-changes"><h2 id="model-changes">Your map changed: ${c.changes.length} change${c.changes.length === 1 ? "" : "s"} to check</h2><ul class="sx-rows">${c.changes.map((one) => html`<li><p>${one}</p></li>`)}</ul></section>`}
  ${state && html`<p class="ls-chips">${state}<span class="sx-small sx-muted">Seam updates this after each fix it merges.</span></p>`}
  ${actions(f, c)}
  ${syncLine(f, c)}
  ${c.save && html`<p class="sx-changeline" role="status"><span>The copy of the map in your repository is out of date.</span><span class="sx-sync"><form method="post" action="/systems/${f.system.id}/model/save">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">Save the map to your repository</button></form></span></p>`}
  ${more(
    "Details",
    html`<dl class="ls-facts">${c.repos.map((one) => html`<dt>${one.short}</dt><dd><code>${one.repository}</code>, branch ${one.branch}. ${one.stage}</dd>`)}${c.links.length > 0 && html`<dt>Links</dt><dd><ul class="sx-rows">${c.links.map((one) => html`<li>${inferred} ${one.words}: <span class="sx-ver">${one.via}</span></li>`)}</ul></dd>`}${(c.services.length > 0 || c.shared.length > 0) && html`<dt>Outside</dt><dd>${c.services.length > 0 && html`<p>Outside services: ${c.services.map((one) => `${one.name} (${one.repos.join(", ")})`).join("; ")}.</p>`}${c.shared.length > 0 && html`<p>Settings that more than one repository reads (their names only, never their values): ${c.shared.map((one) => `${one.name} (${one.repos.join(", ")})`).join("; ")}.</p>`}</dd>`}${c.questions.length > 0 && html`<dt>Seam asks</dt><dd><ul class="sx-rows">${c.questions.map((one) => html`<li>${one.text}</li>`)}</ul></dd>`}<dt>Built from</dt><dd>The names of your files, never from your code. ${confirmed ? "Seam's actions use this map." : "Until you confirm it, no action of Seam uses this map."}${c.dropped > 0 && ` Seam left out ${c.dropped} statement${c.dropped === 1 ? "" : "s"} of ${c.modelName || "the AI"} that no file supports.`}</dd><dt>Cost</dt><dd>Correcting it uses part of the AI budget of this Seam. Explain and Learn share ${dollars(LIMITS.allCost)} a month.</dd></dl>
${parted && html`<div class="sx-stack"><h3>The parts</h3>${c.repos.filter((one) => one.parts.length).map((repo) => html`<div class="sx-stack-s"><b>${repo.repository}</b><ul class="sx-rows">${repo.parts.map((part) => html`<li><p><b>${part.name || part.label}</b>${part.name && html` <span class="sx-small sx-muted">(${part.label}: ${part.files} files, ${part.tests} with tests)</span>`}</p>${part.job ? html`<p>${part.job}</p>${sourceList(c, part.sources)}` : html`<p class="sx-small sx-muted">${ready ? "Seam has no description of this part that its files support." : `${part.files} files, ${part.tests} with tests.`}</p>`}</li>`)}</ul></div>`)}</div>`}
${c.flows.length > 0 && html`<div class="sx-stack"><h3>What it does</h3>${c.flows.map((flow) => html`<div class="sx-stack-s"><b>${flow.name}</b><ol>${flow.steps.map((step) => html`<li>${step}</li>`)}</ol>${sourceList(c, flow.sources)}</div>`)}</div>`}`,
    true,
  )}
</main>`,
  });
}
