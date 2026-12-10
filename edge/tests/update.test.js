// Learn the application, slice 4 (SEAM-LEARN-1, design D7; tasks 4.0a to 4.0c): updates of a graph after the code changed. A pull request that
// Seam opened and a person merged updates the graph by itself; a change that Seam did not make waits for the owner's Sync; an update that changes
// the shape of the system shows its changes to check; more than half of the files changed reads the repository again in full; a repository that
// joins or leaves a system that has a model is an update of the system. Against the made-up host (it moves main with host.push and host.merge);
// no network. Each guard has its break test, written as "break:".
//
//     node --test edge/tests/update.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { learnStep } from "../src/learn.js";
import { doneOf, latestOf, outsideOf, outsideWords, SYNC_BUSY, SYNC_NOTHING } from "../src/update.js";
import { MIGRATIONS, migrate } from "../src/storage.js";
import { twoRepositories } from "./learnworld.mjs";
import { repository } from "./madeuphost.mjs";
import { API_FILES } from "./madeuprepo.mjs";
import { openNode } from "../src/storage-node.js";

const MIN = 60 * 1000;
const SHOP = "ada/shop";

// Two repositories, read, linked, described by the made-up Nova and confirmed by the owner.
async function confirmed() {
  const l = await twoRepositories();
  await l.steps();
  await l.w.ada.post(`/systems/${l.system.id}/model/confirm`, {});
  assert.equal(l.row().state, "confirmed");
  await l.steps(); // the first pull requests of the graph open now, after the confirm (D-1)
  l.after = (minutes) => (l.w.p.state.now += minutes * MIN);
  l.repo = (name) => l.w.p.storage.one("SELECT * FROM system_repository WHERE system_id = ? AND repository = ?", l.system.id, name);
  l.graphRows = (name) => l.w.p.storage.all("SELECT * FROM repo_graph WHERE system_repository_id = ? ORDER BY id", l.repo(name).id);
  l.page = async (who = l.w.ada, tail = "/") => (await who.get(`/systems/${l.system.id}${tail}`)).text;
  // A pull request of Seam in the first repository: its job row, and the host's pull request.
  l.seamPull = (number = 101) => {
    const storage = l.w.p.storage;
    storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, pr_number, pr_url, branch, finished) VALUES (?, 'pin', ?, ?, ?, 'done', '{}', ?, 'x', ?, ?)", l.system.id, `PyPI:x:1:${number}`, storage.one("SELECT id FROM person WHERE login = 'ada'").id, 1, number, `seam/fix/${number}-x`, 2);
    l.w.host.pulls.push({ repository: SHOP, number, title: "t", body: "b", head: `seam/fix/${number}-x`, base: "main" });
    return number;
  };
  l.foreignPull = (number = 555) => l.w.host.pulls.push({ repository: SHOP, number, title: "t", body: "b", head: "feature", base: "main" });
  return l;
}

const INSIDE = { "app/services/pricing.py": `${API_FILES["app/services/pricing.py"]}
def discount(order):
    return 2
` }; // a file inside a known part: one more function, the rest as it was
const NEW_PART = Object.fromEntries(["a", "b", "c"].map((one) => [`reports/${one}.py`, `def make_${one}():\n    return 1\n`])); // a folder that no part holds yet

test("migration 11 applies to a copy at 10, keeps the rows, and gives the new columns their defaults", () => {
  const old = openNode();
  migrate(old, 1, MIGRATIONS.filter((one) => one.number <= 10));
  old.run("INSERT INTO system (id, name, repository, branch, pairing, pairing_digest, created, via, installation_id, repository_id) VALUES (1, 'S', 'ada/shop', 'main', 'p', 'd', 1, 'app', '11', '77')");
  old.run("INSERT INTO system_repository (id, system_id, repository, branch, added) VALUES (1, 1, 'ada/shop', 'main', 1)");
  old.run("INSERT INTO repo_graph (system_id, system_repository_id, sha, step, graph) VALUES (1, 1, 'abc', 'done', '{}')");
  assert.deepEqual(migrate(old, 2, MIGRATIONS.filter((one) => one.number <= 11)), [11]);
  const row = old.one("SELECT * FROM repo_graph");
  assert.deepEqual([row.sha, row.step, row.checked, row.outside, row.saved], ["abc", "done", null, "", ""]);
  assert.deepEqual(old.all("SELECT * FROM repo_facts"), []);
});

