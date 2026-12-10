// Learn the application, slice 4, task 4.5 (SEAM-LEARN-1, design D11b): the graph also lives in each repository, as .seam/graph.json. It reaches a
// repository only in a pull request, from a branch of Seam's own prefix, and never as a push to a branch that the owner merges into: after the owner
// confirms the model (D-1; one pull request for each repository), with the Fix this and Ask for a change pull requests (the graph updated for their files), and when
// the owner presses "Save graph to repository". Against the made-up host; no network. Each guard has its break test, written as "break:".
//
//     node --test edge/tests/graphpr.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { mayPush } from "../src/appauth.js";
import { REPOSITORY_APP } from "../src/facts.js";
import { GRAPH_FILE, graphStep, savedOf } from "../src/learn.js";
import { latestOf } from "../src/update.js";
import { twoRepositories } from "./learnworld.mjs";
import { API_FILES } from "./madeuprepo.mjs";

const MIN = 60 * 1000;
const SHOP = "ada/shop";
const WEB = "ada/web";
const PRICING = `${API_FILES["app/services/pricing.py"]}\ndef discount(order):\n    return 2\n`;

// Two repositories, read, linked and confirmed by the owner; the first pull requests are opened by the steps of the tick after the confirm.
async function world({ steps = true } = {}) {
  const l = await twoRepositories();
  l.confirm = () => l.w.p.storage.run("UPDATE system_model SET state = 'confirmed', confirmed = ?, confirmed_by = 1 WHERE system_id = ? AND state = 'ready'", l.w.p.state.now, l.system.id); // what the owner's press does (views-model.js)
  if (steps) {
    await l.steps();
    l.confirm();
    await l.steps();
  }
  l.after = (minutes) => (l.w.p.state.now += minutes * MIN);
  l.repo = (name) => l.w.p.storage.one("SELECT * FROM system_repository WHERE system_id = ? AND repository = ?", l.system.id, name);
  l.graph = (name) => latestOf(l.w.p.storage, l.repo(name).id);
  l.writes = () => l.w.host.writes.filter((one) => one.path === GRAPH_FILE);
  l.pulls = () => l.w.host.pulls.filter((one) => one.title === "Seam: Seam's graph of this repository");
  l.merge = (name, number) => l.w.host.merge(name, number, { [GRAPH_FILE]: l.w.host.writes.findLast((one) => one.repository === name && one.path === GRAPH_FILE).text });
  return l;
}

