// "Ask for a change" (SEAM-JOBS-1, slice 3): the owner's request, the caps reserved before any call,
// the provider's environment and agent made once, a session that can only read the repository, the
// alarm that follows it, Seam's own check of the result, the commit and the pull request written by
// the Worker, the true cost, the failures in words, and the deletion at the provider. Against the
// made-up host and the made-up provider (madeupagents.mjs). No network, no model, no money.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { OPERATOR_CHANGES } from "../src/model.js";
import { SETTINGS } from "./plane.mjs";
import { test } from "node:test";
import { alarmSteps, ALARM_STEPS } from "../src/durable.js";
import { HOST, MERGE_WORDS, MODEL, REPOSITORY_APP } from "../src/facts.js";
import { ALL_USED, AGENT_BUSY, changesUsed, PERSON_CHANGES, CAP_WORDS, changeDue, endBrief, STEP_WORDS, CHANGE_OFF, CHANGE_ON_IT, checkResult, CLONE_WORDS, taskText, DAY_MS, DAY_USED, DECLINED_WORDS, KEY_WORDS, LATE_WORDS, BUSY_WORDS } from "../src/jobs.js";
import { AI_KEY, changeReady } from "./madeupagents.mjs";
import { WORKFLOWS } from "./madeuphost.mjs";
import { track } from "../src/pages-fixes.js";

const AI = MODEL.agents;
const unescape = (page) => page.replaceAll("&#x27;", "'").replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const sees = async (r, words) => assert.ok(unescape(await r.page()).includes(words), words);
const seesAsk = async (r, words) => assert.ok(unescape(await r.ask()).includes(words), words); // the tab of Ask Seam: the box, its reason and the person's requests
const seesCost = async (r, words) => assert.ok(unescape(await r.settings()).includes(words), words); // Limits and cost: on Settings
const nothingLeft = (r) => {
  assert.equal(r.w.host.pulls.length, 0);
  assert.deepEqual(Object.keys(r.w.host.repo("ada/shop").branches), []);
};

test("without the AI key the box says so, has no button, and a press sends nothing anywhere", async () => {
  const r = await changeReady({ key: "" });
  const page = unescape(await r.ask());
  assert.ok(page.includes(CHANGE_OFF));
  assert.ok(page.includes('id="ask-text"') && /<fieldset disabled>/.test(page), "the box shows and is off"); // the box always shows for the owner; the reason is the line above it
  assert.ok(!unescape(await r.page()).includes(CHANGE_OFF), "Home says nothing of it");
  const [host, agents] = [r.w.host.calls.length, r.agents.calls.length];
  await r.press();
  await r.alarm();
  assert.equal(r.w.host.calls.length, host);
  assert.equal(r.agents.calls.length, agents);
  assert.equal(r.job(), null);
  await seesAsk(r, CHANGE_OFF);
});

