// "Fix this" for an exact pin of requirements.txt (SEAM-JOBS-1, slice 1): the Worker changes the one
// line on a branch of its own and opens the pull request, inside the owner's request, with a token
// of one repository that may write contents and pull requests and nothing else. Against the
// made-up host and the made-up advisory service. No network, no model.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { REPOSITORY_APP } from "../src/facts.js";
import { changePin, checkChange, PIN_CLAIM_MS, prBody, prTitle, runPin } from "../src/jobs.js";
import { readSettings } from "../src/settings.js";
import { blobSha, connect, makeApp, REQUIREMENTS, runScans, setUp, testRepository, WORKFLOWS } from "./madeuphost.mjs";

const advisory = (id, ecosystem, name, fixed, severity) => ({ id, summary: `A problem in ${name} (${id})`, aliases: [], database_specific: { severity }, affected: [{ package: { name, ecosystem }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed }] }] }] });

// The test repository of TESTING.md, scanned: django 2.2.0 (its line ended; its fixes ask for
// 5.2.17, a new major version on a line that gets fixes), requests, pyyaml, and the lock files.
async function scanned({ requirements = REQUIREMENTS, more = {} } = {}) {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  testRepository(w, requirements);
  Object.assign(w.advisories.advisories, {
    "GHSA-dj-1": advisory("GHSA-dj-1", "PyPI", "django", "5.2.17", "CRITICAL"),
    "GHSA-rq-1": advisory("GHSA-rq-1", "PyPI", "requests", "2.20.0", "HIGH"),
    "GHSA-py-1": advisory("GHSA-py-1", "PyPI", "pyyaml", "5.4", "CRITICAL"),
    ...more,
  });
  await connect(w);
  await runScans(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  const lead = (name) => w.p.storage.one("SELECT id FROM finding WHERE system_id = ? AND key LIKE ? ORDER BY rank DESC, id LIMIT 1", system.id, `vuln:%:${name}:%`).id;
  const press = (name, who = w.ada) => who.post(`/systems/${system.id}/findings/${lead(name)}/fix`, {});
  return { w, system, lead, press, home: async (who = w.ada) => (await who.get(`/systems/${system.id}/`)).text };
}

const job = (w) => w.p.storage.all("SELECT * FROM job ORDER BY id");

// A card of a fix to start, by a package that its detail names.
const fixFormFor = (page, name) => page.split('<section class="fx-card').some((card) => card.includes(name) && card.includes('name="fix"'));

test("Fix this on the django entry opens one pull request that changes only its line, on a branch of Seam's own, with a token of one repository that may write contents and pull requests", async () => {
  const { w, system, lead, press, home } = await scanned();
  const page = await home();
  assert.ok(page.includes("This is a big move, so a person must test it.")); // django: 2.2.0 to 5.2.17
  assert.ok(page.includes(">Let Seam do it</button>")); // pyyaml 5.1 to 5.4, the same major version
  assert.ok(page.includes("Its line 2.2 no longer gets security fixes."));
  const before = w.host.calls.length;
  const answer = await press("django");
  assert.equal(answer.headers.get("location"), `/systems/${system.id}/#entry-${lead("django")}`); // SEAM-UX-1: the page opens at the entry
  // seven calls to the host: the token, the repository, the branch's head, the file, the new branch, the write, the pull request
  assert.deepEqual(w.host.calls.slice(before).map((one) => `${one.method} ${new URL(one.address).pathname.replace("/repos/ada/shop", "")}`), [
    "POST /app/installations/11/access_tokens",
    "GET ",
    "GET /git/ref/heads/main",
    "GET /contents/requirements.txt",
    "POST /git/refs",
    "PUT /contents/requirements.txt",
    "POST /pulls",
  ]);
  assert.equal(w.host.pulls.length, 1);
  const pull = w.host.pulls[0];
  assert.deepEqual(pull.token.permissions, REPOSITORY_APP.fix);
  assert.deepEqual(pull.token.repositories, ["ada/shop"]);
  assert.match(pull.head, /^seam\/fix\/[0-9]+-django-5\.2\.17$/);
  assert.equal(pull.base, "main");
  const [write] = w.host.writes;
  assert.equal(write.branch, pull.head);
  assert.equal(write.text, REQUIREMENTS.replace("django==2.2.0", "django==5.2.17")); // every other byte as it was
  assert.equal(w.host.repo("ada/shop").files["requirements.txt"], REQUIREMENTS); // main is unchanged
  assert.equal(pull.title, "Seam: move django from 2.2.0 to 5.2.17");
  for (const heading of ["## What Seam changed", "## Why", "## What Seam did not check", "## Before you merge"]) assert.ok(pull.body.includes(heading), heading);
  assert.ok(pull.body.includes("Seam did not run your tests and did not check that your other packages work with this version."));
  assert.ok(pull.body.includes("This is a new major version of django: it can break the system, so a person must test it before it is merged."));
  assert.ok(!/@|https?:|www\./.test(pull.body)); // no mention, no link Seam did not make
  const [row] = job(w);
  assert.deepEqual([row.kind, row.state, row.target, row.pr_number, row.pr_url, row.branch], ["pin", "done", "PyPI:django:2.2.0:5.2.17", pull.number, REPOSITORY_APP.pullPage("ada/shop", pull.number), pull.head]);
  const after = await home();
  assert.ok(after.includes("Can it put the fix live?")); // the fix is ready, and Seam asks
  assert.ok(after.includes(`<a href="${REPOSITORY_APP.pullPage("ada/shop", pull.number)}" rel="noopener noreferrer">pull request #${pull.number} on`)); // behind "What exactly changes?", under "For your developer"
});

test("pressed twice, or twice at once: one pull request, and the second press says Seam is on it already", async () => {
  const { w, press, home } = await scanned();
  await Promise.all([press("django"), press("django")]);
  assert.equal(w.host.pulls.length, 1);
  await press("django");
  assert.equal(w.host.pulls.length, 1);
  assert.ok((await home()).includes("Seam is on it already: its state is beside it."));
  assert.equal(job(w).length, 1);
});

test("one job at a time for a system, and a claim whose object stopped is freed after two minutes", async () => {
  const { w, system, press, home } = await scanned();
  w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state) VALUES (?, 'pin', 'PyPI:requests:2.19.0:2.20.0', 1, ?, 'running')", system.id, w.p.state.now);
  await press("django");
  assert.equal(w.host.pulls.length, 0);
  assert.ok((await home()).includes("Seam is making another fix for this system now."));
  w.p.state.now += PIN_CLAIM_MS + 1000; // the object stopped before the first ended
  await press("django");
  assert.equal(w.host.pulls.length, 1);
  assert.equal(job(w)[0].state, "failed");
  assert.match(job(w)[0].target, /^failed:[0-9]+:PyPI:requests/); // its target is free again
});

