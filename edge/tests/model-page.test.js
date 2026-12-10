// Learn the application, slice 3, 3.4 (SEAM-LEARN-1): the model page "Is this your system?": its states, the map drawn by the server, the
// owner who confirms or corrects, the reviewer who only reads, the correction that asks Nova again over the same graphs (no new parse, counted
// against the monthly limit), and the stage of the learn. Against the made-up Git host and a made-up Converse. Each guard has its break test,
// written as "break:".
//
//     node --test edge/tests/model-page.test.js

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { costOf, LIMITS, PRICES } from "../src/explain.js";
import { picture, wrap } from "../src/pages-model.js";
import { FAILED, graphsOf, OFF, reserveOf } from "../src/understand.js";
import { goodAnswer, INJECTION, LEARN, NOVA, twoRepositories } from "./learnworld.mjs";
import { browser, plane, SETTINGS } from "./plane.mjs";

const page = async (w, who = w.w.ada) => (await who.get(`/systems/${w.system.id}/model`)).text;
const at = (w, tail) => `/systems/${w.system.id}/model${tail}`;
const unescape = (text) => text.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");

async function ready(options = {}) {
  const w = await twoRepositories(options);
  await w.steps();
  assert.equal(w.row().state, "ready");
  return w;
}

test("3.4: with the switch off the page and its presses are not there; break: with it on they are", async () => {
  const off = await twoRepositories({ learn: false });
  assert.equal((await off.w.ada.get(at(off, ""))).status, 404);
  for (const tail of ["/confirm", "/correct"]) assert.equal((await off.w.ada.post(at(off, tail), {})).status, 404);
  const on = await twoRepositories();
  assert.equal((await on.w.ada.get(at(on, ""))).status, 200);
});