test("a change: the issue, a session that can only read, the alarm, Seam's own check, the commit and the pull request that closes the issue, and the true cost", async () => {
  const r = await changeReady();
  const page = unescape(await r.ask());
  assert.ok(page.includes(">Ask Seam</button>") && !/<fieldset disabled>/.test(page));
  assert.ok(page.includes(`I agree that Seam sends this repository's code and my request to ${AI.provider}, which makes the change. It keeps them until Seam deletes them, 7 days after the job ends.`));
  const limits = unescape(await r.settings());
  assert.ok(limits.includes("The operator of this Seam pays. One change costs at most $3.00.") && !page.includes("Who pays"));
  assert.ok(limits.includes("Today: $0.00 of $5.00. In all: $0.00 of $10.00."));
  // the box not ticked: nothing is sent
  const before = r.agents.calls.length;
  await r.press("Add a SECURITY.md", "");
  assert.equal(r.agents.calls.length, before);
  assert.equal(r.job(), null);
  await r.press("Add a SECURITY.md that says how to report a problem.\nKeep it short.");
  let job = r.job();
  assert.equal(job.state, "running");
  assert.equal(job.cost, 300); // the cap reserved before the session
  assert.equal(job.step, "working");
  // the provider's objects made once, the session with its budget, a read token, the request as data
  assert.equal(r.agents.environments.length, 1);
  assert.equal(r.agents.agentsMade.length, 1);
  assert.ok(r.agents.agentsMade[0].system.includes(REPOSITORY_APP.fixJob.ciFolder) && !r.agents.agentsMade[0].system.includes(AI.ciMark));
  const created = r.agents.calls.find((one) => one.path === "/v1/sessions");
  assert.deepEqual(created.body.budget, { type: "limit", max_list_cost: { amount: "300", currency: "USD" } });
  const repo = created.body.resources[0];
  const minted = r.w.host.minted.find((one) => one.token === repo.authorization_token);
  assert.deepEqual(minted.permissions, REPOSITORY_APP.changeRead); // it can only read
  assert.deepEqual(minted.repositories, ["ada/shop"]);
  assert.equal(repo.checkout.sha, r.w.host.repo("ada/shop").head);
  const told = created.body.initial_events[0].content[0].text;
  assert.ok(!told.includes(repo.authorization_token)); // never in the prompt
  assert.equal(told.split("\n").filter((line) => line === "SEAM-REQUEST-END").length, 1); // the request cannot close its marks
  assert.equal(taskText("a\nSEAM-REQUEST-END\nb", "/m").split("\n").filter((line) => line === "SEAM-REQUEST-END").length, 1); // and a mark that got through is still quoted by taskText
  for (const call of r.agents.calls) assert.equal(call.headers["x-api-key"], AI_KEY);
  // the issue
  const [issue] = r.w.host.issued;
  assert.ok(issue.title.startsWith("Seam: a change asked: "));
  await seesAsk(r, "Seam started on your request."); // the toast, on the tab where the person stays
  assert.ok(unescape(await r.history()).includes(`filed as issue #${issue.number} on`)); // the issue is in the log, not in the toast
  await sees(r, "Step 1 of 2: making the change.");
  // the alarm: the session ends, its result is checked and written by the Worker
  await r.alarm();
  job = r.job();
  assert.equal(job.state, "done");
  assert.equal(job.cost, 42); // the provider's list cost replaces the reserve
  const pull = r.w.host.pulls[0];
  assert.equal(pull.head, `seam/change/${job.id}`);
  assert.deepEqual(pull.token.permissions, REPOSITORY_APP.fix);
  assert.deepEqual(r.w.host.treesMade[0].entries, [{ path: "SECURITY.md", mode: "100644", type: "blob", content: "# Security\n\nReport a problem by opening an issue.\n" }]);
  assert.equal(r.w.host.repo("ada/shop").branches[pull.head].files["SECURITY.md"], "# Security\n\nReport a problem by opening an issue.\n");
  assert.equal(r.w.host.repo("ada/shop").files["SECURITY.md"], undefined); // main is unchanged
  for (const words of [`Closes #${issue.number}`, "## What was asked", "## What changed", "- SECURITY.md", "## What the AI agent says it did (its own words, not checked by Seam)", "## What Seam did not check", "Seam did not run your tests", "An AI agent wrote this change, and it can be wrong.", "## Before you merge"]) assert.ok(pull.body.includes(words), words);
  assert.ok(!pull.body.includes("$0.42")); // the cost is Seam's to show, not the pull request's
  assert.ok(!pull.body.includes("The main branch moved"));
  await sees(r, `pull request #${pull.number} on`);
  await seesCost(r, "$0.42");
  await seesCost(r, "Today: $0.42 of $5.00. In all: $0.42 of $10.00.");
  assert.deepEqual(JSON.parse(job.detail), { issue: issue.number, head: "commit-made-1", base: "main" }); // SEAM-FIXES-2: Seam also keeps the commit it wrote and the branch it targets, for Approve and merge; the request's text is dropped when the job ends, as the privacy policy says
  // a second change: the environment and the agent are not made again
  await r.press("Add a CODE_OF_CONDUCT.md for @everyone");
  await r.alarm();
  assert.equal(r.agents.environments.length, 1);
  assert.equal(r.agents.agentsMade.length, 1);
  assert.equal(r.w.host.pulls.length, 2);
  // POLISH-1: a title is plain text, so no Markdown escape shows in it; an @ still notifies nobody
  const said = "Add a CODE_OF_CONDUCT.md for @" + String.fromCharCode(0x2060) + "everyone";
  assert.equal(r.w.host.issued.at(-1).title, `Seam: a change asked: ${said}`);
  assert.equal(r.w.host.pulls[1].title, `Seam: ${said}`);
  await seesCost(r, "Today: $0.84 of $5.00.");
});

test("a changed definition makes a new version of the same agent, never a second agent", async () => {
  const r = await changeReady();
  await r.press();
  await r.alarm();
  r.w.p.storage.run("UPDATE ai_setup SET spec_hash = 'an older definition'");
  await r.press("Add a CONTRIBUTING.md");
  assert.equal(r.agents.agentsMade.length, 1);
  assert.equal(r.agents.agentsMade[0].version, 2);
  assert.deepEqual({ ...r.w.p.storage.one("SELECT agent_version, spec_hash FROM ai_setup") }, { agent_version: 2, spec_hash: AI.hash });
  assert.deepEqual(r.agents.calls.filter((one) => one.path === "/v1/sessions").at(-1).body.agent, { type: "agent", id: "agent_1", version: 2 });
});

