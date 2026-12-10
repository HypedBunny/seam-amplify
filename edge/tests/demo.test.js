// The public demo (SEAM-AMPLIFY-1, edge/src/demo.js): a visitor with no sign-in reads one made-up
// system on Seam's real pages; nothing in the demo writes, reaches the Git host or calls a model.

import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_DATA } from "../src/demo-data.js";
import { DEMO_HOST_ID, DEMO_WORDS, ensureDemo as ensure } from "../src/demo.js";
import { nextDue } from "../src/scan.js";
import { browser, plane, SETTINGS, signedIn } from "./plane.mjs";
import { tableNames } from "./storage.mjs";

const ON = { ...SETTINGS, SEAM_DEMO: "1" };
const ensureDemo = (storage, now) => storage.transaction(() => ensure(storage, now));
const everyRow = (storage) => JSON.stringify(tableNames(storage).map(({ name }) => [name, storage.all(`SELECT * FROM "${name}" ORDER BY 1`)]));

async function inDemo(settings = ON) {
  const p = await plane({ settings });
  let outbound = 0;
  const fetch = p.context.fetch;
  p.context.fetch = (...args) => {
    outbound++;
    return fetch(...args);
  };
  const visitor = browser(p);
  const opened = await visitor.get("/demo");
  const system = p.storage.one("SELECT id FROM system ORDER BY id LIMIT 1");
  return { p, visitor, opened, where: system && `/systems/${system.id}/`, outbound: () => outbound };
}

test("without SEAM_DEMO there is no demo: the address is not found and nothing is made", async () => {
  const { p, opened } = await inDemo(SETTINGS);
  assert.equal(opened.status, 404);
  assert.equal(p.storage.one("SELECT count(*) AS n FROM person").n, 0);
});

test("a visitor with no sign-in opens the demo system: Seam's own findings, critical first, and a note that the data is made up", async () => {
  const { p, visitor, opened, where, outbound } = await inDemo();
  assert.equal(opened.status, 200); // the demo system's page itself, at /demo
  assert.ok(opened.text.includes("Prototype Pollution in lodash") && opened.text.includes(DEMO_WORDS));
  const home = await visitor.get(where);
  assert.equal(home.status, 200);
  assert.ok(home.text.includes(DEMO_WORDS));
  assert.ok(home.text.includes('<a class="sx-btn" href="/">Back to the home page</a>')); // the way home from every demo page
  assert.ok(home.text.includes("Prototype Pollution in lodash"));
  assert.ok(home.text.includes(DEMO_DATA.system.name));
  assert.ok(!home.text.includes("{HOST}") && !(await visitor.get(`${where}history`)).text.includes("{HOST}")); // the host's name is put in
  for (const page of ["history", "settings"]) {
    const one = await visitor.get(`${where}${page}`);
    assert.equal(one.status, 200, page);
    assert.ok(one.text.includes(DEMO_WORDS), page);
  }
  const history = await visitor.get(`${where}history`);
  assert.ok(history.text.includes("Opened pull request #102"), "the change asked and made is in the history");
  const change = await visitor.get(`${where}change`); // the demo's Ask Seam page: the box shows, off, with the demo's own reason; the visitor presses nothing that writes
  assert.equal(change.status, 200);
  assert.ok(change.text.includes("<fieldset disabled>") && change.text.includes("<textarea") && change.text.includes("This is the demo, with made-up data. You cannot ask Seam for a change here."));
  assert.ok(!change.text.includes("{HOST}") && change.text.includes("The change asked on"), "the made-up request is a row, its words no longer kept");
  assert.ok(home.text.includes("pull request #102"), "the change asked and made is on Home, in the detail of its card");
  assert.ok(!(home.text + history.text).includes('href=""')); // no link to nowhere
  assert.ok(!/href="https:\/\/[^"]*(mila-bakes|bakery-orders)/.test(home.text + history.text)); // no link to the demo's made-up names on the real host
  const list = await visitor.get("/systems/");
  assert.equal(list.status, 200);
  assert.equal(outbound(), 0);
  assert.equal(p.storage.one("SELECT count(*) AS n FROM finding").n, DEMO_DATA.findings.length);
});

test("every press and every page outside the demo's list says so and changes nothing; break: the same press as the owner would act", async () => {
  const { p, visitor, where: base, outbound } = await inDemo();
  await visitor.get(base); // the form token
  const finding = p.storage.one("SELECT id FROM finding ORDER BY rank DESC, id LIMIT 1").id;
  const before = everyRow(p.storage);
  const presses = [
    `${base}look-again`, `${base}findings/${finding}/issue`, `${base}findings/${finding}/prepare`, `${base}findings/critical/issues`, `${base}findings/${finding}/fix`,
    `${base}change`, `${base}model/confirm`, `${base}model/correct`, `${base}model/sync`, `${base}model/save`, `${base}settings/name`, `${base}settings/invite`, `${base}settings/remove`, "/systems/add", "/tour", "/operator/legal",
  ];
  for (const path of presses) {
    const answer = await visitor.post(path, { name: "x", request: "Add a page", consent: "on", role: "reviewer" });
    assert.equal(answer.status, 403, path);
    assert.ok(answer.text.includes(DEMO_WORDS), path);
  }
  for (const path of ["/systems/connected?installation_id=1&setup_action=install", "/systems/add/choose", "/systems/elsewhere", "/operator/repository-app", "/operator/people", `${base}setup`, "/invite/abc"]) {
    const answer = await visitor.get(path);
    assert.equal(answer.status, 403, path);
    assert.ok(answer.text.includes(DEMO_WORDS), path);
  }
  assert.equal(everyRow(p.storage), before);
  assert.equal(outbound(), 0);
  // break: with the demo's rule lifted (the same rows, a person on the list), a press acts
  const owner = await plane({ settings: ON, storage: p.storage });
  p.storage.run("UPDATE person SET host_id = '101' WHERE host_id = ?", DEMO_HOST_ID);
  const ada = browser(owner);
  const start = await ada.get("/sign-in/start");
  await ada.get(`/sign-in/back?code=code-of-ada&state=${start.headers.get("location").split("state=")[1]}`);
  await ada.get(base);
  assert.notEqual((await ada.post(`${base}settings/name`, { name: "Renamed" })).status, 403);
});

