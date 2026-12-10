// "Fix this" of package-lock.json and composer.lock (SEAM-JOBS-1, slice 2): the press dispatches the
// jobs repository's one workflow with the job's number and a one-time code only; the job proves who
// it is at begin and end; Seam checks the branch itself and opens the pull request. Against the
// made-up host, the made-up advisory service and a made-up CI issuer. The job itself is played here
// by its calls; runner/githost/tests/test_fixjob.py tests the real script. No network, no model.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { PLANE_ENV } from "../../hosting/amplify/serve.js";
import { REPOSITORY_APP } from "../src/facts.js";
import { codeDigest, endLate, FIX_GUARDS, fixCall, LATE, LOCK_WAIT_MS, OFF, prBody } from "../src/jobs.js";
import { readSettings } from "../src/settings.js";
import { blobSha, connect, makeApp, repository, runScans, setUp, testRepository, WORKFLOWS } from "./madeuphost.mjs";
import { claims, KEYS, ORIGIN, sign } from "./plane.mjs";

const JOBS = "ada/seam-jobs";
const JOBS_ID = String(1000 + "seam-jobs".length); // the made-up host's number of that repository
const FIX_JOB = REPOSITORY_APP.fixJob;
const advisory = (id, ecosystem, name, fixed, severity) => ({ id, summary: `A problem in ${name} (${id})`, aliases: [], database_specific: { severity }, affected: [{ package: { name, ecosystem }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed }] }] }] });
const PACKAGE_JSON = '{"name":"shop","dependencies":{"lodash":"4.17.15","minimist":"1.2.0"}}\n';
const COMPOSER_JSON = '{"require":{"laravel/framework":"5.5.0","guzzlehttp/guzzle":"6.3.0"}}\n';

// The test repository of TESTING.md section 12, scanned, on a Seam whose jobs repository is JOBS.
async function ready({ jobs = JOBS } = {}) {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  const repo = testRepository(w);
  Object.assign(repo.files, { "package.json": PACKAGE_JSON, "composer.json": COMPOSER_JSON });
  Object.assign(w.advisories.advisories, { "GHSA-gz-1": advisory("GHSA-gz-1", "Packagist", "guzzlehttp/guzzle", "7.4.5", "HIGH") });
  await connect(w);
  await runScans(w);
  w.host.repositories[11].push(repository(JOBS, { isPrivate: true })); // the jobs repository, in the same installation (tonight's interim uses the test repository itself)
  w.p.context.settings = { ...w.p.context.settings, ...(jobs ? { SEAM_JOBS_REPOSITORY: jobs } : {}) };
  const inner = w.p.context.fetch;
  w.p.context.fetch = (address, init) => (address === KEYS ? Promise.resolve(new Response(JSON.stringify(w.p.issuer.jwks))) : inner(address, init));
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  const lead = (name) => w.p.storage.one("SELECT id FROM finding WHERE system_id = ? AND key LIKE ? ORDER BY rank DESC, id LIMIT 1", system.id, `vuln:%:${name}:%`).id;
  const press = (name, who = w.ada) => who.post(`/systems/${system.id}/findings/${lead(name)}/fix`, {});
  return { w, system, repo, press, home: async (who = w.ada) => (await who.get(`/systems/${system.id}/`)).text };
}

// The identity token of the jobs repository's one workflow, as the host's CI makes it.
const jobClaims = (w, more = {}) => claims(Math.floor(w.p.state.now / 1000) + 1, { repository: JOBS, repository_id: JOBS_ID, workflow_ref: `${JOBS}/${FIX_JOB.workflow}@refs/heads/main`, event_name: FIX_JOB.event, run_id: "9001", ...more });

