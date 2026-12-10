// The model page of a system, "Is this your system?" (SEAM-LEARN-1, slice 3, 3.4; built in views-model.js). Plain markup from the existing
// helpers: a heading, sections, lists and two forms, and one picture, how the parts and the tools fit together, which the server draws as an SVG with classes of seam.css
// (no inline style, no script). Every text in it came from the host or from Amazon Nova: it is shown as text, through html.js.

import { dollars, LIMITS } from "./explain.js";
import { html } from "./html.js";
import { base, csrf, speak } from "./pages.js";
import { outsideWords } from "./update.js";
import { dateFormat } from "./py.js";
import { CORRECTION_MOST } from "./understand.js";

const day = (ms) => dateFormat(new Date(ms), "j M");

// --- The picture "How your system fits together": three columns, drawn by the server as one SVG (no library, no script). On the left, one group for each
// repository with its parts as boxes; on the right, the outside tools, grouped by kind; between them, the lines of what uses what. Every
// line has a lane in the gap, so that it runs between the boxes and never through one. Colours and sizes are classes of seam.css. The list "What uses
// what" under it says the same in words: it is the picture's text alternative, and on a phone it replaces the picture.
// ponytail: a fixed three-column layout; the width of a name is a guess (CHAR); the lanes are ordered so that lines that keep their order do not
// cross, but lines may cross each other when there are many. Ceiling: about 15 lines in the gap before the lanes get close; upgrade path: a
// layout library, or more columns. A link whose end is in no part is not drawn (it is in "For your developer").
const LEFT = 360;
const GAP = 150;
const RIGHT = 290;
const PAD = 14; // the space between a group and its part boxes
const ROW = 10; // the space between two boxes
const LH = 19; // one line of text
const CHAR = 8.4; // the width of a character at 15 px, a little more than its mean (Schibsted Grotesk)
const THIN_AT = 6; // a part with more lines than this gets thin lines
const PORT = 10; // the room for one line on the edge of a box

// A name on one or two lines: split at the space, "/" or "-" that gives the two most even halves. A name still too long is split again.
export function wrap(text, limit) {
  if (text.length <= limit) return [text];
  let best = null;
  for (const one of text.matchAll(/[ /-]/g)) {
    const [head, tail] = one[0] === " " ? [text.slice(0, one.index), text.slice(one.index + 1)] : [text.slice(0, one.index + 1), text.slice(one.index + 1)];
    if (head !== "" && tail !== "" && (best === null || Math.max(head.length, tail.length) < Math.max(best[0].length, best[1].length))) best = [head, tail];
  }
  if (best === null) best = [text.slice(0, limit), text.slice(limit)]; // one word longer than the box: the only way not to cut it
  return best.flatMap((one) => wrap(one, limit));
}

const listOf = (items) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

// What the picture shows, as data: the parts, the tools, and the lines. A line is drawn for each pair once; a pair that uses each other both ways is
// one line with an arrow at both ends.
export function pictureOf(f, c, confirmed) {
  const parts = new Map(); // part id -> { id, name, repo }
  const groups = c.repos.map((repo) => ({ title: c.repos.length === 1 ? f.system.name : repo.short, repo, parts: repo.parts.map((part) => ({ id: part.id, name: part.name || part.label, repo: repo.short })) }));
  for (const group of groups) for (const part of group.parts) parts.set(part.id, part);
  for (const part of parts.values()) part.shown = [...parts.values()].filter((other) => other.name === part.name).length > 1 ? `${part.name} (${part.repo})` : part.name; // in the words, two parts of one name are told apart by their repository
  const pairs = new Map();
  const pair = (from, to, guess) => {
    if (!parts.has(from) || !parts.has(to) || from === to) return;
    const key = from < to ? `${from}\u0000${to}` : `${to}\u0000${from}`;
    const have = pairs.get(key) ?? { first: from, second: to, ways: new Set(), guess };
    have.ways.add(`${from}\u0000${to}`);
    have.guess &&= guess;
    pairs.set(key, have);
  };
  for (const one of c.uses) pair(one.from, one.to, false);
  for (const one of c.links) pair(one.fromPart, one.toPart, !confirmed);
  const tools = c.tools.map((one) => ({ ...one, users: one.parts.filter((id) => parts.has(id)) }));
  for (const part of parts.values()) part.open = tools.some((one) => one.open > 0 && one.users.includes(part.id)); // a part that uses a tool with an open item has the quiet mark too
  const total = new Map(); // part id -> number of lines
  const count = (id) => total.set(id, (total.get(id) ?? 0) + 1);
  for (const one of pairs.values()) [one.first, one.second].forEach(count);
  for (const one of tools) one.users.forEach(count);
  // What each part uses, in words: the tools in the order of the columns, then the parts.
  const uses = [...parts.values()].map((part) => {
    const mine = tools.filter((one) => one.users.includes(part.id)).map((one) => one.name);
    const others = [...pairs.values()].flatMap((one) => [...one.ways].map((way) => way.split("\u0000"))).filter(([from]) => from === part.id).map(([, to]) => parts.get(to));
    return { part, said: [...mine, ...others.map((one) => one.shown)] };
  });
  return { groups, parts, pairs: [...pairs.values()], tools, total, uses, lines: pairs.size + tools.reduce((sum, one) => sum + one.users.length, 0) };
}