test("break: each cap refuses a job before any call to the provider", async () => {
  const r = await changeReady();
  const system = r.system.id;
  const person = r.w.p.storage.one("SELECT id FROM person WHERE login = 'ada'").id;
  const old = (cost, asked) => r.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, cost) VALUES (?, 'change', ?, ?, ?, 'done', '{}', ?)", system, `change:old:${asked}`, person, asked, cost);
  // the day: 3 dollars spent today, and a job's cap of 3 would pass the day's 5
  old(300, r.w.p.state.now);
  let calls = r.agents.calls.length;
  await r.press();
  assert.equal(r.agents.calls.length, calls);
  await sees(r, DAY_USED);
  // all: 8 dollars on other days, and 3 more would pass the 10 in all
  r.w.p.storage.run("DELETE FROM job");
  old(800, r.w.p.state.now - 3 * DAY_MS);
  await r.press();
  assert.equal(r.agents.calls.length, calls);
  await sees(r, ALL_USED);
  // one change job at a time for the whole Seam (the index job_one_agent), and one active job of a system
  r.w.p.storage.run("DELETE FROM job");
  const other = r.w.p.storage.one("SELECT id FROM system WHERE id != ? LIMIT 1", system).id;
  r.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, cost) VALUES (?, 'change', 'change:other', ?, ?, 'running', '{}', 0)", other, person, r.w.p.state.now);
  await r.press();
  assert.equal(r.agents.calls.length, calls);
  await sees(r, AGENT_BUSY);
  r.w.p.storage.run("DELETE FROM job");
  r.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail) VALUES (?, 'pin', 'PyPI:x:1:2', ?, ?, 'running', '{}')", system, person, r.w.p.state.now);
  await r.press();
  assert.equal(r.agents.calls.length, calls);
  await sees(r, CHANGE_ON_IT);
  // break: without the index, two change jobs of the Seam run at once
  r.w.p.storage.run("DELETE FROM job");
  r.w.p.storage.run("DROP INDEX job_one_agent");
  r.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, cost) VALUES (?, 'change', 'change:other', ?, ?, 'running', '{}', 0)", other, person, r.w.p.state.now);
  await r.press();
  assert.equal(r.w.p.storage.one("SELECT count(*) AS n FROM job WHERE kind = 'change' AND state = 'running'").n, 2);
  calls = 0;
});

test("failures in words: the key refused, the provider busy three times; each frees the job and leaves nothing at the host", async () => {
  const r = await changeReady();
  r.agents.mode = "key";
  await r.press();
  assert.equal(r.job().state, "failed");
  assert.equal(r.job().cost, 0);
  await sees(r, KEY_WORDS);
  const page = await r.page();
  assert.ok(!page.includes(AI_KEY)); // the provider's error held the key; Seam shows its own words
  assert.equal(r.w.host.issued.length, 0);
  nothingLeft(r);
  r.agents.mode = "busy";
  await r.press();
  assert.equal(r.job().state, "running");
  await sees(r, "is busy. Seam tries again in 5 minutes.");
  await r.alarm(5);
  assert.equal(r.job().tries, 2);
  await r.alarm(25);
  assert.equal(r.job().state, "failed");
  assert.equal(r.job().said, BUSY_WORDS);
  assert.equal(r.job().cost, 0);
  nothingLeft(r);
  r.agents.mode = "";
  await r.press(); // freed: the owner can ask again
  assert.equal(r.job().step, "working");
});

for (const [behaviour, words, extra] of [
  ["cap", CAP_WORDS],
  ["refuse", DECLINED_WORDS],
  ["empty", "The AI agent wrote no result, so Seam has nothing to put live."],
  ["clone", CLONE_WORDS],
  ["nothing", "The AI agent changed nothing, so there is nothing to put live. It said:", (r) => (r.agents.result = { summary: "The request asks for nothing I can do here.", files: [] })],
]) {
  test(`failure in words: ${behaviour}; the job is freed and nothing is left at the host`, async () => {
    const r = await changeReady();
    r.agents.next = behaviour === "nothing" ? "finish" : behaviour;
    extra?.(r);
    await r.press();
    await r.alarm();
    assert.equal(r.job().state, "failed");
    assert.ok(r.job().said.startsWith(words), r.job().said);
    assert.equal(r.job().cost, 42);
    nothingLeft(r);
    await sees(r, words.replace(/ It said:$/, "")); // SEAM-UX-3: the agent's own words fold under this sentence
    await seesCost(r, "$0.42");
  });
}

test("a session that runs 30 minutes is interrupted, and ends in words at its time limit", async () => {
  const r = await changeReady();
  r.agents.next = "never";
  await r.press();
  for (let minute = 1; minute < 30; minute++) await r.alarm();
  assert.equal(r.job().state, "running");
  assert.ok(!r.agents.calls.some((one) => one.body?.events?.[0]?.type === "user.interrupt"));
  await r.alarm();
  assert.ok(r.agents.calls.some((one) => one.body?.events?.[0]?.type === "user.interrupt"));
  await r.alarm();
  assert.equal(r.job().state, "failed");
  assert.equal(r.job().said, LATE_WORDS);
  nothingLeft(r);
});

test("break: Seam's check of the result refuses the CI folder, a path out of the repository, 21 files, a binary file", async () => {
  const file = (path, content = "text\n") => ({ path, content });
  const check = (files) => checkResult(JSON.stringify({ summary: "s", files }));
  assert.deepEqual(check([file("SECURITY.md")]).files, [file("SECURITY.md")]);
  for (const files of [[file(`${WORKFLOWS}ci.yml`)], [file(`${REPOSITORY_APP.fixJob.ciFolder.toUpperCase()}x`)], [file("../outside.txt")], [file("a/../../b")], [file("/etc/passwd")], [file(".git/config")], [file(`${AI.agentFolder}skills/x/SKILL.md`)], Array.from({ length: 21 }, (_, at) => file(`f${at}.txt`)), [file("logo.png", "\u0000PNG")], [file("big.txt", "x".repeat(1024 * 1024 + 1))], [file("a.txt"), file("a.txt")]]) {
    assert.ok(check(files).why, JSON.stringify(files).slice(0, 80));
  }
  // and in the flow: a result that writes under the CI folder ends in words, with no branch and no pull request
  const r = await changeReady();
  r.agents.result = { summary: "I changed the workflow.", files: [file(`${WORKFLOWS}ci.yml`, "on: push\n")] };
  await r.press();
  await r.alarm();
  assert.ok(r.job().said.startsWith("Seam's check of the AI agent's result failed (it touched files Seam never changes"), r.job().said);
  assert.equal(r.w.host.treesMade.length, 0);
  nothingLeft(r);
});

