// "Approve and merge" (SEAM-FIXES-2): an owner or an admin merges a pull request that Seam opened, and only then; every guard
// has a break test. Against the made-up host (its pull requests and merges). No network, no model.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { MERGE_WORDS, REPOSITORY_APP } from "../src/facts.js";
import { claimMerge, approveAndMerge, MERGE_GUARDS } from "../src/merge.js";
import { readSettings } from "../src/settings.js";
import { blobSha } from "./madeuphost.mjs";
import { toastOf } from "./madeupagents.mjs";
import { world } from "./fixworld.mjs";

const PIN_TITLE = "Update 2 parts to close 2 problems (requirements.txt)";
const contextOf = (w, who = "ada") => ({ storage: w.p.storage, memory: w.p.context.memory, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, now: w.p.state.now, who });

// A pull request that Seam opened for a group of two pins, ready to merge.
async function opened() {
  const x = await world();
  await x.approve(PIN_TITLE);
  const [job] = x.jobs();
  const press = (who = x.w.ada, form = {}) => who.post(`/systems/${x.system.id}/jobs/${job.id}/merge`, { back: "home", ...form });
  const detail = () => JSON.parse(x.w.p.storage.one("SELECT detail FROM job WHERE id = ?", job.id).detail);
  const pull = x.w.host.pulls[0];
  return { ...x, job, press, detail, pull, repo: x.w.host.repo("ada/shop"), host: x.w.host, said: async () => await x.page() };
}

test("a pull request that Seam opened records the commit it wrote and the branch it targets, for the merge", async () => {
  const x = await opened();
  const d = x.detail();
  assert.equal(d.head, x.repo.branches[x.pull.head].sha); // the commit the host holds on Seam's branch
  assert.equal(d.base, "main");
  assert.ok(x.job.branch.startsWith("seam/") && x.job.pr_number === x.pull.number);
  const said = await x.said(); // the home leads to the screen where it is decided
  assert.ok(said.includes(`href="/systems/${x.system.id}/jobs/${x.job.id}/approve">Approve and merge</a>`));
  const screen = (await x.w.ada.get(`/systems/${x.system.id}/jobs/${x.job.id}/approve`)).text;
  assert.match(screen, /Approve and merge[\s\S]*Seam merges only/);
  assert.ok(screen.includes(MERGE_WORDS));
  assert.equal((await x.w.reviewer.get(`/systems/${x.system.id}/jobs/${x.job.id}/approve`)).status, 403); // a reviewer does not decide
  assert.equal((await x.w.stranger.get(`/systems/${x.system.id}/jobs/${x.job.id}/approve`)).status, 404);
});

