// Learn the application, slice 3, 3.5 (SEAM-LEARN-1): the demo's second repository and its confirmed model of the made-up bakery. The model is
// written by hand (make-demo-model.mjs) and checked here against the validator that checks Nova's answers; a client with no cookie reads it;
// nothing in the demo asks Nova, reaches the Git host or writes. Each guard has its break test, written as "break:".
//
//     node --test edge/tests/demo-model.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_WORDS, ensureDemo as ensure } from "../src/demo.js";
import { DEMO_MODEL } from "../src/demo-model.js";
import { buildPrompt, validate } from "../src/understand.js";
import { made } from "./make-demo-model.mjs";
import { browser, plane, SETTINGS } from "./plane.mjs";
import { tableNames } from "./storage.mjs";

const ON = { ...SETTINGS, SEAM_DEMO: "1", SEAM_LEARN: "1" };
const unescape = (text) => text.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const everyRow = (storage) => JSON.stringify(tableNames(storage).map(({ name }) => [name, storage.all(`SELECT * FROM "${name}" ORDER BY 1`)]));

test("3.5: the model of the demo is the one that make-demo-model.mjs writes, and the validator of Nova's answers keeps all of it; break: a statement with no source is dropped", async () => {
  const again = await made();
  assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(DEMO_MODEL)), "run `node edge/tests/make-demo-model.mjs`: the file is not what the script writes");
  const graphs = DEMO_MODEL.repositories.map((one) => ({ repository: one.repository, graph: one.graph }));
  const built = buildPrompt(graphs);
  const kept = validate(JSON.stringify(DEMO_MODEL.answer), built);
  assert.equal(kept.dropped, 0);
  assert.deepEqual([kept.parts, kept.flows, kept.questions, kept.purpose], [DEMO_MODEL.answer.parts, DEMO_MODEL.answer.flows, DEMO_MODEL.answer.questions, DEMO_MODEL.answer.purpose], "the validator changes nothing of it");
  assert.equal(DEMO_MODEL.repositories.length, 2);
  assert.ok(DEMO_MODEL.meta.links.some((one) => one.kind === "route" && one.from.repo === "bakery-site" && one.to.repo === "bakery-orders"), "the two repositories are linked by their routes");
  // break: one more statement of the kind that a model can make with nothing behind it
  const worse = { ...DEMO_MODEL.answer, flows: [...DEMO_MODEL.answer.flows, { name: "Pay", steps: ["The customer pays."], sources: ["no_such_source"] }], parts: [...DEMO_MODEL.answer.parts, { id: "no_such_part", name: "Ghost", job: "Nothing.", sources: [DEMO_MODEL.answer.parts[0].id] }] };
  assert.equal(validate(JSON.stringify(worse), built).dropped, 2);
  // no code, no value and no name of a person or a client in it
  const all = JSON.stringify(DEMO_MODEL);
  assert.ok(!/@|\/Users\/|password|secret/i.test(all.replace(/mila-bakes/g, "")));
});

test("3.5: with the demo and Learn on, the demo system has two repositories and a confirmed model, made once and moved forward with its look", async () => {
  const p = await plane({ settings: ON });
  await browser(p).get("/terms");
  const day = 24 * 60 * 60 * 1000;
  const ensureDemo = (now) => p.storage.transaction(() => ensure(p.storage, now, true));
  const first = ensureDemo(1_000 * day);
  assert.deepEqual(ensureDemo(1_000 * day + 5), first);
  assert.equal(p.storage.all("SELECT * FROM system_repository").length, 2);
  assert.equal(p.storage.all("SELECT * FROM repo_graph WHERE step = 'done'").length, 2);
  const row = p.storage.one("SELECT * FROM system_model");
  assert.deepEqual([row.state, row.cost], ["confirmed", 0]);
  assert.equal(row.confirmed_by, first.person);
  ensureDemo(1_005 * day);
  assert.ok(p.storage.one("SELECT confirmed FROM system_model").confirmed > 1_004 * day, "the model's times move forward with the look");
  assert.equal(p.storage.all("SELECT * FROM system_model").length, 1);
  // a demo made before Learn: it gets the model at its next visit with Learn on; with Learn off nothing is added
  const old = await plane({ settings: { ...SETTINGS, SEAM_DEMO: "1" } });
  await browser(old).get("/terms");
  old.storage.transaction(() => ensure(old.storage, 1_000 * day, false));
  assert.equal(old.storage.all("SELECT * FROM system_model").length + old.storage.all("SELECT * FROM system_repository").length, 0);
  old.storage.transaction(() => ensure(old.storage, 1_000 * day + 1, true));
  assert.equal(old.storage.all("SELECT * FROM system_model").length, 1);
});

