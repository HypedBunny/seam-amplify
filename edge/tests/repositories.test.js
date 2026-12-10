// A system of one to five repositories (SEAM-LEARN-1, slice 1): migration 10, the branch that is live,
// Settings (add, remove, change the branch), and a look that reads every repository. Against the
// made-up Git host; no network. Each guard has its break test, written as "break:".
//
//     node --test edge/tests/repositories.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { CALLS_MOST, decide, pushBranches, readSignals, suggest, workflowKind } from "../src/branch.js";
import { REPOSITORY_APP } from "../src/facts.js";
import { MOST_REPOSITORIES, systemRepositories } from "../src/model.js";
import { groupFindings } from "../src/views.js";
import { readSettings } from "../src/settings.js";
import { MIGRATIONS, migrate } from "../src/storage.js";
import { openNode } from "../src/storage-node.js";
import { connect, makeApp, repository, runScans, setUp, WORKFLOWS } from "./madeuphost.mjs";

// --- Migration 10.

test("migration 10 applies to an empty database and to a copy at 9, copies each system's repository, and names the finding's repository", () => {
  const empty = openNode();
  assert.deepEqual(migrate(empty, 1), MIGRATIONS.map((one) => one.number));
  for (const table of ["system_repository", "repo_graph", "system_model"]) assert.deepEqual(empty.all(`SELECT * FROM ${table}`), []);

  const old = openNode();
  migrate(old, 1, MIGRATIONS.filter((one) => one.number <= 9));
  for (const [id, name, removed] of [[1, "ada/shop", null], [2, "ada/site", 5000]]) {
    old.run("INSERT INTO system (id, name, repository, branch, pairing, pairing_digest, created, removed, via, installation_id, repository_id) VALUES (?, 'S', ?, 'trunk', 'p', ?, ?, ?, 'app', '11', '77')", id, name, `d${id}`, 1000 + id, removed);
  }
  const finding = (id, system) => old.run("INSERT INTO finding (id, system_id, key, kind, severity, rank, mark, source, title, what, why, fix, place, first_seen, last_seen) VALUES (?, ?, ?, 'vulnerability', 'high', 3, 'Checked', 's', 't', 'w', 'y', 'f', 'p', 1, 1)", id, system, `k${id}`);
  finding(1, 1);
  finding(2, 2);
  assert.deepEqual(migrate(old, 2, MIGRATIONS.filter((one) => one.number <= 11)), [10, 11]);
  const rows = old.all("SELECT * FROM system_repository ORDER BY id");
  assert.deepEqual(rows.map((one) => [one.system_id, one.repository, one.repository_id, one.branch, one.added, one.removed, one.reason]), [[1, "ada/shop", "77", "trunk", 1001, null, ""], [2, "ada/site", "77", "trunk", 1002, 5000, ""]]);
  assert.deepEqual(old.all("SELECT id, repository_id FROM finding ORDER BY id").map((one) => [one.id, one.repository_id]), [[1, rows[0].id], [2, rows[1].id]]);
  assert.deepEqual(migrate(old, 3, MIGRATIONS.filter((one) => one.number <= 11)), []); // once

  // break: a migration without its copy leaves the systems with no row, and the check above fails
  const broken = openNode();
  migrate(broken, 1, MIGRATIONS.filter((one) => one.number <= 9));
  broken.run("INSERT INTO system (id, name, repository, branch, pairing, pairing_digest, created) VALUES (1, 'S', 'ada/shop', 'main', 'p', 'd', 1)");
  migrate(broken, 2, MIGRATIONS.map((one) => (one.number === 10 ? { ...one, statements: one.statements.filter((statement) => !statement.startsWith("INSERT INTO system_repository")) } : one)));
  assert.equal(broken.all("SELECT * FROM system_repository").length, 0);
});

// --- The files that name the live branch (pure).

const DEPLOY = (branches, extra = "") => `name: Deploy\non:\n  push:\n    branches: ${branches}\njobs:\n  ship:\n    runs-on: ubuntu-24.04\n${extra}    steps:\n      - run: echo ship\n`;
const PRODUCTION_JOB = "    environment: production\n";

test("a workflow names its branches in brackets, with dashes, or in one flow line; a pattern names none", () => {
  assert.deepEqual(pushBranches(DEPLOY("[release, 'hotfix']")), ["release", "hotfix"]);
  assert.deepEqual(pushBranches(DEPLOY("\n      - release\n      - \"live\"")), ["release", "live"]);
  assert.deepEqual(pushBranches("on: { push: { branches: [release] } }\n"), ["release"]);
  assert.deepEqual(pushBranches(DEPLOY("[release/**, '!old', main]")), ["main"]);
  assert.deepEqual(pushBranches("on:\n  pull_request:\n    branches: [main]\n"), []); // only push counts
  assert.deepEqual(pushBranches("on: [push]\n"), []);
  assert.deepEqual(pushBranches("name: no triggers\n"), []);
});