test("4.5: after the owner confirms the model, each repository gets one pull request that adds its graph, from a branch of Seam's own, with a token that writes contents and pull requests of that one repository", async () => {
  const l = await world();
  assert.deepEqual(l.pulls().map((one) => one.repository).sort(), [SHOP, WEB]);
  assert.equal(l.writes().length, 2);
  for (const write of l.writes()) {
    assert.ok(write.branch.startsWith(REPOSITORY_APP.branchPrefix) && write.branch.startsWith("seam/graph/"), write.branch);
    assert.equal(write.text, l.graph(write.repository).graph, "the file is the stored graph, whole");
    assert.equal(JSON.parse(write.text).graph.condensed, true);
    assert.ok(write.text.length <= 512 * 1024);
    assert.ok(!/CANARY/.test(write.text), "no code and no value of a setting");
  }
  // nothing pushed to a branch that the owner merges into: every write is on a branch of Seam's prefix, and the host's main is as it was
  assert.deepEqual(l.w.host.writes.filter((one) => !one.branch.startsWith("seam/")), []);
  for (const name of [SHOP, WEB]) assert.ok(!Object.hasOwn(l.w.host.repo(name).files, GRAPH_FILE), "main does not hold the file until a person merges");
  // the token: one repository, the permissions of a fix (no more than contents and pull requests)
  const minted = l.w.host.minted.filter((one) => JSON.stringify(one.permissions) === JSON.stringify(REPOSITORY_APP.fix) && one.repositories.length === 1);
  assert.ok(minted.some((one) => one.repositories[0] === SHOP) && minted.some((one) => one.repositories[0] === WEB));
  assert.deepEqual(REPOSITORY_APP.fix, { metadata: "read", contents: "write", pull_requests: "write" });
  const saved = savedOf(l.graph(SHOP));
  assert.ok(saved.pr > 0 && saved.branch.startsWith("seam/graph/") && saved.sha === l.graph(SHOP).sha);
  assert.ok(l.w.p.storage.all("SELECT what FROM event").some((one) => /Opened pull request #\d+ on .* that adds Seam's graph of ada\/shop\./.test(one.what)));
  // once: nothing more is opened, a day later or ten days later, even when the pull request was closed without a merge
  l.after(10 * 24 * 60);
  await l.steps();
  assert.equal(l.pulls().length, 2);
  assert.equal(l.writes().length, 2);
});

test("D-1: the first pull request opens only after the owner confirms the model, not right after the learn", async () => {
  const l = await world({ steps: false });
  await l.steps();
  assert.equal(l.w.p.storage.one("SELECT state FROM system_model").state, "ready");
  assert.equal(l.pulls().length, 0, "the learn is done and the model is not confirmed: no pull request");
  assert.equal(l.writes().length, 0);
  l.after(10 * 24 * 60);
  await l.steps();
  assert.equal(l.pulls().length, 0, "waiting does not open it");
  l.confirm();
  await l.steps();
  assert.deepEqual(l.pulls().map((one) => one.repository).sort(), [SHOP, WEB], "the owner confirmed: one pull request for each repository");
});

test("4.5 break: a push to the default branch is refused: with the name of the branch replaced by the default branch, nothing is written and the words say so; with Seam's own it is written", async () => {
  assert.equal(mayPush("main", "main"), false);
  assert.equal(mayPush("feature/x", "main"), false);
  assert.equal(mayPush("seam/graph/1-abc", "main"), true);
  const l = await twoRepositories();
  const { learnStep } = await import("../src/learn.js");
  // the steps of the tick up to the model, without the graph's step: the graph's step is run by hand below
  for (let at = 0; at < 80; at++) {
    const work = l.w.p.storage.one("SELECT count(*) AS n FROM repo_graph WHERE step != 'done'").n;
    const model = l.w.p.storage.one("SELECT state FROM system_model");
    if (model !== null && work === 0) break;
    await learnStep(l.ctx());
  }
  l.w.host.pulls.length = 0;
  l.w.host.writes.length = 0;
  l.w.p.storage.run("UPDATE system_model SET state = 'confirmed'"); // the first pull request waits for the owner (D-1)
  l.w.p.storage.run("UPDATE repo_graph SET saved = ''");
  const refs = () => l.w.host.calls.filter((one) => one.address.includes("/git/refs") && one.method === "POST").length;
  const before = refs();
  assert.ok(await graphStep(l.ctx(), { branchOf: () => "main" }));
  assert.equal(l.w.host.writes.length, 0, "no write");
  assert.equal(l.w.host.pulls.length, 0, "no pull request");
  assert.equal(refs(), before, "no branch made");
  const graphOf = (name) => latestOf(l.w.p.storage, l.w.p.storage.one("SELECT id FROM system_repository WHERE system_id = ? AND repository = ?", l.system.id, name).id);
  assert.match(savedOf(graphOf(SHOP))?.said ?? savedOf(graphOf(WEB)).said, /Seam's rule for its own branches refused to write the graph/);
  // with the real name it is written
  l.w.p.storage.run("UPDATE repo_graph SET saved = ''");
  assert.ok(await graphStep(l.ctx()));
  assert.equal(l.w.host.writes.length, 1);
  assert.ok(l.w.host.writes[0].branch.startsWith("seam/graph/"));
});

test("4.5: Save graph to repository, after Sync, is the owner's press, and opens a pull request that updates the file the repository holds; a reviewer has no button", async () => {
  const l = await world();
  l.merge(SHOP, l.pulls().find((one) => one.repository === SHOP).number); // a person merges the first pull request: the repository holds the graph now
  l.merge(WEB, l.pulls().find((one) => one.repository === WEB).number);
  // code changes outside Seam, the daily look finds it, the owner presses Sync
  l.w.host.push(SHOP, { "app/services/pricing.py": PRICING });
  l.after(25 * 60);
  await l.steps();
  await l.w.ada.post(`/systems/${l.system.id}/model/sync`, {});
  await l.steps();
  const row = l.graph(SHOP);
  assert.notEqual(savedOf(row).sha, row.sha, "Seam's copy is newer than the repository's");
  const page = (await l.w.ada.get(`/systems/${l.system.id}/model`)).text;
  assert.match(page, /Save the picture to your repository/);
  assert.match(page, /<form method="post" action="\/systems\/\d+\/model\/save">/);
  assert.ok(!(await l.w.reviewer.get(`/systems/${l.system.id}/model`)).text.includes("/model/save"), "a reviewer has no button");
  assert.ok([302, 403].includes((await l.w.reviewer.post(`/systems/${l.system.id}/model/save`, {})).status));
  assert.equal(JSON.parse(l.graph(SHOP).saved).want, undefined, "a reviewer's press changes nothing");
  assert.equal(l.pulls().length, 2);
  const pulls = l.pulls().length;
  assert.equal((await l.w.ada.post(`/systems/${l.system.id}/model/save`, {})).status, 302);
  await l.steps();
  assert.equal(l.pulls().length, pulls + 1, "one pull request, for the repository whose copy is older");
  const write = l.writes().at(-1);
  assert.equal(write.repository, SHOP);
  assert.equal(write.text, l.graph(SHOP).graph);
  assert.match(write.text, /discount/);
  assert.ok(write.branch.startsWith("seam/graph/"));
  assert.equal(savedOf(l.graph(SHOP)).sha, l.graph(SHOP).sha);
  assert.equal(l.w.host.writes.filter((one) => !one.branch.startsWith("seam/")).length, 0);
  assert.ok(!(await l.w.ada.get(`/systems/${l.system.id}/model`)).text.includes("/model/save"), "the button goes when the copy is saved");
});

test("4.5: a pull request of Seam for Fix this or Ask for a change carries the updated graph when the repository holds the file; break: a repository with none gets nothing", async () => {
  const l = await world();
  const store = l.w.p.storage;
  const job = (number, branch) => {
    store.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, pr_number, pr_url, branch, finished) VALUES (?, 'pin', ?, ?, 1, 'done', '{}', ?, 'x', ?, 2)", l.system.id, `PyPI:x:1:${number}`, store.one("SELECT id FROM person WHERE login = 'ada'").id, number, branch);
    l.w.host.pulls.push({ repository: SHOP, number, title: "t", body: "b", head: branch, base: "main" });
  };
  const branchOf = (name, changes) => {
    const one = l.w.host.repo(SHOP);
    one.branches[name] = { sha: `${one.head}-${name.replaceAll("/", "-")}`, files: { ...one.files, ...changes } };
  };
  // the repository holds no graph file yet: nothing is carried, and it is not asked again
  job(201, "seam/fix/201-x");
  branchOf("seam/fix/201-x", { "app/services/pricing.py": PRICING });
  await l.steps();
  assert.equal(JSON.parse(store.one("SELECT detail FROM job WHERE pr_number = 201").detail).graph.skip, "none");
  assert.equal(l.writes().filter((one) => one.branch === "seam/fix/201-x").length, 0);
  // a person merges the graph's pull request: now the repository holds it
  l.merge(SHOP, l.pulls().find((one) => one.repository === SHOP).number);
  job(202, "seam/change/202");
  branchOf("seam/change/202", { "app/services/pricing.py": PRICING });
  const writes = l.writes().length;
  l.after(11);
  await l.steps();
  const carried = l.writes().filter((one) => one.branch === "seam/change/202");
  assert.equal(carried.length, 1, "one more commit on the pull request's own branch");
  assert.match(carried[0].text, /discount/, "the graph is updated for the files of the pull request");
  assert.ok(!/discount/.test(l.graph(SHOP).graph), "Seam's stored graph is not changed before a person merges");
  assert.equal(l.writes().length, writes + 1);
  assert.deepEqual(JSON.parse(store.one("SELECT detail FROM job WHERE pr_number = 202").detail).graph, { done: true });
  assert.ok(l.w.host.writes.every((one) => one.branch.startsWith("seam/") || one.path !== GRAPH_FILE || one.repository !== SHOP || /seam\//.test(one.branch)));
  assert.ok(l.w.p.storage.all("SELECT what FROM event").some((one) => /Seam added its updated graph of ada\/shop to pull request #202/.test(one.what)));
  // once for each pull request
  l.after(25 * 60);
  await l.steps();
  assert.equal(l.writes().filter((one) => one.branch === "seam/change/202").length, 1);
  // break: a pull request whose branch is the default branch is never a candidate; and the rule of Seam's own branches, when it says no, writes nothing
  job(203, "main");
  l.after(11);
  await l.steps();
  assert.equal(JSON.parse(store.one("SELECT detail FROM job WHERE pr_number = 203").detail).graph, undefined, "a branch without Seam's prefix is not looked at");
  store.run("UPDATE job SET branch = 'seam/fix/203-x' WHERE pr_number = 203");
  branchOf("seam/fix/203-x", { "app/services/pricing.py": PRICING });
  const before = l.w.host.writes.length;
  assert.ok(await graphStep(l.ctx(), { rule: () => false }));
  assert.equal(JSON.parse(store.one("SELECT detail FROM job WHERE pr_number = 203").detail).graph.skip, "refused");
  assert.equal(l.w.host.writes.length, before, "nothing written");
  assert.equal(l.w.host.writes.filter((one) => one.branch === "main").length, 0);
  // the repository's copy is Seam's again once the pull request that carried the graph is merged: no prompt to save it
  const carriedText = l.writes().findLast((one) => one.branch === "seam/change/202").text;
  l.w.host.merge(SHOP, 202, { "app/services/pricing.py": PRICING, [GRAPH_FILE]: carriedText });
  l.after(11);
  await l.steps();
  assert.ok(l.w.p.storage.all("SELECT what FROM event").some((one) => /Seam updated its graph of ada\/shop after a pull request of Seam was merged/.test(one.what)));
  assert.equal(savedOf(l.graph(SHOP)).sha, l.graph(SHOP).sha);
  assert.ok(!(await l.w.ada.get(`/systems/${l.system.id}/model`)).text.includes("/model/save"), "break: the old sha in the saved column shows a false prompt");
});

test("4.5: merging the graph's own pull request moves the repository's copy with the commit: the page does not ask to save it again", async () => {
  const l = await world();
  l.merge(SHOP, l.pulls().find((one) => one.repository === SHOP).number);
  l.after(25 * 60);
  await l.steps();
  assert.equal(l.graph(SHOP).sha, l.w.host.repo(SHOP).head);
  assert.equal(savedOf(l.graph(SHOP)).sha, l.graph(SHOP).sha);
  assert.ok(!(await l.w.ada.get(`/systems/${l.system.id}/model`)).text.includes("/model/save"));
});
