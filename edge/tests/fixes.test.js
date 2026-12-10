// Slice 3 of Learn (SEAM-LEARN-1): the fixes F3 to F8, each with a test that fails before the fix, against the
// made-up Git host and the made-up Converse. No network. A break test is written as "break:".
//
//     node --test edge/tests/fixes.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { MODEL } from "../src/facts.js";
import { learnStep } from "../src/learn.js";
import { readSettings } from "../src/settings.js";
import { connect, listed, makeApp, repository, runScans, setUp, testRepository } from "./madeuphost.mjs";

const JOBS = "ada/seam-jobs";

// --- F7: the operator's jobs repository never becomes a system.

async function jobsWorld({ jobs = JOBS, learn = true } = {}) {
  const w = await setUp();
  await makeApp(w);
  w.p.context.settings = { ...w.p.context.settings, SEAM_JOBS_REPOSITORY: jobs, ...(learn ? { SEAM_LEARN: "1" } : {}) };
  w.host.repositories[11] = [repository("ada/shop"), repository(JOBS)];
  return w;
}
const systemsOf = (w) => w.p.storage.all("SELECT repository FROM system WHERE via = 'app' AND removed IS NULL ORDER BY id").map((one) => one.repository);

test("F7: connecting makes a system of each repository but not of the jobs repository, and a later change of the installation does not either", async () => {
  const w = await jobsWorld();
  await connect(w);
  assert.deepEqual(systemsOf(w), ["ada/shop"]);
  w.host.repositories[11].push(repository("ada/site"));
  await connect(w, w.ada, { setupAction: "update" }); // the owner changes the installation: the jobs repository is listed again
  assert.deepEqual(systemsOf(w), ["ada/shop"]); // Learn on: Seam asks where ada/site belongs first (SEAM-RECONNECT), and the jobs repository is not in the question
  assert.ok(!(await w.ada.get("/systems/connected/where")).text.includes(JOBS));
  await w.ada.post("/systems/connected/where", { where: "new" });
  assert.deepEqual(systemsOf(w), ["ada/shop", "ada/site"]);
  assert.ok(!(await w.ada.get("/systems/")).text.includes(JOBS));
  // the list of "Add a system" does not offer it either
  const offered = await listed(w);
  assert.ok(!offered.text.includes("seam-jobs") && offered.text.includes("ada/site"));
  // break: with the guard gone (a Seam with no jobs repository set), the same host makes a system of it
  const open = await jobsWorld({ jobs: "", learn: false });
  await connect(open);
  assert.deepEqual(systemsOf(open), ["ada/shop", JOBS]);
});

test("F7: Add another repository does not offer it, a name kept in the session is refused again, and a system that exists already is left as it is", async () => {
  const w = await jobsWorld();
  w.host.repositories[11] = [repository("ada/shop")]; // the jobs repository is added to the application's access after the system was made
  await connect(w);
  w.host.repositories[11].push(repository(JOBS));
  const system = w.p.storage.one("SELECT id FROM system WHERE repository = 'ada/shop'").id;
  const asked = await w.ada.get(`/systems/connected?add=${system}`);
  await w.ada.get(`/systems/connected/back?code=made-up-code&state=${new URL(asked.headers.get("location")).searchParams.get("state")}`);
  const page = (await w.ada.get(`/systems/${system}/settings/repositories/add`)).text;
  assert.ok(!page.includes("seam-jobs") && page.includes("No repository can join"));
  const forced = await w.ada.post(`/systems/${system}/settings/repositories/add`, { repository: JOBS, branch: "main" });
  assert.ok(![...(await w.ada.get(`/systems/${system}/settings`)).text.matchAll(/seam-jobs/g)].length);
  assert.equal(w.p.storage.all("SELECT * FROM system_repository WHERE system_id = ? AND repository = ?", system, JOBS).length, 0, `status ${forced.status}`);
  // a system made before the fix stays: it is not removed and not marked as lost when the installation is read again
  const open = await jobsWorld({ jobs: "", learn: false });
  await connect(open);
  open.p.context.settings = { ...open.p.context.settings, SEAM_JOBS_REPOSITORY: JOBS };
  await connect(open, open.ada, { setupAction: "update" });
  const old = open.p.storage.one("SELECT removed, access_lost FROM system WHERE repository = ?", JOBS);
  assert.deepEqual([old.removed, old.access_lost], [null, null]);
  // the typed address of "Add a system" is refused too
  const typed = await w.ada.post("/systems/add", { name: "Jobs", repository: JOBS.toUpperCase(), branch: "main" });
  assert.equal(typed.status, 400);
  assert.match(typed.text, /belongs to Seam itself/);
  assert.equal(w.p.storage.all("SELECT * FROM system WHERE lower(repository) = ?", JOBS).length, 0);
});