test("a workflow is for production or staging by its environment, else by its names; both at once says nothing", () => {
  assert.equal(workflowKind(DEPLOY("[main]", PRODUCTION_JOB)), "production");
  assert.equal(workflowKind(DEPLOY("[main]", "    environment:\n      name: staging\n")), "staging");
  assert.equal(workflowKind(DEPLOY("[main]").replace("name: Deploy", "name: Deploy to production")), "production");
  assert.equal(workflowKind(DEPLOY("[main]").replace("ship:", "deploy-prod:")), "production");
  assert.equal(workflowKind(DEPLOY("[main]").replace("name: Deploy", "name: Preview")), "staging");
  assert.equal(workflowKind(DEPLOY("[main]", "    environment: [production, staging]\n")), "");
  assert.equal(workflowKind(DEPLOY("[main]")), ""); // it says nothing
  assert.equal(workflowKind(DEPLOY("[main]").replace("name: Deploy", "name: Test the product")), ""); // "product" is not "prod"
});

const base = { defaultBranch: "main", branches: ["main", "release", "develop"], workflows: [], merged: [] };

test("Seam suggests the branch that a deploy workflow names, with its file as the reason", () => {
  const found = suggest({ ...base, workflows: [{ file: "deploy.yml", text: DEPLOY("[release]", PRODUCTION_JOB) }] });
  assert.deepEqual([found.branch, found.reason, found.named], ["release", "live in production, from deploy.yml", true]);
});

test("Seam shows the staging branch that a workflow names; a hosting file is no signal", () => {
  const found = suggest({ ...base, workflows: [{ file: "deploy.yml", text: DEPLOY("[release]", PRODUCTION_JOB) }, { file: "stage.yml", text: DEPLOY("[develop]").replace("name: Deploy", "name: Deploy staging") }] });
  assert.deepEqual([found.branch, found.reason, found.staging], ["release", "live in production, from deploy.yml", "develop"]);
  // break: a hosting file that names a branch changes nothing (the signal is gone)
  assert.equal(suggest({ ...base, hosting: [{ file: "netlify.toml", text: '[context.production]\n  branch = "release"\n' }] }).branch, "main");
});

test("without a deploy file, Seam suggests where most merged pull requests go; not when they are half or fewer", () => {
  const found = suggest({ ...base, merged: ["develop", "develop", "develop", "main"] });
  assert.deepEqual([found.branch, found.reason, found.named], ["develop", "3 of the last 4 merged pull requests went into it", false]);
  assert.equal(suggest({ ...base, merged: ["develop", "main"] }).branch, "main"); // half: in doubt
  assert.equal(suggest({ ...base, merged: ["gone", "gone", "gone"] }).branch, "main"); // a branch that is not there
});

test("the signals disagree: Seam takes main", () => {
  const found = suggest({ ...base, workflows: [{ file: "deploy.yml", text: DEPLOY("[release]", PRODUCTION_JOB) }, { file: "other.yml", text: DEPLOY("[develop]", PRODUCTION_JOB) }], merged: ["develop", "develop"] });
  assert.equal(found.branch, "main");
  assert.match(found.reason, /name more than one branch \(release in deploy\.yml, develop in other\.yml\)/);
  // a deploy file for a branch that is gone says nothing
  assert.equal(suggest({ ...base, workflows: [{ file: "deploy.yml", text: DEPLOY("[old]", PRODUCTION_JOB) }] }).branch, "main");
});

test("nothing names the branch: main; with no main, the default branch", () => {
  assert.deepEqual([suggest(base).branch, suggest(base).reason], ["main", "Seam took main: nothing in the repository says which branch is live"]);
  const none = suggest({ ...base, defaultBranch: "trunk", branches: ["trunk", "develop"] });
  assert.deepEqual([none.branch, none.reason], ["trunk", "Seam took trunk, the default branch: there is no main branch"]);
  assert.equal(suggest({ defaultBranch: "main" }).branch, "main"); // nothing could be read
});

test("Not sure: a deploy file that names the branch is believed; anything else gives main, or the default branch", () => {
  const named = { ...base, workflows: [{ file: "deploy.yml", text: DEPLOY("[release]", PRODUCTION_JOB) }] };
  assert.equal(decide(named, "unsure").branch, "release");
  const weak = { ...base, merged: ["develop", "develop", "develop"] };
  assert.equal(suggest(weak).branch, "develop");
  assert.deepEqual([decide(weak, "unsure").branch, decide(weak, "unsure").reason], ["main", "you were not sure, so Seam took main"]);
  assert.equal(decide({ ...base, defaultBranch: "trunk", branches: ["trunk", "dev"], merged: ["dev", "dev"] }, "unsure").branch, "trunk");
  assert.deepEqual([decide(weak, "release").branch, decide(weak, "release").reason], ["release", "chosen by you"]);
  assert.equal(decide(weak, "develop").reason, "3 of the last 3 merged pull requests went into it"); // the owner took Seam's own answer
});

// --- A world: Seam's application, a system for one repository, and a second one that is free.