test("the owner presses Approve and merge: the pull request is read (and no check, and no status), the merge carries that commit, and the history says who and when", async () => {
  const x = await opened();
  const before = x.host.calls.length;
  const answer = await x.press();
  assert.equal(answer.headers.get("location"), `/systems/${x.system.id}/`);
  assert.deepEqual(x.host.calls.slice(before).map((one) => `${one.method} ${new URL(one.address).pathname.replace("/repos/ada/shop", "")}`).filter((one) => !one.includes("access_tokens")), [
    `GET /pulls/${x.pull.number}`,
    `PUT /pulls/${x.pull.number}/merge`,
  ]);
  assert.equal(x.host.merges.length, 1);
  const [merge] = x.host.merges;
  assert.deepEqual([merge.sha, merge.method, merge.number], [x.detail().head, "squash", x.pull.number]);
  assert.deepEqual([merge.token.permissions, merge.token.repositories], [REPOSITORY_APP.merge, ["ada/shop"]]); // the least, for that one repository
  assert.ok(x.pull.merged && x.pull.state === "closed");
  assert.equal(x.detail().merged.by, "ada");
  const history = (await x.w.ada.get(`/systems/${x.system.id}/history`)).text;
  assert.match(history, /ada/);
  assert.ok(history.includes(`Approved and merged pull request #${x.pull.number} on`));
  const page = await x.said();
  assert.ok(page.includes(`Merged pull request #${x.pull.number} on`)); // the answer at the top
  assert.match(toastOf(page), /role="status"[^>]*>.*Merged pull request #/s); // a merge is a calm toast
  assert.ok(page.includes("Merged by ada on")); // on the card
  assert.ok(!page.includes(">Approve and merge</a>"));
  // pressed again: Seam says so and merges nothing more
  await x.press();
  assert.equal(x.host.merges.length, 1);
  assert.ok((await x.said()).includes("This pull request is merged already."));
});

test("an admin may press Approve and merge; a reviewer, a stranger and a person who is not signed in may not, and the host receives no merge", async () => {
  const x = await opened();
  assert.equal((await x.press(x.w.reviewer)).status, 403);
  assert.equal((await x.press(x.w.stranger)).status, 404);
  assert.equal((await x.press(x.w.nobody)).status, 403);
  assert.equal(x.host.merges.length, 0);
  assert.equal(x.host.calls.filter((one) => one.address.includes("/pulls/")).length, 0); // not even a read
  // the reviewer sees no button; the owner makes the reviewer an admin; now the button is theirs
  assert.ok(!(await x.w.reviewer.get(`/systems/${x.system.id}/`)).text.includes(">Approve and merge</a>"));
  await x.w.ada.post(`/systems/${x.system.id}/settings/role`, { person: String(x.w.p.storage.one("SELECT id FROM person WHERE login = 'ben'").id), role: "admin" });
  assert.ok((await x.w.reviewer.get(`/systems/${x.system.id}/`)).text.includes(">Approve and merge</a>"));
  assert.equal((await x.press(x.w.reviewer)).status, 302);
  assert.equal(x.host.merges.length, 1);
  assert.equal(x.detail().merged.by, "ben");
  assert.ok((await x.w.ada.get(`/systems/${x.system.id}/history`)).text.includes("ben"));
});

test("break: unless the host shows the pull request clean and mergeable, Seam merges nothing and says why; without the guard it would merge", async () => {
  for (const [how, words] of [
    [(repo) => (repo.mergeState = "unstable"), "did not pass or has not ended yet"],
    [(repo) => (repo.mergeState = "blocked"), "A rule of the repository holds this pull request"],
    [(repo) => (repo.mergeState = "dirty"), "has a conflict with its base branch"],
    [(repo) => (repo.mergeState = "behind"), "is behind its base branch"],
    [(repo) => (repo.mergeState = "unknown"), "has not yet worked out if this pull request can be merged"],
    [(repo) => (repo.mergeState = "has_hooks"), "does not show this pull request as ready to merge"],
    [(repo) => (repo.draft = true), "is a draft"],
  ]) {
    const x = await opened();
    how(x.repo);
    await x.press();
    assert.equal(x.host.merges.length, 0, words);
    assert.ok((await x.said()).includes(words), words);
    assert.equal(x.detail().merging, 0); // the press is let go: a person can try again
    assert.equal(x.detail().merged, undefined);
    assert.ok(!x.host.calls.some((one) => /check-runs|\/status/.test(one.address))); // no check and no status is read
    const guards = MERGE_GUARDS.filter((guard) => guard.name !== "readyToMerge");
    assert.equal(guards.length, MERGE_GUARDS.length - 1);
    const claimed = claimMerge(x.w.p.storage, x.system.id, x.job.id, x.w.p.state.now);
    const done = await approveAndMerge(contextOf(x.w), { ...x.system, installationId: x.system.installation_id }, claimed.job, claimed.d, { guards });
    assert.equal(done.merged, true, "the guard is what stops it"); // the break test: with the guard taken out the merge goes through
  }
});

test("the rule reads the host's own word: mergeable true and mergeable_state clean, and nothing else", () => {
  const ready = MERGE_GUARDS.find((guard) => guard.name === "readyToMerge");
  const say = (pull) => ready({ pull });
  assert.equal(say({ mergeable: true, mergeable_state: "clean", draft: false }), "");
  for (const pull of [
    { mergeable: null, mergeable_state: "unknown" }, // the host is still working it out
    { mergeable: null, mergeable_state: "clean" }, // a null is never ready, whatever the state says
    {}, // an answer of another shape
    { mergeable: true, mergeable_state: "clean", draft: true },
    { mergeable: true, mergeable_state: "draft" },
    { mergeable: true, mergeable_state: "unstable" },
    { mergeable: true, mergeable_state: "has_hooks" },
    { mergeable: true, mergeable_state: "blocked" },
    { mergeable: true, mergeable_state: "behind" },
    { mergeable: false, mergeable_state: "dirty" },
    { mergeable: false, mergeable_state: "clean" },
    { mergeable: true, mergeable_state: "something new" },
    { mergeable: true },
  ]) assert.notEqual(say(pull), "", JSON.stringify(pull));
});

test("break: a commit added to Seam's branch after the pull request was opened: Seam merges nothing, and the host would refuse it too", async () => {
  const x = await opened();
  const recorded = x.detail().head;
  await x.host.fetch(REPOSITORY_APP.contents("ada/shop", "requirements.txt"), { method: "PUT", headers: { Authorization: `Bearer ${x.host.minted.at(-1).token}` }, body: JSON.stringify({ message: "extra", content: Buffer.from("evil==1\n").toString("base64"), sha: blobSha(x.repo.branches[x.pull.head].files["requirements.txt"]), branch: x.pull.head }) });
  assert.notEqual(x.repo.branches[x.pull.head].sha, recorded); // a real push, on the made-up host
  await x.press();
  assert.equal(x.host.merges.length, 0);
  const refused = await x.said();
  assert.ok(refused.includes("Someone added a commit to Seam's branch after Seam opened this pull request, so Seam merged nothing.".replace("'", "&#x27;")));
  assert.match(toastOf(refused), /role="alert"/); // a merge that did not happen is a red toast
  // with Seam's own guard taken out the host's check of the carried commit still refuses (409): two guards, not one
  const claimed = claimMerge(x.w.p.storage, x.system.id, x.job.id, x.w.p.state.now);
  const done = await approveAndMerge(contextOf(x.w), { ...x.system, installationId: x.system.installation_id }, claimed.job, claimed.d, { guards: MERGE_GUARDS.filter((guard) => guard.name !== "recordedHead") });
  assert.equal(done.merged, undefined);
  assert.match(done.said, /The branch changed while Seam was merging it/);
  assert.equal(x.host.merges.length, 0);
});

test("break: a pull request whose branch is not Seam's, or that targets another branch, or that is closed, is not merged", async () => {
  // the job's row says a branch that is not Seam's: not a pull request of Seam's own
  let x = await opened();
  x.w.p.storage.run("UPDATE job SET branch = 'main' WHERE id = ?", x.job.id);
  await x.press();
  assert.equal(x.host.merges.length, 0);
  assert.ok((await x.said()).includes("Seam has no pull request of its own to merge here."));
  // the host's pull request has another head branch than the job's: the guard of the branch
  x = await opened();
  x.repo.branches.feature = x.repo.branches[x.pull.head];
  x.pull.head = "feature";
  await x.press();
  assert.equal(x.host.merges.length, 0);
  assert.ok((await x.said()).includes("The branch of this pull request is not one of Seam&#x27;s own, so Seam merged nothing."));
  // another base branch than the one Seam chose
  x = await opened();
  x.pull.base = "release";
  await x.press();
  assert.equal(x.host.merges.length, 0);
  assert.ok((await x.said()).includes("no longer targets the branch that Seam chose"));
  // closed
  x = await opened();
  x.pull.state = "closed";
  await x.press();
  assert.equal(x.host.merges.length, 0);
  assert.ok((await x.said()).includes("is not open any more"));
  // merged on the host, outside Seam (seen live): Seam records it, merges nothing, and the button goes away
  x = await opened();
  x.pull.merged = true;
  x.pull.mergeSha = "sha-merged-outside";
  await x.press();
  assert.equal(x.host.merges.length, 0);
  assert.ok((await x.said()).includes("was merged on"));
  assert.deepEqual([JSON.parse(x.w.p.storage.one("SELECT detail FROM job WHERE id = ?", x.job.id).detail).merged.outside, JSON.parse(x.w.p.storage.one("SELECT detail FROM job WHERE id = ?", x.job.id).detail).merged.sha], [true, "sha-merged-outside"]);
  // each guard is a guard: with it taken out, the same case merges
  for (const [name, change] of [["isOpen", (y) => (y.pull.state = "closed")], ["chosenBase", (y) => (y.pull.base = "release")]]) {
    const y = await opened();
    change(y);
    if (name === "chosenBase") y.repo.mergeBlocked = false;
    const claimed = claimMerge(y.w.p.storage, y.system.id, y.job.id, y.w.p.state.now);
    await approveAndMerge(contextOf(y.w), { ...y.system, installationId: y.system.installation_id }, claimed.job, claimed.d, { guards: MERGE_GUARDS.filter((guard) => guard.name !== name) });
    assert.equal(y.host.merges.length, name === "isOpen" ? 0 : 1, name); // closed: the host itself refuses (405); another base: only Seam's guard held it
  }
});

test("a job that recorded no commit (opened before this change) is not merged from Seam, and says so", async () => {
  const x = await opened();
  x.w.p.storage.run("UPDATE job SET detail = ? WHERE id = ?", JSON.stringify({ ...x.detail(), head: "", base: "" }), x.job.id);
  const page = await x.said();
  assert.ok(page.includes("Seam did not record the commit of this pull request, so it cannot merge it.") && !page.includes(">Approve and merge</a>"));
  await x.press();
  assert.equal(x.host.merges.length, 0);
});

test("two presses at once merge once: the second is told that Seam is merging", async () => {
  const x = await opened();
  const first = claimMerge(x.w.p.storage, x.system.id, x.job.id, x.w.p.state.now);
  assert.ok(first.job);
  const second = claimMerge(x.w.p.storage, x.system.id, x.job.id, x.w.p.state.now + 1000);
  assert.equal(second.said, "Seam is merging this pull request now.");
  const stale = claimMerge(x.w.p.storage, x.system.id, x.job.id, x.w.p.state.now + 3 * 60 * 1000); // an object that stopped: let go after two minutes
  assert.ok(stale.job);
  // another system's job id is not found
  assert.ok(claimMerge(x.w.p.storage, x.system.id + 99, x.job.id, x.w.p.state.now).said.startsWith("Seam has no pull request of its own"));
});

test("a failed job, a job with no pull request, and an issue of another kind are never merged", async () => {
  const x = await opened();
  x.w.p.storage.run("UPDATE job SET state = 'failed' WHERE id = ?", x.job.id);
  assert.ok(claimMerge(x.w.p.storage, x.system.id, x.job.id, x.w.p.state.now).said);
  x.w.p.storage.run("UPDATE job SET state = 'done', pr_number = NULL WHERE id = ?", x.job.id);
  assert.ok(claimMerge(x.w.p.storage, x.system.id, x.job.id, x.w.p.state.now).said);
  assert.equal(x.host.merges.length, 0);
});

test("the merge token is never shown, logged or kept: no answer, no row", async () => {
  const x = await opened();
  await x.press();
  const token = x.host.merges[0].token;
  const everything = JSON.stringify([x.w.p.storage.all("SELECT * FROM job"), x.w.p.storage.all("SELECT * FROM event"), (await x.w.ada.get(`/systems/${x.system.id}/`)).text, (await x.w.ada.get(`/systems/${x.system.id}/history`)).text]);
  const minted = x.host.minted.at(-1).token;
  assert.ok(minted && !everything.includes(minted));
  assert.deepEqual(token.permissions, REPOSITORY_APP.merge); // no permission for a check or a status
  assert.ok(!("checks" in token.permissions) && !("statuses" in token.permissions));
});

test("a pull request of a requested change is merged the same way, on the commit that Seam wrote", async () => {
  const { changeReady } = await import("./madeupagents.mjs");
  const r = await changeReady();
  r.w.p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) SELECT ?, person_id, role, task, since FROM membership WHERE system_id = ? AND role = 'reviewer'", r.system.id, r.w.system);
  await r.press();
  await r.alarm();
  const job = r.job();
  assert.equal(job.state, "done");
  const d = JSON.parse(job.detail);
  assert.deepEqual([d.head, d.base], ["commit-made-1", "main"]);
  const url = `/systems/${r.system.id}/change`;
  // found in the live test: the home shows the change that waits, and the approve screen names it (Seam keeps only the issue)
  const home = (await r.w.ada.get(`/systems/${r.system.id}/`)).text;
  assert.match(home, /The change is ready in pull request #/);
  assert.doesNotMatch(home, /<h1>Nothing needs you\./);
  const screen = (await r.w.ada.get(`/systems/${r.system.id}/jobs/${job.id}/approve`)).text;
  assert.doesNotMatch(screen, /<h1>Change: <\/h1>/);
  assert.ok((await r.w.ada.get(url)).text.includes(">Approve and merge</a>"));
  assert.ok(!(await r.w.reviewer.get(url)).text.includes(">Approve and merge</a>")); // a reviewer reads the change and cannot merge it
  assert.equal((await r.w.reviewer.post(`/systems/${r.system.id}/jobs/${job.id}/merge`, { back: "change" })).status, 403);
  assert.equal(r.w.host.merges.length, 0);
  const answer = await r.w.ada.post(`/systems/${r.system.id}/jobs/${job.id}/merge`, { back: "change" });
  assert.equal(answer.headers.get("location"), url);
  assert.equal(r.w.host.merges.length, 1);
  assert.equal(r.w.host.merges[0].sha, "commit-made-1");
  assert.ok((await r.w.ada.get(url)).text.includes("Merged</span>"));
});