// The geometry: boxes with their places, lines with their ports and lanes.
function layout(pic, homeHref) {
  const wrapIn = (text, width) => wrap(text, Math.floor((width - 24) / CHAR));
  const partW = LEFT - 2 * PAD;
  let y = 0;
  const groups = pic.groups.map((group) => {
    const title = wrapIn(group.title, LEFT - 8);
    const top = y;
    y += 8 + title.length * LH + 6;
    const boxes = group.parts.map((part) => {
      const lines = wrapIn(part.name, partW);
      const box = { part, lines, x: PAD, y, w: partW, h: Math.max(18 + lines.length * LH, PORT * ((pic.total.get(part.id) ?? 0) + 1)) };
      y += box.h + ROW;
      return box;
    });
    if (boxes.length === 0) y += LH + 4; // "Not read yet"
    y += PAD - ROW;
    const out = { title, top, boxes, h: y - top };
    y += ROW + 2;
    return out;
  });
  const leftH = Math.max(0, y - ROW - 2);
  let r = 0;
  const kinds = [];
  for (const tool of pic.tools) {
    let kind = kinds.at(-1);
    if (kind?.kind !== tool.kind) {
      kind = { kind: tool.kind, label: tool.label, top: r, boxes: [] };
      kinds.push(kind);
      r += LH + 8;
    }
    const lines = wrapIn(tool.name, RIGHT);
    const box = { tool, lines, att: tool.open > 0 ? `${tool.open} suggestion${tool.open === 1 ? "" : "s"} on Home` : "", x: LEFT + GAP, y: r, w: RIGHT };
    box.h = Math.max(18 + (lines.length + (box.att ? 1 : 0)) * LH, PORT * (tool.users.length + 1));
    r += box.h + ROW;
    kind.boxes.push(box);
  }
  const rightH = pic.tools.length === 0 ? LH : r - ROW;
  const head = LH + 14; // the headings of the two columns
  const height = head + Math.max(leftH, rightH);
  for (const group of groups) {
    group.top += head;
    for (const box of group.boxes) box.y += head;
  }
  for (const kind of kinds) {
    kind.top += head;
    for (const box of kind.boxes) box.y += head;
  }
  // The lines: a pair of parts is a line in the column's own gap on the right of the boxes; a part and a tool is a line to the tool's left edge.
  const boxOfPart = new Map(groups.flatMap((group) => group.boxes.map((box) => [box.part.id, box])));
  const boxOfTool = new Map(kinds.flatMap((kind) => kind.boxes.map((box) => [box.tool.name, box])));
  const made = [];
  for (const one of pic.pairs) {
    const [from, to] = [...one.ways][0].split("\u0000");
    made.push({ a: boxOfPart.get(from), b: boxOfPart.get(to), both: one.ways.size === 2, guess: one.guess, tool: false, said: one.ways.size === 2 ? `${pic.parts.get(from).shown} and ${pic.parts.get(to).shown} use each other` : `${pic.parts.get(from).shown} uses ${pic.parts.get(to).shown}`, ids: [from, to] });
  }
  for (const tool of pic.tools) for (const id of tool.users) made.push({ a: boxOfPart.get(id), b: boxOfTool.get(tool.name), both: false, guess: false, tool: true, said: `${pic.parts.get(id).shown} uses ${tool.name}`, ids: [id] });
  const ends = new Map(); // box -> its lines (their ends sit on the box's right edge for a part and on the left edge for a tool)
  for (const line of made) for (const box of [line.a, line.b]) ends.set(box, [...(ends.get(box) ?? []), line]);
  const centre = (box) => box.y + box.h / 2;
  for (const [box, list] of ends) {
    list.sort((p, q) => centre(p.a === box ? p.b : p.a) - centre(q.a === box ? q.b : q.a) || made.indexOf(p) - made.indexOf(q));
    list.forEach((line, at) => {
      const place = box.y + (box.h * (at + 1)) / (list.length + 1);
      if (line.a === box) line.y0 = place;
      else line.y1 = place;
    });
  }
  // The lanes in the gap, from the boxes outwards: lines between two parts (the longer one further out, so that the last run of a line to a tool never lies
  // on the run of a line between parts), lines that go down (the higher one further out), lines that go up (the lower one further out). A straight line needs no lane.
  const bent = made.filter((line) => Math.abs(line.y0 - line.y1) > 0.5 || !line.tool);
  const span = (line) => Math.abs(line.y0 - line.y1);
  const order = [
    ...bent.filter((line) => !line.tool).sort((p, q) => span(p) - span(q)),
    ...bent.filter((line) => line.tool && line.y1 > line.y0).sort((p, q) => q.y0 - p.y0),
    ...bent.filter((line) => line.tool && line.y1 < line.y0).sort((p, q) => p.y0 - q.y0),
  ];
  const step = order.length < 2 ? 0 : Math.min(10, (GAP - 42) / (order.length - 1));
  order.forEach((line, at) => {
    line.lane = LEFT + GAP / 2 + (at - (order.length - 1) / 2) * step;
  });
  return { groups, kinds, made, height, homeHref };
}