async function world({ learn = true, free = ["ada/site"] } = {}) {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].filter((one) => one.full_name === "ada/shop");
  if (learn) w.p.context.settings = { ...w.p.context.settings, SEAM_LEARN: "1" };
  await connect(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE repository = 'ada/shop' AND via = 'app'").id;
  w.p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, ?, 'reviewer', '', 1)", system, w.p.storage.one("SELECT id FROM person WHERE login = 'ben'").id);
  for (const name of free) w.host.repositories[11].push(repository(name));
  return { w, system, rows: () => systemRepositories(w.p.storage, { id: system, repository: "ada/shop", branch: "main" }) };
}

// The owner presses Add another repository: the host's authorization (made up), and back to the list.
async function listAdd(w, system, who = w.ada) {
  const asked = await who.get(`/systems/connected?add=${system}`);
  assert.equal(asked.status, 302);
  const state = new URL(asked.headers.get("location")).searchParams.get("state");
  return who.get(`/systems/connected/back?code=made-up-code&state=${state}`);
}
const addPage = (system) => `/systems/${system}/settings/repositories/add`;
const ADD = (repository) => `?repository=${encodeURIComponent(repository)}`;

test("the signals of a repository are read in at most the calls that the bound says, with a token for that one repository that reads only", async () => {
  const { w } = await world();
  const repo = w.host.repo("ada/shop");
  Object.assign(repo.files, { [`${WORKFLOWS}deploy.yml`]: DEPLOY("[release]", PRODUCTION_JOB), [`${WORKFLOWS}seam.yml`]: DEPLOY("[main]", PRODUCTION_JOB), "netlify.toml": '[context.production]\n  branch = "release"\n', "README.md": "x" }); // the hosting file is in the repository, and Seam does not read it
  for (let at = 0; at < 8; at++) repo.files[`${WORKFLOWS}w${at}.yml`] = DEPLOY("[main]");
  repo.branches.release = { sha: "sha-release", files: {} };
  repo.merged = ["main", "main", null];
  const ctx = { storage: w.p.storage, memory: w.p.context.memory, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, now: w.p.state.now };
  const before = w.host.calls.length;
  const signals = await readSignals(ctx, "11", "ada/shop");
  const calls = w.host.calls.slice(before).filter((one) => !one.address.includes("/access_tokens"));
  assert.ok(calls.length <= CALLS_MOST && signals.calls === calls.length, `${calls.length} calls`);
  assert.equal(signals.defaultBranch, "main");
  assert.deepEqual(signals.branches, ["main", "release"]);
  assert.equal(signals.workflows.length, 5); // the bound on the files read
  assert.ok(!signals.workflows.some((one) => one.file === "seam.yml")); // Seam's own file is no signal
  assert.equal(signals.hosting, undefined); // a hosting file is no signal, and Seam asks for none
  assert.ok(!w.host.calls.some((one) => /netlify|vercel/.test(one.address)));
  assert.deepEqual(signals.merged, ["main", "main"]); // a pull request that was not merged does not count
  const token = w.host.minted.at(-1);
  assert.deepEqual(token.repositories, ["ada/shop"]);
  assert.deepEqual(token.permissions, REPOSITORY_APP.branchRead);
  assert.ok(!Object.values(token.permissions).includes("write"));
  assert.equal(suggest(signals).branch, "release");
  // break: a host that answers nothing gives no signal, and Seam still answers (main)
  w.host.mode = "down";
  const lost = await readSignals(ctx, "11", "ada/shop").catch((error) => error);
  assert.ok(lost instanceof Error); // the token cannot be made while the host is down: the caller says so
  w.host.mode = "plain";
  repo.files = {};
  repo.merged = [];
  const empty = await readSignals(ctx, "11", "ada/shop");
  assert.deepEqual([empty.workflows.length, suggest(empty).branch], [0, "main"]);
});

// --- Settings.

test("with the switch off, Settings is as before and the three addresses are not there; break: with it on, the list shows", async () => {
  const off = await world({ learn: false });
  const page = (await off.w.ada.get(`/systems/${off.system}/settings`)).text;
  assert.ok(page.includes("ada/shop") && !page.includes("Add another repository") && !page.includes("Change branch"));
  for (const path of [addPage(off.system), `/systems/${off.system}/settings/repositories/1/remove`, `/systems/${off.system}/settings/repositories/1/branch`]) assert.equal((await off.w.ada.post(path, {})).status, 404, path);
  assert.equal((await off.w.ada.get(addPage(off.system))).status, 404);
  assert.equal((await off.w.ada.get(`/systems/connected?add=${off.system}`)).status, 302); // the way back ignores `add`
  const on = await world();
  const shown = (await on.w.ada.get(`/systems/${on.system}/settings`)).text;
  assert.ok(shown.includes("Add another repository") && shown.includes("Change branch"));
  assert.ok(!shown.includes(">Remove</button>")); // never the last one
});