test("3.5: a demo made before migration 10 shows each repository once; break: the twin row that an older version added is folded into the first", async () => {
  const day = 24 * 60 * 60 * 1000;
  const live = "SELECT system_repository.repository, count(repo_graph.id) AS graphs FROM system_repository LEFT JOIN repo_graph ON repo_graph.system_repository_id = system_repository.id WHERE system_repository.removed IS NULL GROUP BY system_repository.id ORDER BY system_repository.id";
  const expected = DEMO_MODEL.repositories.map((one) => ({ repository: one.repository, graphs: 1 }));
  // the migration's row comes first (as migration 10 makes it for every system), then the model
  const old = await plane({ settings: { ...SETTINGS, SEAM_DEMO: "1" } });
  await browser(old).get("/terms");
  old.storage.transaction(() => ensure(old.storage, 1_000 * day, false));
  old.storage.run("INSERT INTO system_repository (system_id, repository, repository_id, branch, added, removed) SELECT id, repository, repository_id, branch, created, removed FROM system");
  const first = old.storage.one("SELECT min(id) AS id FROM system_repository").id;
  old.storage.transaction(() => ensure(old.storage, 1_000 * day + 1, true));
  assert.deepEqual(old.storage.all(live).map((one) => ({ ...one, graphs: Number(one.graphs) })), expected);
  assert.equal(old.storage.one("SELECT min(id) AS id FROM system_repository WHERE removed IS NULL").id, first, "the row that the findings name stays");
  // break: a twin row with the graph, as the older version left it on a live database, is folded into the first at the next visit
  const twin = old.storage.one("INSERT INTO system_repository (system_id, repository, branch, added) SELECT system_id, repository, branch, added FROM system_repository WHERE id = ? RETURNING id", first).id;
  old.storage.run("UPDATE repo_graph SET system_repository_id = ? WHERE system_repository_id = ?", twin, first);
  assert.equal(old.storage.all(live).length, DEMO_MODEL.repositories.length + 1);
  old.storage.transaction(() => ensure(old.storage, 1_000 * day + 2, true));
  assert.deepEqual(old.storage.all(live).map((one) => ({ ...one, graphs: Number(one.graphs) })), expected);
});