test("break: a branch without Seam's prefix is refused, and with mayPush taken out it is still caught", async () => {
  const r = await changeReady();
  await r.press();
  await r.alarm(1, { branchOf: () => "main" });
  assert.ok(r.job().said.startsWith("Seam's rule for its own branches refused this change"));
  nothingLeft(r);
  await r.press("Add a CONTRIBUTING.md");
  await r.alarm(1, { branchOf: () => "feature/x", rule: () => true });
  assert.ok(r.job().said.startsWith("Seam's rule for its own branches refused this change"));
  nothingLeft(r);
});

test("main moved after the start: the pull request says so, and is made on the start's head", async () => {
  const r = await changeReady();
  await r.press();
  const repo = r.w.host.repo("ada/shop");
  const start = repo.head;
  repo.earlier = [start];
  repo.head = "a".repeat(40);
  await r.alarm();
  assert.equal(r.job().state, "done", r.job().said);
  assert.equal(r.w.host.treesMade[0].entries.length, 1);
  assert.equal(repo.commits[repo.branches[r.w.host.pulls[0].head].sha].parent, start);
  assert.ok(r.w.host.pulls[0].body.includes("The main branch moved after this change was started"));
});

test("the provider's copy is deleted 7 days after the job, and at once when the system is removed", async () => {
  const r = await changeReady();
  await r.press();
  await r.alarm();
  const session = r.job().session;
  assert.ok(session);
  await r.alarm(60 * 24 * 7 - 2);
  assert.equal(r.agents.sessions[session].deleted, false);
  await r.alarm(2);
  assert.equal(r.agents.sessions[session].deleted, true);
  assert.equal(Object.keys(r.agents.files).length, 0);
  assert.equal(r.job().session, "");
  // Remove: the running session is interrupted and deleted within minutes; only its id and cost were kept
  r.agents.next = "never";
  await r.press("Add a CONTRIBUTING.md");
  const second = r.job().session;
  await r.w.ada.post(`/systems/${r.system.id}/settings/remove`, { sure: "yes" });
  const kept = r.w.p.storage.all("SELECT detail, said, pr_url, session, cost FROM job WHERE system_id = ?", r.system.id);
  assert.ok(kept.every((row) => row.detail === "{}" && row.said === "" && row.pr_url === ""));
  await r.alarm();
  await r.alarm();
  assert.equal(r.agents.sessions[second].deleted, true);
});

test("break: an answer of another shape never spins the alarm or holds the slot: a minute on each time, and words at 4 tries", async () => {
  const r = await changeReady();
  await r.press();
  const real = r.agents.fetch;
  r.agents.fetch = (address, init) => (address.includes("/events") || address.includes("/v1/files") ? r.agents.answer({ data: 5 }) : real(address, init)); // not a list: a TypeError, not an AiError
  for (let tries = 1; tries <= 3; tries++) {
    await r.alarm();
    assert.deepEqual([r.job().state, r.job().tries, r.job().next_at], ["running", tries, r.w.p.state.now + 60 * 1000]);
    assert.ok(changeDue(r.w.p.storage) > r.w.p.state.now); // the alarm's next time is not now
  }
  await r.alarm();
  assert.deepEqual([r.job().state, r.job().said, r.job().cost], ["failed", STEP_WORDS, 300]); // the reserve: the provider's cost was never read
  nothingLeft(r);
  r.w.p.storage.run("UPDATE job SET asked = asked - ? WHERE kind = 'change'", 2 * DAY_MS); // the reserve of that job was today's: the day's cap of 5 dollars would refuse the next one
  await r.press("Add a CONTRIBUTING.md"); // the slot is free
  assert.equal(r.job().step, "working");
  // the deletion at the provider: any error moves it a minute on
  const first = r.w.p.storage.one("SELECT * FROM job WHERE kind = 'change' ORDER BY id LIMIT 1");
  r.w.p.storage.run("DELETE FROM job WHERE id != ?", first.id);
  await r.alarm(60 * 24 * 7);
  assert.equal(r.w.p.storage.one("SELECT forget_at FROM job WHERE id = ?", first.id).forget_at, r.w.p.state.now + 60 * 1000);
  r.agents.fetch = real;
  await r.alarm();
  assert.equal(r.agents.sessions[first.session].deleted, true);
});

test("break: in the alarm, a step that fails stops neither the steps after it nor the rearm", async () => {
  const ran = [];
  await alarmSteps({}, [async () => { throw new TypeError("an answer of another shape"); }, async () => ran.push("forget")]);
  assert.deepEqual(ran, ["forget"]);
  assert.deepEqual(ALARM_STEPS.map((step) => step.name), ["runDue", "endLate", "stepChange", "forgetChange", "tidySignIns"]); // SEAM-ONBOARD-1: the record of sign-ins past its time
});