test("4.0a: a pull request that Seam opened and a person merged updates the graph by itself: only the changed file is read again, the model stays confirmed", async () => {
  const l = await confirmed();
  const before = doneOf(l.w.p.storage, l.repo(SHOP).id);
  const total = JSON.parse(before.counts).parsed;
  const number = l.seamPull();
  l.after(11);
  assert.equal(await l.steps(), 2, "the pull request is not merged yet: the watch asks the host once and starts nothing; the repository holds no graph file, so there is none to carry");
  assert.equal(l.graphRows(SHOP).length, 1, "nothing is read while the pull request is open");
  const sha = l.w.host.merge(SHOP, number, INSIDE);
  l.after(11);
  await l.steps();
  const [row] = l.graphRows(SHOP);
  assert.equal(row.step, "done");
  assert.equal(row.sha, sha, "the graph is of the commit that the merge made");
  assert.notEqual(row.id, before.id, "an update is a new row; the older one is gone");
  assert.equal(l.graphRows(SHOP).length, 1);
  assert.equal(JSON.parse(row.counts).parsed, total, "the other files kept their facts");
  assert.match(row.graph, /discount/, "the new function is in the graph");
  assert.match(l.w.p.storage.one("SELECT facts FROM repo_facts WHERE repo_graph_id = ?", row.id).facts, /discount/, "and in the facts that the next update starts from");
  assert.equal(l.w.p.storage.one("SELECT count(*) AS n FROM repo_facts").n, 2, "the facts of both repositories are kept, one row each");
  assert.equal(l.row().state, "confirmed", "a change inside a known part keeps the model confirmed");
  assert.deepEqual(JSON.parse(l.row().model).changes, []);
  const said = l.w.p.storage.all("SELECT what FROM event").map((one) => one.what);
  assert.ok(said.some((words) => /Seam updated its graph of ada\/shop after a pull request of Seam was merged: 1 file changed/.test(words)), said.join("|"));
  // it reads one file: the archive is fetched, and the parse took the one changed file
  assert.equal(outsideOf(l.w.p.storage, l.system), null);
  assert.equal(await l.steps(), 0);
});

test("4.0a break: a pull request that Seam did not open never updates the graph by itself; the owner is told and may press Sync", async () => {
  const l = await confirmed();
  const old = l.graphRows(SHOP)[0];
  l.foreignPull();
  const sha = l.w.host.merge(SHOP, 555, INSIDE);
  l.after(25 * 60);
  await l.steps();
  const rows = l.graphRows(SHOP);
  assert.equal(rows.length, 1, "no update row was made");
  assert.equal(rows[0].id, old.id);
  assert.equal(rows[0].sha, old.sha, "the graph is of the old commit still");
  assert.notEqual(rows[0].sha, sha);
  assert.deepEqual(JSON.parse(rows[0].outside), { files: 1, commits: 1, big: false });
  assert.equal(outsideWords(outsideOf(l.w.p.storage, l.system)), "Your code changed outside Seam: 1 file in 1 commit.");
  assert.match(await l.page(), /Your code changed outside Seam: 1 file in 1 commit\./);
  assert.match(await l.page(), /<form method="post" action="\/systems\/\d+\/model\/sync">/);
  assert.ok(!(await l.page(l.w.reviewer)).includes('/model/sync"'), "a reviewer reads the line and has no button");
  assert.match(await l.page(l.w.reviewer), /Its owner brings them in\./);
  assert.match(await l.page(l.w.ada, "/model"), /Your code changed outside Seam/);
  assert.match(await l.page(l.w.ada, "/model"), /<button class="sx-btn" type="submit">Sync<\/button>/, "Your system has Sync when the code changed outside Seam");
  // a Seam pull request and another commit by a person: not all commits are Seam's, so it waits as well
  const l2 = await confirmed();
  const mine = l2.seamPull();
  l2.w.host.push(SHOP, { "app/services/other.py": "def other():\n    return 1\n" }); // a person's own commit
  l2.w.host.merge(SHOP, mine, INSIDE);
  l2.after(25 * 60);
  await l2.steps();
  assert.equal(l2.graphRows(SHOP).length, 1);
  assert.equal(JSON.parse(l2.graphRows(SHOP)[0].outside).commits, 2);
});