test("3.5: a client with no cookie reads the model at /demo/model, every time, and the same for a visitor who keeps the session; nothing is written", async () => {
  const p = await plane({ settings: ON });
  let outbound = 0;
  const fetch = p.context.fetch;
  p.context.fetch = (...args) => (outbound++, fetch(...args));
  let asked = 0;
  p.context.converseLearn = async () => void asked++;
  for (let i = 0; i < 2; i++) {
    const once = await browser(p).get("/demo/model"); // a new client each time: no cookie is sent
    assert.equal(once.status, 200);
    const text = unescape(once.text);
    for (const words of ["This is what you run.", "confirmed it on", "Bakery orders lets the customers of a small bakery", "The shop window", "The order desk", "A customer orders", "bakery-site calls the API of bakery-orders", "id=\"picture\"", "<dt>Seam asks</dt>", DEMO_WORDS]) assert.ok(text.includes(words), words);
    assert.ok(!text.includes("Yes, this is my system") && !text.includes("Ask again") && !text.includes("/model/confirm"), "the demo shows no button of the model");
    assert.ok(!/ style=|<script(?![^>]*\ssrc=)|\son[a-z]+=/.test(once.text));
    assert.match(once.text, /<svg class="sx-pic"/);
    const svg = /<svg class="sx-pic"[\s\S]*?<\/svg>/.exec(once.text)[0];
    assert.equal(svg.split('<g class="sx-pic-part"').length - 1, 5, "the bakery's five parts");
    assert.equal(svg.split('<g class="sx-pic-tool').length - 1, 7, "and the tools that its code uses");
    const titles = [...svg.matchAll(/<path class="sx-pic-line[^"]*"[^>]*><title>([^<]*)<\/title>/g)].map((one) => unescape(one[1]));
    for (const line of ["The order desk uses The back office", "The shop window uses The order desk", "The back office uses Stripe", "The shop window uses Google sign-in"]) assert.ok(titles.includes(line), line);
    assert.ok(!once.text.includes("{HOST}"));
  }
  assert.equal(p.storage.one("SELECT count(*) AS n FROM system").n, 1);
  // a visitor with the session: the home leads to the model page, the page is in the demo's list, a press is refused with the demo's words
  const visitor = browser(p);
  const home = await visitor.get("/demo");
  assert.ok(/href="\/systems\/\d+\/model"/.test(home.text)); // the left column leads to the model page
  const system = p.storage.one("SELECT id FROM system").id;
  assert.equal((await visitor.get(`/systems/${system}/model`)).status, 200);
  const before = everyRow(p.storage);
  for (const tail of ["confirm", "correct"]) {
    const answer = await visitor.post(`/systems/${system}/model/${tail}`, { correction: "x" });
    assert.equal(answer.status, 403);
    assert.ok(answer.text.includes(DEMO_WORDS));
  }
  assert.equal(everyRow(p.storage), before);
  assert.deepEqual([outbound, asked], [0, 0], "no call to the host and none to Nova");
  // break: without Learn the demo has no model page
  const off = await plane({ settings: { ...SETTINGS, SEAM_DEMO: "1" } });
  assert.equal((await browser(off).get("/demo/model")).status, 404);
  const noDemo = await plane({ settings: { ...SETTINGS, SEAM_LEARN: "1" } });
  assert.equal((await browser(noDemo).get("/demo/model")).status, 404);
});

test("3.5: a demo made with older made-up data gets the new map at its next visit; break: the same version is not rebuilt", async () => {
  const day = 24 * 60 * 60 * 1000;
  const p = await plane({ settings: ON });
  await browser(p).get("/terms");
  const ensureDemo = (now) => p.storage.transaction(() => ensure(p.storage, now, true));
  ensureDemo(1_000 * day);
  const first = p.storage.one("SELECT id FROM system_model").id;
  ensureDemo(1_000 * day + 5);
  assert.equal(p.storage.one("SELECT id FROM system_model").id, first, "the same version is kept");
  // an older demo: its map has another version (or none)
  p.storage.run("UPDATE system_model SET model = ?", JSON.stringify({ id: "", links: [] }));
  p.storage.run("UPDATE repo_graph SET graph = '{}'");
  ensureDemo(1_000 * day + 10);
  assert.notEqual(p.storage.one("SELECT id FROM system_model").id, first, "the map was made again");
  assert.equal(p.storage.all("SELECT * FROM repo_graph WHERE graph = '{}'").length, 0, "the old graphs are gone");
  assert.equal(p.storage.all("SELECT * FROM repo_graph").length, DEMO_MODEL.repositories.length);
  assert.equal(p.storage.all("SELECT * FROM system_repository WHERE removed IS NULL").length, DEMO_MODEL.repositories.length, "each repository once");
});