test("the owner adds a repository that the application sees and that is in no system, with the branch question; a reviewer reads the list only", async () => {
  const { w, system, rows } = await world();
  const repo = w.host.repo("ada/site");
  repo.files[`${WORKFLOWS}deploy.yml`] = DEPLOY("[release]", PRODUCTION_JOB);
  repo.branches.release = { sha: "sha-release", files: {} };
  const list = await listAdd(w, system);
  assert.equal(list.headers.get("location"), addPage(system));
  const chosen = (await w.ada.get(addPage(system))).text;
  const offered = chosen.slice(chosen.indexOf('<div class="sx-body">')); // the page's own list: the left column names the system's repository, this one
  assert.ok(offered.includes("ada/site") && !offered.includes("ada/shop"));
  const question = (await w.ada.get(addPage(system) + ADD("ada/site"))).text;
  assert.match(question, /Which branch is live in production\?/);
  assert.match(question, /Seam suggests <b>release<\/b>: live in production, from deploy\.yml\./);
  assert.match(question, /name="branch" value="release" checked/);
  assert.ok(question.includes("Not sure"));
  const done = await w.ada.post(addPage(system), { repository: "ada/site", branch: "release" });
  assert.equal(done.headers.get("location"), `/systems/${system}/settings`);
  assert.deepEqual(rows().map((one) => [one.repository, one.branch, one.reason]), [["ada/shop", "main", ""], ["ada/site", "release", "live in production, from deploy.yml"]]);
  assert.equal(w.p.storage.one("SELECT state FROM scan WHERE system_id = ?", system).state, "waiting");
  const owner = (await w.ada.get(`/systems/${system}/settings`)).text;
  assert.match(owner, /Seam added ada\/site and reads the branch release of it/);
  assert.ok(owner.includes("ada/site") && owner.includes("live in production, from deploy.yml") && owner.includes(">Remove</button>"));
  const reviewer = (await w.reviewer.get(`/systems/${system}/settings`)).text;
  assert.ok(reviewer.includes("ada/site") && reviewer.includes("live in production, from deploy.yml"));
  assert.ok(!reviewer.includes("Remove</button>") && !reviewer.includes("Change branch") && !reviewer.includes("Add another repository"));
  // owner only: the reviewer, a stranger and a browser that never signed in
  assert.equal((await w.reviewer.get(addPage(system))).status, 403);
  assert.equal((await w.reviewer.post(addPage(system), { repository: "ada/site", branch: "main" })).status, 403);
  assert.equal((await w.stranger.get(addPage(system))).status, 404);
  assert.equal((await w.nobody.get(addPage(system))).status, 302);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM system_repository WHERE system_id = ?", system).n, 2);
});

test("Not sure takes main when nothing names the live branch, and the branch that a deploy file names when one does", async () => {
  const { w, system, rows } = await world({ free: ["ada/site", "ada/blog"] });
  w.host.repo("ada/site").merged = ["develop", "develop", "develop"];
  w.host.repo("ada/site").branches.develop = { sha: "sha-develop", files: {} };
  await listAdd(w, system);
  assert.match((await w.ada.get(addPage(system) + ADD("ada/site"))).text, /Seam suggests <b>develop<\/b>: 3 of the last 3 merged pull requests/);
  await w.ada.post(addPage(system), { repository: "ada/site", unsure: "yes" });
  assert.deepEqual(rows().map((one) => [one.repository, one.branch, one.reason]).at(-1), ["ada/site", "main", "you were not sure, so Seam took main"]);
  const blog = w.host.repo("ada/blog");
  blog.files[`${WORKFLOWS}live.yml`] = DEPLOY("[release]", PRODUCTION_JOB);
  blog.branches.release = { sha: "sha-release", files: {} };
  await listAdd(w, system);
  await w.ada.post(addPage(system), { repository: "ada/blog", unsure: "yes" });
  assert.deepEqual(rows().map((one) => one.branch).at(-1), "release");
});

test("a repository with no main branch gets the default branch", async () => {
  const { w, system, rows } = await world({ free: [] });
  w.host.repositories[11].push(repository("ada/site", { branch: "trunk" }));
  w.host.repo("ada/site").branchNames = ["trunk", "develop"];
  await listAdd(w, system);
  assert.match((await w.ada.get(addPage(system) + ADD("ada/site"))).text, /Seam suggests <b>trunk<\/b>: Seam took trunk, the default branch: there is no main branch\./);
  await w.ada.post(addPage(system), { repository: "ada/site", unsure: "yes" });
  assert.equal(rows().at(-1).branch, "trunk");
});

test("a branch that the repository does not have is refused", async () => {
  const { w, system, rows } = await world();
  await listAdd(w, system);
  const refused = await w.ada.post(addPage(system), { repository: "ada/site", branch: "nope" });
  assert.equal(refused.headers.get("location"), `/systems/${system}/settings`);
  assert.match((await w.ada.get(`/systems/${system}/settings`)).text, /ada\/site has no branch nope, so Seam added nothing/);
  assert.equal(rows().length, 1);
  await w.ada.post(addPage(system), { repository: "ada/site", branch: "not a branch!" });
  assert.equal(rows().length, 1);
});

