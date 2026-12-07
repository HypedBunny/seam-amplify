// Incidents (SEAM-APP (4)): a finding filed as an issue in the system's own repository, by its
// owner, with a token of that one repository that writes issues and nothing else; one issue for one
// finding, never two; and never a secret's value. Against the made-up host. No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { REPOSITORY_APP } from "../src/facts.js";
import { CLAIM_MS, claimFindings, FILE_ALL_MOST, issueBody, issueTitle, plain } from "../src/issues.js";
import { WORKER, connect, makeApp, madeUpAdvisories, madeUpHost, runScans, sbom, setUp } from "./madeuphost.mjs";
import { plane, signedIn } from "./plane.mjs";

async function scanned(w, before = () => {}) {
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  before(w);
  await connect(w);
  await runScans(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  return system;
}

const rows = (w, system) => w.p.storage.all("SELECT * FROM finding WHERE system_id = ? ORDER BY rank DESC, key", system.id);

test("Open an issue files one issue in the system's repository, with a token that writes issues and nothing else, and the page shows its link", async () => {
  const w = await setUp();
  const system = await scanned(w);
  const [critical] = rows(w, system);
  const minted = w.host.minted.length;
  const answer = await w.ada.post(`/systems/${system.id}/findings/${critical.id}/issue`, {});
  assert.equal(answer.headers.get("location"), `/systems/${system.id}/#entry-${critical.id}`); // SEAM-UX-1: the page opens at the problem
  assert.equal(w.host.issued.length, 1);
  const issue = w.host.issued[0];
  assert.equal(issue.repository, "ada/shop");
  assert.deepEqual(issue.token.permissions, REPOSITORY_APP.fileIssue);
  assert.deepEqual(issue.token.repositories, ["ada/shop"]);
  assert.equal(w.host.minted.length, minted + 1);
  assert.equal(issue.title, "Seam: Critical: Prototype Pollution in lodash");
  assert.ok(issue.body.includes("**What to do:** Move lodash to version 4.17.12 or later.")); // O3: plain words
  const after = w.p.storage.one("SELECT * FROM finding WHERE id = ?", critical.id);
  assert.equal(after.issue_number, 101);
  assert.equal(after.issue_url, REPOSITORY_APP.issuePage("ada/shop", 101));
  const page = (await w.ada.get(`/systems/${system.id}/`)).text;
  assert.ok(page.includes(`Filed as issue #101 on`));
  assert.ok(page.includes(`<a href="${REPOSITORY_APP.issuePage("ada/shop", 101)}" rel="noopener noreferrer">Issue #101 on`));
  assert.ok(page.includes("opens a pull request for a person to review and merge. Seam never merges.") && page.includes("Seam opens the pull request on a branch of its own.") && !page.includes("Fix this · coming")); // SEAM-JOBS-1: no button that does nothing
});

test("a second press, or two presses at once, never file one finding twice: the second shows the link", async () => {
  const w = await setUp();
  const system = await scanned(w);
  const [critical] = rows(w, system);
  const both = await Promise.all([w.ada.post(`/systems/${system.id}/findings/${critical.id}/issue`, {}), w.ada.post(`/systems/${system.id}/findings/${critical.id}/issue`, {})]);
  for (const one of both) assert.equal(one.status, 302);
  assert.equal(w.host.issued.length, 1);
  await w.ada.post(`/systems/${system.id}/findings/${critical.id}/issue`, {});
  assert.equal(w.host.issued.length, 1);
  assert.ok((await w.ada.get(`/systems/${system.id}/`)).text.includes("That is filed already, or being filed: its link is beside it."));
  // the issue stays the finding's across the next looks
  w.p.state.now += 2 * 24 * 3600 * 1000;
  await runScans(w);
  assert.equal(w.p.storage.one("SELECT issue_number FROM finding WHERE id = ?", critical.id).issue_number, 101);
});

test("break: without the claim before the host is asked, two presses at once file the same finding twice", async () => {
  const loose = (storage, systemId, ids) => ids.map((id) => storage.one("SELECT * FROM finding WHERE id = ? AND system_id = ? AND issue_number IS NULL", id, systemId)).filter(Boolean);
  const p = await plane({ settings: WORKER, parts: { claimIssue: loose }, tuning: { SEAM_HOST_TIMEOUT_MS: 200 } });
  const host = madeUpHost();
  const advisories = madeUpAdvisories();
  host.now = () => p.state.now;
  p.context.fetch = (address, init) => (address.startsWith("https://api.osv.dev") ? advisories.fetch(address, init) : host.fetch(address, init));
  const w = { p, host, advisories, ada: await signedIn(p, "code-of-ada") };
  const system = await scanned(w);
  const [critical] = rows(w, system);
  await Promise.all([w.ada.post(`/systems/${system.id}/findings/${critical.id}/issue`, {}), w.ada.post(`/systems/${system.id}/findings/${critical.id}/issue`, {})]);
  assert.equal(w.host.issued.length, 2); // what the claim stops
});

test("only the owner files: a reviewer, a stranger and nobody are refused, and the host is asked nothing", async () => {
  const w = await setUp();
  const system = await scanned(w);
  const [critical] = rows(w, system);
  w.p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, (SELECT id FROM person WHERE login = 'ben'), 'reviewer', '', 1)", system.id);
  const minted = w.host.minted.length;
  for (const who of [w.reviewer, w.stranger, w.nobody]) {
    const answer = await who.post(`/systems/${system.id}/findings/${critical.id}/issue`, {});
    assert.ok(!String(answer.headers.get("location")).startsWith(`/systems/${system.id}/`)); // not the owner's way back, with or without its anchor
    assert.ok(!String((await who.post(`/systems/${system.id}/findings/critical/issues`, {})).headers.get("location")).startsWith(`/systems/${system.id}/`));
  }
  assert.equal(w.host.issued.length, 0);
  assert.equal(w.host.minted.length, minted);
  assert.ok(!(await w.reviewer.get(`/systems/${system.id}/`)).text.includes(">Open an issue</button>"));
  // a finding of another system is not this system's to file
  assert.equal((await w.ada.post(`/systems/${w.system}/findings/${critical.id}/issue`, {})).status, 302);
  assert.equal(w.host.issued.length, 0);
});