const SORRY = "Seam found no link between these parts.";

// The whole section, or "" when the code is not read. One part and no tool is a sentence: there is nothing to draw.
export function picture(f, c, confirmed) {
  const pic = pictureOf(f, c, confirmed);
  const one = html`<section class="fx-grp" id="picture" aria-labelledby="picture-h"><h2 class="fx-h" id="picture-h">How your system fits together</h2>`;
  if (pic.parts.size === 1 && pic.tools.length === 0) return html`${one}<p class="fx-plain">Your system is one part, with no outside tool that Seam knows.</p></section>`;
  const geo = layout(pic, c.homeHref);
  const width = LEFT + GAP + RIGHT;
  const guessed = geo.made.some((line) => line.guess);
  const first = (box, rows = box.lines.length) => Math.round(box.y + (box.h - rows * LH) / 2 + 14); // the baseline of a box's first line: its text sits in the middle
  const textOf = (x, y, lines, cls) => html`<text class="${cls}" x="${x}" y="${y}">${lines.map((line, at) => html`<tspan x="${x}" dy="${at === 0 ? 0 : LH}">${line}</tspan>`)}</text>`;
  const svg = html`<svg class="sx-pic" viewBox="0 0 ${width} ${Math.round(geo.height)}" role="img" aria-labelledby="pic-title" aria-describedby="pic-uses">
<title id="pic-title">How your system fits together: ${pic.parts.size} part${pic.parts.size === 1 ? "" : "s"}, ${pic.tools.length} outside tool${pic.tools.length === 1 ? "" : "s"} and ${pic.lines} line${pic.lines === 1 ? "" : "s"} of what uses what. The list under the picture says the same in words.</title>
<defs><marker id="sx-pic-arrow-part" viewBox="0 0 8 8" refX="7" refY="4" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto-start-reverse"><path class="sx-pic-head is-part" d="M0 0L8 4L0 8z"/></marker><marker id="sx-pic-arrow-tool" viewBox="0 0 8 8" refX="7" refY="4" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto"><path class="sx-pic-head" d="M0 0L8 4L0 8z"/></marker></defs>
${textOf(PAD, 16, ["Your system"], "sx-pic-col")}${textOf(LEFT + GAP, 16, ["The tools it depends on"], "sx-pic-col")}
${geo.groups.map((group) => html`<g class="sx-pic-group"><rect x="0" y="${Math.round(group.top)}" width="${LEFT}" height="${Math.round(group.h)}" rx="10"/>${textOf(PAD, Math.round(group.top + 8 + 14), group.title, "sx-pic-gtitle")}${group.boxes.length === 0 ? textOf(PAD, Math.round(group.top + group.h - PAD - 2), ["Not read yet"], "sx-pic-muted") : ""}${group.boxes.map((box) => html`<g class="sx-pic-part${box.part.open ? " is-open" : ""}"><rect x="${box.x}" y="${Math.round(box.y)}" width="${box.w}" height="${box.h}" rx="8"/>${textOf(box.x + 12, first(box, box.lines.length + (box.att ? 1 : 0)), box.lines, "sx-pic-text")}${box.part.open && html`<title>${box.part.shown} uses a tool with a suggestion on Home</title>`}</g>`)}</g>`)}
${pic.tools.length === 0 ? textOf(LEFT + GAP, 16 + LH + 14, ["Seam found no outside tool."], "sx-pic-muted") : ""}${geo.kinds.map((kind) => html`${textOf(LEFT + GAP, Math.round(kind.top + 14), [kind.label], "sx-pic-kind")}${kind.boxes.map((box) => html`<g class="sx-pic-tool${box.att ? " is-open" : ""}"><rect x="${box.x}" y="${Math.round(box.y)}" width="${box.w}" height="${box.h}" rx="8"/>${textOf(box.x + 12, first(box, box.lines.length + (box.att ? 1 : 0)), box.lines, "sx-pic-text")}${box.att && html`<a href="${geo.homeHref}">${textOf(box.x + 12, first(box, box.lines.length + 1) + box.lines.length * LH, [box.att], "sx-pic-att")}</a>`}</g>`)}`)}
${geo.made.map((line) => {
    const [x0, x1] = [LEFT - PAD, LEFT + GAP];
    const [y0, y1] = [Math.round(line.y0), Math.round(line.y1)];
    const d = line.lane === undefined ? `M${x0} ${y0}H${x1}` : line.tool ? `M${x0} ${y0}H${Math.round(line.lane)}V${y1}H${x1}` : `M${x0} ${y0}H${Math.round(line.lane)}V${y1}H${x0}`;
    const thin = line.ids.some((id) => pic.total.get(id) > THIN_AT);
    const kind = line.tool ? "sx-pic-arrow-tool" : "sx-pic-arrow-part";
    return html`<path class="sx-pic-line${line.tool ? "" : " is-part"}${line.guess ? " is-guess" : ""}${thin ? " is-thin" : ""}" d="${d}" marker-end="url(#${kind})"${line.both ? html` marker-start="url(#${kind})"` : ""}><title>${line.said}</title></path>`;
  })}
</svg>`;
  const list = pic.lines === 0
    ? html`<p class="fx-plain" id="pic-uses">${SORRY}</p>`
    : html`<h3 class="fx-t" id="uses-h">What uses what</h3><ul class="fx-uses" id="pic-uses" aria-labelledby="uses-h">${pic.uses.map(({ part, said }) => html`<li><b>${part.shown}</b> uses ${said.length === 0 ? "nothing that Seam knows" : listOf(said)}.</li>`)}</ul>`;
  return html`${one}<div class="fx-card fx-pic"><div class="fx-pic-draw">${svg}${guessed ? html`<p class="fx-s">Dashed lines are links that Seam guessed.</p>` : ""}</div>${list}</div></section>`;
}

