// The model page of a system, "Is this your system?" (SEAM-LEARN-1, slice 3, 3.4; built in views-model.js). Plain markup from the existing
// helpers: a heading, sections, lists and two forms, and one picture, the map, which the server draws as an SVG with classes of seam.css
// (no inline style, no script). Every text in it came from the host or from Amazon Nova: it is shown as text, through html.js.

import { dollars, LIMITS } from "./explain.js";
import { html } from "./html.js";
import { base, csrf, speak } from "./pages.js";
import { outsideWords } from "./update.js";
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
  const summary = `${repos.reduce((sum, one) => sum + one.parts.length, 0)} parts and ${links.length} link${links.length === 1 ? "" : "s"} between them. The parts and the links are listed in words below.`;
  return html`<svg class="sx-map" viewBox="0 0 ${WIDTH} ${y}" role="img" aria-labelledby="map-title map-desc">
<title id="map-title">Map of this system</title><desc id="map-desc">${summary}</desc>
<defs><marker id="sx-map-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path class="sx-map-arrow" d="M0 0L8 4L0 8z"/></marker></defs>
${bands.map((band) => html`<g class="sx-map-band"><rect class="sx-map-band-box" x="${BAND_X}" y="${band.y}" width="${WIDTH - BAND_X - 4}" height="${band.height}" rx="8"/><text class="sx-map-head" x="${BAND_X + 8}" y="${band.y + 17}">${cut(band.repo.repository, 44)}</text>${band.boxes.length ? "" : html`<text class="sx-map-text" x="${BAND_X + 8}" y="${band.y + 46}">Not read yet</text>`}${band.boxes.map((box) => html`<g class="sx-map-part${linked.has(box.part.id) ? " is-linked" : ""}"><rect x="${box.x}" y="${box.top}" width="${PART.width}" height="${PART.height}" rx="6"/><text class="sx-map-text" x="${box.x + 8}" y="${box.top + 21}">${cut(box.part.name || box.part.label, 22)}</text></g>`)}</g>`)}
${lines.map((one) => html`<path class="sx-map-link${confirmed ? "" : " is-inferred"}" d="M${BAND_X} ${one.from} H${one.lane} V${one.to} H${BAND_X - 1}" marker-end="url(#sx-map-arrow)"/>`)}
</svg>`;
}

// --- The page (Your system, in the style of Home): Seam says what you run, shows the tools it depends on, asks if the picture is right,
// and keeps everything else under "How it fits together".

const sourceList = (c, ids) => html`<ul class="sx-sources">${ids.map((id) => html`<li><span class="sx-ver">${c.labels[id] ?? id}</span></li>`)}</ul>`;

// The purpose, in at most two sentences.
const twoSentences = (text) => (String(text).match(/[^.!?]+[.!?]+/g) ?? [String(text)]).slice(0, 2).join("").trim();

// The first line: what the person runs, or how far Seam is.
function speaks(f, c) {
  const row = c.row;
  const ready = row !== null && row.state !== "learning";
  if (ready) return { text: "This is what you run.", line: twoSentences(row.purpose), you: false };
  if (c.state === "reading") return { text: "Seam is reading your system.", line: "Seam reads the code. The page shows how far it is.", you: false };
  if (c.state === "linking") return { text: "Seam is putting the parts together.", line: "Look again in a moment.", you: false };
  if (c.off) return { text: "Seam cannot draw your system yet.", line: c.offWords, you: true };
  return { text: "Seam is drawing your system.", line: row?.said || "Look again in a moment.", you: false };
}

// One card for each outside tool that the code shows: its kind as a quiet label, its name, what it does, and its state.
const toolCard = (c, one) => html`<div class="fx-card"><span class="fx-k">${one.label}</span><b>${one.name}</b><small>${one.line}</small>${one.open > 0 ? html`<a class="fx-att" href="${c.homeHref}">${one.open} suggestion${one.open === 1 ? "" : "s"} on Home</a>` : html`<span class="fx-ok">${TICK}Fine</span>`}</div>`;
const TICK = html`<svg class="sx-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>`;
const tools = (c) => html`<section class="fx-grp" id="tools" aria-labelledby="tools-h"><h2 class="fx-h" id="tools-h">The tools your system depends on</h2>${c.tools.length === 0 ? html`<p class="fx-plain">Seam found no outside tool in the code. It can miss a tool that it does not know.</p>` : html`<div class="fx-svc">${c.tools.map((one) => toolCard(c, one))}</div>`}</section>`;