test("what Seam cannot fix is said in words, with no pull request and no branch of its own left", async () => {
  const { w, system, press, home } = await scanned();
  const repo = w.host.repo("ada/shop");
  // the pin is not in the file (it changed since the look)
  repo.files["requirements.txt"] = "django>=2\n";
  await press("django");
  assert.ok((await home()).includes("Seam could not find django==2.2.0 in requirements.txt at the top of the repository, so it cannot fix it there."));
  assert.equal(job(w).at(-1).step, "refused"); // POLISH-1: the same press gives the same answer
  // no requirements.txt at all
  delete repo.files["requirements.txt"];
  await press("django");
  assert.ok((await home()).includes("Seam found no requirements.txt it could read at the top of the repository, so it cannot fix django there."));
  assert.equal(job(w).at(-1).step, "refused");
  repo.files["requirements.txt"] = REQUIREMENTS;
  // pull requests refused for the installation: the branch is deleted again
  repo.pullsOff = true;
  await press("django");
  assert.ok((await home()).includes("Seam may not make changes in this system: on"));
  assert.deepEqual(Object.keys(repo.branches), []);
  repo.pullsOff = false;
  // the host down
  w.host.mode = "down";
  await press("django");
  w.host.mode = "plain";
  assert.ok((await home()).includes("did not let Seam make this fix (the host could not be reached). Nothing was left behind; try again."));
  assert.equal(job(w).at(-1).step, ""); // POLISH-1: a host that was down is no refusal: the button stays
  assert.equal(w.host.pulls.length, 0);
  assert.ok(job(w).every((one) => one.state === "failed" && one.target.startsWith("failed:")));
  // each failure freed its target: the next press works
  await press("django");
  assert.equal(w.host.pulls.length, 1);
  // access taken away: said, and the system stops
  w.host.gone.add("11");
  await press("pyyaml");
  assert.ok(w.p.storage.one("SELECT access_lost FROM system WHERE id = ?", system.id).access_lost !== null);
  assert.equal(w.host.pulls.length, 1);
});