// SEAM-JOBS-1, slice 3, fix 1 (the first real run): the issue promises nothing; an end without a pull
// request gets one comment on its issue and one note in the history; a change's note shows its cost.
const history = async (r) => (await r.w.ada.get(`/systems/${r.system.id}/history`)).text;
const unsaid = (text) => text.replaceAll("&#x27;", "'").replaceAll("&quot;", '"');

test("fix 1: the issue promises no pull request, and a change with one gets no comment and a note with its cost, not free", async () => {
  const r = await changeReady();
  await r.press();
  assert.ok(r.w.host.issued[0].body.includes("Seam is making it with an AI agent. If the change succeeds, Seam opens a pull request that closes this issue. If it does not, Seam says so in a comment here. A person reviews it. " + MERGE_WORDS));
  assert.ok(!r.w.host.issued[0].body.includes("will open a pull request"));
  await r.alarm();
  assert.equal(r.job().state, "done");
  assert.equal(r.w.host.commented.length, 0);
  const page = unsaid(await history(r));
  assert.ok(page.includes(`Opened pull request #${r.w.host.pulls[0].number} on ${HOST} for the change asked. It cost $0.42 of this Seam's AI budget.`));
  assert.ok(page.includes("UTC · Seam · $0.42"), "the cost beside the note");
});

for (const [behaviour, words, brief] of [
  ["nothing", "The AI agent changed nothing, so there is nothing to put live. It said:", "The AI agent changed nothing, so there is nothing to put live"],
  ["cap", CAP_WORDS, "This change reached its cap of 3 dollars before it was done, so Seam has nothing to put live"],
]) {
  test(`fix 1: an end without a pull request (${behaviour}): one comment on its issue, the issue left open, one note with the cost`, async () => {
    const r = await changeReady();
    r.agents.next = behaviour === "nothing" ? "finish" : behaviour;
    if (behaviour === "nothing") r.agents.result = { summary: "The request asks for nothing I can do here.", files: [] };
    await r.press();
    await r.alarm();
    const issue = r.w.host.issued[0].number;
    assert.equal(r.w.host.commented.length, 1);
    const [comment] = r.w.host.commented;
    assert.equal(comment.issue, issue);
    assert.deepEqual(comment.token.permissions, REPOSITORY_APP.fileIssue); // the least: the issue's own
    assert.ok(comment.body.startsWith("Seam made no pull request for this request.\n\n" + words), comment.body);
    assert.ok(comment.body.endsWith("\n\nThis issue stays open for a person to decide."));
    if (behaviour === "nothing") assert.ok(comment.body.includes('It said: "The request asks for nothing I can do here."')); // the agent's words, labelled
    assert.equal(endBrief(r.job().said), brief);
    const page = unsaid(await history(r));
    assert.ok(page.includes(`The change asked in issue #${issue} was not made: ${brief}. It cost $0.42 of this Seam's AI budget.`), brief);
    assert.equal(r.w.p.storage.all("SELECT what FROM event WHERE what LIKE 'The change asked%was not made%'").length, 1);
    nothingLeft(r);
  });
}

test("fix 1: no comment without an issue or for a removed system; a failed comment leaves the end as it is; an end that cost nothing says so", async () => {
  // without an issue: the host refused the issue (issues off); the end still gets its note
  const r = await changeReady();
  r.w.host.repo("ada/shop").issues = false;
  r.agents.next = "cap";
  await r.press();
  await r.alarm();
  assert.equal(r.w.host.commented.length, 0);
  assert.ok(!r.w.host.calls.some((call) => call.address.includes("/comments")), "no call for a comment at all");
  assert.ok(unsaid(await history(r)).includes("The change asked was not made: This change reached its cap of 3 dollars before it was done, so Seam has nothing to put live. It cost $0.42"));
  // a comment that fails: the end and its note are as without it
  const s = await changeReady();
  s.w.host.repo("ada/shop").comments = false;
  s.agents.next = "cap";
  await s.press();
  await s.alarm();
  assert.deepEqual([s.job().state, s.job().said], ["failed", CAP_WORDS]);
  assert.equal(s.w.host.commented.length, 0);
  assert.equal(s.w.p.storage.all("SELECT what FROM event WHERE what LIKE 'The change asked%was not made%'").length, 1);
  // the key refused before the issue: a note that says it cost nothing, and no comment
  const t = await changeReady();
  t.agents.mode = "key";
  await t.press();
  assert.ok(unsaid(await history(t)).includes(`The change asked was not made: ${AI.provider} refused this Seam's AI key, so nothing was sent. It cost nothing.`));
  // a removed system: its running job is stripped, and nothing is said to its issue
  const u = await changeReady();
  u.agents.next = "never";
  await u.press();
  await u.w.ada.post(`/systems/${u.system.id}/settings/remove`, { sure: "yes" });
  await u.alarm();
  await u.alarm();
  assert.equal(u.w.host.commented.length, 0);
  // and a job that ends after its system was marked removed (the guard itself): no comment, no note
  const v = await changeReady();
  v.agents.next = "cap";
  await v.press();
  v.w.p.storage.run("UPDATE system SET removed = ? WHERE id = ?", v.w.p.state.now, v.system.id);
  await v.alarm();
  assert.equal(v.job().state, "failed");
  assert.equal(v.w.host.commented.length, 0);
  assert.equal(v.w.p.storage.all("SELECT what FROM event WHERE what LIKE 'The change asked%was not made%'").length, 0);
});

