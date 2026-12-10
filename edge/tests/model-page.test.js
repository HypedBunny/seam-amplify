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
import { mapOf } from "../src/pages-model.js";
import { FAILED, OFF, reserveOf } from "../src/understand.js";
import { goodAnswer, INJECTION, LEARN, NOVA, twoRepositories } from "./learnworld.mjs";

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

test("3.4: the model for the owner to check: its purpose, the map, the parts with their sources, the flows, the links marked inferred, the questions", async () => {
  const w = await ready();
  const html = await page(w);
  const text = unescape(html);
  for (const words of ["Is this picture right?", "Until you confirm it, no action of Seam uses this picture", "A small shop: a web site takes orders and an API stores them.", "Dashed lines are links that Seam guessed.", "This is what you run.", "What it does", "What it is made of", "How the parts connect", "Take an order", "<dt>Links</dt>", "<dt>Seam asks</dt>", "Is the payment service the only one?", "The tools your system depends on", "Payments", "Stripe", "Takes payments from your customers.", "Yes, this is my system", "Ask again with my words", "What is wrong or missing?"]) assert.ok(text.includes(words), words);
  // the map: drawn by the server, one box for each part, dashed lines for inferred links, nothing inline
  const svg = /<svg class="sx-map"[\s\S]*?<\/svg>/.exec(html)[0];
  assert.match(svg, /role="img" aria-labelledby="map-title map-desc"/);
  assert.equal(svg.split('<g class="sx-map-part').length - 1, JSON.parse(w.row().parts).length);
  assert.match(svg, /class="sx-map-link is-inferred"/);
  assert.ok(!/ style=|<script(?![^>]*\ssrc=)|\son[a-z]+=/.test(html), "no inline style, inline script or handler on the page");
  // every class of the map is a class of seam.css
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
  assert.ok(html.includes("A small shop") && html.includes('id="model-map"'));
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
  assert.ok(!/class="sx-map-link is-inferred"/.test(html), "a confirmed link is a solid line");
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

test("3.4: the map is drawn for the parts and links it is given: a box for each part, a line for each link, the text cut, every value escaped", () => {
  const repos = [
    { repository: "ada/a", short: "a", parts: [{ id: "a_1", label: "one", name: "A very long name of a part that goes on and on", files: 3, tests: 0 }, { id: "a_2", label: "two", name: "", files: 1, tests: 0 }, { id: "a_3", label: "<b>three</b>", name: "", files: 1, tests: 0 }] },
    { repository: "ada/b", short: "b", parts: [] },
  ];
  const links = [{ kind: "route", from: { repo: "b", id: "x" }, to: { repo: "a", id: "y" }, fromPart: "", toPart: "a_2" }];
  const svg = mapOf(repos, links, false).text;
  assert.equal(svg.split('<g class="sx-map-part').length - 1, 3);
  assert.equal(svg.split("<path class=\"sx-map-link").length - 1, 1);
  assert.ok(svg.includes("Not read yet") && svg.includes("…") && !svg.includes("<b>three"));
  assert.ok(svg.includes("&lt;b&gt;three"));
  assert.match(svg, /class="sx-map-part is-linked"/);
  assert.ok(!mapOf(repos, links, true).text.includes("is-inferred"));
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