test("4.0b: Sync is for the owner only, is refused while an update runs, and brings in the changes; the graph's own file is not a change", async () => {
  const l = await confirmed();
  l.w.host.push(SHOP, INSIDE);
  l.after(25 * 60);
  await l.steps();
  assert.ok(outsideOf(l.w.p.storage, l.system));
  const press = (who) => who.post(`/systems/${l.system.id}/model/sync`, {});
  const refused = await press(l.w.reviewer);
  assert.ok([302, 403].includes(refused.status) && l.graphRows(SHOP).length === 1, "a reviewer's press does nothing");
  assert.ok([302, 403].includes((await press(l.w.nobody)).status));
  assert.equal(l.graphRows(SHOP).length, 1);
  assert.equal((await press(l.w.ada)).status, 302);
  assert.equal(l.graphRows(SHOP).length, 2, "the owner's press starts an update");
  assert.equal(latestOf(l.w.p.storage, l.repo(SHOP).id).step, "fetch");
  assert.equal(outsideOf(l.w.p.storage, l.system), null, "the line goes at once");
  // break: a second press while the update runs starts nothing and says why
  const again = await press(l.w.ada);
  assert.equal(l.graphRows(SHOP).length, 2);
  assert.equal(again.status, 302);
  assert.ok((await l.w.ada.get(`/systems/${l.system.id}/model`)).text.includes(SYNC_BUSY));
  await l.steps();
  assert.equal(l.graphRows(SHOP).length, 1);
  assert.equal(l.graphRows(SHOP)[0].step, "done");
  assert.equal(l.graphRows(SHOP)[0].sha, l.w.host.repo(SHOP).head);
  // nothing outside Seam now: Sync has nothing to bring in
  await press(l.w.ada);
  assert.equal(l.graphRows(SHOP).length, 1);
  assert.ok((await l.w.ada.get(`/systems/${l.system.id}/model`)).text.includes(SYNC_NOTHING));
  // the file of the graph (D11b) is not code: a push of it alone moves the graph's commit and says nothing
  const old = l.graphRows(SHOP)[0];
  const moved = l.w.host.push(SHOP, { ".seam/graph.json": "{}" });
  l.after(25 * 60);
  await l.steps();
  const [row] = l.graphRows(SHOP);
  assert.deepEqual([row.id, row.sha, row.outside], [old.id, moved, ""]);
});

test("4.0c: an update that changes the shape of the system shows its changes to check, and the model must be confirmed again; the owner's confirm clears them", async () => {
  const l = await confirmed();
  const partsBefore = JSON.parse(l.row().parts).length;
  l.w.host.push(SHOP, NEW_PART);
  l.after(25 * 60);
  await l.steps();
  await l.w.ada.post(`/systems/${l.system.id}/model/sync`, {});
  await l.steps();
  assert.equal(l.row().state, "ready", "the model is not confirmed any more");
  const changes = JSON.parse(l.row().model).changes;
  assert.ok(changes.length >= 1 && changes.every((one) => /^A part was added to ada\/shop: /.test(one)), JSON.stringify(changes));
  assert.equal(JSON.parse(l.row().parts).length, partsBefore, "Nova's words for the parts that are there are kept");
  const page = await l.page(l.w.ada, "/model");
  assert.match(page, new RegExp(`Your picture changed: ${changes.length} change${changes.length === 1 ? "" : "s"} to check`));
  assert.ok(page.includes("A part was added to ada/shop:"));
  assert.ok(l.w.p.storage.all("SELECT what FROM event").some((one) => /Your picture changed: \d+ changes? to check\./.test(one.what)));
  await l.w.ada.post(`/systems/${l.system.id}/model/confirm`, {});
  assert.equal(l.row().state, "confirmed");
  assert.deepEqual(JSON.parse(l.row().model).changes, []);
  // a change inside the known parts is no change of shape (4.0a above keeps the model confirmed); and the same shape again says nothing
  l.w.host.push(SHOP, { "reports/a.py": "def make_a():\n    return 2\n" });
  l.after(25 * 60);
  await l.steps();
  await l.w.ada.post(`/systems/${l.system.id}/model/sync`, {});
  await l.steps();
  assert.equal(l.row().state, "confirmed");
});