// F8 (the owner's decision of 2026-12-09): each owner may ask for PERSON_CHANGES changes in a calendar month, counted for the person
// across all their systems; the caps of the whole Seam still bind everyone. This replaces "only the operator may ask".
const USED = "You have used this month's 2 changes. They start again on the 1st.";
const jobOf = (r, person, system, cost, asked, state = "done") => r.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, cost) VALUES (?, 'change', ?, ?, ?, ?, '{}', ?)", system, `change:old:${asked}:${cost}:${person}`, person, asked, state, cost);
const personId = (r, login) => r.w.p.storage.one("SELECT id FROM person WHERE login = ?", login).id;

test("F8: on a Seam that anyone may sign in to, an owner who is not the operator may ask; the page says N of 2 this month beside the button", async () => {
  const r = await changeReady();
  r.w.p.context.settings = { ...r.w.p.context.settings, SEAM_OPEN_SIGN_IN: "1", SEAM_ALLOWED_ACCOUNTS: "999999999" }; // ada owns the system and is not the operator
  const page = unescape(await r.ask());
  assert.ok(page.includes(">Ask Seam</button>") && page.includes("0 of 2 this month") && !page.includes("only its operator"));
  await r.press();
  assert.equal(r.job().state, "running");
  assert.ok(unescape(await r.ask()).includes("Seam is making a change now."));
  assert.ok(PERSON_CHANGES === 2);
});

test("the operator of this Seam may ask for OPERATOR_CHANGES changes a month; everyone else keeps PERSON_CHANGES; break: the third change of the operator still starts", async () => {
  const r = await changeReady(); // here ada is the operator (the first account on SEAM_ALLOWED_ACCOUNTS)
  const ada = personId(r, "ada");
  const now = r.w.p.state.now;
  jobOf(r, ada, r.system.id, 42, now - 1000);
  jobOf(r, ada, r.system.id, 7, now - 500);
  assert.ok(unescape(await r.ask()).includes(`2 of ${OPERATOR_CHANGES} this month`));
  await r.press();
  assert.equal(r.job().state, "running", "the operator's third change starts");
  r.w.p.storage.run("UPDATE job SET state = 'done', cost = 1 WHERE state = 'running'"); // the third change ended
  r.w.p.context.settings = { ...r.w.p.context.settings, SEAM_OPEN_SIGN_IN: "1", SEAM_ALLOWED_ACCOUNTS: "999999999" }; // the same person, not the operator
  assert.ok(unescape(await r.ask()).includes(`You have used this month's ${PERSON_CHANGES} changes.`));
});

test("F8: the third change of a month is refused in words (the operator's contact when it is set), nothing reaches the provider; the 1st starts again; another person is not touched", async () => {
  const r = await changeReady();
  r.w.p.context.settings = { ...r.w.p.context.settings, SEAM_OPEN_SIGN_IN: "1", SEAM_ALLOWED_ACCOUNTS: "999999999" }; // ada is not the operator: the rule for everyone
  const ada = personId(r, "ada");
  const now = r.w.p.state.now;
  jobOf(r, ada, r.system.id, 42, now - 1000);
  assert.ok(unescape(await r.ask()).includes("1 of 2 this month"));
  jobOf(r, ada, r.system.id, 7, now - 500, "failed"); // ended without a pull request, but it cost money: it counts
  const calls = r.agents.calls.length;
  await r.press();
  assert.equal(r.agents.calls.length, calls);
  assert.equal(r.w.p.storage.all("SELECT * FROM job WHERE kind = 'change' AND state = 'running'").length, 0);
  let page = unescape(await r.ask());
  assert.ok(page.includes(USED) && page.includes("<fieldset disabled>") && page.includes("<textarea") && page.includes(">Ask Seam</button>") && !page.includes("To get more now"), "used up: the box shows, off, and the reason is above it");
  const asPerson = r.w.p.context.settings;
  r.w.p.context.settings = { ...asPerson, SEAM_ALLOWED_ACCOUNTS: SETTINGS.SEAM_ALLOWED_ACCOUNTS }; // only the operator sets the contact
  await r.w.ada.post("/operator/legal", { name: "Acme", contact: "help@acme.example", law: "The law of Utopia" });
  r.w.p.context.settings = asPerson;
  assert.ok(unescape(await r.ask()).includes(`${USED} To get more now, contact Acme at help@acme.example.`));
  await r.press();
  await seesAsk(r, `${USED} To get more now, contact Acme at help@acme.example.`);
  assert.equal(r.agents.calls.length, calls);
  // the person's count crosses systems: a change in another system of the same person counted too (break: counted by system)
  r.w.p.storage.run("DELETE FROM job");
  const other = r.w.p.storage.one("INSERT INTO system (name, repository, branch, pairing, pairing_digest, created, via, installation_id) VALUES ('Other', 'ada/other', 'main', 'p', 'dd', 1, 'app', '11') RETURNING id").id;
  jobOf(r, ada, other, 30, now - 2000);
  jobOf(r, ada, other, 30, now - 1000);
  await r.press();
  assert.equal(r.agents.calls.length, calls, "two changes in another system use up this person's two");
  // another person has their own two: the count is of the person, not of the Seam
  jobOf(r, personId(r, "ben"), other, 30, now - 1000);
  jobOf(r, personId(r, "ben"), other, 30, now - 900);
  assert.deepEqual([changesUsed(r.w.p.storage, ada, now), changesUsed(r.w.p.storage, personId(r, "ben"), now)], [2, 2]);
  // the 1st: the changes of last month do not count, so the same person may ask again
  r.w.p.storage.run("DELETE FROM job");
  const first = now - (now % DAY_MS) - new Date(now).getUTCDate() * DAY_MS + DAY_MS; // the 1st of this month, at 00:00 UTC
  assert.equal(new Date(first).getUTCDate(), 1);
  jobOf(r, ada, other, 30, first - 2000);
  jobOf(r, ada, other, 30, first - 1000);
  await r.press();
  assert.equal(r.job().state, "running");
});

