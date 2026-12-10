// Recommended, grouped fixes and the admin role (SEAM-FIXES-2). Against the made-up host, the made-up advisory
// service and a made-up CI issuer; the lock-file job is played by its calls (fixworld.mjs). No network, no model.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { MERGE_WORDS, REPOSITORY_APP } from "../src/facts.js";
import { checkChanges, claimPin, packagesOf, pinOf, prTitle } from "../src/jobs.js";
import { claimRecommendation, NOT_TOGETHER, recommend } from "../src/fixes.js";
import { groupFindings } from "../src/views.js";
import { REQUIREMENTS } from "./madeuphost.mjs";
import { callSeam, runJob, world } from "./fixworld.mjs";

// A card of a fix names its packages in its detail, so a test finds the group of a file by one of them.
const LOCK_PART = "lodash";
const PIN_PART = "pyyaml";
const prepares = (page) => (page.match(/name="fix" value="/g) ?? []).length;

test("Seam recommends fixes and groups the compatible ones: two of a lock file, two pins, and each major move alone; it opens nothing by itself", async () => {
  const x = await world();
  const page = await x.page();
  assert.equal(prepares(page), 4, "four fixes to prepare");
  assert.equal((page.match(/In 2 building blocks your system uses\./g) ?? []).length, 2); // the group of a lock file, and the group of the pins
  assert.equal((page.match(/In 1 building block your system uses\./g) ?? []).length, 2); // each major move alone
  for (const words of ["package-lock.json", "requirements.txt", "<td>express</td>", "<td>django</td>"]) assert.ok(page.includes(words), words); // the files and the packages are in the details
  assert.ok(page.includes("This is a big move, so a person must test it.")); // a major move says so before the press
  assert.equal(x.w.host.pulls.length + x.w.host.dispatches.length, 0); // nothing starts by itself
  assert.equal(x.jobs().length, 0);
  // the detail is behind a disclosure and names each package
  assert.ok(/<table class="ls-parts">[\s\S]*lodash[\s\S]*minimist/.test(page));
});

test("an owner approves a group of a lock file with one press: ONE pull request moves both packages, and both entries show it", async () => {
  const x = await world();
  const answer = await x.approve(LOCK_PART);
  assert.equal(answer.headers.get("location"), `/systems/${x.system.id}/#card-${x.jobs()[0].id}`); // the press comes back to the card of the fix
  const [job] = x.jobs();
  assert.equal(job.kind, "lock");
  assert.match(job.target, /^group:package-lock\.json:[0-9a-f]{16}$/);
  assert.deepEqual(packagesOf(JSON.parse(job.detail)).map((one) => [one.name, one.from, one.to]), [["lodash", "4.17.15", "4.17.19"], ["minimist", "1.2.0", "1.2.6"]]);
  const { begun, ended } = await runJob(x.w);
  assert.equal(begun.status, 200);
  assert.deepEqual(begun.json.packages, [{ name: "lodash", from: "4.17.15", to: "4.17.19" }, { name: "minimist", from: "1.2.0", to: "1.2.6" }]);
  assert.deepEqual([begun.json.name, begun.json.from, begun.json.to], ["lodash", "4.17.15", "4.17.19"]); // an older job script still reads its one package
  assert.equal(ended.status, 200);
  assert.equal(x.w.host.pulls.length, 1);
  const [pull] = x.w.host.pulls;
  assert.equal(pull.title, "Seam: move 2 packages in package-lock.json");
  assert.deepEqual(pull.token.permissions, REPOSITORY_APP.fix);
  for (const words of ["- lodash: version 4.17.15 to version 4.17.19", "- minimist: version 1.2.0 to version 1.2.6", "## Before you merge", MERGE_WORDS, "None of these moves is to a new major version."]) assert.ok(pull.body.includes(words), words);
  assert.ok(!pull.body.includes("Seam never merges"));
  const [done] = x.jobs();
  assert.deepEqual([done.state, done.pr_number], ["done", pull.number]);
  const page = await x.page();
  assert.equal((page.match(/class="fx-q"/g) ?? []).length, 1); // one question for the group of lodash and minimist
  assert.ok(page.includes(`action="/systems/${x.system.id}/jobs/${done.id}/merge"`));
  assert.equal(x.idOf(page, LOCK_PART), null); // a package whose fix is open is not recommended again
  assert.equal(prepares(page), 3);
  assert.match((await x.w.ada.get(`/systems/${x.system.id}/history`)).text, /move 2 packages in package-lock\.json/);
});

test("a group of pins moves every pin line in one write of requirements.txt and no other byte", async () => {
  const x = await world();
  await x.approve(PIN_PART);
  assert.equal(x.w.host.pulls.length, 1);
  const [write] = x.w.host.writes;
  assert.equal(x.w.host.writes.length, 1);
  assert.equal(write.text, REQUIREMENTS.replace("requests==2.19.0", "requests==2.20.0").replace("pyyaml==5.1", "pyyaml==5.4"));
  assert.equal(x.w.host.pulls[0].title, "Seam: move 2 packages in requirements.txt");
  assert.equal(x.w.host.repo("ada/shop").files["requirements.txt"], REQUIREMENTS); // main is unchanged
  const [row] = x.jobs();
  assert.deepEqual([row.kind, row.state], ["pin", "done"]);
  const page = await x.page();
  assert.equal((page.match(/class="fx-q"/g) ?? []).length, 1);
});

test("break: a group whose pins change another line is caught, and nothing is written", async () => {
  assert.equal(checkChanges("a==1\nb==2\nc==3\n", "a==9\nb==8\nc==3\n", [{ name: "a", from: "1", to: "9" }, { name: "b", from: "2", to: "8" }]), true);
  assert.equal(checkChanges("a==1\nb==2\nc==3\n", "a==9\nb==8\nc==4\n", [{ name: "a", from: "1", to: "9" }, { name: "b", from: "2", to: "8" }]), false); // c changed too
  assert.equal(checkChanges("a==1\nb==2\n", "a==9\nb==2\n", [{ name: "a", from: "1", to: "8" }]), false); // a moved to another version than its target
  assert.equal(checkChanges("a==1\n", "a==1\n", [{ name: "a", from: "1", to: "9" }]), false); // nothing changed
});

test("break: a group with a new major version, a package that needs a person, or a form that is not the page's is refused; a hand-made id finds nothing", async () => {
  const x = await world();
  const { storage, state } = x.w.p;
  const entries = groupFindings(storage.all("SELECT * FROM finding WHERE system_id = ? AND gone IS NULL ORDER BY rank DESC, first_seen DESC, id LIMIT 200", x.system.id), state.now);
  const packages = (names) => names.map((name) => pinOf(storage, x.system.id, x.lead(name), state.now));
  const lodash = packages(["lodash", "minimist"]);
  const asked = (kind, file, list) => ({ kind, file, packages: list, id: "0".repeat(16) });
  // the claim holds the rule once more, whatever the list says
  assert.equal(claimRecommendation(storage, x.system.id, asked("lock", "package-lock.json", [...lodash, ...packages(["express"])]), 1, state.now).said, NOT_TOGETHER); // a major move
  assert.equal(claimRecommendation(storage, x.system.id, asked("lock", "package-lock.json", [lodash[0], { ...lodash[1], person: "Needs a person." }]), 1, state.now).said, NOT_TOGETHER);
  assert.equal(claimRecommendation(storage, x.system.id, asked("lock", "package-lock.json", [lodash[0], packages(["requests"])[0]]), 1, state.now).said, NOT_TOGETHER); // another file and ecosystem
  assert.equal(claimRecommendation(storage, x.system.id, asked("pin", "requirements.txt", [...packages(["requests"]), ...packages(["django"])]), 1, state.now).said, NOT_TOGETHER); // django is a new major version
  assert.equal(x.jobs().length, 0);
  assert.equal(entries.length > 0, true);
  // a hand-made form: an id that no recommendation has, even one made of the packages above
  const forged = await x.w.ada.post(`/systems/${x.system.id}/fixes`, { fix: "f".repeat(16) });
  assert.equal(forged.status, 302);
  assert.ok((await x.page()).includes("The recommended fixes changed since you looked."));
  assert.equal((await x.w.ada.post(`/systems/${x.system.id}/fixes`, {})).status, 302);
  assert.equal(x.jobs().length, 0);
  assert.equal(x.w.host.dispatches.length + x.w.host.pulls.length, 0);
});

test("a major move stands alone: its own recommendation and its own pull request, and the group of the others does not hold it", async () => {
  const x = await world();
  await x.approve("django");
  const [row] = x.jobs();
  assert.equal(row.target, "PyPI:django:2.2.0:5.2.17"); // one package: the same job as "Fix this"
  assert.equal(x.w.host.pulls.length, 1);
  assert.ok(x.w.host.pulls[0].body.includes("This is a new major version of django"));
  assert.ok(x.idOf(await x.page(), PIN_PART)); // the pins of requests and pyyaml are still a group of their own
});

test("one job at a time for a system, also for a group: a second approval says so and starts nothing", async () => {
  const x = await world();
  await x.approve(LOCK_PART); // the lock job runs; no end yet
  const html = await x.page();
  const id = x.idOf(html, PIN_PART);
  assert.ok(id);
  await x.w.ada.post(`/systems/${x.system.id}/fixes`, { fix: id });
  assert.equal(x.jobs().length, 1);
  assert.ok((await x.page()).includes("Seam is making another fix for this system now."));
  assert.equal(x.w.host.pulls.length, 0);
});

test("break: the end check holds every target of a group, so a job script that moved only one package ends with no pull request and no branch", async () => {
  const x = await world();
  await x.approve(LOCK_PART);
  const { ended } = await runJob(x.w, { moved: { lodash: "4.17.19" } }); // an older script: it moved the first package only
  assert.equal(ended.status, 200);
  assert.equal(x.w.host.pulls.length, 0);
  assert.deepEqual(Object.keys(x.repo.branches), []);
  const [row] = x.jobs();
  assert.equal(row.state, "failed");
  assert.match(row.said, /does not hold minimist 1\.2\.6 or later/);
});

test("break: a group job that touches another file than the lock file and its manifest ends with no pull request and no branch", async () => {
  const x = await world();
  await x.approve(LOCK_PART);
  const { ended } = await runJob(x.w, { files: { "package.json": "x\n", "package-lock.json": x.repo.files["package-lock.json"].replace('"4.17.15"', '"4.17.19"').replace('"1.2.0"', '"1.2.6"'), "index.js": "evil()\n" } });
  assert.equal(ended.status, 200);
  assert.equal(x.w.host.pulls.length, 0);
  assert.deepEqual(Object.keys(x.repo.branches), []);
  assert.match(x.jobs()[0].said, /changed other files than package\.json and package-lock\.json/);
});

test("a group names the package that needs a person, and ends with no pull request", async () => {
  const x = await world();
  await x.approve(LOCK_PART);
  const { ended } = await runJob(x.w, { outcome: "unkept", extra: { quote: "latest", package: "minimist" } });
  assert.equal(ended.status, 200);
  const [row] = x.jobs();
  assert.equal(row.state, "failed");
  assert.ok(row.said.startsWith('package.json gives minimist as "latest".'), row.said); // the package the job named, one of the job's own
  // a name that is not one of the job's own is not taken: the first package is named
  const y = await world();
  await y.approve(LOCK_PART);
  await runJob(y.w, { outcome: "unkept", extra: { quote: "x", package: "express" } });
  assert.ok(y.jobs()[0].said.startsWith('package.json gives lodash as "x".'));
  // the call's body is bounded and in form
  const z = await world();
  await z.approve(LOCK_PART);
  const sent = z.w.host.dispatches.at(-1).body.client_payload;
  assert.equal((await callSeam(z.w, "begin", { job: sent.job, code: sent.code })).status, 200);
  assert.equal((await callSeam(z.w, "end", { job: sent.job, outcome: "unkept", quote: "x", package: "p".repeat(500) })).status, 400);
});

test("the people who may approve: the owner and an admin do; a reviewer and a stranger do not, and nothing starts", async () => {
  const x = await world();
  const html = await x.page();
  const id = x.idOf(html, LOCK_PART);
  // a reviewer reads the list and has no button
  const asReviewer = (await x.w.reviewer.get(`/systems/${x.system.id}/`)).text;
  assert.ok(prepares(asReviewer) === 0 && asReviewer.includes("An owner or an admin starts it.") && !asReviewer.includes(`value="${id}"`));
  assert.equal((await x.w.reviewer.post(`/systems/${x.system.id}/fixes`, { fix: id })).status, 403);
  assert.equal((await x.w.stranger.post(`/systems/${x.system.id}/fixes`, { fix: id })).status, 404);
  assert.equal((await x.w.nobody.post(`/systems/${x.system.id}/fixes`, { fix: id })).status, 403);
  assert.equal(x.jobs().length, 0);
  // the owner makes the reviewer an admin: now the press works, and it is the admin's own
  assert.equal((await x.w.ada.post(`/systems/${x.system.id}/settings/role`, { person: String(x.w.p.storage.one("SELECT id FROM person WHERE login = 'ben'").id), role: "admin" })).status, 302);
  const asAdmin = (await x.w.reviewer.get(`/systems/${x.system.id}/`)).text;
  assert.ok(asAdmin.includes(`value="${id}"`));
  assert.ok(asAdmin.includes(`<li><a href="/systems/${x.system.id}/" aria-current="true">`) && asAdmin.includes('name="fix"')); // the shell lists the system, and the admin has the buttons
  assert.equal((await x.w.reviewer.post(`/systems/${x.system.id}/fixes`, { fix: id })).status, 302);
  assert.equal(x.jobs().length, 1);
  assert.equal(x.jobs()[0].asked_by, x.w.p.storage.one("SELECT id FROM person WHERE login = 'ben'").id);
});

test("the admin role: only the owner changes it, only between reviewer and admin, and it is written in the history", async () => {
  const x = await world();
  const ben = x.w.p.storage.one("SELECT id FROM person WHERE login = 'ben'").id;
  const ada = x.w.p.storage.one("SELECT id FROM person WHERE login = 'ada'").id;
  const role = (id) => x.w.p.storage.one("SELECT role FROM membership WHERE system_id = ? AND person_id = ?", x.system.id, id).role;
  const settings = `/systems/${x.system.id}/settings`;
  const form = (person, to) => ({ person: String(person), role: to });
  // a reviewer cannot make themselves an admin; a stranger finds nothing
  assert.equal((await x.w.reviewer.post(`${settings}/role`, form(ben, "admin"))).status, 403);
  assert.equal((await x.w.stranger.post(`${settings}/role`, form(ben, "admin"))).status, 404);
  assert.equal(role(ben), "reviewer");
  // the owner: reviewer to admin, and back
  const page = (await x.w.ada.get(settings)).text;
  assert.ok(page.includes("Make admin: ben") && !page.includes("Make reviewer: ben"));
  await x.w.ada.post(`${settings}/role`, form(ben, "admin"));
  assert.equal(role(ben), "admin");
  assert.ok((await x.w.ada.get(settings)).text.includes("Make reviewer: ben"));
  assert.ok((await x.w.reviewer.get(settings)).text.includes("Admin")); // an admin reads Settings, as a reviewer does
  assert.ok((await x.w.reviewer.get(`/systems/${x.system.id}/history`)).text.includes("Made ben an admin"));
  assert.match((await x.w.reviewer.get("/systems/")).text, /Shop|ada\/shop/); // the system is still in the admin's list
  // an admin cannot change roles, not even their own
  assert.equal((await x.w.reviewer.post(`${settings}/role`, form(ben, "reviewer"))).status, 403);
  await x.w.ada.post(`${settings}/role`, form(ben, "reviewer"));
  assert.equal(role(ben), "reviewer");
  // nobody else changes: not the owner, not an invited person, and no other word is a role
  await x.w.ada.post(`${settings}/role`, form(ada, "admin"));
  assert.equal(role(ada), "owner");
  const cy = x.w.p.storage.one("SELECT id FROM person WHERE login = 'cy'").id;
  x.member("cy", "invited");
  await x.w.ada.post(`${settings}/role`, form(cy, "admin"));
  assert.equal(x.w.p.storage.one("SELECT role FROM membership WHERE system_id = ? AND person_id = ?", x.system.id, cy).role, "invited");
  await x.w.ada.post(`${settings}/role`, form(ben, "owner"));
  assert.equal(role(ben), "reviewer");
  assert.equal(x.w.p.storage.all("SELECT * FROM membership WHERE role = 'admin'").length, 0);
});

test("a title of a group is bounded text from Seam's own file name, and a single job keeps its title", () => {
  assert.equal(prTitle({ file: "package-lock.json", packages: [{}, {}, {}] }), "Seam: move 3 packages in package-lock.json");
  assert.equal(prTitle({ name: "django", from: "2.2.0", to: "5.2.17" }), "Seam: move django from 2.2.0 to 5.2.17");
  assert.equal(recommend([], new Map(), null, true).length, 0);
  assert.equal(typeof claimPin, "function");
});

test("break: a package that an open group pull request already moves is not fixed a second time by a hand-made single press", async () => {
  const x = await world();
  await x.approve(PIN_PART); // requests and pyyaml, in one pull request
  assert.equal(x.w.host.pulls.length, 1);
  await x.w.ada.post(`/systems/${x.system.id}/findings/${x.lead("requests")}/fix`, {});
  assert.equal(x.w.host.pulls.length, 1);
  assert.equal(x.jobs().length, 1);
  assert.ok((await x.page()).includes("Seam is on it already: its state is beside it."));
  // and the other way: a single fix that is open holds its package out of a group
  const y = await world();
  await y.w.ada.post(`/systems/${y.system.id}/findings/${y.lead("pyyaml")}/fix`, {});
  assert.equal(y.w.host.pulls.length, 1);
  assert.equal(((await y.page()).match(/In 2 building blocks your system uses\./g) ?? []).length, 1); // one pin left: the pins are no group of two any more (the lock file's group is the one)
  const d = JSON.parse(y.jobs()[0].detail);
  assert.equal(d.name, "pyyaml");
});