test("4.0c: more than half of the files changed, or a host that cannot list them, reads the repository again in full; break: a few files read only those", async () => {
  const few = await confirmed();
  few.w.host.push(SHOP, INSIDE);
  few.after(25 * 60);
  await few.steps();
  await few.w.ada.post(`/systems/${few.system.id}/model/sync`, {});
  assert.ok(JSON.parse(latestOf(few.w.p.storage, few.repo(SHOP).id).cursor).update, "an update");
  await few.steps();
  assert.ok(!few.w.p.storage.all("SELECT what FROM event").some((one) => /again in full/.test(one.what)), "break: one file of 24 is no rebuild");
  // more than half: every file of the web repository is touched
  const big = await confirmed();
  const web = "ada/web";
  const files = Object.keys(big.w.host.repo(web).files).filter((name) => /\.(js|ts|tsx)$/.test(name) && !name.startsWith("node_modules"));
  big.w.host.push(web, Object.fromEntries(files.map((name) => [name, `${big.w.host.repo(web).files[name]}\n// touched\n`])));
  big.after(25 * 60);
  await big.steps();
  assert.ok(outsideOf(big.w.p.storage, big.system));
  await big.w.ada.post(`/systems/${big.system.id}/model/sync`, {});
  await big.steps();
  assert.ok(big.w.p.storage.all("SELECT what FROM event").some((one) => /Seam read ada\/web again in full, because more than half of its files changed/.test(one.what)));
  assert.equal(big.graphRows(web).length, 1);
  // a host that says less than all of it
  const partial = await confirmed();
  partial.w.host.push(SHOP, Object.fromEntries(Array.from({ length: 120 }, (_, at) => [`gen/f${at}.py`, `def f${at}():
    return 1
`]))); // the host lists at most 100 files in one answer
  partial.after(25 * 60);
  await partial.steps();
  assert.equal(JSON.parse(partial.graphRows(SHOP)[0].outside).big, true, "the watch does not trust a list that may be short");
});

test("a repository that joins a system that has a model is read and linked as an update, and shows what changed; one that leaves drops its graph and its facts", async () => {
  const l = await confirmed();
  const storage = l.w.p.storage;
  l.w.host.repositories[11].push(repository("ada/extra"));
  l.w.host.repo("ada/extra").files = { "app.py": "def go():\n    return 1\n", "README.md": "Extra.\n" };
  l.w.host.repo("ada/extra").sbom = null;
  storage.run("INSERT INTO system_repository (system_id, repository, branch, added) VALUES (?, 'ada/extra', 'main', 1)", l.system.id);
  const { flagRelink } = await import("../src/update.js");
  flagRelink(storage, l.system.id); // what repos.js does when a repository joins
  await l.steps();
  assert.equal(l.graphRows("ada/extra")[0].step, "done");
  assert.equal(l.row().state, "ready", "the owner checks the new shape");
  assert.ok(JSON.parse(l.row().model).changes.includes("The repository ada/extra joined this system."), JSON.stringify(JSON.parse(l.row().model).changes));
  assert.ok(JSON.parse(l.row().model).repos.includes("ada/extra"));
  await l.w.ada.post(`/systems/${l.system.id}/model/confirm`, {});
  // it leaves: its graph and its facts are dropped, and the system is linked again without it
  const gone = l.repo("ada/extra").id;
  const graphId = l.graphRows("ada/extra")[0].id;
  assert.equal((await l.w.ada.post(`/systems/${l.system.id}/settings/repositories/${gone}/remove`, {})).status, 302);
  assert.equal(storage.one("SELECT count(*) AS n FROM repo_graph WHERE system_repository_id = ?", gone).n, 0);
  assert.equal(storage.one("SELECT count(*) AS n FROM repo_facts WHERE repo_graph_id = ?", graphId).n, 0, "the facts of a removed graph go first: they name its row");
  await l.steps();
  assert.equal(l.row().state, "ready");
  assert.ok(JSON.parse(l.row().model).changes.includes("The repository ada/extra left this system."));
  assert.ok(!JSON.parse(l.row().model).repos.includes("ada/extra"));
});

test("a failed update keeps the last good graph and the model, says why in words, and is tried again as an update", async () => {
  const l = await confirmed();
  const old = l.graphRows(SHOP)[0];
  l.w.host.push(SHOP, INSIDE);
  l.after(25 * 60);
  await l.steps();
  await l.w.ada.post(`/systems/${l.system.id}/model/sync`, {});
  l.w.host.repo(SHOP).archive = Buffer.from("this is not an archive"); // the host gives a file that cannot be read
  await l.steps();
  const rows = l.graphRows(SHOP);
  assert.deepEqual(rows.map((one) => one.step), ["done", "failed"]);
  assert.equal(rows[0].id, old.id);
  assert.ok(JSON.parse(rows[1].cursor).error || JSON.parse(rows[1].cursor).again);
  assert.equal(l.row().state, "confirmed", "the model stays as it was");
  const page = await l.page(l.w.ada, "/model");
  assert.ok(page.includes("ada/shop") && page.includes('id="picture"'), "the page still has the last good graph");
  assert.ok(l.w.p.storage.all("SELECT what FROM event").some((one) => /could not be read/.test(one.what)));
  // the next day, with a good archive: the same update, not a new learn
  delete l.w.host.repo(SHOP).archive;
  l.after(25 * 60);
  await l.steps();
  const done = l.graphRows(SHOP);
  assert.equal(done.length, 1);
  assert.equal(done[0].step, "done");
  assert.match(l.w.p.storage.all("SELECT what FROM event").map((one) => one.what).join("|"), /Seam updated its graph of ada\/shop after the owner pressed Sync/);
});