test("3.4: the states: reading with its stage, linking, off with the words, then ready for the owner to check", async () => {
  const w = await twoRepositories({ model: {} });
  let html = await page(w);
  assert.match(html, /<h1>Seam is reading your system\.<\/h1>/);
  assert.match(html, /Seam reads the code\. The page shows how far it is\./);
  assert.match(html, /<li>shop: Waiting for its turn\.<\/li>/);
  assert.ok(!html.includes("Yes, this is my system"));
  await w.steps();
  html = unescape(await page(w));
  assert.ok(html.includes(OFF), "off: the page says so in words");
  assert.match(html, /Read: \d+ files, \d+ parts/);
  assert.ok(!html.includes("Yes, this is my system") && !html.includes("Try again"));
  assert.match(html, /<dt>Links<\/dt>/);
  assert.match(html, /Seam's guess: web calls the API of shop\./);
  // a step in the middle: the stage shows the files read so far
  const mid = await twoRepositories({ model: {}, tuning: { LEARN_STEP_MS: 0 } });
  await mid.steps(3);
  assert.match(await page(mid), /Reading its files: \d+ of \d+\./);
});

test("3.4: the model for the owner to check: its purpose, the picture, the parts with their sources, the flows, the links marked inferred, the questions", async () => {
  const w = await ready();
  const html = await page(w);
  const text = unescape(html);
  for (const words of ["Is this picture right?", "Until you confirm it, no action of Seam uses this picture", "A small shop: a web site takes orders and an API stores them.", "Dashed lines are links that Seam guessed.", "How your system fits together", "What uses what", "This is what you run.", "What it does", "What it is made of", "How the parts connect", "Take an order", "<dt>Links</dt>", "<dt>Seam asks</dt>", "Is the payment service the only one?", "The tools your system depends on", "Payments", "Stripe", "Takes payments from your customers.", "Yes, this is my system", "Ask again with my words", "What is wrong or missing?"]) assert.ok(text.includes(words), words);
  // the picture: drawn by the server, one box for each part, dashed lines for inferred links, nothing inline
  const svg = /<svg class="sx-pic"[\s\S]*?<\/svg>/.exec(html)[0];
  assert.match(svg, /role="img" aria-labelledby="pic-title" aria-describedby="pic-uses"/);
  assert.equal(svg.split('<g class="sx-pic-part"').length - 1, JSON.parse(w.row().parts).length);
  assert.match(svg, /class="sx-pic-line is-part is-guess"/);
  assert.ok(!/ style=|<script(?![^>]*\ssrc=)|\son[a-z]+=/.test(html), "no inline style, inline script or handler on the page");
  // every class of the picture is a class of seam.css
  const css = readFileSync(new URL("../../control/static/seam.css", import.meta.url), "utf8");
  for (const name of new Set([...svg.matchAll(/class="([^"]+)"/g)].flatMap((one) => one[1].split(" ")))) assert.ok(css.includes(`.${name}`), `.${name} is in seam.css`);
  for (const name of ["sx-sources", "sx-model-actions"]) assert.ok(css.includes(`.${name}`));
  // the sources are the graph's own names
  assert.match(text, /<span class="sx-ver">POST \/api\/orders\/ \(shop\)<\/span>|<span class="sx-ver">[^<]+ \(shop\)<\/span>/);
  assert.ok(unescape(await page(w)).includes("web calls the API of shop"));
});

test("3.4: the reviewer reads the whole page and sees no button; a press of theirs is refused; a stranger finds nothing", async () => {
  const w = await ready();
  const html = unescape(await page(w, w.w.reviewer));
  assert.ok(html.includes("A small shop") && html.includes('id="picture"'));
  for (const words of ["Yes, this is my system", "Ask again with my words", "/model/confirm", "/model/correct"]) assert.ok(!html.includes(words), words);
  assert.ok(html.includes("Only the owner can answer this."));
  for (const tail of ["/confirm", "/correct"]) assert.equal((await w.w.reviewer.post(at(w, tail), { correction: "x" })).status, 403);
  assert.equal(w.row().state, "ready");
  assert.equal((await w.w.stranger.get(at(w, ""))).status, 404);
  assert.equal((await w.w.invited.get(at(w, ""))).status, 404); // the person invited to one task is no member of the system
  // break: the same page for the owner has the buttons
  assert.ok((await page(w)).includes("Yes, this is my system"));
});

test("3.4: the owner confirms: the model is kept with the time and the owner, the history says so, and a second press changes nothing", async () => {
  const w = await ready();
  const pressed = await w.w.ada.post(at(w, "/confirm"), {});
  assert.equal(pressed.status, 302);
  const row = w.row();
  assert.deepEqual([row.state, row.confirmed_by], ["confirmed", w.w.p.storage.one("SELECT id FROM person WHERE login = 'ada'").id]);
  assert.equal(row.confirmed, w.w.p.state.now);
  const html = unescape(await page(w));
  assert.match(html, /You confirmed it on \d+ \w+\. Seam keeps it up to date\./);
  assert.ok(html.includes("<h1>This is what you run.</h1>") && html.includes("Seam's actions use this picture."));
  assert.ok(!html.includes("Yes, this is my system") && html.includes("Something changed, or is wrong?"));
  assert.match(html, /<li><p>web calls the API of shop\.<\/p>/);
  assert.ok(!/is-guess/.test(html) && /class="sx-pic-line is-part"/.test(html), "a confirmed link is a solid line");
  assert.ok(w.w.p.storage.all("SELECT what FROM event").some((one) => one.what === "Confirmed the picture of this system."));
  w.w.p.state.now += 5000;
  await w.w.ada.post(at(w, "/confirm"), {});
  assert.equal(w.row().confirmed, row.confirmed, "nothing to confirm twice");
  // before it is ready there is nothing to confirm
  const early = await twoRepositories({ model: {} });
  await early.steps();
  await early.w.ada.post(at(early, "/confirm"), {});
  assert.equal(early.row().state, "learning");
  assert.equal(early.row().confirmed, null);
});

test("3.4: a correction asks Nova again over the same graphs with the owner's words as data, no new parse, counted against the monthly limit; the model must be confirmed again", async () => {
  const w = await ready();
  await w.w.ada.post(at(w, "/confirm"), {});
  const before = { calls: w.host.calls.length, graphs: JSON.stringify(w.w.p.storage.all("SELECT graph FROM repo_graph")), cost: w.row().cost };
  const words = `The web site is also a mobile app. ${INJECTION}`;
  const pressed = await w.w.ada.post(at(w, "/correct"), { correction: words });
  assert.equal(pressed.status, 302);
  assert.equal(w.asked.length, 2);
  const sent = w.asked[1].messages[0].content[0].text;
  assert.ok(sent.includes(`<owner_correction>The web site is also a mobile app. ${INJECTION}</owner_correction>`), "the words are in the prompt, in a block of their own");
  assert.equal(w.asked[1].system[0].text, w.asked[0].system[0].text);
  assert.equal(w.host.calls.length, before.calls, "no new parse: nothing reached the host");
  assert.equal(JSON.stringify(w.w.p.storage.all("SELECT graph FROM repo_graph")), before.graphs, "the graphs are as they were");
  const row = w.row();
  assert.equal(row.state, "ready");
  assert.equal(row.confirmed, null);
  assert.equal(row.correction, words);
  assert.equal(row.cost, before.cost + costOf(PRICES[NOVA], 900, 300), "the second call counts too");
  assert.match(unescape(await page(w)), /Seam asked Amazon Nova again with your words\. Check the new picture./);
  assert.ok(w.w.p.storage.all("SELECT what FROM event").some((one) => one.what.startsWith("Corrected the picture of this system")));
  // break: nothing, or too much, is no correction; no call is made
  for (const correction of ["", "   ", "x".repeat(1001)]) {
    await w.w.ada.post(at(w, "/correct"), { correction });
    assert.equal(w.asked.length, 2);
  }
  assert.match(unescape(await page(w)), /Write what is wrong or missing, in at most 1000 characters\. Seam asked nothing\./);
});

test("3.4: a correction that cannot be asked says why and calls nothing: the limit of the month, a call that runs, the model off; one that fails keeps the model as it was and counts nothing", async () => {
  const w = await ready();
  const person = w.w.p.storage.one("SELECT id FROM person WHERE login = 'ada'").id;
  const cost = w.row().cost;
  w.w.p.storage.run("INSERT INTO explanation (finding_id, person_id, asked, model, cost, words, done) VALUES (?, ?, ?, 'm', ?, 'w', ?)", w.finding(), person, w.w.p.state.now, LIMITS.allCost - cost - reserveOf(PRICES[NOVA]) + 1, w.w.p.state.now);
  await w.w.ada.post(at(w, "/correct"), { correction: "More." });
  assert.equal(w.asked.length, 1);
  assert.match(unescape(await page(w)), /This Seam has used its \$4\.00 of AI for this month/);
  w.w.p.storage.run("UPDATE explanation SET cost = 1");
  // a call that runs
  w.w.p.storage.run("UPDATE system_model SET asked = ?, done = NULL", w.w.p.state.now);
  await w.w.ada.post(at(w, "/correct"), { correction: "More." });
  assert.equal(w.asked.length, 1);
  assert.match(unescape(await page(w)), /Seam is asking Amazon Nova for the picture of this system now/);
  w.w.p.storage.run("UPDATE system_model SET done = ?", w.w.p.state.now);
  // a call that fails: the model stays, nothing is counted
  const keep = w.row();
  const answered = w.converse;
  w.w.p.context.converseLearn = async () => {
    throw new Error("down");
  };
  await w.w.ada.post(at(w, "/correct"), { correction: "More." });
  const after = w.row();
  assert.deepEqual([after.state, after.purpose, after.cost], [keep.state, keep.purpose, keep.cost]);
  assert.ok(unescape(await page(w)).includes(`${FAILED} The picture is as it was.`));
  // the model off: said, nothing asked
  w.w.p.context.converseLearn = answered;
  w.w.p.context.settings = { ...w.w.p.context.settings, LEARN_BEDROCK_REGION: "", LEARN_BEDROCK_MODEL_ID: "" };
  const calls = w.asked.length;
  await w.w.ada.post(at(w, "/correct"), { correction: "More." });
  assert.equal(w.asked.length, calls);
  assert.ok(unescape(await page(w)).includes(OFF));
});

test("3.4: after four failures the ask step stops, the page says so and the owner may press Try again", async () => {
  let ok = false;
  const w = await twoRepositories({ answer: (prompt) => (ok ? goodAnswer(prompt) : "no JSON here") });
  for (let at = 0; at < 6; at++) {
    w.w.p.state.now += 2 * 24 * 60 * 60 * 1000;
    await w.steps();
  }
  assert.equal(w.asked.length, 4);
  const html = unescape(await page(w));
  assert.ok(html.includes("Seam stopped asking") && html.includes(">Try again</button>"));
  assert.ok(!unescape(await page(w, w.w.reviewer)).includes(">Try again</button>"));
  w.w.p.context.converseLearn = w.converse; // the request's Converse
  ok = true;
  await w.w.ada.post(at(w, "/correct"), {});
  assert.equal(w.row().state, "ready");
  assert.match(unescape(await page(w)), /Seam has a picture of this system now. Check it\./);
});

// --- "How your system fits together": the picture and the list under it (Your system).
const svgOf = (html) => /<svg class="sx-pic"[\s\S]*?<\/svg>/.exec(html)?.[0] ?? "";
const titlesOf = (svg) => [...svg.matchAll(/<path class="sx-pic-line[^"]*"[^>]*><title>([^<]*)<\/title>/g)].map((one) => unescape(one[1]));
const LITERAL = /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(| fill="| stroke="| style=/i; // a literal colour, or a style, in the markup
const wordsOf = (html) => [...html.matchAll(/<li><b>(.*?)<\/b> uses (.*?)\.<\/li>/g)].flatMap(([, part, said]) => (said.startsWith("nothing") ? [] : said.split(/, | and /).map((one) => `${unescape(part)} uses ${unescape(one)}`)));
// The runs of a line along the page: its first run and its last run. Two lines whose runs lie within 5 px of each other over the same stretch read as one line.
const runsOf = (svg) => [...svg.matchAll(/<path class="sx-pic-line[^"]*" d="M(\d+) (\d+)H(\d+)(?:V(\d+)H(\d+))?"/g)].flatMap(([, x0, y0, a, y1, x1], at) => (y1 === undefined ? [[at, +x0, +a, +y0]] : [[at, +x0, +a, +y0], [at, +a, +x1, +y1]]));
const crowded = (svg) => {
  const runs = runsOf(svg);
  return runs.flatMap((one, at) => runs.slice(at + 1).filter((two) => two[0] !== one[0] && Math.abs(two[3] - one[3]) < 5 && Math.min(Math.max(one[1], one[2]), Math.max(two[1], two[2])) - Math.max(Math.min(one[1], one[2]), Math.min(two[1], two[2])) > 4));
};
const oneRepository = async () => {
  const w = await ready();
  const { storage } = w.w.p;
  storage.run("DELETE FROM repo_facts WHERE repo_graph_id IN (SELECT id FROM repo_graph WHERE system_repository_id IN (SELECT id FROM system_repository WHERE repository = 'ada/web'))");
  storage.run("DELETE FROM repo_graph WHERE system_repository_id IN (SELECT id FROM system_repository WHERE repository = 'ada/web')");
  storage.run("DELETE FROM system_repository WHERE repository = 'ada/web'");
  return w;
};

test("picture: on the page itself, not in a fold, after the tools and before the question; each part and each tool once; a line for each pair that the graphs show and none for another; the list says the same; no cut label, no literal colour; the old map is gone", async () => {
  const w = await ready();
  const html = await page(w);
  const open = html.replace(/<details[\s\S]*?<\/details>/g, "");
  assert.ok(svgOf(open) !== "" && open.includes('id="pic-uses"'), "the picture and its list are outside every <details>");
  assert.ok(html.indexOf('id="tools"') < html.indexOf('id="picture"') && html.indexOf('id="picture"') < html.indexOf('id="model-card"'), "under the tools, above the question");
  const svg = svgOf(html);
  // the graphs' own pairs: depends_on between two parts, uses_service from a part to a service, and the model's link (a guess until it is confirmed)
  const graphs = graphsOf(w.w.p.storage, w.system.id);
  const parts = graphs.flatMap(({ graph }) => graph.nodes.filter((one) => one.kind === "part"));
  const inside = graphs.flatMap(({ graph }) => graph.links.filter((one) => one.relation === "depends_on" && parts.some((p) => p.id === one.source) && parts.some((p) => p.id === one.target)));
  const toTools = graphs.flatMap(({ graph }) => graph.links.filter((one) => one.relation === "uses_service" && parts.some((p) => p.id === one.source)));
  assert.equal(svg.split('<g class="sx-pic-part"').length - 1, parts.length, "one box for each part");
  const tools = [...svg.matchAll(/<g class="sx-pic-tool[^"]*"><rect[^>]*\/><text[^>]*><tspan[^>]*>([^<]*)</g)].map((one) => unescape(one[1]));
  assert.deepEqual([...tools].sort(), ["AWS", "Postgres", "SQL database", "Stripe", "payments.example.com"], "one box for each tool, once");
  const titles = titlesOf(svg);
  assert.deepEqual(
    [...titles].sort(),
    [
      "The app (shop) uses AWS", "The app (shop) uses SQL database", "The app (shop) uses payments.example.com", "The app/routes uses Stripe", "The app/routes uses The app (shop)", "The migrations (shop) uses SQL database", "The src uses The app (shop)",
    ].sort(),
    "a line for each pair of the graphs, and for none that they do not show (the reverse of a pair, the tool that no part uses)",
  );
  assert.equal(titles.length, inside.length + toTools.length + w.w.p.storage.all("SELECT 1 FROM repo_graph").length - 1, "the count agrees with the graphs: the pairs inside a repository, the tools, and the one link between the two");
  assert.deepEqual([...wordsOf(html)].sort(), [...titles].sort(), "the list says the same pairs as the lines");
  assert.equal([...svg.matchAll(/<path class="sx-pic-line[^"]*is-guess/g)].length, 1, "the link across repositories is a guess until the owner confirms the picture");
  assert.ok(!svg.includes("…") && !LITERAL.test(svg) && !/<script|\son[a-z]+=/.test(svg), "no cut label, no literal colour, no script");
  assert.ok(!/sx-map|ls-mapbox|model-map/.test(html), "the old map is gone");
  assert.ok(!/<details[^>]*>(?:(?!<\/details>)[\s\S])*<svg class="sx-pic"/.test(html), "no picture in a fold");
  // break: the checks above see a literal colour, a cut label and a picture in a fold when there is one
  assert.ok(LITERAL.test('<rect fill="#fff"/>') && LITERAL.test('<path style="stroke:red"/>') && !LITERAL.test('<rect class="sx-pic-part"/>'));
  assert.ok(/<details[^>]*>(?:(?!<\/details>)[\s\S])*<svg class="sx-pic"/.test(`<details><summary>x</summary>${svg}</details>`));
});

test("picture: a system of one repository with nine parts and five tools is titled with the system's name; a reviewer sees the same", async () => {
  const w = await oneRepository();
  const html = await page(w);
  const svg = svgOf(html);
  assert.equal(svg.split('<g class="sx-pic-part"').length - 1, 9);
  assert.equal(svg.split('<g class="sx-pic-tool').length - 1, 5);
  assert.deepEqual([...svg.matchAll(/<text class="sx-pic-gtitle"[^>]*><tspan[^>]*>([^<]*)</g)].map((one) => one[1]), [w.system.name], "one group, titled with the name of the system");
  assert.equal(titlesOf(svg).length, 6);
  assert.ok(!svg.includes("is-guess"), "no link across repositories, no guess");
  assert.equal(svgOf(await page(w, w.w.reviewer)), svg, "the reviewer reads the same picture");
  assert.deepEqual(crowded(svg), [], "no two lines run on each other");
  // an open item about Stripe: the tool and the part that uses it have the quiet mark, and nothing else has
  const { storage } = w.w.p;
  storage.run("INSERT INTO finding (system_id, key, kind, severity, rank, mark, source, title, what, why, fix, place, first_seen, last_seen) VALUES (?, 'vuln:PyPI:stripe:GHSA-stripe', 'vulnerability', 'high', 3, 'Checked', 'OSV', 'stripe 1.0.0 has a known problem', 'w', 'Why.', 'Move stripe to 2.0.0.', 'requirements.txt', 1, 1)", w.system.id);
  const marked = svgOf(await page(w));
  assert.deepEqual([...marked.matchAll(/<g class="sx-pic-tool is-open"><rect[^>]*\/><text[^>]*><tspan[^>]*>([^<]*)</g)].map((one) => one[1]), ["Stripe"]);
  assert.deepEqual([...marked.matchAll(/<g class="sx-pic-part is-open"><rect[^>]*\/><text[^>]*><tspan[^>]*>([^<]*)</g)].map((one) => one[1]), ["The app/routes"], "the one part that uses Stripe");
  assert.ok(marked.includes("1 suggestion on Home") && marked.includes("The app/routes uses a tool with a suggestion on Home"));
});

test("picture: no two lines run on each other, in the demo and in the system of two repositories; break: two runs 2 px apart are found", async () => {
  const demo = await plane({ settings: { ...SETTINGS, SEAM_DEMO: "1", SEAM_LEARN: "1" } });
  const bakery = svgOf((await browser(demo).get("/demo/model")).text);
  assert.ok(runsOf(bakery).length > 10);
  assert.deepEqual(crowded(bakery), []);
  assert.deepEqual(crowded(svgOf(await page(await ready()))), []);
  assert.equal(crowded('<path class="sx-pic-line" d="M346 165H440V79H510"/><path class="sx-pic-line" d="M346 163H450V300H510"/>').length, 1, "two first runs, 2 px apart, over the same stretch");
  assert.equal(crowded('<path class="sx-pic-line is-part" d="M346 216H460V658H346"/><path class="sx-pic-line" d="M346 700H440V660H510"/>').length, 1, "a run at 658 and a run at 660 over the same stretch");
});

const part = (id, name) => ({ id, label: id, name, files: 1, tests: 0 });
const world = (more = {}, parts = [part("a", "Orders"), part("b", "Payments")]) => ({ f: { system: { name: "Shop" } }, c: { repos: [{ repository: "ada/shop", short: "shop", parts }], links: [], uses: [], tools: [], homeHref: "/systems/1/", ...more } });
const tool = (name, users, open = 0) => ({ name, kind: "payments", label: "Payments", parts: users, open });
const drawn = ({ f, c }, confirmed = true) => picture(f, c, confirmed).text;

test("picture: a name wraps at a space near its middle into two tspans and is never cut; a name with no space is split, never cut", () => {
  assert.deepEqual(wrap("A very long name of a part that goes on and on", 30), ["A very long name of a", "part that goes on and on"]);
  assert.deepEqual(wrap("Short", 30), ["Short"], "break: a name that fits stays on one line");
  for (const text of ["packages/design-system-generator/src", "x".repeat(70), "one two three four five six seven eight nine ten eleven"]) {
    const lines = wrap(text, 20);
    assert.ok(lines.every((one) => one.length <= 20), lines.join("|"));
    assert.equal(lines.join("").replaceAll(" ", ""), text.replaceAll(" ", ""), "nothing is lost");
  }
  const long = "The part that takes the orders of the bakery and keeps them";
  const html = drawn(world({ tools: [tool("Stripe", ["a"])] }, [part("a", long), part("b", "Payments")]));
  const box = /<g class="sx-pic-part"><rect[^>]*\/><text[^>]*>((?:<tspan[^>]*>[^<]*<\/tspan>)+)<\/text>/.exec(html)[1];
  const lines = [...box.matchAll(/<tspan[^>]*>([^<]*)</g)].map((one) => one[1]);
  assert.equal(lines.length, 2, "two tspans");
  assert.equal(lines.join(" "), long);
  assert.ok(!html.includes("…"));
});

test("picture: one part and no tool is one sentence and no picture; break: with a tool, or a second part, it is drawn", () => {
  const one = drawn(world({}, [part("a", "Orders")]));
  assert.ok(one.includes("Your system is one part, with no outside tool that Seam knows.") && !one.includes("<svg") && !one.includes("What uses what"));
  assert.ok(drawn(world({ tools: [tool("Stripe", ["a"])] }, [part("a", "Orders")])).includes("<svg"));
  assert.ok(drawn(world()).includes("<svg"));
});

test("picture: parts with no line are drawn in two columns, with no line and the words under them; break: a pair makes a line and the list", () => {
  const none = drawn(world());
  assert.ok(none.includes("<svg") && none.includes("Seam found no link between these parts.") && !none.includes("<path class=\"sx-pic-line") && !none.includes("What uses what"));
  assert.ok(none.includes("Seam found no outside tool."));
  const some = drawn(world({ uses: [{ from: "a", to: "b" }] }));
  assert.ok(some.includes("<path class=\"sx-pic-line") && !some.includes("Seam found no link") && some.includes("<b>Orders</b> uses Payments.") && some.includes("<b>Payments</b> uses nothing that Seam knows."));
});

test("picture: a pair is one line, two ways is one line with an arrow at both ends; a link that ends in no part is not drawn; a link across repositories is dashed until it is confirmed", () => {
  const twice = drawn(world({ uses: [{ from: "a", to: "b" }, { from: "a", to: "b" }] }));
  assert.equal(titlesOf(twice).length, 1, "each pair once");
  const both = drawn(world({ uses: [{ from: "a", to: "b" }, { from: "b", to: "a" }] }));
  assert.equal(titlesOf(both).length, 1);
  assert.match(both, /marker-end="url\(#sx-pic-arrow-part\)" marker-start="url\(#sx-pic-arrow-part\)"/);
  assert.ok(both.includes("<b>Orders</b> uses Payments.") && both.includes("<b>Payments</b> uses Orders."), "the list says each way");
  assert.ok(!twice.includes("marker-start"), "break: one way has one arrow");
  const loose = drawn(world({ links: [{ fromPart: "", toPart: "b", words: "x" }, { fromPart: "zz", toPart: "b", words: "x" }] }));
  assert.equal(titlesOf(loose).length, 0, "a link with an end in no part of the picture is not drawn");
  const across = (confirmed) => drawn(world({ links: [{ fromPart: "a", toPart: "b" }] }), confirmed);
  assert.ok(across(false).includes("is-guess") && across(false).includes("Dashed lines are links that Seam guessed."));
  assert.ok(!across(true).includes("is-guess") && !across(true).includes("Dashed lines"), "confirmed: solid");
});

test("picture: a part with more than six lines gets thin lines; a tool that an open item touches has the quiet amber mark and says so, and is a link to Home", () => {
  const seven = Array.from({ length: 7 }, (_, at) => tool(`Tool ${at}`, ["a"]));
  const thick = drawn(world({ tools: seven }));
  assert.equal([...thick.matchAll(/class="sx-pic-line is-thin"/g)].length, 7, "seven lines of one part: thin");
  assert.ok(!drawn(world({ tools: seven.slice(0, 6) })).includes("is-thin"), "break: six lines are not thin");
  const marked = drawn(world({ tools: [tool("Stripe", ["a"], 2)] }));
  assert.ok(marked.includes('class="sx-pic-tool is-open"') && marked.includes("2 suggestions on Home") && marked.includes('<a href="/systems/1/">'));
  const quiet = drawn(world({ tools: [tool("Stripe", ["a"], 0)] }));
  assert.ok(!quiet.includes("is-open") && !quiet.includes("on Home"), "break: no open item, no mark");
  assert.ok(drawn(world({ tools: [tool("Stripe", ["a"], 1)] })).includes("1 suggestion on Home"));
});

test("picture: every value is escaped, and every box sits inside the picture", () => {
  const html = drawn(world({ tools: [tool("<i>Stripe</i>", ["a"])] }, [part("a", "<b>Orders</b>"), part("b", "Payments")]));
  assert.ok(html.includes("&lt;b&gt;Orders") && html.includes("&lt;i&gt;Stripe") && !html.includes("<b>Orders") && !html.includes("<i>Stripe"));
  const [width, height] = /viewBox="0 0 (\d+) (\d+)"/.exec(html).slice(1).map(Number);
  for (const [, x, y, w, h] of [...html.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"/g)].map((one) => one.map(Number))) assert.ok(x + w <= width && y + h <= height, `a box of ${x},${y} is inside ${width}x${height}`);
});

test("3.4: the system's home leads to the model page once the repositories are linked, for the owner and the reviewer; with the switch off, or before the link, it is as it was", async () => {
  const w = await twoRepositories({ model: {} });
  const home = async (who = w.w.ada) => (await who.get(`/systems/${w.system.id}/`)).text;
  assert.ok(!/map of this system/.test(await home()), "before the repositories are linked: no line to the map page");
  await w.steps();
  assert.match(await home(), /Seam is learning how your system fits together. <a href="\/systems\/\d+\/model">See how far it is<\/a>/);
  w.w.p.context.settings = { ...w.w.p.context.settings, ...LEARN };
  await w.steps();
  assert.match(await home(), /Seam drew a map of your system\. Is it right\?[\s\S]*<a class="sx-btn[^"]*" href="\/systems\/\d+\/model">Is this your system\?<\/a>/);
  assert.ok(!/Is this your system\?/.test(await home(w.w.reviewer)), "only the owner is asked");
  await w.w.ada.post(at(w, "/confirm"), {});
  assert.ok(!/Is this your system\?/.test(await home()), "a confirmed model asks nothing more");
  w.w.p.context.settings = { ...w.w.p.context.settings, SEAM_LEARN: "0" };
  assert.ok(!/href="\/systems\/\d+\/model"/.test(await home()));
});

test("3.6: removing a system deletes its graphs, its repositories' rows and its model, as the policy says", async () => {
  const w = await ready();
  assert.equal((await w.w.ada.post(`/systems/${w.system.id}/settings/remove`, { sure: "yes" })).headers.get("location"), "/systems/");
  for (const table of ["repo_graph", "system_model", "system_repository"]) assert.equal(w.w.p.storage.one(`SELECT count(*) AS n FROM ${table} WHERE system_id = ?`, w.system.id).n, 0, table);
});