// --- The page (Your system, in the style of Home): Seam says what you run, shows the tools it depends on, asks if the picture is right,
// shows how the parts and the tools fit together in one picture, asks if the picture is right, and keeps everything else under "More about your system".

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
// A web address as a name may break after each dot, never in the middle of a word (seen live: "kitchen.example.co / m").
const dotted = (name) => String(name).split(".").map((piece, at) => (at ? html`.<wbr>${piece}` : piece));
const toolCard = (c, one) => html`<div class="fx-card"><span class="fx-k">${one.label}</span><b>${dotted(one.name)}</b><small>${one.line}</small>${one.open > 0 ? html`<a class="fx-att" href="${c.homeHref}">${one.open} suggestion${one.open === 1 ? "" : "s"} on Home</a>` : html`<span class="fx-ok">${TICK}Fine</span>`}</div>`;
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
  const does = ready && c.flows.length > 0 && fold("What it does", html`${c.flows.slice(0, FLOWS_SHOWN).map((flow) => html`<div><h4>${flow.name}</h4><ol>${flow.steps.map((step) => html`<li>${step}</li>`)}</ol></div>`)}`);
  const made = parted && fold("What it is made of", html`${c.repos.map((repo) => html`<div><h4>${repo.short}</h4>${repo.parts.length ? html`<ul class="sx-rows">${repo.parts.map((part) => html`<li><p><b>${part.name || part.label}</b></p>${partLine(part, ready)}</li>`)}</ul>` : html`<p class="sx-small sx-muted">${repo.stage}</p>`}</div>`)}${read && linked ? (c.links.length === 0 ? html`<p>Seam found no link between the parts of your system.</p>` : html`<div><h4>How the parts connect</h4><ul class="sx-rows">${c.links.filter((one, at) => c.links.findIndex((other) => other.words === one.words && other.fromName === one.fromName && other.toName === one.toName) === at).map((one) => html`<li><p>${guess}${one.words}.</p>${one.fromName && one.toName && html`<p class="sx-small sx-muted">From ${one.fromName} to ${one.toName}.</p>`}</li>`)}</ul></div>`) : ""}`);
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
  ${parted && read && picture(f, c, confirmed)}
  ${question(f, c)}
  ${folds.length > 0 && html`<section class="fx-grp" id="fits" aria-labelledby="fits-h"><h2 class="fx-h" id="fits-h">More about your system</h2><div class="fx-card fx-folds">${folds}</div></section>`}
</main>`,
  });
}