test("File every critical problem files each critical one not filed yet, at most ten, and none twice", async () => {
  const many = Array.from({ length: 13 }, (_, at) => ["npm", "lodash", `4.17.${at % 12}`]);
  const w = await setUp();
  const system = await scanned(w, (w) => {
    w.host.repo("ada/shop").sbom = [sbom(many)];
    // thirteen versions of lodash, each its own package with its own critical finding
    w.advisories.advisories = Object.fromEntries(Array.from({ length: 13 }, (_, at) => [`GHSA-crit-${at}`, { id: `GHSA-crit-${at}`, summary: `Problem ${at}`, database_specific: { severity: "CRITICAL" }, affected: [{ package: { name: "lodash", ecosystem: "npm" }, ranges: [{ type: "SEMVER", events: [{ introduced: "0" }, { fixed: `4.17.${at % 12}.1` }] }] }] }]));
  });
  const critical = rows(w, system).filter((one) => one.severity === "critical");
  assert.ok(critical.length > FILE_ALL_MOST);
  assert.ok((await w.ada.get(`/systems/${system.id}/`)).text.includes(`File every critical problem as an issue (${FILE_ALL_MOST})`));
  await w.ada.post(`/systems/${system.id}/findings/critical/issues`, {});
  assert.equal(w.host.issued.length, FILE_ALL_MOST);
  assert.equal(new Set(w.host.issued.map((one) => one.token.token)).size, 1); // one token for the press
  await w.ada.post(`/systems/${system.id}/findings/critical/issues`, {});
  assert.equal(w.host.issued.length, critical.length);
  await w.ada.post(`/systems/${system.id}/findings/critical/issues`, {});
  assert.equal(w.host.issued.length, critical.length); // nothing left: none twice
  assert.equal(new Set(w.host.issued.map((one) => one.title)).size, critical.length);
});

test("issues switched off, access taken away, or a host that fails: nothing is kept as filed, and the words say why", async () => {
  const w = await setUp();
  const system = await scanned(w);
  const [critical] = rows(w, system);
  w.host.repo("ada/shop").issues = false;
  await w.ada.post(`/systems/${system.id}/findings/${critical.id}/issue`, {});
  assert.ok((await w.ada.get(`/systems/${system.id}/`)).text.includes("Issues are switched off for this repository on"));
  assert.equal(w.p.storage.one("SELECT issue_number FROM finding WHERE id = ?", critical.id).issue_number, null);
  w.host.repo("ada/shop").issues = true;
  w.host.mode = "down";
  await w.ada.post(`/systems/${system.id}/findings/${critical.id}/issue`, {});
  w.host.mode = "plain";
  assert.equal(w.p.storage.one("SELECT issue_number FROM finding WHERE id = ?", critical.id).issue_number, null);
  assert.ok((await w.ada.get(`/systems/${system.id}/`)).text.includes("Nothing was filed; try again."));
  w.host.gone.add("11");
  await w.ada.post(`/systems/${system.id}/findings/${critical.id}/issue`, {});
  assert.ok(w.p.storage.one("SELECT access_lost FROM system WHERE id = ?", system.id).access_lost !== null);
  assert.equal(w.host.issued.length, 0);
});