// One of the job's calls through the Worker. `bearer` reuses a token (the break test of a token used twice).
async function callSeam(w, which, body, { more = {}, bearer } = {}) {
  const token = bearer ?? (await sign(w.p.issuer, jobClaims(w, more)));
  const reply = await w.p.send(new Request(`${ORIGIN}/runner/v1/fix/${which}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: reply.status, json: await reply.json().catch(() => null), token };
}

// The job, played by its calls: begin; a branch from main's head and the files written, with the job's token (as fix.py does); end.
async function runJob(w, { files = null, outcome = "done", report = { moved: 3, audit: [2, 0] }, more = {}, extra = {} } = {}) {
  const sent = w.host.dispatches.at(-1).body.client_payload;
  const begun = await callSeam(w, "begin", { job: sent.job, code: sent.code }, { more });
  if (begun.status !== 200) return { begun };
  const { token, repository: full, branch, file, manifest } = begun.json;
  const repo = w.host.repo(full);
  const headers = { Authorization: `Bearer ${token}` };
  if (outcome !== "failed-early") {
    await w.host.fetch(REPOSITORY_APP.refs(full), { method: "POST", headers, body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: repo.head }) });
    for (const [path, text] of Object.entries(files ?? { [manifest]: "changed manifest\n", [file]: repo.files[file].replace(begun.json.from, begun.json.to) })) {
      await w.host.fetch(REPOSITORY_APP.contents(full, path), { method: "PUT", headers, body: JSON.stringify({ message: begun.json.title, content: Buffer.from(text).toString("base64"), sha: repo.files[path] === undefined ? undefined : blobSha(repo.files[path]), branch }) });
    }
  }
  const ended = await callSeam(w, "end", { job: sent.job, outcome: outcome === "failed-early" ? "failed" : outcome, ...(outcome === "done" ? report : {}), ...extra });
  return { begun, ended, sent };
}

const rows = (w) => w.p.storage.all("SELECT * FROM job ORDER BY id");

// A card of a fix to start, by a package that its detail names.
const fixFormFor = (page, name) => page.split('<section class="fx-card').some((card) => card.includes(name) && card.includes('name="fix"'));

test("Fix this on lodash: the dispatch carries only the job and its code; begin gives a token of one repository; Seam checks the branch and opens one pull request of the two files", async () => {
  const { w, system, repo, press, home } = await ready();
  const page = await home();
  assert.ok(page.includes(">Let Seam do it</button>"), "a button on the lock file's fix");
  assert.ok(!page.includes(OFF));
  const before = w.host.calls.length;
  await press("lodash");
  // four calls: the jobs repository's installation (as the application), its token, its number, the dispatch
  assert.deepEqual(w.host.calls.slice(before).map((one) => `${one.method} ${new URL(one.address).pathname}`), ["GET /repos/ada/seam-jobs/installation", "POST /app/installations/11/access_tokens", "GET /repos/ada/seam-jobs", "POST /repos/ada/seam-jobs/dispatches"]);
  const [dispatch] = w.host.dispatches;
  assert.deepEqual(Object.keys(dispatch.body), ["event_type", "client_payload"]);
  assert.equal(dispatch.body.event_type, FIX_JOB.eventType);
  assert.deepEqual(Object.keys(dispatch.body.client_payload), ["job", "code"]);
  assert.deepEqual(dispatch.token.permissions, REPOSITORY_APP.dispatch);
  assert.deepEqual(dispatch.token.repositories, [JOBS]);
  let [row] = rows(w);
  assert.deepEqual([row.kind, row.state, row.step], ["lock", "running", "dispatched"]);
  assert.equal(row.code_digest, await codeDigest(readSettings(w.p.context.settings), dispatch.body.client_payload.code)); // only its HMAC is kept
  assert.ok(!JSON.stringify(rows(w)).includes(dispatch.body.client_payload.code));
  assert.equal(JSON.parse(row.detail).jobs, JOBS_ID); // the number Seam read itself
  assert.ok((await home()).includes("Seam is preparing this fix."));
  const { begun, ended } = await runJob(w);
  assert.equal(begun.status, 200);
  assert.deepEqual([begun.json.repository, begun.json.file, begun.json.manifest, begun.json.ecosystem, begun.json.name, begun.json.from, begun.json.to], ["ada/shop", "package-lock.json", "package.json", "npm", "lodash", "4.17.15", "4.17.19"]);
  assert.match(begun.json.branch, /^seam\/fix\/[0-9]+-lodash-4\.17\.19$/);
  const minted = w.host.minted.find((one) => one.token === begun.json.token);
  assert.deepEqual([minted.repositories, minted.permissions], [["ada/shop"], REPOSITORY_APP.lock]);
  assert.equal(ended.status, 200);
  assert.equal(w.host.pulls.length, 1);
  const pull = w.host.pulls[0];
  assert.deepEqual(pull.token.permissions, REPOSITORY_APP.fix); // the Worker opens it, with its own token
  assert.equal(pull.title, "Seam: move lodash from 4.17.15 to 4.17.19");
  assert.ok(pull.body.includes("`package.json` and `package-lock.json`: lodash moves from version 4.17.15 to version 4.17.19. The entries of 3 other packages in the lock file moved with it, as npm chose. Nothing else in this repository changed."));
  assert.ok(pull.body.includes("Seam did not run your tests") && pull.body.includes("It did not install the packages on your system"));
  assert.ok(pull.body.includes("npm's own audit of the whole lock file counted 2 known problems before this change and 0 after it."));
  for (const heading of ["## What Seam changed", "## Why", "## What Seam did not check", "## Before you merge"]) assert.ok(pull.body.includes(heading), heading);
  assert.ok(!/@|https?:|www\./.test(pull.body));
  assert.equal(repo.files["package-lock.json"].includes("4.17.15"), true); // main is unchanged
  [row] = rows(w);
  assert.deepEqual([row.state, row.pr_number, row.code_digest], ["done", pull.number, ""]);
  assert.ok((await home()).includes(`pull request #${pull.number} on`)); // behind "What exactly changes?" on the card
  // no token of the job's in any row, event or page
  const all = JSON.stringify(w.p.storage.all("SELECT * FROM job")) + JSON.stringify(w.p.storage.all("SELECT * FROM event")) + (await home());
  for (const one of w.host.minted) assert.ok(!all.includes(one.token));
  // the second package of the system, composer.lock: the same way, with Composer's words
  await press("guzzlehttp/guzzle");
  await runJob(w, { report: { moved: 0, audit: null } });
  assert.equal(w.host.pulls.length, 2);
  assert.ok(w.host.pulls[1].body.includes("`composer.json` and `composer.lock`: guzzlehttp/guzzle moves from version 6.3.0 to version 7.4.5. No other package's entry in the lock file moved."));
  assert.ok(w.host.pulls[1].body.includes("Composer worked out the new lock file in Seam's own job, with scripts and plugins off, and ran none of your code."));
  assert.equal(system.id, rows(w)[1].system_id);
});

test("break: each guard of begin refuses its own wrong call, mints nothing, and without the guard the same call would pass", async () => {
  const wrong = {
    jobsRepository: { more: { repository: "ada/other", workflow_ref: `ada/other/${FIX_JOB.workflow}@refs/heads/main` } },
    repositoryNumber: { more: { repository_id: "4242" } },
    workflow: { more: { workflow_ref: `${JOBS}/${WORKFLOWS}other.yml@refs/heads/main` } },
    onMain: { more: { ref: "refs/heads/dev", workflow_ref: `${JOBS}/${FIX_JOB.workflow}@refs/heads/dev` } },
    event: { more: { event_name: "push" } },
    code: { code: "a-wrong-code-of-the-right-length" },
  };
  for (const [guard, how] of Object.entries(wrong)) {
    const { w, press } = await ready();
    await press("lodash");
    const sent = w.host.dispatches[0].body.client_payload;
    const minted = w.host.minted.length;
    const refused = await callSeam(w, "begin", { job: sent.job, code: how.code ?? sent.code }, { more: how.more });
    assert.equal(refused.status, 403, guard);
    assert.equal(w.host.minted.length, minted, guard);
    // the same call with that one guard taken out: it passes (what the guard stops)
    const settings = readSettings(w.p.context.settings, w.p.context.tuning);
    const token = await sign(w.p.issuer, jobClaims(w, how.more));
    const req = { method: "POST", body: new TextEncoder().encode(JSON.stringify({ job: sent.job, code: how.code ?? sent.code })), headers: new Headers({ authorization: `Bearer ${token}` }), remote: "127.0.0.1" };
    const passed = await fixCall(req, "begin", { settings, now: w.p.state.now, memory: w.p.context.memory, fetcher: w.p.context.fetch, storage: w.p.storage, guards: FIX_GUARDS.filter((one) => one.name !== guard) });
    assert.equal(passed.status, 200, guard);
    assert.equal(w.host.minted.length, minted + 1, guard);
  }
});

test("break: the code works once, a token works once, and end needs the same run", async () => {
  const { w, press } = await ready();
  await press("lodash");
  const sent = w.host.dispatches[0].body.client_payload;
  const first = await callSeam(w, "begin", { job: sent.job, code: sent.code });
  assert.equal(first.status, 200);
  const minted = w.host.minted.length;
  assert.equal((await callSeam(w, "begin", { job: sent.job, code: sent.code })).status, 403); // the code twice
  assert.equal((await callSeam(w, "end", { job: sent.job, outcome: "done" }, { bearer: first.token })).status, 401); // a used token
  assert.equal((await callSeam(w, "end", { job: sent.job, outcome: "done" }, { more: { run_id: "9002" } })).status, 403); // another run
  assert.equal(w.host.minted.length, minted);
  assert.equal(rows(w)[0].step, "begun");
});

test("Seam's own checks at end: another file, a lock file without the target, or the package manager's no: words, no pull request, no branch left", async () => {
  const cases = [
    [{ files: { "package.json": "x\n", "package-lock.json": "{}", "index.js": "evil()\n" } }, "Seam's check of the fix job's work failed (it changed other files than package.json and package-lock.json), so it made no change and deleted the branch."],
    [{ files: { "package.json": "x\n", "package-lock.json": JSON.stringify({ lockfileVersion: 3, packages: { "node_modules/lodash": { version: "4.17.18" } } }) } }, "Seam's check of the fix job's work failed (its package-lock.json does not hold lodash 4.17.19 or later), so it made no change and deleted the branch."],
    [{ outcome: "no-solution" }, "npm found no set of versions with lodash 4.17.19 and the rest of package.json, so this needs a person. Seam made no change and left no branch."],
    [{ outcome: "failed" }, "Seam's fix job could not finish this fix, so nothing was opened. Press Let Seam do it again."],
    // SEAM-JOBS-1 fix 2 (the full test): a missing or broken manifest is said as it is, in words a founder can act on
    [{ outcome: "no-manifest" }, "This repository has a package-lock.json but no package.json at its top, so Seam cannot work out this fix. Add package.json beside the lock file, or make this fix by hand. Seam made no change and left no branch."],
    [{ outcome: "manifest-unparsed" }, "The package.json at the top of this repository is not valid JSON, so Seam cannot work out this fix. Correct package.json, or make this fix by hand. Seam made no change and left no branch."],
  ];
  for (const [how, words] of cases) {
    const { w, repo, press, home } = await ready();
    await press("lodash");
    const { ended } = await runJob(w, how);
    assert.equal(ended.status, 200);
    assert.equal(w.host.pulls.length, 0, words);
    assert.deepEqual(Object.keys(repo.branches), [], words);
    assert.ok((await home()).includes(words.replaceAll("'", "&#x27;")) || (await home()).includes(words), words);
    assert.ok(rows(w)[0].target.startsWith("failed:"));
    // POLISH-1: a refusal that the same press would give again is marked, so the page shows it in place of the button
    assert.equal(rows(w)[0].step, ["no-solution", "no-manifest", "manifest-unparsed"].includes(how.outcome) ? "refused" : "", words);
  }
});

test("FIX 2: a target its makers marked, or a manifest line Seam does not rewrite, ends in words with the quote as plain data; Seam checks the mark itself", async () => {
  const marked = "lodash 4.17.19 is the version that closes the known problems, but its makers marked it: \"Bad release. Please use lodash@\u20604.17.21 instead.\". So this move needs a person. Seam made no change and left no branch. A person can read the makers' words, choose a version that closes the problems, and make the change by hand.";
  const lockOf = (more) => JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "shop" }, "node_modules/lodash": { version: "4.17.19", ...more } } });
  const cases = [
    [{ outcome: "deprecated", extra: { quote: "Bad release. Please use lodash@4.17.21 instead." } }, marked],
    [{ outcome: "unkept", extra: { quote: ">=4 <5" } }, "package.json gives lodash as \"\\>=4 \\<5\". Seam only rewrites an exact version, or one that starts with ^ or ~, so this move needs a person. Seam made no change and left no branch. A person can change that line by hand."],
    // the job says done, but the lock file on the branch carries the makers' mark: Seam reads it itself and refuses the same way
    [{ files: { "package.json": "x\n", "package-lock.json": lockOf({ deprecated: "Bad release. Please use lodash@4.17.21 instead." }) } }, marked],
    // the quote is data: no markup, no link, no mention reach the words
    [{ outcome: "deprecated", extra: { quote: "use [this](https://evil.example.com) @team\n<b>" + "x".repeat(240) } }, null],
  ];
  for (const [how, words] of cases) {
    const { w, repo, press, home } = await ready();
    await press("lodash");
    const { ended } = await runJob(w, how);
    assert.equal(ended.status, 200);
    assert.equal(w.host.pulls.length, 0);
    assert.deepEqual(Object.keys(repo.branches), []);
    const [row] = rows(w);
    assert.equal(row.state, "failed");
    assert.equal(row.step, "refused"); // POLISH-1
    if (words !== null) assert.equal(row.said, words);
    else assert.ok(!/(^|[^\\])\]\(/.test(row.said) && row.said.includes("\\[this\\]") && !row.said.includes("https://") && !row.said.includes(" @team") && !row.said.includes("<b>") && row.said.length < 600, row.said);
    assert.ok((await home()).includes("this move needs a person. Seam made no change and left no branch."));
  }
  // break: the same branch without the makers' mark passes Seam's own check, so the check is what refused it
  const { w, press } = await ready();
  await press("lodash");
  await runJob(w, { files: { "package.json": "x\n", "package-lock.json": lockOf({}) } });
  assert.equal(w.host.pulls.length, 1);
  // the shape of end: the two new outcomes need their quote, and it is bounded
  for (const body of [{ outcome: "no-such-outcome" }, { outcome: "deprecated" }, { outcome: "unkept" }, { outcome: "deprecated", quote: "x".repeat(301) }, { outcome: "done", spec: ["1", 2] }, { outcome: "done", spec: ["1"] }]) {
    const { w: v, press } = await ready();
    await press("lodash");
    const sent = v.host.dispatches[0].body.client_payload;
    await callSeam(v, "begin", { job: sent.job, code: sent.code });
    assert.equal((await callSeam(v, "end", { job: sent.job, ...body })).status, 400, JSON.stringify(body));
  }
});