test("F8: a job that ended having cost nothing does not count; the caps of the whole Seam still refuse everyone with their own words", async () => {
  const r = await changeReady();
  r.w.p.context.settings = { ...r.w.p.context.settings, SEAM_OPEN_SIGN_IN: "1", SEAM_ALLOWED_ACCOUNTS: "999999999" }; // ada is not the operator: the rule for everyone
  const ada = personId(r, "ada");
  const now = r.w.p.state.now;
  for (let at = 0; at < 3; at++) jobOf(r, ada, r.system.id, 0, now - 1000 - at, "failed"); // the key refused, the provider not reached, a request declined: no spend
  assert.ok(unescape(await r.ask()).includes("0 of 2 this month"));
  await r.press();
  assert.equal(r.job().state, "running");
  // the Seam's $10 in all is used up on other days: refused with the existing words, though this person has used 1 of 2
  r.w.p.storage.run("DELETE FROM job");
  jobOf(r, personId(r, "ben"), r.system.id, 900, now - 3 * DAY_MS);
  const calls = r.agents.calls.length;
  await r.press();
  assert.equal(r.agents.calls.length, calls);
  await sees(r, ALL_USED);
});

test("a change job's step is leased: a second run while the first waits for the host does nothing (seen live: two runs, one pull request, the job failed); break: without the lease both step it", async () => {
  const r = await changeReady();
  await r.press();
  r.w.p.state.now += 6 * 60 * 1000; // the job is due
  const { stepChange } = await import("../src/jobs.js");
  let release;
  const gate = new Promise((done) => (release = done));
  const base = r.ctx();
  const first = stepChange({ ...base, fetch: async (address, init) => (await gate, base.fetch(address, init)) }); // waits at its first call
  await new Promise((done) => setImmediate(done));
  assert.equal(await stepChange(r.ctx()), false, "the second run finds the step taken");
  release();
  assert.notEqual(await first, false, "the first run stepped the job");
});

// --- The tab of Ask Seam: the person's requests.

const rowsOf = (page) => [...page.slice(page.indexOf('<ol class="fx-reqs">'), page.indexOf("</ol></div>", page.indexOf('<ol class="fx-reqs">'))).matchAll(/<li id="card-(\d+)">([^]*?<\/p>)<\/li>/g)].map((one) => ({ id: Number(one[1]), html: one[2] }));

test("Ask Seam: a press that starts stays on the tab, with the request as the first row and its progress line; the box is off while it runs and on again when it ends; the tab reloads itself", async () => {
  const r = await changeReady();
  const sent = await r.press("Add a SECURITY.md that says how to report a problem");
  const id = r.job().id;
  assert.equal(sent.headers.get("location"), `/systems/${r.system.id}/change#card-${id}`, "the person stays on this page");
  const page = unescape((await r.w.ada.get(sent.headers.get("location"))).text);
  assert.ok(page.includes("Seam started on your request."), "the toast");
  const [first] = rowsOf(page);
  assert.equal(first.id, id);
  assert.ok(first.html.includes("Add a SECURITY.md that says how to report a problem") && first.html.includes('<ol class="fx-track" aria-label="How far it is: Seam is fixing">') && first.html.includes("Step 1 of 2: making the change."), first.html);
  assert.ok(page.includes("Seam is making a change now. You can ask for the next one when it is ready.") && page.includes("<fieldset disabled>") && page.includes('data-refresh="60"'));
  // break: when the change has ended, the same page has the box on again and no reload
  await r.alarm();
  const done = unescape(await r.ask());
  assert.ok(!done.includes("<fieldset disabled>") && !done.includes("data-refresh") && !done.includes("Seam is making a change now."));
});