test("a system holds at most five repositories; break: with a sixth allowed, this test fails", async () => {
  const names = ["ada/a", "ada/b", "ada/c", "ada/d", "ada/e"];
  const { w, system, rows } = await world({ free: names });
  for (const name of names.slice(0, MOST_REPOSITORIES - 1)) {
    await listAdd(w, system);
    await w.ada.post(addPage(system), { repository: name, branch: "main" });
  }
  assert.equal(rows().length, 5);
  assert.ok(!(await w.ada.get(`/systems/${system}/settings`)).text.includes("Add another repository"));
  // a list made earlier does not let a sixth in, and neither does a press made by hand
  await listAdd(w, system);
  const sixth = await w.ada.post(addPage(system), { repository: "ada/e", branch: "main" });
  assert.equal(sixth.headers.get("location"), `/systems/${system}/settings`);
  assert.match((await w.ada.get(`/systems/${system}/settings`)).text, /holds at most 5 repositories, so Seam added nothing/);
  assert.equal(rows().length, 5);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM system_repository WHERE system_id = ?", system).n, 5);
  assert.equal(MOST_REPOSITORIES, 5);
});

test("a repository is in one system only: not on the list, refused by hand, and refused when another system takes it while Seam reads the host", async () => {
  const { w, system, rows } = await world();
  // another system of the same person already holds ada/site (the host lists it, so connecting made a system)
  await listAdd(w, system);
  assert.ok((await w.ada.get(addPage(system))).text.includes("ada/site"));
  w.p.storage.run("INSERT INTO system (name, repository, branch, pairing, pairing_digest, created, via, installation_id) VALUES ('Other', 'ada/site', 'main', 'p', 'dd', 1, 'app', '11')");
  const other = (await w.ada.get(addPage(system))).text;
  assert.ok(!other.includes("ada/site"), "the list is checked again at every press"); // break: without the check, the list shows it
  const forced = await w.ada.post(addPage(system), { repository: "ada/site", branch: "main" });
  assert.equal(forced.headers.get("location"), addPage(system));
  assert.equal(rows().length, 1);
  w.p.storage.run("UPDATE system SET removed = 5 WHERE pairing_digest = 'dd'"); // that system is removed: the repository is free again
  assert.ok((await w.ada.get(addPage(system))).text.includes("ada/site"));
  // the race: the other system appears while Seam reads the host
  const real = w.p.context.fetch;
  let taken = false;
  w.p.context.fetch = async (address, init) => {
    if (!taken) {
      taken = true;
      w.p.storage.run("UPDATE system SET removed = NULL WHERE pairing_digest = 'dd'");
    }
    return real(address, init);
  };
  await w.ada.post(addPage(system), { repository: "ada/site", branch: "main" });
  w.p.context.fetch = real;
  assert.match((await w.ada.get(`/systems/${system}/settings`)).text, /ada\/site is in a system already, so Seam added nothing/);
  assert.equal(rows().length, 1);
});

test("connecting again does not make a system of a repository that is one of the repositories of a system", async () => {
  const { w, system } = await world({ free: [] });
  w.host.repositories[11].push(repository("ada/site"));
  await listAdd(w, system);
  await w.ada.post(addPage(system), { repository: "ada/site", branch: "main" });
  const before = w.p.storage.one("SELECT count(*) AS n FROM system WHERE removed IS NULL").n;
  await connect(w);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM system WHERE removed IS NULL").n, before);
  assert.match((await w.ada.get("/systems/")).text, /ada\/site is one of the repositories of a system of yours already/);
});

test("the owner can add only a repository that they administer", async () => {
  const { w, system } = await world();
  w.host.repositories[11].find((one) => one.full_name === "ada/site").permissions.admin = false;
  await listAdd(w, system);
  assert.ok(!(await w.ada.get(addPage(system))).text.includes("ada/site"));
  assert.equal((await w.ada.post(addPage(system), { repository: "ada/site", branch: "main" })).headers.get("location"), addPage(system));
  // the way back is for the owner's own system only
  assert.equal((await w.stranger.get(`/systems/connected?add=${system}`)).headers.get("location"), "/systems/");
  assert.equal((await w.stranger.get(addPage(system))).status, 404);
});

test("with the switch on, a press of Add another repository for a system that cannot take one stops: it never falls through to connecting", async () => {
  const { w, system } = await world();
  const systems = () => w.p.storage.one("SELECT count(*) AS n FROM system").n;
  const before = systems();
  const stranger = await w.stranger.get(`/systems/connected?add=${system}`);
  assert.equal(stranger.headers.get("location"), "/systems/"); // not the owner's: no authorization is asked for
  assert.equal((await w.ada.get(`/systems/connected?add=99999`)).headers.get("location"), "/systems/");
  w.p.storage.run("UPDATE system SET access_lost = ? WHERE id = ?", w.p.state.now, system);
  const lost = await w.ada.get(`/systems/connected?add=${system}`);
  assert.equal(lost.headers.get("location"), "/systems/"); // Seam has no access to it
  assert.match((await w.ada.get("/systems/")).text, /Seam cannot add a repository to that system/);
  assert.ok(!(await w.ada.get(`/systems/${system}/settings`)).text.includes("Add another repository")); // no button while the access is lost
  assert.equal(systems(), before);
});