test("FIX 2: the pull request says the manifest's line before and after, and the audit's numbers only when they move", async () => {
  const { w, press } = await ready();
  await press("lodash");
  await runJob(w, { report: { moved: 0, audit: [2, 0], spec: ["4.17.15", "4.17.19"] } });
  assert.ok(w.host.pulls[0].body.includes("lodash moves from version 4.17.15 to version 4.17.19. The line for lodash in `package.json` was \"4.17.15\" and is now \"4.17.19\". No other package's entry"));
  assert.ok(w.host.pulls[0].body.includes("npm's own audit of the whole lock file counted 2 known problems before this change and 0 after it."));
  await press("guzzlehttp/guzzle");
  await runJob(w, { report: { moved: 0, audit: [1, 1], spec: [">=6.0 <8.0", ">=6.0 <8.0"] } });
  assert.ok(w.host.pulls[1].body.includes("The line for guzzlehttp/guzzle in `composer.json` stays \"\\>=6.0 \\<8.0\"."));
  assert.ok(!w.host.pulls[1].body.includes("own audit"));
});

test("a job that does not end within 20 minutes ends in words at the alarm, and its branch is deleted", async () => {
  const { w, repo, press, home } = await ready();
  await press("lodash");
  const sent = w.host.dispatches[0].body.client_payload;
  const begun = await callSeam(w, "begin", { job: sent.job, code: sent.code });
  await w.host.fetch(REPOSITORY_APP.refs("ada/shop"), { method: "POST", headers: { Authorization: `Bearer ${begun.json.token}` }, body: JSON.stringify({ ref: `refs/heads/${begun.json.branch}`, sha: repo.head }) });
  const ctx = () => ({ storage: w.p.storage, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, memory: w.p.context.memory, now: w.p.state.now });
  assert.equal(await endLate(ctx()), 0);
  w.p.state.now += LOCK_WAIT_MS + 1;
  assert.equal(await endLate(ctx()), 1);
  assert.deepEqual(Object.keys(repo.branches), []);
  assert.ok((await home()).includes(LATE.replaceAll("'", "&#x27;")) || (await home()).includes(LATE));
  assert.equal((await callSeam(w, "end", { job: sent.job, outcome: "done" })).status, 403); // too late: the job is no longer running
});