test("Ask Seam: a ready request leads to its question on Home and has no Yes button here; a live one says since when; a failed one says why; at most 10 rows, then the full log", async () => {
  const r = await changeReady();
  await r.press("Add a SECURITY.md that says how to report a problem");
  await r.alarm(); // done: its pull request waits for a yes
  const id = r.job().id;
  const page = unescape(await r.ask());
  const [ready] = rowsOf(page);
  assert.equal(ready.id, id);
  assert.ok(ready.html.includes('aria-label="How far it is: Ready for you"') && ready.html.includes(`<a href="/systems/${r.system.id}/#card-${id}">Answer it on Home</a>`) && ready.html.includes("The change asked on "), ready.html); // its words are dropped when it ends
  assert.ok(!page.includes("Yes, put it live") && !page.includes("Not now") && !page.includes("/merge"), "the decision has one place: Home");
  assert.ok(unescape(await r.page()).includes(`id="card-${id}"`) && unescape(await r.page()).includes("Yes, put it live"), "and Home has the question with its Yes");
  // live: merged
  r.w.p.storage.run("UPDATE job SET detail = json_set(detail, '$.merged', json(?)) WHERE id = ?", JSON.stringify({ at: r.w.p.state.now }), id);
  const live = rowsOf(unescape(await r.ask()))[0].html;
  assert.match(live, /aria-label="How far it is: Live"[^]*Live since \d{1,2} [A-Z][a-z]{2}\./);
  assert.ok(!live.includes("Answer it on Home"));
  assert.equal((live.match(/<li class="did">/g) ?? []).length, 4, "a live item shows all four steps done"); assert.ok(!live.includes('class="now"'), live);
  // failed, and many
  const ada = personId(r, "ada");
  const now = r.w.p.state.now;
  for (let at = 0; at < 12; at++) jobOf(r, ada, r.system.id, 1, now - 5000 - at);
  r.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, step, said, detail, cost) VALUES (?, 'change', 'change:bad', ?, ?, 'failed', 'done', ?, '{}', 2)", r.system.id, ada, now + 1000, "The AI agent changed nothing, so there is nothing to put live.");
  const many = unescape(await r.ask());
  const rows = rowsOf(many);
  assert.equal(rows.length, 10, "at most 10 rows");
  assert.ok(rows[0].html.includes("Not done: The AI agent changed nothing, so there is nothing to put live."), "newest first: the failed one");
  assert.ok(rows[0].html.includes('<li class="did">Found</li><li class="stop">Seam is fixing</li><li class="">Ready for you</li>') && !rows[0].html.includes('class="now"'), "a failed item: reached steps done, the step it stopped at in the error colour, not amber");
  assert.ok(many.includes(`<a href="/systems/${r.system.id}/history">See everything</a>`));
  // a change that came from a card is that card's, on Home, not a request of the box
  r.w.p.storage.run("DELETE FROM job");
  r.w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, step, detail, cost) VALUES (?, 'change', 'change:card', ?, ?, 'done', 'done', ?, 2)", r.system.id, ada, now, JSON.stringify({ finding: 5, head: "abc", base: "main" }));
  assert.ok(!unescape(await r.ask()).includes('class="fx-reqs"'), "no row for a change of a card");
  // another person's request is not shown
  r.w.p.storage.run("DELETE FROM job");
  jobOf(r, personId(r, "ben"), r.system.id, 1, now - 1000);
  assert.ok(!unescape(await r.ask()).includes('class="fx-reqs"'), "only the person's own requests");
});

test("track: the last step is done, not now; a failed item stops at its step in the error class (break: the old rule left Live amber and a failure amber)", () => {
  const lis = (at, stopped) => [...String(track(at, stopped)).matchAll(/<li class="([^"]*)">/g)].map((one) => one[1]);
  assert.deepEqual(lis(0), ["now", "", "", ""]);
  assert.deepEqual(lis(2), ["did", "did", "now", ""]);
  assert.deepEqual(lis(3), ["did", "did", "did", "did"]);
  assert.deepEqual(lis(1, true), ["did", "stop", "", ""]);
  assert.deepEqual(lis(2, true), ["did", "did", "stop", ""]);
  assert.ok(String(track(1, true)).includes("Not done, stopped at: Seam is fixing"));
});

test("Ask Seam: when Seam lost access to the repository the box still shows, off, with the reason; a press starts nothing; break: with the access back the box is on", async () => {
  const r = await changeReady();
  r.w.p.storage.run("UPDATE system SET access_lost = ? WHERE id = ?", r.w.p.state.now, r.system.id);
  const page = unescape(await r.ask());
  assert.ok(page.includes("Seam has lost access to this repository, so it cannot make a change.") && page.includes("<fieldset disabled>") && page.includes("<textarea"), "the box shows, off, with the reason");
  const calls = [r.w.host.calls.length, r.agents.calls.length];
  const sent = await r.press();
  assert.equal(sent.headers.get("location"), `/systems/${r.system.id}/change#ask`);
  assert.deepEqual([r.w.host.calls.length, r.agents.calls.length], calls);
  assert.equal(r.job(), null);
  r.w.p.storage.run("UPDATE system SET access_lost = NULL WHERE id = ?", r.system.id);
  assert.ok(!unescape(await r.ask()).includes("<fieldset disabled>"));
});