test("the carry moves the head that Approve and merge checks, only when the branch was still at it; break: a commit of someone else first keeps the old head", async () => {
  const l = await twoRepositories();
  const run = async () => {
    for (let at = 0; at < 200 && (await learnStep(l.ctx())); at++);
  };
  await run();
  await l.w.ada.post(`/systems/${l.system.id}/model/confirm`, {});
  await run();
  const first = l.w.host.pulls.find((one) => one.repository === SHOP && one.title.startsWith("Seam:"));
  l.w.host.merge(SHOP, first.number, { ".seam/graph.json": l.w.host.writes.findLast((one) => one.repository === SHOP).text });
  const one = l.w.host.repo(SHOP);
  const opened = (number, branch, recorded, sha) => {
    l.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, pr_number, pr_url, branch, finished) VALUES (?, 'pin', ?, 1, 1, 'done', ?, ?, 'x', ?, 2)", l.system.id, `PyPI:x${number}:1:2`, JSON.stringify({ head: recorded, base: "main" }), number, branch);
    l.w.host.pulls.push({ repository: SHOP, number, title: "t", body: "b", head: branch, base: "main" });
    one.branches[branch] = { sha, files: { ...one.files, "app/services/pricing.py": INSIDE["app/services/pricing.py"] } };
  };
  opened(401, "seam/fix/401-x", `${one.head}-c`, `${one.head}-c`); // the branch is where Seam left it
  opened(402, "seam/fix/402-x", `${one.head}-d`, `${one.head}-d-someone`); // someone pushed first
  l.w.p.state.now += 30 * 60 * 1000;
  await run();
  const headOf = (number) => JSON.parse(l.w.p.storage.one("SELECT detail FROM job WHERE pr_number = ?", number).detail).head;
  assert.ok(l.w.host.writes.some((write) => write.branch === "seam/fix/401-x"), "the carry ran");
  assert.equal(headOf(401), one.branches["seam/fix/401-x"].sha, "Seam's own commit is the new head");
  assert.equal(headOf(402), `${one.head}-d`, "break: the head stays, so the merge still refuses");
});

test("F5: the host's answers of the watch, of the graph's pull requests and of the carry are asked with the request's turn let go; only the token is asked inside it", async () => {
  const l = await twoRepositories();
  let inside = 0;
  const held = [];
  const away = async (work) => {
    inside++;
    try {
      return await work();
    } finally {
      inside--;
    }
  };
  const fetch = (address, init) => {
    if (inside === 0 && !String(address).endsWith("/access_tokens")) held.push(`${init?.method ?? "GET"} ${address}`);
    return l.w.p.context.fetch(address, init);
  };
  const run = async () => {
    for (let at = 0; at < 200 && (await learnStep(l.ctx({ away, fetch }))); at++);
  };
  await run(); // the learn, the link, the ask
  await l.w.ada.post(`/systems/${l.system.id}/model/confirm`, {});
  await run(); // the first graph pull requests: they wait for the confirm
  l.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, pr_number, pr_url, branch, finished) VALUES (?, 'pin', 'PyPI:x:1:301', 1, 1, 'done', '{}', 301, 'x', 'seam/fix/301-x', 2)", l.system.id);
  l.w.host.pulls.push({ repository: SHOP, number: 301, title: "t", body: "b", head: "seam/fix/301-x", base: "main" });
  const first = l.w.host.pulls.find((one) => one.repository === SHOP && one.title.startsWith("Seam:"));
  l.w.host.merge(SHOP, first.number, { ".seam/graph.json": l.w.host.writes.findLast((one) => one.repository === SHOP).text }); // the repository holds the graph: the carry has work
  const one = l.w.host.repo(SHOP);
  one.branches["seam/fix/301-x"] = { sha: `${one.head}-b`, files: { ...one.files, "app/services/pricing.py": INSIDE["app/services/pricing.py"] } };
  l.w.p.state.now += 30 * 60 * 1000;
  await run(); // the watch (a pull request that is not merged yet) and the carry
  assert.ok(l.w.host.writes.some((write) => write.branch === "seam/fix/301-x"), "the carry ran");
  assert.deepEqual(held, [], "break: a host call made while the turn is held");
});