test("no button where Seam cannot pick a safe version or cannot change the file; a reviewer sees none and is refused", async () => {
  const { w, system, press, home, lead } = await scanned({ requirements: "django==4.2.1\nrequests==2.19.0\n", more: { "GHSA-dj-old": advisory("GHSA-dj-old", "PyPI", "django", "4.2.26", "HIGH") } });
  // django 4.2.1: its known problems ask for 4.2.26 and 5.2.17; the highest, 5.2.17, is on a line that gets fixes: a button
  delete w.advisories.advisories["GHSA-dj-1"];
  await w.ada.post(`/systems/${system.id}/look-again`, {});
  await runScans(w);
  const page = await home();
  assert.ok(page.includes("Moving django to 4.2.26 needs a person: its line 4.2 no longer gets security fixes. The next line that does is 5.2."));
  assert.ok(!page.includes(`/findings/${lead("django")}/fix"`));
  await press("django"); // sent anyway: refused before any call
  assert.equal(job(w).length, 0);
  // lock files on a Seam with no jobs repository (slice 2, task 2.4): words, never a dead button
  assert.ok(!fixFormFor(page, "lodash") && !fixFormFor(page, "minimist")); // no jobs repository: a lock file has no button
  assert.ok(!page.includes("comes next"));
  assert.ok(!page.includes("Fix this · coming"));
  // a reviewer
  w.p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, (SELECT id FROM person WHERE login = 'ben'), 'reviewer', '', 1)", system.id);
  const minted = w.host.minted.length;
  assert.ok(!(await home(w.reviewer)).includes(">Let Seam do it<") && !(await home(w.reviewer)).includes('name="fix"'));
  assert.ok(!String((await press("requests", w.reviewer)).headers.get("location")).startsWith(`/systems/${system.id}/`)); // not the owner's way back, with or without its anchor
  assert.equal(w.host.minted.length, minted);
});

test("the made-up host refuses a workflow file to an application without the Workflows permission", async () => {
  const { w } = await scanned();
  await w.host.fetch(`${REPOSITORY_APP.api}/app/installations/11/access_tokens`, { method: "POST", headers: { Authorization: "Bearer x" }, body: "{}" }); // not signed: refused
  const ctx = { storage: w.p.storage, memory: w.p.context.memory, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.host.fetch, now: w.p.state.now };
  const { jobToken } = await import("../src/appauth.js");
  const token = await jobToken(ctx, { installation: "11", repository: "ada/shop", permissions: REPOSITORY_APP.fix });
  const reply = await w.host.fetch(REPOSITORY_APP.contents("ada/shop", `${WORKFLOWS}x.yml`), { method: "PUT", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ message: "m", content: "eA==", branch: "main" }) });
  assert.equal(reply.status, 403);
  assert.ok((await reply.text()).includes("workflows"));
});

test("only the exact pin's line changes: extras, markers, comments, a BOM and line endings stay byte for byte", () => {
  const text = "﻿# django==2.2.0 in a comment stays\r\nDjango[argon2] == 2.2.0 ; python_version >= '3' # pinned\r\ndjango==2.2.0 \\\r\n    --hash=sha256:abc\r\nother==2.2.0\r\n";
  const changed = changePin(text, "django", "2.2.0", "5.2.17");
  assert.equal(changed.count, 1);
  assert.equal(changed.text, text.replace("Django[argon2] == 2.2.0 ;", "Django[argon2] == 5.2.17 ;"));
  assert.equal(checkChange(text, changed.text, "django", "2.2.0", "5.2.17"), true);
  assert.equal(changePin("django>=2\n", "django", "2.2.0", "5.2.17").count, 0);
});