test("the incident is in a founder's words, and an advisory's text cannot mention anyone, link or mark up the issue", () => {
  const finding = { severity: "high", title: "Bad @team thing [click](https://evil.example.com)", what: "x <script>alert(1)</script> @someone **bold**", why: "Why.", fix: "Move x to version 1.2.3 or later.", place: "package-lock.json", source: "the open advisory database (OSV)", first_seen: Date.UTC(2026, 10, 20) };
  const body = issueBody(finding);
  assert.ok(body.startsWith("**Seam found a security problem in this repository.**"));
  assert.ok(body.includes("**How serious:** High. Found by Seam in the open advisory database (OSV), first on 20 Nov 2026."));
  assert.ok(!/@[a-z]/.test(body) && !body.includes("<script>") && !body.includes("**bold**"));
  assert.ok(!/@[a-z]/.test(issueTitle(finding)) && issueTitle(finding).startsWith("Seam: High: "));
  assert.ok(!plain("see https://evil.example.com").includes("https://"));
  assert.ok(issueTitle({ ...finding, title: "t".repeat(500) }).length <= 200);
  assert.equal(issueTitle({ ...finding, title: "a_b *c* [d]" }), "Seam: High: a_b *c* [d]"); // POLISH-1: a title is plain text, never escaped
});

test("a secret's issue names its kind and its file, never its value", async () => {
  const value = ["made-up", "secret", "value", "987654321"].join("-");
  const w = await setUp();
  const system = await scanned(w, (w) => (w.host.repo("ada/shop").secrets = [{ number: 3, secret_type_display_name: "Stripe API Key", secret: value, first_location_detected: { path: "config/app.php" } }]));
  const secret = rows(w, system).find((one) => one.kind === "secret");
  await w.ada.post(`/systems/${system.id}/findings/${secret.id}/issue`, {});
  const issue = w.host.issued[0];
  assert.ok(issue.title.includes("Stripe API Key") && issue.body.includes("config/app.php"));
  assert.ok(!issue.title.includes(value) && !issue.body.includes(value));
});

test("a claim of a filing that never ended may be taken again after a while, and not before", async () => {
  const w = await setUp();
  const system = await scanned(w);
  const [critical] = rows(w, system);
  assert.equal(claimFindings(w.p.storage, system.id, [critical.id], 1000000).length, 1); // claimed: the object stopped before the host answered
  assert.equal(claimFindings(w.p.storage, system.id, [critical.id], 1000000 + CLAIM_MS - 1).length, 0);
  assert.equal(claimFindings(w.p.storage, system.id, [critical.id], 1000000 + CLAIM_MS + 1).length, 1);
  w.p.storage.run("UPDATE finding SET issue_number = 7 WHERE id = ?", critical.id);
  assert.equal(claimFindings(w.p.storage, system.id, [critical.id], 1e13).length, 0); // filed: never again
  assert.equal(claimFindings(w.p.storage, system.id + 1, [critical.id], 1e13).length, 0);
});

// O3 (SEAM-JOBS-1): the issue's text reads as plain words, and still no link, mention or markup can start.
test("O3: a version and a list-like line read as plain words; no autolink, mention or markup can start", () => {
  assert.equal(plain("Move django to version 5.2.17 or later."), "Move django to version 5.2.17 or later.");
  assert.equal(plain("- a + b - 1. c"), "- a + b - 1. c");
  for (const [text, never] of [["see https://evil.example.com", "https://"], ["see www.evil.example.com", "www."], ["hello @team", "@t"], ["**bold** _it_ `code` [x](y) <b> #1 ~~s~~", "**"], ["![i](z)", "!["]]) assert.ok(!plain(text).includes(never), text);
  assert.equal(plain("[x](y)"), "\\[x\\](y)");
});

// SEAM-JOBS-1, slice 2 (F1, found at the real host): a round bracket is plain in the host's text. It
// starts markup only as the address part of a link, right after "]", and every "[" and "]" stays escaped.
test("F1: round brackets read as plain words, and still no link can start from them", () => {
  assert.equal(plain("Prototype Pollution in lodash (OSV)"), "Prototype Pollution in lodash (OSV)");
  for (const text of ["[x](https://evil.example.com)", "![i](z)", "[x] (y)", "x](y)"]) assert.ok(!/(^|[^\\])\]\(/.test(plain(text)) && !plain(text).includes("://"), text);
});