// "Correct it": the words of the owner, in place.
const correct = (f, c, words) => html`<details class="ls-correct"><summary>Correct it</summary><form method="post" action="/systems/${f.system.id}/model/correct">${csrf(f)}<label for="model-correction" class="sx-small">${words}</label><textarea id="model-correction" name="correction" rows="4" maxlength="${CORRECTION_MOST}" required></textarea><button class="sx-btn" type="submit"${c.off ? " disabled" : ""}>Ask again with my words</button></form></details>`;

// "Is this picture right?": a question for a picture that waits; one quiet row for a confirmed one.
function question(f, c) {
  const row = c.row;
  if (row === null) return "";
  const who = f.person?.login === c.confirmedBy ? "You" : c.confirmedBy;
  if (row.state === "learning") {
    return c.stopped && !c.off && c.owner ? html`<section class="fx-card is-ask" id="model-card" aria-labelledby="model-q"><h3 class="fx-q" id="model-q">Seam could not draw the picture. Can it try again?</h3><div class="fx-acts"><form method="post" action="/systems/${f.system.id}/model/correct">${csrf(f)}<button class="sx-btn sx-btn-primary" type="submit">Try again</button></form></div></section>` : "";
  }
  if (row.state === "ready") {
    const body = c.owner
      ? html`<div class="fx-acts"><form method="post" action="/systems/${f.system.id}/model/confirm">${csrf(f)}<button class="sx-btn sx-btn-primary" type="submit">Yes, this is my system</button></form>${correct(f, c, "What is wrong or missing?")}</div>`
      : html`<p class="fx-plain">Only the owner can answer this.</p>`;
    return html`<section class="fx-card is-ask" id="model-card" aria-labelledby="model-q"><h3 class="fx-q" id="model-q">Is this picture right?</h3><p class="fx-plain">Seam drew it from the names of your files. It uses the picture only after you say yes.</p>${c.changes.length > 0 && html`<p class="fx-plain" id="model-changes"><b>Your picture changed: ${c.changes.length} change${c.changes.length === 1 ? "" : "s"} to check.</b></p><ul class="fx-plain" aria-labelledby="model-changes">${c.changes.map((one) => html`<li>${one}</li>`)}</ul>`}${body}</section>`;
  }
  const sync = c.outside && c.owner ? html`<form method="post" action="/systems/${f.system.id}/model/sync">${csrf(f)}<button class="sx-btn" type="submit"${c.updating ? " disabled" : ""}>Sync</button></form>` : "";
  return html`<section class="fx-card" id="model-card" aria-labelledby="model-q"><div class="fx-row"><h3 class="fx-t" id="model-q">Is this picture right?</h3><p class="fx-s">${who} confirmed it on ${day(row.confirmed)}. Seam keeps it up to date.${c.updating ? " Seam is updating it now." : ""}</p></div>${c.outside && html`<p class="fx-s" role="status">${outsideWords(c.outside)}${c.owner ? "" : " Its owner brings them in."}</p>`}${c.owner && html`<div class="fx-acts">${sync}${correct(f, c, "Something changed, or is wrong? Say what.")}</div>`}</section>`;
}

// What it does, what it is made of and how the parts connect, and what a developer needs: three plain folds.
const FLOWS_SHOWN = 5;
const fold = (summary, body) => html`<details class="fx-more fx-fold"><summary>${summary}</summary><div class="fx-detail">${body}</div></details>`;

function partLine(part, ready) {
  if (part.job) return html`<p>${part.job}</p>`;
  return html`<p class="sx-small sx-muted">${ready ? "Seam has no description of this part that its files support." : `${part.files} files, ${part.tests} with tests.`}</p>`;
}