// --- F4: Seam's own caps for "Ask for a change" match the owner's AI budget of $10.

test("F4: the caps of Ask for a change are $3 a job, $5 a day and $10 in all", () => {
  assert.deepEqual(MODEL.agents.caps, { job: 300, day: 500, all: 1000, minutes: 30, keepDays: 7 });
});

// --- F3: "Explain this" sends the whole entry of a package, with its one target version.

const NOVA = "eu.amazon.nova-2-lite-v1:0";
async function explainWorld() {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].filter((one) => one.full_name === "ada/shop");
  testRepository(w);
  await connect(w);
  await runScans(w);
  w.p.context.settings = { ...w.p.context.settings, BEDROCK_REGION: "eu-west-1", BEDROCK_MODEL_ID: NOVA };
  const asked = [];
  w.p.context.converse = async (input) => {
    asked.push(input);
    return { output: { message: { role: "assistant", content: [{ text: "Move it." }] } }, usage: { inputTokens: 900, outputTokens: 150 } };
  };
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  w.p.storage.run("DELETE FROM finding WHERE system_id = ?", system.id);
  return { w, system, asked };
}
const vulnerability = (w, system, name, id, title, fix, rank = 3) =>
  w.p.storage.one(
    "INSERT INTO finding (system_id, key, kind, severity, rank, mark, source, title, what, why, fix, place, first_seen, last_seen) VALUES (?, ?, 'vulnerability', ?, ?, 'Checked', 'OSV', ?, ?, 'Why.', ?, 'package-lock.json', 1, 1) RETURNING id",
    system.id,
    `vuln:npm:${name}:${id}`,
    rank === 4 ? "critical" : "high",
    rank,
    title,
    `${name} 4.17.11 has a known security problem (${id}).`,
    fix,
  ).id;

test("F3: the entry of a package is sent whole: its package, version, file, every problem and the one target version, and no code", async () => {
  const { w, system, asked } = await explainWorld();
  const first = vulnerability(w, system, "lodash", "GHSA-1", "Prototype Pollution in lodash", "Move lodash to version 4.17.12 or later.", 4);
  vulnerability(w, system, "lodash", "GHSA-2", "Command Injection in lodash", "Move lodash to version 4.18.0 or later.");
  vulnerability(w, system, "lodash", "GHSA-3", "ReDoS in lodash", "Move lodash to version 4.17.19 or later.");
  const pressed = await w.ada.post(`/systems/${system.id}/findings/${first}/explain`, {});
  assert.equal(pressed.status, 302);
  assert.equal(asked.length, 1);
  const sent = asked[0].messages[0].content[0].text;
  for (const words of ["Package: lodash", "Version in use: 4.17.11", "File: package-lock.json", "Known problems in this package: 3", "- critical: Prototype Pollution in lodash", "- high: Command Injection in lodash", "- high: ReDoS in lodash", "Target version: 4.18.0 "]) assert.ok(sent.includes(words), words);
  assert.ok(!sent.includes("4.17.12") && !sent.includes("4.17.19"), "the versions that fix one problem each are not sent: the target is the entry's");
  assert.match(asked[0].system[0].text, /exactly that version/);
  // one explanation for the entry, kept under the finding of its button, as before
  assert.equal(w.p.storage.all("SELECT finding_id FROM explanation").map((one) => one.finding_id).join(), String(first));
});

test("F3: a problem with no fixed version means no target: the prompt says so; the number of problems and their length are bounded", async () => {
  const { w, system, asked } = await explainWorld();
  const first = vulnerability(w, system, "minimist", "GHSA-9", "Prototype Pollution in minimist", "Seam found no fixed version.", 4);
  vulnerability(w, system, "minimist", "GHSA-8", "Another in minimist", "Move minimist to version 1.2.6 or later.");
  await w.ada.post(`/systems/${system.id}/findings/${first}/explain`, {});
  assert.match(asked[0].messages[0].content[0].text, /Target version: none\. No single version fixes everything\. Seam cannot pick a version of minimist/);
  // many long problems: at most 20 are listed, each cut, so that the reserve of the call stays a true ceiling
  const many = await explainWorld();
  let lead = null;
  for (let at = 0; at < 30; at++) {
    const id = vulnerability(many.w, many.system, "lodash", `GHSA-${at}`, `Problem ${at} ${"x".repeat(900)}`, "Move lodash to version 4.18.0 or later.");
    lead ??= id;
  }
  await many.w.ada.post(`/systems/${many.system.id}/findings/${lead}/explain`, {});
  const sent = many.asked[0].messages[0].content[0].text;
  assert.equal(sent.split("\n").filter((row) => row.startsWith("- ")).length, 21); // 20 problems and the line "and 10 more"
  assert.ok(sent.includes("- and 10 more") && sent.length < 7000, `${sent.length} characters`);
});