test("the owner takes a repository out, never the last one; its findings go; the first one's name moves to the next", async () => {
  const { w, system, rows } = await world();
  await listAdd(w, system);
  await w.ada.post(addPage(system), { repository: "ada/site", branch: "main" });
  await runScans(w);
  const [shop, site] = rows();
  const bySite = () => w.p.storage.all("SELECT * FROM finding WHERE system_id = ? AND repository_id = ?", system, site.id);
  assert.ok(bySite().length > 0);
  // a reviewer cannot
  assert.equal((await w.reviewer.post(`/systems/${system}/settings/repositories/${site.id}/remove`, {})).status, 403);
  await w.ada.post(`/systems/${system}/settings/repositories/${site.id}/remove`, {});
  assert.deepEqual(rows().map((one) => one.repository), ["ada/shop"]);
  assert.equal(bySite().length, 0);
  assert.ok(w.p.storage.one("SELECT removed FROM system_repository WHERE id = ?", site.id).removed !== null);
  // the last one stays: break: without the check the system would have no repository
  const last = await w.ada.post(`/systems/${system}/settings/repositories/${shop.id}/remove`, {});
  assert.equal(last.headers.get("location"), `/systems/${system}/settings`);
  assert.match((await w.ada.get(`/systems/${system}/settings`)).text, /holds at least one repository/);
  assert.equal(rows().length, 1);
  assert.equal((await w.ada.post(`/systems/${system}/settings/repositories/99999/remove`, {})).status, 404);
  // the first one out: the system's own repository is the next one's
  await listAdd(w, system);
  await w.ada.post(addPage(system), { repository: "ada/site", branch: "main" });
  await w.ada.post(`/systems/${system}/settings/repositories/${shop.id}/remove`, {});
  assert.deepEqual({ ...w.p.storage.one("SELECT repository, branch FROM system WHERE id = ?", system) }, { repository: "ada/site", branch: "main" });
  assert.equal(rows().length, 1);
});

test("the owner changes the branch that Seam reads, to a branch that exists", async () => {
  const { w, system, rows } = await world();
  w.host.repo("ada/shop").branches.release = { sha: "sha-release", files: {} };
  const row = rows()[0];
  await w.ada.post(`/systems/${system}/settings/repositories/${row.id}/branch`, { branch: "nope" });
  assert.equal(rows()[0].branch, "main");
  assert.match((await w.ada.get(`/systems/${system}/settings`)).text, /ada\/shop has no branch nope, so Seam kept main/);
  await w.ada.post(`/systems/${system}/settings/repositories/${row.id}/branch`, { branch: "release" });
  assert.deepEqual([rows()[0].branch, rows()[0].reason], ["release", "chosen by you"]);
  assert.equal(w.p.storage.one("SELECT branch FROM system WHERE id = ?", system).branch, "release"); // the first one is the system's own
  assert.equal((await w.reviewer.post(`/systems/${system}/settings/repositories/${row.id}/branch`, { branch: "main" })).status, 403);
  await w.ada.post(`/systems/${system}/settings/repositories/${row.id}/branch`, { branch: "bad branch" });
  assert.equal(rows()[0].branch, "release");
});

// --- The look.

const two = async () => {
  const made = await world();
  await listAdd(made.w, made.system);
  await made.w.ada.post(addPage(made.system), { repository: "ada/site", branch: "main" });
  return made;
};

test("a look reads every repository, once: one start, a token for each repository, and each finding names its own", async () => {
  const { w, system, rows } = await two();
  w.host.repo("ada/site").sbom = ["wait", { sbom: { packages: [{ name: "lodash", versionInfo: "4.17.11", externalRefs: [{ referenceType: "purl", referenceLocator: "pkg:npm/lodash@4.17.11" }] }] } }];
  w.host.minted.length = 0;
  await runScans(w);
  const scan = w.p.storage.one("SELECT * FROM scan WHERE system_id = ?", system);
  assert.deepEqual([scan.state, scan.runs, scan.cursor], ["done", 1, "{}"]); // two repositories, one look
  const found = w.p.storage.all("SELECT * FROM finding WHERE system_id = ? AND gone IS NULL ORDER BY repository_id, rank DESC", system);
  const [shop, site] = rows();
  assert.deepEqual(found.map((one) => one.repository_id), [shop.id, shop.id, site.id, site.id]); // the same package in two repositories: four findings
  assert.equal(new Set(found.map((one) => one.key)).size, 4);
  assert.ok(found.filter((one) => one.repository_id === site.id).every((one) => one.key.endsWith(`@r${site.id}`)));
  assert.ok(found.filter((one) => one.repository_id === shop.id).every((one) => !one.key.includes("@r"))); // the first keeps its keys as they were
  assert.deepEqual([...new Set(w.host.minted.map((one) => one.repositories[0]))].sort(), ["ada/shop", "ada/site"]);
  for (const one of w.host.minted) assert.equal(one.repositories.length, 1);
  assert.deepEqual(JSON.parse(scan.said).filter((line) => line.includes(":")).every((line) => line.startsWith("ada/")), true);
  // the page names the repository of each entry
  const home = (await w.ada.get(`/systems/${system}/`)).text;
  assert.ok(home.includes("In the repository ada/shop.") && home.includes("In the repository ada/site."));
  assert.equal((home.match(/\/findings\/\d+\/issue/g) ?? []).length, 1); // an issue is offered on the card of the first repository only: the card of the other repository has none
  assert.ok(home.includes("Seam opens issues and fixes in the first repository of a system only."));
});