test("a Seam without SEAM_JOBS_REPOSITORY says it has not switched on fixes of lock files, and starts nothing; the value is optional", async () => {
  const { w, press, home } = await ready({ jobs: "" });
  const page = await home();
  assert.ok(page.includes("Seam cannot swap it for a safe version on its own.") && !fixFormFor(page, "lodash")); // the lock file has no fix to prepare here: its card carries a recommended change, as for any problem Seam cannot fix alone
  const before = w.host.calls.length;
  await press("lodash");
  assert.equal(w.host.calls.length, before);
  assert.equal(rows(w).length, 0);
  assert.ok(!fixFormFor(await home(), "lodash"));
  // the Amplify server passes the value when it is set (the old Cloudflare front: front.test.js)
  assert.ok(PLANE_ENV.includes("SEAM_JOBS_REPOSITORY"));
});

test("the lock file's pull request says what moved in numbers only, and the pin's words stay as they were", () => {
  const lock = prBody({ kind: "lock", ecosystem: "npm", file: "package-lock.json", manifest: "package.json", name: "lodash", from: "4.17.15", to: "4.17.19", got: "4.17.21", problems: 2, critical: 1, line: "", major: false, moved: "many <b>", audit: ["1", 2] });
  assert.ok(lock.includes("(the lock file now holds 4.17.21)."));
  assert.ok(lock.includes("Other packages' entries in the lock file may have moved with it."));
  assert.ok(!lock.includes("audit") && !lock.includes("<b>"));
  const pin = prBody({ name: "django", from: "2.2.0", to: "5.2.17", problems: 1, critical: 0, line: "", major: true });
  assert.ok(pin.includes("One line of `requirements.txt`") && pin.includes("It did not install the packages. This is a new major version"));
});