test("from the demo, Try it yourself now is the sign-in page, not the demo; break: a real person signed in goes on", async () => {
  const p = await plane({ settings: { ...ON, SEAM_LANDING: "1" } });
  const visitor = browser(p);
  await visitor.get("/demo");
  const tryIt = await visitor.get("/try");
  assert.equal(tryIt.status, 200);
  assert.match(tryIt.text, /Start with/);
  const ada = await signedIn(p);
  assert.equal((await ada.get("/try")).status, 302);
});

test("the demo visitor can still sign in with the Git host, and sign out", async () => {
  const { visitor, where } = await inDemo();
  await visitor.get(where); // a page with a form: the form token
  const start = await visitor.get("/sign-in/start");
  assert.equal(start.status, 302);
  assert.match(start.headers.get("location"), /^https:\/\/signin\.example\.com\//);
  const out = await visitor.post("/sign-out");
  assert.equal(out.status, 302);
  assert.equal((await visitor.get("/systems/")).status, 302); // signed out
});

test("the demo is made once, reads as recent, and its look is never due", async () => {
  const p = await plane({ settings: ON });
  await browser(p).get("/terms"); // the first request makes the tables
  const day = 24 * 60 * 60 * 1000;
  const first = ensureDemo(p.storage, 1_000 * day);
  assert.deepEqual(ensureDemo(p.storage, 1_000 * day + 5), first);
  assert.equal(p.storage.one("SELECT count(*) AS n FROM system").n, 1);
  const finished = () => p.storage.one("SELECT finished FROM scan").finished;
  assert.equal(finished(), 1_000 * day - 60 * 60 * 1000);
  ensureDemo(p.storage, 1_005 * day);
  assert.equal(finished(), 1_005 * day - 60 * 60 * 1000); // moved forward
  assert.equal(nextDue(p.storage), null); // no look ever starts on it
  p.storage.run("DELETE FROM job"); // a demo made from older data
  p.storage.run("DELETE FROM event WHERE id > (SELECT min(id) FROM event)");
  ensureDemo(p.storage, 1_005 * day + 10);
  assert.equal(p.storage.one("SELECT count(*) AS n FROM job").n, DEMO_DATA.jobs.length);
  assert.equal(p.storage.one("SELECT count(*) AS n FROM event").n, DEMO_DATA.events.length);
  assert.equal(p.storage.one("SELECT next_at FROM scan").next_at, 1_005 * day - 60 * 60 * 1000 + day); // the page says a real next look
  const { runDue } = await import("../src/scan.js");
  const { readSettings } = await import("../src/settings.js");
  const ran = await runDue({ storage: p.storage, settings: readSettings(ON), fetch: () => { throw new Error("no call"); }, memory: {}, now: 2_000 * day, random: p.context.random });
  assert.equal(ran.steps, 0); // break check: even long past its next look, no step runs on it
});

test("a demo session ends when the demo is switched off", async () => {
  const { p, visitor, where } = await inDemo();
  p.context.settings = SETTINGS;
  const answer = await visitor.get(where);
  assert.equal(answer.status, 403); // not on the list: the session is ended
  assert.equal((await visitor.get("/systems/")).status, 302);
});

test("a client that keeps no cookie (a crawler, an AI scorer) reads the demo system at /demo, every time", async () => {
  const { p } = await inDemo();
  for (let i = 0; i < 2; i++) {
    const once = await browser(p).get("/demo"); // a new client each time: no cookie is sent
    assert.equal(once.status, 200);
    assert.ok(once.text.includes("Prototype Pollution in lodash"), "the findings are on the page");
    assert.ok(once.text.includes(DEMO_DATA.system.name) && once.text.includes(DEMO_WORDS));
  }
  assert.equal(p.storage.one("SELECT count(*) AS n FROM system").n, 1); // one demo system, made once
});

test("a signed-in person who opens the demo can go back to their own systems (seen live: the demo signed the founder out); break: a visitor gets no such button, and a leave with nothing kept goes home", async () => {
  const p = await plane({ settings: ON });
  const ada = await signedIn(p);
  const page = await ada.get("/demo");
  assert.ok(page.text.includes("Back to your systems"), "the demo offers the way back");
  assert.ok(!page.text.includes(DEMO_WORDS), "a signed-in person is not asked to sign in");
  await ada.get("/demo/model").catch(() => null); // a second demo page keeps the same way back
  const back = await ada.post("/demo/leave");
  assert.equal(back.status, 302);
  assert.equal(back.headers.get("location"), "/systems/");
  const mine = await ada.get("/systems/");
  assert.equal(mine.status, 200);
  assert.ok(!mine.text.includes(DEMO_WORDS), "signed in as themselves again, not as the demo person");
  // break: a visitor who was never signed in has no way back to offer, and a leave goes to the home page
  const visitor = browser(p);
  const seen = await visitor.get("/demo");
  assert.ok(!seen.text.includes("Back to your systems"));
  const home = await visitor.post("/demo/leave");
  assert.equal(home.headers.get("location"), "/");
});