test("a system of one repository reads exactly as before, with the switch on and with it off", async () => {
  const on = await world({ free: [] });
  const off = await world({ learn: false, free: [] });
  for (const { w, system } of [on, off]) await runScans(w);
  const text = async ({ w, system }) => (await w.ada.get(`/systems/${system}/`)).text.split('<div class="sh-col">')[1].replace(/csrfmiddlewaretoken" value="[^"]+"/g, "T").replace(/<li><svg(?:(?!<\/li>)[^])*Seam is learning how your system fits together(?:(?!<\/li>)[^])*<\/li>/g, "").replace('<ul class="ls-calm"></ul>', "").replace(/\d+/g, "#");
  assert.equal(await text(on), await text(off));
  assert.ok(!(await text(on)).includes("In the repository"));
  const fields = ({ w, system }) => w.p.storage.all("SELECT key, kind, severity, title, what, place FROM finding WHERE system_id = ? ORDER BY key", system);
  assert.deepEqual(fields(on), fields(off));
  assert.deepEqual(JSON.parse(on.w.p.storage.one("SELECT said FROM scan").said), JSON.parse(off.w.p.storage.one("SELECT said FROM scan").said));
});

test("with the switch off, a look reads the first repository only", async () => {
  const { w, system } = await two();
  w.p.context.settings = { ...w.p.context.settings, SEAM_LEARN: "0" };
  w.host.minted.length = 0;
  await runScans(w);
  assert.deepEqual([...new Set(w.host.minted.map((one) => one.repositories[0]))], ["ada/shop"]); // break: with the switch on it reads both
  assert.ok(w.p.storage.all("SELECT repository_id FROM finding WHERE system_id = ?", system).length > 0);
});

test("a repository taken out during a look does not stop it", async () => {
  const { w, system, rows } = await two();
  const site = rows()[1];
  let state = "waiting";
  await runScans(w, { rounds: 4 }); // part of the look
  state = w.p.storage.one("SELECT state FROM scan WHERE system_id = ?", system).state;
  w.p.storage.run("UPDATE scan SET cursor = ? WHERE system_id = ?", JSON.stringify({ r: site.id }), system);
  w.p.storage.run("UPDATE system_repository SET removed = 1 WHERE id = ?", site.id);
  await runScans(w);
  assert.ok(["running", "waiting", "done"].includes(state));
  assert.equal(w.p.storage.one("SELECT state FROM scan WHERE system_id = ?", system).state, "done");
});

test("an issue, a fix and a mass filing work on the first repository only: a finding of another one is refused", async () => {
  const { w, system, rows } = await two();
  w.host.repo("ada/site").sbom = null; // its own file: a package pinned in requirements.txt, which "Fix this" could move
  w.host.repo("ada/site").files["requirements.txt"] = "flask==1.0.0\n";
  w.advisories.advisories["GHSA-made-up-flask"] = { id: "GHSA-made-up-flask", summary: "Made-up problem in flask", aliases: [], database_specific: { severity: "HIGH" }, affected: [{ package: { name: "flask", ecosystem: "PyPI" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: "2.0.0" }] }] }] };
  await runScans(w);
  const [shop, site] = rows();
  const pinned = w.p.storage.one("SELECT id FROM finding WHERE system_id = ? AND repository_id = ? AND place = 'requirements.txt' AND gone IS NULL", system, site.id).id;
  const home = (await w.ada.get(`/systems/${system}/`)).text;
  assert.ok(!home.includes(`/findings/${pinned}/fix`) && !home.includes(`/findings/${pinned}/issue`)); // no button for it
  await w.ada.post(`/systems/${system}/findings/${pinned}/fix`, {});
  assert.deepEqual([w.host.writes.length, w.host.pulls.length, w.p.storage.one("SELECT count(*) AS n FROM job WHERE system_id = ?", system).n], [0, 0, 0]); // break: without the guard Seam would pin a package of ada/shop for it
  const mine = w.p.storage.one("SELECT id FROM finding WHERE system_id = ? AND repository_id = ? AND gone IS NULL ORDER BY id", system, shop.id).id;
  const theirs = w.p.storage.one("SELECT id FROM finding WHERE system_id = ? AND repository_id = ? AND gone IS NULL ORDER BY id", system, site.id).id;
  await w.ada.post(`/systems/${system}/findings/${theirs}/issue`, {});
  assert.deepEqual(w.host.issued, []); // break: without the guard the issue is filed in ada/shop
  assert.equal(w.p.storage.one("SELECT issue_number FROM finding WHERE id = ?", theirs).issue_number, null);
  await w.ada.post(`/systems/${system}/findings/critical/issues`, {});
  assert.ok(w.host.issued.length > 0 && w.host.issued.every((one) => one.repository === "ada/shop"));
  assert.equal(w.p.storage.all("SELECT id FROM finding WHERE system_id = ? AND repository_id = ? AND issue_number IS NOT NULL", system, site.id).length, 0);
  await w.ada.post(`/systems/${system}/findings/${mine}/issue`, {});
  assert.ok(w.p.storage.one("SELECT issue_number FROM finding WHERE id = ?", mine).issue_number > 0);
});

