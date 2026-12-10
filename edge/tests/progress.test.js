// SEAM-AMPLIFY-1: a first look shows how far it is, and a page with the tour may save its steps in the
// background (and only such a page may call this site).

import assert from "node:assert/strict";
import { test } from "node:test";
import { runDue } from "../src/scan.js";
import { readSettings } from "../src/settings.js";
import { connect, makeApp, runScans, setUp } from "./madeuphost.mjs";

test("a system in its first look shows a progress bar of its real stage, and moves on with it", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].filter((one) => one.full_name === "ada/shop");
  await connect(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  const home = async () => (await w.ada.get(`/systems/${system.id}/`)).text;
  const first = await home();
  assert.match(first, /Seam is looking at this system/);
  assert.match(first, /<div class="sx-lookbar is-at-1" role="progressbar" aria-label="How far Seam's look is" aria-valuemin="0" aria-valuemax="5" aria-valuenow="1" aria-valuetext="Step 1 of 5">/);
  assert.match(first, /<p class="sx-small sx-muted">Step 1 of 5<\/p>/);
  assert.doesNotMatch(first, /This page updates by itself/);
  w.p.storage.run("UPDATE scan SET state = 'running', step = 'advisories' WHERE system_id = ?", system.id);
  assert.match(await home(), /sx-lookbar is-at-3/);
  // break: once the look ends there is no bar
  const ctx = () => ({ storage: w.p.storage, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, memory: w.p.context.memory, now: w.p.state.now, random: w.p.context.random });
  w.p.storage.run("UPDATE scan SET state = 'waiting', step = 'start' WHERE system_id = ?", system.id);
  for (let i = 0; i < 30; i++) {
    await runDue(ctx());
    if (w.p.storage.one("SELECT state FROM scan WHERE system_id = ?", system.id).state === "done") break;
    w.p.state.now += 6 * 60 * 1000;
  }
  assert.doesNotMatch(await home(), /sx-lookbar/);
});

test("a page that holds the tour may call this site to save its steps; break: the same page without the tour may not", async () => {
  const w = await setUp();
  await makeApp(w);
  await connect(w);
  await runScans(w);
  const home = `/systems/${w.p.storage.one("SELECT id FROM system WHERE via = 'app'").id}/`;
  w.p.storage.run("UPDATE person SET tour = '0' WHERE login = 'ada'");
  const withTour = await w.ada.get(home);
  assert.ok(withTour.text.includes('id="sx-tour"'));
  assert.match(withTour.headers.get("content-security-policy"), /connect-src 'self';/);
  w.p.storage.run("UPDATE person SET tour = 'done' WHERE login = 'ada'");
  const without = await w.ada.get(home);
  assert.ok(!without.text.includes('id="sx-tour"'));
  assert.match(without.headers.get("content-security-policy"), /connect-src 'none';/);
});
