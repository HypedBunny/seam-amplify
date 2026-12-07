// "Fix this" (SEAM-JOBS-1, slice 1): the table of jobs (migration 6), and the pin of requirements.txt
// that the Worker changes itself, against the made-up host. No network, no model.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { MIGRATIONS, migrate } from "../src/storage.js";
import { openNode } from "../src/storage-node.js";
import { connect, makeApp, runScans, setUp, testRepository } from "./madeuphost.mjs";

// --- 1.1 Migration 6: the table of jobs, and the one row of the AI setup.

const job = (storage, systemId, target, state = "running", kind = "pin") =>
  storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state) VALUES (?, ?, ?, 1, 1, ?)", systemId, kind, target, state);

function withPeople(storage) {
  storage.run("INSERT INTO person (host_id, login, joined) VALUES ('101', 'ada', 1)");
  for (const name of ["one", "two"]) storage.run("INSERT INTO system (name, repository, branch, pairing, pairing_digest, created) VALUES (?, 'ada/shop', 'main', '', ?, 1)", name, `digest-${name}`);
}

test("migration 6 applies on an empty database and on one at migration 5, once", () => {
  const six = MIGRATIONS.slice(0, 6); // SEAM-ONBOARD-1: migration 7 has a test of its own (people.test.js)
  const empty = openNode();
  assert.deepEqual(migrate(empty, 1, six), [1, 2, 3, 4, 5, 6]);
  const five = openNode();
  assert.deepEqual(migrate(five, 1, MIGRATIONS.slice(0, 5)), [1, 2, 3, 4, 5]);
  assert.deepEqual(migrate(five, 2, six), [6]);
  assert.deepEqual(migrate(five, 3, six), []); // a second start changes nothing
  for (const storage of [empty, five]) {
    const names = storage.all("SELECT name FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%' ORDER BY name").map((row) => row.name);
    for (const name of ["job", "job_target", "job_one_active", "job_one_agent", "job_next", "ai_setup"]) assert.ok(names.includes(name), name);
  }
});

test("the database refuses a second job for one system and target, a second active job of a system, and a second active change job", () => {
  const storage = openNode();
  migrate(storage, 1);
  withPeople(storage);
  job(storage, 1, "PyPI:django:2.2.0:5.2", "done");
  assert.throws(() => job(storage, 1, "PyPI:django:2.2.0:5.2", "waiting"), /UNIQUE/); // the same target
  job(storage, 1, "PyPI:pyyaml:5.1:5.4");
  assert.throws(() => job(storage, 1, "PyPI:requests:2.19.0:2.20.0"), /UNIQUE/); // one active job for a system
  job(storage, 2, "PyPI:django:2.2.0:5.2"); // another system: its own
  storage.run("UPDATE job SET state = 'done' WHERE system_id = 2");
  job(storage, 2, "change:1", "waiting", "change");
  storage.run("UPDATE job SET state = 'done' WHERE system_id = 1");
  assert.throws(() => job(storage, 1, "change:2", "running", "change"), /UNIQUE/); // one change job for the whole Seam
  assert.throws(() => storage.run("INSERT INTO ai_setup (id, environment, agent, agent_version, spec_hash, made) VALUES (2, 'e', 'a', 1, 'h', 1)"), /CHECK/);
});


// Every table that migration 6 does not make, every row, in the order it was written.
const dumpOf = (storage) => {
  const tables = storage.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('migration', 'job', 'ai_setup') ORDER BY name").map((row) => row.name);
  return JSON.stringify(tables.map((name) => [name, storage.all(`SELECT * FROM "${name}" ORDER BY rowid`)]));
};

test("A: a database as the live Seam has it (migrations 1 to 5, rows put in by the code's own paths) keeps every row through migration 6, twice, and every page and path still works", async () => {
  const storage = openNode();
  migrate(storage, Date.UTC(2026, 10, 1), MIGRATIONS.filter((one) => one.number !== 6));
  storage.migrated = true; // the live version: its code knows these five and applies nothing more (7, SEAM-ONBOARD-1, is here only because today's sign-in writes its rows; 6 is the one under test)
  const w = await setUp({ storage }); // people, their sessions, and a system of the setup file
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  testRepository(w);
  await connect(w); // a system of the application
  await runScans(w); // its scan, its findings, a finished look
  const app = storage.one("SELECT * FROM system WHERE via = 'app'");
  const first = storage.one("SELECT id FROM finding WHERE system_id = ? ORDER BY rank DESC, id LIMIT 1", app.id);
  await w.ada.post(`/systems/${app.id}/findings/${first.id}/issue`, {}); // an issue claimed and filed
  await w.ada.post("/operator/legal", { name: "Acme", contact: "", law: "" }); // the row of migration 5
  const counts = Object.fromEntries(["person", "system", "membership", "session", "host_app", "scan", "finding", "legal", "event"].map((name) => [name, storage.one(`SELECT count(*) AS n FROM "${name}"`).n]));
  assert.deepEqual([counts.person, counts.system, counts.host_app, counts.scan, counts.legal], [4, 2, 1, 1, 1]);
  assert.ok(counts.finding >= 4 && counts.session >= 4 && counts.membership >= 3 && counts.event >= 1, JSON.stringify(counts));
  assert.equal(storage.one("SELECT state FROM scan").state, "done");
  assert.equal(storage.one("SELECT issue_number FROM finding WHERE id = ?", first.id).issue_number, 101);
  assert.throws(() => storage.one("SELECT count(*) AS n FROM job"), /no such table/);

  const before = dumpOf(storage);
  assert.deepEqual(migrate(storage, Date.UTC(2026, 11, 2)), [6]);
  assert.equal(dumpOf(storage), before); // every row is still there and reads the same
  assert.deepEqual(migrate(storage, Date.UTC(2026, 11, 3)), []); // a second start changes nothing
  assert.equal(dumpOf(storage), before);
  assert.equal(storage.one("SELECT count(*) AS n FROM job").n, 0);

  // the pages of both systems render after it
  const setupHome = await w.ada.get(`/systems/${w.system}/`);
  assert.equal(setupHome.status, 200);
  assert.ok(setupHome.text.includes("Set up Seam in your"));
  const appHome = await w.ada.get(`/systems/${app.id}/`);
  assert.equal(appHome.status, 200);
  assert.ok(appHome.text.includes("Issue #101 on") && appHome.text.includes('django <span class="sx-ver">2.2.0</span>'));
  assert.equal((await w.ada.get(`/systems/${w.system}/settings`)).status, 200);
  // a look and an issue still work after it
  await w.ada.post(`/systems/${app.id}/look-again`, {});
  await runScans(w);
  assert.deepEqual([storage.one("SELECT state FROM scan").state, storage.one("SELECT runs FROM scan").runs], ["done", 2]);
  const second = storage.one("SELECT id FROM finding WHERE system_id = ? AND issue_number IS NULL AND gone IS NULL ORDER BY id LIMIT 1", app.id);
  await w.ada.post(`/systems/${app.id}/findings/${second.id}/issue`, {});
  assert.equal(w.host.issued.length, 2);
});

test("break: a migration 6 that changed one kept row would be caught by the comparison of test A", () => {
  const storage = openNode();
  migrate(storage, 1, MIGRATIONS.slice(0, 5));
  withPeople(storage);
  const before = dumpOf(storage);
  const careless = { ...MIGRATIONS[5], statements: [...MIGRATIONS[5].statements, "UPDATE system SET branch = 'trunk'"] };
  migrate(storage, 2, [...MIGRATIONS.slice(0, 5), careless]);
  assert.notEqual(dumpOf(storage), before);
});