// --- F6: access to one repository of a system is taken away: the look goes on with the others and names it.

async function lookWorld() {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = [repository("ada/shop")];
  w.p.context.settings = { ...w.p.context.settings, SEAM_LEARN: "1" };
  testRepository(w);
  w.host.repo("ada/site").sbom = null;
  w.host.repo("ada/site").files["requirements.txt"] = "django==2.2.0\n";
  await connect(w);
  w.host.repositories[11].push(repository("ada/site")); // given to the application after the system was made, then added to the system
  const system = w.p.storage.one("SELECT * FROM system WHERE repository = 'ada/shop' AND via = 'app'");
  w.p.storage.run("INSERT INTO system_repository (system_id, repository, branch, added) VALUES (?, 'ada/site', 'main', 1)", system.id);
  await runScans(w);
  const again = async () => {
    w.p.state.now += 25 * 60 * 60 * 1000;
    w.p.storage.run("UPDATE scan SET next_at = ? WHERE system_id = ?", w.p.state.now, system.id);
    await runScans(w);
  };
  const scan = () => w.p.storage.one("SELECT * FROM scan WHERE system_id = ?", system.id);
  const live = (repository) => w.p.storage.all("SELECT key FROM finding f JOIN system_repository r ON r.id = f.repository_id WHERE f.system_id = ? AND r.repository = ? AND f.gone IS NULL", system.id, repository).length;
  return { w, system, again, scan, live, lose: (name) => (w.host.repositories[11] = w.host.repositories[11].filter((one) => one.full_name !== name)) };
}

test("F6: a repository that Seam can no longer read is named, its findings stay, and the look goes on with the other repository", async () => {
  const a = await lookWorld();
  const [shop, site] = [a.live("ada/shop"), a.live("ada/site")];
  assert.ok(shop > 0 && site > 0, `${shop} and ${site} findings after the first look`);
  a.lose("ada/site");
  await a.again();
  assert.equal(a.scan().error, "");
  assert.equal(a.scan().state, "done");
  assert.deepEqual(JSON.parse(a.scan().said).filter((line) => line.startsWith("ada/site: Seam could not read this repository")).length, 1);
  assert.equal(a.live("ada/site"), site, "the findings of the repository that could not be read stay");
  assert.equal(a.live("ada/shop"), shop);
  assert.equal(a.w.p.storage.one("SELECT access_lost FROM system WHERE id = ?", a.system.id).access_lost, null);
  assert.ok((await a.w.ada.get(`/systems/${a.system.id}/`)).text.includes("ada/site: Seam could not read this repository"));
  // the first repository is the one that is lost: the look still reaches the second
  const b = await lookWorld();
  b.lose("ada/shop");
  const before = b.w.host.minted.length;
  await b.again();
  assert.equal(b.scan().error, "");
  assert.ok(JSON.parse(b.scan().said).some((line) => line.startsWith("ada/shop: Seam could not read")));
  assert.ok(b.w.host.minted.slice(before).some((one) => one.repositories.includes("ada/site")), "the second repository was looked at");
  assert.equal(b.live("ada/shop"), a.live("ada/shop"));
  // access is given back: the next look reads it again, with no words about it
  b.w.host.repositories[11].push(repository("ada/shop"));
  await b.again();
  assert.ok(!JSON.parse(b.scan().said).some((line) => line.includes("could not read this repository")));
  // when every repository is unreadable the look fails as before (the whole system, not a repository)
  const c = await lookWorld();
  c.lose("ada/shop");
  c.lose("ada/site");
  await c.again();
  assert.notEqual(c.scan().error, "");
});

test("F6: Learn too: with several repositories, access lost for one stops that repository's graph in words that name it, not the whole system", async () => {
  const a = await lookWorld();
  a.w.host.gone.add("11");
  const ctx = () => ({ storage: a.w.p.storage, settings: readSettings(a.w.p.context.settings, a.w.p.context.tuning), fetch: a.w.p.context.fetch, memory: a.w.p.context.memory, now: a.w.p.state.now, random: a.w.p.context.random });
  assert.equal(await learnStep(ctx()), true);
  const row = a.w.p.storage.one("SELECT * FROM repo_graph ORDER BY id LIMIT 1");
  assert.equal(row.step, "failed");
  assert.match(JSON.parse(row.cursor).error, /^Seam could not read ada\/shop: .* no longer gives Seam access to it/);
  assert.equal(a.w.p.storage.one("SELECT access_lost FROM system WHERE id = ?", a.system.id).access_lost, null);
});