test("break: a changer that touches more than the pin, a branch rule taken out, a claim taken out, a token wider than FIX", async () => {
  // 1. a line other than the exact pin changed: the check refuses it before any write
  const text = "django==2.2.0\nother==2.2.0\n";
  const loose = (all, name, from, to) => ({ text: all.replaceAll(from, to), count: 1 });
  assert.equal(checkChange(text, loose(text, "django", "2.2.0", "5.2.17").text, "django", "2.2.0", "5.2.17"), false);
  {
    const { w, system } = await scanned({ requirements: text });
    const [row] = await claimed(w, system);
    const { said } = await runPin(contextOf(w), { ...system, installationId: system.installation_id }, row, { change: loose });
    assert.ok(said.includes("Seam's check of the changed file failed"), said);
    assert.equal(w.host.writes.length, 0);
  }
  // 2. the branch rule: with it, a branch that is the default branch is refused before any write; without it, Seam would write there
  for (const rule of [undefined, () => true]) {
    const { w, system } = await scanned();
    const [row] = await claimed(w, system);
    await runPin(contextOf(w), { ...system, installationId: system.installation_id }, row, { branchOf: () => "main", ...(rule ? { rule } : {}) });
    const onMain = w.host.calls.some((one) => one.method !== "GET" && /"refs\/heads\/main"|"branch":"main"/.test(one.body ?? "")); // a write aimed at the default branch
    assert.equal(onMain, rule !== undefined); // what the rule stops
  }
  // 3. the claim (the database's unique indexes) taken out: two presses at once open two pull requests
  {
    const { w, press } = await scanned();
    w.p.storage.run("DROP INDEX job_target");
    w.p.storage.run("DROP INDEX job_one_active");
    await Promise.all([press("django"), press("django")]);
    assert.equal(w.host.pulls.length, 1); // SEAM-FIXES-2: the claim holds twice now: the held-package check of claimPin stops the second press even with the indexes gone
  }
  // 4. a token wider than FIX: refused, as for every job
  {
    const { w, press, home } = await scanned();
    w.host.shapeToken = (answer) => ({ ...answer, permissions: { ...answer.permissions, administration: "write" } });
    await press("django");
    assert.equal(w.host.writes.length, 0);
    assert.ok((await home()).includes("wider than Seam asked for"));
  }
});

// A pin claimed by hand, for the break tests that run the job itself.
async function claimed(w, system) {
  const { claimPin, pinOf } = await import("../src/jobs.js");
  const lead = w.p.storage.one("SELECT id FROM finding WHERE system_id = ? AND key LIKE 'vuln:%:django:%' ORDER BY rank DESC LIMIT 1", system.id).id;
  const made = claimPin(w.p.storage, system.id, pinOf(w.p.storage, system.id, lead, w.p.state.now), 1, w.p.state.now);
  return [made.job];
}
const contextOf = (w) => ({ storage: w.p.storage, memory: w.p.context.memory, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, now: w.p.state.now, who: "ada" });

test("the pull request's words: a founder's words, the critical count, and nothing from outside as markup", () => {
  const body = prBody({ name: "dj_ango*", from: "2.2.0", to: "2.2.9", problems: 3, critical: 1, line: "", major: false });
  assert.ok(body.includes("dj\\_ango\\* 2.2.0 has 3 known security problems, 1 of them critical."));
  assert.ok(!body.includes("new major version"));
  assert.ok(blobSha("x").length === 40);
});

test("POLISH-1: the title of a fix's pull request is plain text: a name with _ shows no Markdown escape", () => {
  assert.equal(prTitle({ name: "zope_interface", from: "4.0", to: "5.0" }), "Seam: move zope_interface from 4.0 to 5.0");
});