test("the page of two repositories: the button for all critical entries counts the first repository's only, and a failed fix of one does not show on the other", async () => {
  const { w, system } = await two();
  w.host.repo("ada/shop").sbom = null; // the first has nothing; the second holds a critical problem
  w.host.repo("ada/shop").files = {};
  await runScans(w);
  assert.ok(w.p.storage.one("SELECT count(*) AS n FROM finding WHERE system_id = ? AND severity = 'critical' AND gone IS NULL", system).n > 0);
  assert.ok(!(await w.ada.get(`/systems/${system}/`)).text.includes("/findings/critical/issues")); // break: it counts the other repository's, and the button never goes away
  // a failed fix of lodash in the first repository: the entry of the second repository says nothing of it
  w.host.repo("ada/shop").sbom = ["wait", { sbom: { packages: [{ name: "lodash", versionInfo: "4.17.11", externalRefs: [{ referenceType: "purl", referenceLocator: "pkg:npm/lodash@4.17.11" }] }] } }];
  await w.ada.post(`/systems/${system}/look-again`, {});
  await runScans(w);
  const person = w.p.storage.one("SELECT id FROM person WHERE login = 'ada'").id;
  w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, said, finished) VALUES (?, 'pin', 'npm:lodash:4.17.11:4.17.19', ?, 1, 'failed', 'Made-up words of a failed fix.', 2)", system, person);
  const home = (await w.ada.get(`/systems/${system}/`)).text;
  assert.equal(home.split("Made-up words of a failed fix.").length - 1, 1);
});

test("a package's support line folds into its entry in every repository, also in one that the system did not begin with", () => {
  const one = (suffix, repository_id) => [
    { id: 10 + repository_id, kind: "vulnerability", key: `vuln:PyPI:django:PYSEC-1${suffix}`, rank: 3, severity: "high", what: "django 2.2.0 has a known security problem (PYSEC-1).", fix: "Move django to version 2.2.24 or later.", why: "w", source: "s", title: "t", place: "requirements.txt", repository_id, isNew: false },
    { id: 20 + repository_id, kind: "support", key: `support:django:2.2${suffix}`, rank: 3, severity: "high", what: "w", fix: "f", why: "w", source: "s", title: "Django 2.2 no longer gets security fixes", place: "requirements.txt", repository_id, isNew: false },
  ];
  const now = Date.UTC(2026, 11, 9);
  for (const [suffix, id] of [["", 1], ["@r7", 7]]) {
    const entries = groupFindings(one(suffix, id), now);
    assert.equal(entries.length, 1, `folded in repository ${id}`); // break: the support finding stays an entry of its own
    assert.equal(entries[0].support.title, "Django 2.2 no longer gets security fixes");
  }
  // the same package in two repositories is two entries
  assert.equal(groupFindings([...one("", 1), ...one("@r7", 7)], now).length, 2);
});

test("a staging branch that is the branch Seam would take is shown when another branch is live", () => {
  const found = suggest({ ...base, workflows: [{ file: "deploy.yml", text: DEPLOY("[release]", PRODUCTION_JOB) }, { file: "stage.yml", text: DEPLOY("[main]").replace("name: Deploy", "name: Deploy staging") }] });
  assert.deepEqual([found.branch, found.staging], ["release", "main"]); // break: it was dropped for being main
  assert.equal(suggest({ ...base, workflows: [{ file: "deploy.yml", text: DEPLOY("[release]", PRODUCTION_JOB) }, { file: "stage.yml", text: DEPLOY("[release]").replace("name: Deploy", "name: Deploy staging") }] }).staging, ""); // never the live branch itself
});

test("taking out the first repository: not while a fix or a change runs; the fixes of its packages go with it", async () => {
  const { w, system, rows } = await two();
  const person = w.p.storage.one("SELECT id FROM person WHERE login = 'ada'").id;
  const [shop, site] = rows();
  w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state) VALUES (?, 'pin', 'npm:lodash:4.17.11:4.17.19', ?, 1, 'running')", system, person);
  await w.ada.post(`/systems/${system}/settings/repositories/${shop.id}/remove`, {});
  assert.equal(rows().length, 2); // break: it was taken out under a running fix
  assert.match((await w.ada.get(`/systems/${system}/settings`)).text, /A fix or a change is running in this system/);
  w.p.storage.run("UPDATE job SET state = 'done'");
  await w.ada.post(`/systems/${system}/settings/repositories/${shop.id}/remove`, {});
  assert.deepEqual(rows().map((one) => one.repository), ["ada/site"]);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM job WHERE system_id = ? AND kind = 'pin'", system).n, 0); // break: a fix of the old repository stays for the same package of the new first one
  // the one that remains is the system's own, and its findings keep their keys
  assert.equal(w.p.storage.one("SELECT repository FROM system WHERE id = ?", system).repository, "ada/site");
  assert.ok(site.id > shop.id);
});