export function model(f, c) {
  const system = f.system;
  const row = c.row;
  const confirmed = row?.state === "confirmed";
  const ready = row !== null && row.state !== "learning";
  const parted = c.repos.some((one) => one.parts.length);
  const read = c.repos.length > 0 && c.repos.every((one) => one.done);
  const linked = c.repos.length > 1;
  const guess = confirmed ? "" : "Seam's guess: ";
  const said = speaks(f, c);
  const drawn = parted && html`<div class="ls-mapbox" id="model-map">${mapOf(c.repos, c.links, confirmed)}</div>${confirmed ? "" : html`<p class="ls-key">Dashed lines are links that Seam guessed.</p>`}`;
  const does = ready && c.flows.length > 0 && fold("What it does", html`${c.flows.slice(0, FLOWS_SHOWN).map((flow) => html`<div><h4>${flow.name}</h4><ol>${flow.steps.map((step) => html`<li>${step}</li>`)}</ol></div>`)}`);
  const made = parted && fold("What it is made of", html`${c.repos.map((repo) => html`<div><h4>${repo.short}</h4>${repo.parts.length ? html`<ul class="sx-rows">${repo.parts.map((part) => html`<li><p><b>${part.name || part.label}</b></p>${partLine(part, ready)}</li>`)}</ul>` : html`<p class="sx-small sx-muted">${repo.stage}</p>`}</div>`)}${drawn}${read && linked ? (c.links.length === 0 ? html`<p>Seam found no link between the parts of your system.</p>` : html`<div><h4>How the parts connect</h4><ul class="sx-rows">${c.links.filter((one, at) => c.links.findIndex((other) => other.words === one.words && other.fromName === one.fromName && other.toName === one.toName) === at).map((one) => html`<li><p>${guess}${one.words}.</p>${one.fromName && one.toName && html`<p class="sx-small sx-muted">From ${one.fromName} to ${one.toName}.</p>`}</li>`)}</ul></div>`) : ""}`);
  const dev = html`<dl class="ls-facts">${c.repos.map((one) => html`<dt>${one.short}</dt><dd><code>${one.repository}</code>, branch ${one.branch}. ${one.stage}</dd>`)}${c.links.length > 0 && html`<dt>Links</dt><dd><ul class="sx-rows">${c.links.map((one) => html`<li>${one.words}: <span class="sx-ver">${one.via}</span></li>`)}</ul></dd>`}${c.shared.length > 0 && html`<dt>Settings</dt><dd><p>Settings that more than one repository reads (their names only, never their values): ${c.shared.map((one) => `${one.name} (${one.repos.join(", ")})`).join("; ")}.</p></dd>`}${c.questions.length > 0 && html`<dt>Seam asks</dt><dd><ul class="sx-rows">${c.questions.map((one) => html`<li>${one.text}</li>`)}</ul></dd>`}<dt>Built from</dt><dd>The names of your files, never from your code. ${confirmed ? "Seam's actions use this picture." : "Until you confirm it, no action of Seam uses this picture."}${c.dropped > 0 && ` Seam left out ${c.dropped} statement${c.dropped === 1 ? "" : "s"} of ${c.modelName || "the AI"} that no file supports.`}</dd><dt>Cost</dt><dd>Correcting it uses part of the AI budget of this Seam. Explain and Learn share ${dollars(LIMITS.allCost)} a month.</dd></dl>
${parted && html`<h4>What the parts rest on</h4>${c.repos.filter((one) => one.parts.length).map((repo) => html`<div><b>${repo.repository}</b><ul class="sx-rows">${repo.parts.map((part) => html`<li><p><b>${part.name || part.label}</b>${part.name && html` <span class="sx-small sx-muted">(${part.label}: ${part.files} files, ${part.tests} with tests)</span>`}</p>${part.job && sourceList(c, part.sources)}</li>`)}</ul></div>`)}`}
${c.flows.length > 0 && html`<h4>What the flows rest on</h4>${c.flows.map((flow, at) => html`<div><b>${flow.name}</b>${at >= FLOWS_SHOWN && html`<ol>${flow.steps.map((step) => html`<li>${step}</li>`)}</ol>`}${sourceList(c, flow.sources)}</div>`)}`}
${c.save && html`<div><p>The copy of the picture in your repository is out of date.</p><form method="post" action="/systems/${f.system.id}/model/save">${csrf(f)}<button class="sx-btn sx-btn-small" type="submit">Save the picture to your repository</button></form></div>`}`;
  const folds = [does, made, parted && fold("For your developer", dev)].filter(Boolean);
  return base(f, c, {
    title: html`Your system · ${system.name} · Seam`,
    body: html`<main class="sx-body fx fx-model">
  ${speak(said.you ? "you" : "house", said.text, said.line)}
  ${!ready && c.repos.length > 0 && html`<ul class="fx-card fx-stages" aria-label="How far Seam is">${c.repos.map((one) => html`<li>${one.short}: ${one.stage}</li>`)}</ul>`}
  ${parted && read && tools(c)}
  ${question(f, c)}
  ${folds.length > 0 && html`<section class="fx-grp" id="fits" aria-labelledby="fits-h"><h2 class="fx-h" id="fits-h">How it fits together</h2><div class="fx-card fx-folds">${folds}</div></section>`}
</main>`,
  });
}
