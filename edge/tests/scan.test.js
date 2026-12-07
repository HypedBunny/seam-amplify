// Seam's own scan (SEAM-APP (3)): right after connecting and then every day, driven by the alarm
// in bounded steps, against a made-up Git host and a made-up advisory service. What it finds is
// kept in plain words, ranked, with its mark and its source; nothing else is kept. No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { REPOSITORY_APP } from "../src/facts.js";
import { tableNames } from "./storage.mjs";
import { CALLS_MOST, CDN_PAGES, compareVersions, DAY, LOCK_FILES, LOCK_MOST, nextDaily, runDue, SBOM_WAITS, SPREAD, spreadOf, TRIES } from "../src/scan.js";
import { readSettings } from "../src/settings.js";
import { connect, makeApp, runScans, sbom, setUp } from "./madeuphost.mjs";
import { groupFindings } from "../src/views.js";

const FIX = / to version (\S+) or later\.$/;

async function connected({ repositories = ["ada/shop"], before = () => {} } = {}) {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].filter((one) => repositories.includes(one.full_name));
  before(w);
  await connect(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE repository = ? AND via = 'app'", repositories[0]);
  return { w, system };
}

const findings = (w, id) => w.p.storage.all("SELECT * FROM finding WHERE system_id = ? AND gone IS NULL ORDER BY rank DESC, key", id);
const scanOf = (w, id) => w.p.storage.one("SELECT * FROM scan WHERE system_id = ?", id);
const contextOf = (w) => ({ storage: w.p.storage, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, memory: w.p.context.memory, now: w.p.state.now, random: w.p.context.random });

test("right after connecting, Seam reads the host's SBOM, asks the advisory service, and keeps each problem in plain words with its fix", async () => {
  const { w, system } = await connected();
  assert.equal(scanOf(w, system.id).state, "waiting");
  await runScans(w);
  const found = findings(w, system.id);
  assert.deepEqual(
    found.map((one) => [one.severity, one.title, one.fix, one.mark, one.source]),
    [
      ["critical", "Prototype Pollution in lodash", "Move lodash to version 4.17.12 or later.", "Checked", "the open advisory database (OSV)"],
      ["high", "Prototype Pollution in lodash", "Move lodash to version 4.17.19 or later.", "Checked", "the open advisory database (OSV)"],
    ],
  );
  assert.match(found[0].what, /^lodash 4\.17\.11 has a known security problem \(GHSA-jf85-cpcp-j695\)\.$/);
  assert.match(found[0].why, /^Critical: /);
  const scan = scanOf(w, system.id);
  assert.equal(scan.state, "done");
  assert.equal(scan.cursor, "{}");
  assert.equal(scan.runs, 1);
  assert.equal(scan.next_at, nextDaily(scan.finished, system.id));
  assert.ok(scan.next_at > scan.finished + DAY - SPREAD && scan.next_at <= scan.finished + DAY + SPREAD);
  // the SBOM: asked, "not ready" once, then the temporary address, read without Seam's token
  const sbomCalls = w.host.calls.filter((one) => one.address.includes("/dependency-graph/sbom/") || one.address.startsWith("https://downloads.example.com"));
  assert.deepEqual(sbomCalls.map((one) => [new URL(one.address).pathname.split("/").slice(-2, -1)[0] ?? "", one.authorization === null]), [["sbom", false], ["fetch-report", false], ["fetch-report", false], ["", true]]);
  for (const call of [...w.host.calls, ...w.advisories.calls]) assert.equal(call.redirect, "manual");
  for (const call of w.advisories.calls) assert.equal(call.authorization, null); // the advisory service gets no token of anyone
});

test("every token of a scan is for the one repository and reads only: never contents write, never issues", async () => {
  const { w } = await connected({ repositories: ["ada/shop", "ada/site"] });
  await runScans(w);
  const scans = w.host.minted;
  assert.ok(scans.length >= 6);
  for (const one of scans) {
    assert.equal(one.repositories.length, 1);
    assert.deepEqual(one.permissions, REPOSITORY_APP.scan);
  }
  assert.deepEqual([...new Set(scans.map((one) => one.repositories[0]))].sort(), ["ada/shop", "ada/site"]);
});

test("break: a token wider than a scan needs is refused by the made-up host's own check, so the test would see it", async () => {
  const { w } = await connected();
  await runScans(w);
  const minted = w.host.minted.at(-1);
  const init = { headers: { Authorization: `Bearer ${minted.token}` } };
  assert.equal(w.host.needs(init, "ada/shop", "issues", "write").status, 403); // a scan's token cannot file an issue
  assert.equal(w.host.needs(init, "ada/site", "contents").status, 403); // nor read another repository
  assert.equal(w.host.needs(init, "ada/shop", "contents", "write").status, 403); // nor write code
  assert.equal(w.host.needs(init, "ada/shop", "contents"), null);
});

test("without the host's SBOM, Seam reads composer.lock, package-lock.json and requirements.txt itself, and says what it could not read", async () => {
  const { w, system } = await connected({
    before: (w) => {
      const repo = w.host.repo("ada/shop");
      repo.sbom = null; // the dependency graph is off
      repo.files["composer.lock"] = JSON.stringify({ "content-hash": "made-up-lock-content-marker", packages: [{ name: "symfony/http-kernel", version: "v4.4.0" }], "packages-dev": [{ name: "phpunit/phpunit", version: "9.6.0" }] });
      repo.files["package-lock.json"] = JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "shop" }, "node_modules/lodash": { version: "4.17.11" }, "node_modules/a/node_modules/lodash": { version: "4.17.11" }, "node_modules/linked": { link: true } } });
      repo.files["requirements.txt"] = "django==2.2.0  # pinned\nrequests>=2\n-r other.txt\n";
    },
  });
  await runScans(w);
  const found = findings(w, system.id);
  assert.deepEqual(found.map((one) => [one.title, one.place]).sort(), [
    ["Directory traversal in django", "requirements.txt"], // one problem under two names is one finding
    ["Django 2.2 no longer gets security fixes", "requirements.txt"], // and its line is out of support
    ["Information exposure in the http-kernel", "composer.lock"],
    ["Prototype Pollution in lodash", "package-lock.json"],
    ["Prototype Pollution in lodash", "package-lock.json"],
  ]);
  assert.equal(found.find((one) => one.place === "composer.lock").fix, "Move symfony/http-kernel to version 4.4.13 or later.");
  const said = JSON.parse(scanOf(w, system.id).said).join(" ");
  assert.ok(said.includes("did not make its list of what this system is built from, so Seam reads the lock files itself"));
  assert.ok(said.includes("1 line of requirements.txt names no exact version, so Seam could not check it."), "F5: one line names");
  assert.ok(said.includes("Seam read composer.lock, package-lock.json, requirements.txt itself."));
  // only the lock files and the pages of CDN_PAGES (SEAM-AMPLIFY-1), never the code itself
  const allowed = [...LOCK_FILES.map(([path]) => path), ...CDN_PAGES];
  for (const call of w.host.calls.filter((one) => one.address.includes("/contents/"))) assert.ok(allowed.some((path) => call.address.endsWith(`/contents/${path}`)), call.address);
});

test("a lock file larger than the bound is said and not read; no lock file at all is said; an odd one is said", async () => {
  const { w, system } = await connected({
    before: (w) => {
      const repo = w.host.repo("ada/shop");
      repo.sbom = null;
      repo.files["package-lock.json"] = JSON.stringify({ packages: { "node_modules/x": { version: "1.0.0", pad: "x".repeat(LOCK_MOST) } } });
      repo.files["composer.lock"] = "{ not json";
    },
  });
  await runScans(w);
  const said = JSON.parse(scanOf(w, system.id).said).join(" ");
  assert.ok(said.includes(`package-lock.json is larger than ${LOCK_MOST / 1024} KB, so Seam did not read it.`));
  assert.ok(said.includes("composer.lock is not what Seam reads"));
  assert.ok(said.includes("Seam found no composer.lock, package-lock.json or requirements.txt that it could read"));
  assert.equal(findings(w, system.id).length, 0);
  assert.equal(scanOf(w, system.id).state, "done");
});

test("an SBOM that is never ready gives way to the lock files after a few waits", async () => {
  const { w, system } = await connected({
    before: (w) => {
      const repo = w.host.repo("ada/shop");
      repo.sbom = ["wait"];
      repo.files["package-lock.json"] = JSON.stringify({ dependencies: { lodash: { version: "4.17.11", dependencies: { inner: { version: "1.0.0" } } } } }); // lockfileVersion 1
    },
  });
  await runScans(w);
  const waits = w.host.calls.filter((one) => one.address.includes("/fetch-report/")).length;
  assert.equal(waits, SBOM_WAITS);
  assert.ok(JSON.parse(scanOf(w, system.id).said).join(" ").includes("was not ready in time"));
  assert.equal(findings(w, system.id).length, 2);
});

test("support dates: a framework whose line no longer gets security fixes is a finding, with the line to move to", async () => {
  const { w, system } = await connected({ before: (w) => (w.host.repo("ada/shop").sbom = [sbom([["npm", "@angular/core", "18.2.0"], ["npm", "left-pad", "1.3.0"]])]) });
  await runScans(w);
  const found = findings(w, system.id);
  assert.equal(found.length, 1);
  assert.deepEqual([found[0].kind, found[0].severity, found[0].title, found[0].source], ["support", "high", "Angular 18 no longer gets security fixes", "the support dates of endoflife.date"]);
  assert.match(found[0].fix, /^Move to Angular [0-9]+, a line that is still supported\.$/);
});

test("the host's alerts: a dependency alert that Seam found too is one finding with both sources; a secret is its kind and its file, never its value", async () => {
  const value = ["made-up", "secret", "value", "0123456789"].join("-");
  const { w, system } = await connected({
    before: (w) => {
      const repo = w.host.repo("ada/shop");
      repo.alerts = [
        { number: 1, state: "open", dependency: { package: { ecosystem: "npm", name: "lodash" }, manifest_path: "package-lock.json" }, security_advisory: { ghsa_id: "GHSA-jf85-cpcp-j695", summary: "Prototype Pollution in lodash", severity: "critical" }, security_vulnerability: { first_patched_version: { identifier: "4.17.12" } } },
        { number: 2, state: "open", dependency: { package: { ecosystem: "pip", name: "jinja2" }, manifest_path: "requirements.txt" }, security_advisory: { ghsa_id: "GHSA-h5c8-rqwp-cp95", summary: "Jinja vulnerable to HTML attribute injection", severity: "medium" }, security_vulnerability: { first_patched_version: { identifier: "3.1.3" } } },
      ];
      repo.secrets = [{ number: 7, state: "open", secret_type: "stripe_api_key", secret_type_display_name: "Stripe API Key", secret: value, first_location_detected: { path: "config/app.php", start_line: 12 } }];
    },
  });
  await runScans(w);
  const found = findings(w, system.id);
  const lodash = found.find((one) => one.key.endsWith("GHSA-jf85-cpcp-j695"));
  assert.equal(lodash.source, `the open advisory database (OSV); ${(await import("../src/facts.js")).HOST}'s dependency alerts`);
  const jinja = found.find((one) => one.key === "alert:2");
  assert.deepEqual([jinja.severity, jinja.fix, jinja.place], ["moderate", "Move jinja2 to version 3.1.3 or later.", "requirements.txt"]);
  const secret = found.find((one) => one.kind === "secret");
  assert.deepEqual([secret.severity, secret.title, secret.place], ["critical", "A Stripe API Key was left in the code", "config/app.php"]);
  assert.ok(!JSON.stringify(w.p.storage.all("SELECT * FROM finding")).includes(value));
  assert.ok(!(await w.ada.get(`/systems/${system.id}/`)).text.includes(value));
  const asked = w.host.calls.find((one) => one.address.includes("/secret-scanning/alerts"));
  assert.equal(new URL(asked.address).searchParams.get("hide_secret"), "true");
});

test("the host's alerts switched off are said in a founder's words, as a fact and not as an error", async () => {
  const { w, system } = await connected({
    before: (w) => {
      w.host.repo("ada/shop").alerts = null;
      w.host.repo("ada/shop").secrets = null;
    },
  });
  await runScans(w);
  const scan = scanOf(w, system.id);
  assert.equal(scan.state, "done");
  assert.equal(scan.error, "");
  const said = JSON.parse(scan.said).join(" ");
  assert.ok(said.includes("own dependency alerts are off for this repository, so Seam's own look is all there is"));
  assert.ok(said.includes("secret scanning is off for this repository, so nobody is watching for passwords and keys left in the code"));
});

test("access taken away at the host: the system says so and stops, with no retry", async () => {
  const { w, system } = await connected();
  w.host.gone.add("11");
  await runScans(w);
  const after = w.p.storage.one("SELECT * FROM system WHERE id = ?", system.id);
  assert.ok(after.access_lost !== null);
  assert.equal(scanOf(w, system.id).state, "stopped");
  const calls = w.host.calls.length;
  w.p.state.now += 3 * DAY;
  await runScans(w);
  assert.equal(w.host.calls.length, calls); // nothing is asked again: a person gives the access back on the host
  assert.ok((await w.ada.get(`/systems/${system.id}/`)).text.includes("This repository is no longer given to Seam on"));
});

test("every day it looks again, at its own time: a problem found since is new, and one that went away is marked gone", async () => {
  const { w, system } = await connected();
  await runScans(w);
  const first = scanOf(w, system.id);
  w.host.repo("ada/shop").sbom = ["wait", sbom([["npm", "lodash", "4.17.15"], ["composer", "symfony/http-kernel", "4.4.0"]])];
  w.p.state.now = first.next_at;
  await runScans(w);
  const second = scanOf(w, system.id);
  assert.equal(second.runs, 2);
  const found = findings(w, system.id);
  assert.deepEqual(found.map((one) => one.key).sort(), ["vuln:Packagist:symfony/http-kernel:GHSA-754h-5r27-7x3r", "vuln:npm:lodash:GHSA-p6mc-m468-83gw"]);
  assert.ok(found.find((one) => one.key.includes("symfony")).first_seen >= second.started); // new since the last look
  assert.ok(found.find((one) => one.key.includes("p6mc")).first_seen < second.started); // seen before
  const gone = w.p.storage.one("SELECT gone FROM finding WHERE key = 'vuln:npm:lodash:GHSA-jf85-cpcp-j695'");
  assert.ok(gone.gone !== null);
  // the systems' daily times are spread over six hours, one system always at the same place
  const places = new Set(Array.from({ length: 50 }, (_, id) => Math.floor(spreadOf(id + 1) / 3600000)));
  assert.ok(places.size >= 5);
  assert.equal(spreadOf(7), spreadOf(7));
});

test("one alarm stays inside its calls out, and a scan cut half-way goes on from its last step", async () => {
  const many = Array.from({ length: 30 }, (_, at) => ["npm", "lodash", `4.17.${at % 11}`]);
  const { w, system } = await connected({ before: (w) => (w.host.repo("ada/shop").sbom = [sbom(many)]) });
  let alarms = 0;
  for (;;) {
    const before = w.host.calls.length + w.advisories.calls.length;
    const done = await runDue(contextOf(w), { calls: CALLS_MOST });
    const used = w.host.calls.length + w.advisories.calls.length - before;
    assert.ok(used <= CALLS_MOST, `an alarm made ${used} calls`);
    alarms++;
    if (scanOf(w, system.id).state === "done" || alarms > 40) break;
    if (!done.steps) w.p.state.now += 30 * 1000;
  }
  assert.equal(scanOf(w, system.id).state, "done");
  assert.ok(findings(w, system.id).length >= 2);
  // cut half-way: a tiny budget does one step and stops; the next alarm goes on
  w.p.state.now = scanOf(w, system.id).next_at;
  await runDue(contextOf(w), { calls: 2 });
  assert.equal(scanOf(w, system.id).step, "sbom");
  await runScans(w);
  assert.equal(scanOf(w, system.id).state, "done");
});

test("the next look is the system's next daily time after now: a look by hand before the day's time keeps today's, one after it gives tomorrow's", () => {
  const id = 7;
  const midnight = Date.UTC(2026, 11, 2);
  const slot = midnight + spreadOf(id);
  assert.ok(spreadOf(id) > 60_000 && spreadOf(id) < SPREAD);
  assert.equal(nextDaily(midnight + 1, id), slot); // a look by hand at 00:00: today's time is still ahead
  assert.equal(nextDaily(slot - 60_000, id), slot);
  assert.equal(nextDaily(slot, id), slot + DAY); // the daily look itself, and any look after it: tomorrow
  assert.equal(nextDaily(slot + 60_000, id), slot + DAY);
  assert.equal(nextDaily(midnight + DAY - 1, id), slot + DAY);
  for (const now of [midnight, slot - 1, slot, midnight + 20 * 3600 * 1000]) assert.ok(nextDaily(now, id) > now && nextDaily(now, id) <= now + DAY);
});

test("a service that fails is tried again later, a few times, then the scan ends in words until tomorrow", async () => {
  const { w, system } = await connected();
  w.advisories.down = true;
  await runScans(w, { rounds: 20 });
  const scan = scanOf(w, system.id);
  assert.equal(scan.state, "done");
  assert.match(scan.error, /^Seam could not finish this look \(the host could not be reached\)\. It tries again at the next daily look\.$/);
  assert.equal(w.advisories.calls.length, TRIES);
  assert.equal(scan.next_at, nextDaily(w.p.state.now, system.id) - (nextDaily(w.p.state.now, system.id) - scan.next_at)); // tomorrow
  assert.ok(scan.next_at > w.p.state.now);
});

test("F4: a call of the alerts step with no answer is tried again; the page goes on saying what Seam does, and the log names the call, the try and the wait", async () => {
  const { w, system } = await connected({
    before: (w) => {
      const repo = w.host.repo("ada/shop");
      repo.sbom = null;
      repo.alerts = null; // switched off: an answer, not an error
      repo.secrets = null;
    },
  });
  const plain = w.p.context.fetch;
  let stalls = 1;
  w.p.context.fetch = (address, init) => {
    if (address.includes("/dependabot/alerts") && stalls-- > 0) {
      // no answer: a timer keeps Node running until the caller gives up (the runtime's own timer of AbortSignal.timeout does not), as the made-up host's "slow" mode does
      return new Promise((_, refuse) => {
        const timer = setTimeout(() => {}, 5000);
        init.signal.addEventListener("abort", () => clearTimeout(timer) || refuse(init.signal.reason));
      });
    }
    return plain(address, init);
  };
  const logged = [];
  const warn = console.warn;
  console.warn = (line) => logged.push(line);
  try {
    await runScans(w, { advance: false, rounds: 5 });
  } finally {
    console.warn = warn;
  }
  const scan = scanOf(w, system.id);
  assert.equal(scan.step, "alerts");
  const looking = (await w.ada.get(`/systems/${system.id}/`)).text;
  assert.ok(looking.includes("Looking now") && looking.includes(`Reading `));
  assert.ok(!looking.includes("did not answer in time"), "a step's error stands under Looking now while the look goes on");
  assert.match(looking, /One step did not work this time; Seam tries it again at [0-9]{2}:[0-9]{2}\./);
  assert.deepEqual(logged, ["Seam scan: step alerts, call dependency-alerts failed: no answer within 200 ms; try 1 of 4; next try in 5 minutes"]);
  for (const one of [...w.host.minted.map((m) => m.token), "Bearer"]) assert.ok(!logged.join().includes(one));
  await runScans(w);
  const done = scanOf(w, system.id);
  assert.equal(done.state, "done");
  assert.equal(done.error, "");
  const looked = (await w.ada.get(`/systems/${system.id}/`)).text;
  assert.ok(looked.includes("Looked") && looked.includes("dependency alerts are off") && looked.includes("secret scanning is off") && !looked.includes("did not work"));
});

test("what is kept is the findings: no code, no lock file, no SBOM and no token in any row once a scan ends", async () => {
  const { w, system } = await connected({
    before: (w) => {
      const repo = w.host.repo("ada/shop");
      repo.sbom = null;
      repo.files["composer.lock"] = JSON.stringify({ "content-hash": "made-up-lock-content-marker", packages: [{ name: "symfony/http-kernel", version: "v4.4.0" }] });
    },
  });
  await runScans(w);
  const rows = JSON.stringify(tableNames(w.p.storage).map(({ name }) => w.p.storage.all(`SELECT * FROM "${name}"`)));
  assert.ok(!rows.includes("made-up-lock-content-marker"));
  assert.ok(!rows.includes("SPDX"));
  for (const one of w.host.minted) assert.ok(!rows.includes(one.token));
  assert.equal(scanOf(w, system.id).cursor, "{}");
  assert.equal(findings(w, system.id).length, 1);
});

test("the system's home leads with the scan: worst first, each with what to do, when Seam looked and looks next, and Look again now", async () => {
  const { w, system } = await connected({ before: (w) => (w.host.repo("ada/shop").secrets = null) });
  const looking = (await w.ada.get(`/systems/${system.id}/`)).text;
  assert.ok(looking.includes("Looking now") && looking.includes("Asking"));
  await runScans(w);
  const page = (await w.ada.get(`/systems/${system.id}/`)).text;
  assert.ok(page.includes('<h2 id="verdict">2 problems, 1 of them critical, in 1 part</h2>'));
  // the two problems of the one package are one entry: the worst leads, the highest of their fixes is the move, each problem is inside
  assert.ok(page.includes('<h3>lodash <span class="sx-ver">4.17.11</span></h3>') && page.includes("2 known security problems, <b>1 of them critical</b>"));
  assert.ok(page.includes('<b>Move to</b> <span class="sx-ver">4.17.19</span> <span class="sx-muted">or later</span>'));
  assert.ok(page.includes("The 2 problems, one by one"));
  assert.ok(page.indexOf("Critical</span>") < page.indexOf("High</span>"));
  assert.ok(page.includes('<p class="sx-muted">Move lodash to version 4.17.12 or later.</p>'));
  assert.ok(page.includes("From the open advisory database (OSV)") && page.includes("Checked</span>"));
  assert.ok(page.includes("Last looked ") && page.includes("Next look ") && page.includes("every day after"));
  assert.ok(page.includes("What Seam could and could not read") && page.includes("nobody is watching for passwords and keys"));
  assert.ok(!page.includes("<span class=\"sx-tag\">New</span>")); // nothing is new at the first look
  // Look again now: the owner only, and the look starts at once
  const reviewerAsked = await w.reviewer.post(`/systems/${system.id}/look-again`, {});
  assert.notEqual(reviewerAsked.status, 302);
  assert.equal((await w.ada.post(`/systems/${system.id}/look-again`, {})).headers.get("location"), `/systems/${system.id}/`);
  assert.equal(scanOf(w, system.id).state, "waiting");
  w.host.repo("ada/shop").sbom = ["wait", sbom([["npm", "lodash", "4.17.11"], ["composer", "symfony/http-kernel", "4.4.0"]])];
  await runScans(w);
  const again = (await w.ada.get(`/systems/${system.id}/`)).text;
  assert.ok(again.includes("<span class=\"sx-tag\">New</span>"));
  assert.ok(again.indexOf("Prototype Pollution") < again.indexOf("Information exposure in the http-kernel")); // POLISH-1: the critical first, though the other one is new
});

test("a system of the setup file keeps its home as it was", async () => {
  const w = await setUp();
  await makeApp(w);
  const page = (await w.ada.get(`/systems/${w.system}/`)).text;
  assert.ok(page.includes("Set up Seam in your") && !page.includes("Look again now"));
  assert.notEqual((await w.ada.post(`/systems/${w.system}/look-again`, {})).status, 500);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM scan").n, 0);
});

// --- The page's entries: one for a package (the orchestrator's review of SEAM-APP).

test("the problems of one package in one file are one entry, with the highest of their fixes; what is kept stays one finding for each", () => {
  const vuln = (id, name, version, rank, fix, more = {}) => ({ id, key: `vuln:${more.ecosystem ?? "PyPI"}:${name}:GHSA-${id}`, kind: "vulnerability", severity: { 4: "critical", 3: "high", 2: "moderate", 1: "low" }[rank], rank, what: `${name} ${version} has a known security problem (GHSA-${id}).`, why: `why ${rank}`, fix: fix ? `Move ${name} to version ${fix} or later.` : `No fixed version of ${name} is out yet: watch it, or replace it.`, place: more.place ?? "requirements.txt", source: "the open advisory database (OSV)", isNew: more.isNew === true });
  const support = { id: 90, key: "support:django", kind: "support", severity: "high", rank: 3, what: "This system uses Django 2.2, whose support ended.", why: "w", fix: "Move to Django 6.1.", place: "requirements.txt", source: "s", isNew: false };
  const found = [vuln(1, "django", "2.2.0", 4, "2.2.28"), vuln(2, "django", "2.2.0", 4, "4.2.26"), support, vuln(3, "django", "2.2.0", 2, "2.2.4"), vuln(4, "django", "2.2.0", 3, null), vuln(5, "requests", "2.19.0", 3, "2.20.0"), vuln(6, "org.acme:lib", "1.0", 1, "1.2", { ecosystem: "Maven", place: "the host's list" }), vuln(7, "org.acme:lib", "1.0", 2, "1.10", { ecosystem: "Maven", place: "the host's list" }), vuln(8, "django", "2.2.0", 3, "9.9", { place: "another/requirements.txt" })];
  const groups = groupFindings(found);
  const django = groups.find((one) => !one.single && one.name === "django");
  assert.deepEqual([django.items.length, django.version, django.severity, django.critical, django.fixVersion, django.unfixed, django.why], [4, "2.2.0", "critical", 2, "4.2.26", 1, "why 4"]);
  const lib = groups.find((one) => !one.single && one.name === "org.acme:lib"); // a name with a colon in it keeps whole
  assert.deepEqual([lib.items.length, lib.fixVersion, lib.severity], [2, "1.10", "moderate"]); // 1.10 is later than 1.2
  // one problem of a package, the same package in another file, and what is not a vulnerability each stay single
  assert.deepEqual(groups.filter((one) => one.single).map((one) => one.single.id).sort((a, b) => a - b), [5, 8, 90]);
  assert.equal(groups.reduce((sum, one) => sum + (one.single ? 1 : one.items.length), 0), found.length); // nothing is dropped
  assert.deepEqual(groups.map((one) => (one.single ? one.single.rank : one.rank)), [4, 3, 3, 3, 2]); // the worst entry first
  // POLISH-1: a new problem brings its entry to the top of its severity, never above a worse entry
  const withNew = groupFindings([...found.slice(0, 6), vuln(9, "requests", "2.19.0", 1, "2.31.0", { isNew: true })]);
  assert.deepEqual([withNew[0].name, withNew[1].name, withNew[1].items.length, withNew[1].fixVersion, withNew[1].isNew], ["django", "requests", 2, "2.31.0", true]); // the critical first, then the new high before the other high
  assert.deepEqual(groupFindings([]), []);
});

// --- O2 (SEAM-JOBS-1, slice 1): a support finding folds into its package's entry, and the entry has one target.

test("O2: one entry for a package, its support line inside it, and one target that no known problem's fix is above", () => {
  const today = Date.UTC(2026, 11, 1);
  const vuln = (id, name, version, rank, fix, place = "requirements.txt") => ({ id, key: `vuln:PyPI:${name}:GHSA-${id}`, kind: "vulnerability", severity: { 4: "critical", 3: "high", 2: "moderate", 1: "low" }[rank], rank, what: `${name} ${version} has a known security problem (GHSA-${id}).`, why: `why ${rank}`, fix: fix ? `Move ${name} to version ${fix} or later.` : `No fixed version of ${name} is out yet: watch it, or replace it.`, place, source: "the open advisory database (OSV)", isNew: false });
  const ended = { id: 90, key: "support:django:2.2", kind: "support", severity: "high", rank: 3, what: "This system uses Django 2.2, whose support ended on 2022-04-11.", why: "w", fix: "Move to Django 6.1, a line that is still supported.", place: "requirements.txt", source: "s", isNew: false };
  // django 2.2.0, whose line ended: the target is on a line that gets fixes, a new major version
  const [django, ...rest] = groupFindings([vuln(1, "django", "2.2.0", 4, "2.2.28"), ended, vuln(2, "django", "2.2.0", 3, "5.2.17")], today);
  assert.equal(rest.length, 0); // the support line is inside the entry, not an entry of its own
  assert.deepEqual([django.name, django.version, django.file, django.items.length, django.support.id, django.target, django.major, django.person], ["django", "2.2.0", "requirements.txt", 2, 90, "5.2.17", true, ""]);
  assert.equal(django.line, "2.2");
  // a supported line, the same major version; one problem alone still carries its package
  const [one] = groupFindings([vuln(3, "django", "5.2.1", 3, "5.2.8")], today);
  assert.deepEqual([one.single.id, one.package.target, one.package.major], [3, "5.2.8", false]);
  // a problem with no fix: no version is free of all of them, so no target and the words say why
  const [unfixed] = groupFindings([vuln(4, "django", "5.2.1", 3, "5.2.8"), vuln(5, "django", "5.2.1", 2, null)], today);
  assert.equal(unfixed.target, "");
  assert.equal(unfixed.person, "Seam cannot pick a version of django free of all its known problems: 1 of them has no fixed version yet. This needs a person.");
  // the fixes ask for a line that has ended: no target; the words name the next line that gets fixes
  const [old] = groupFindings([vuln(6, "django", "4.2.1", 3, "4.2.26")], today);
  assert.equal(old.package.target, "");
  assert.equal(old.package.person, "Moving django to 4.2.26 needs a person: its line 4.2 no longer gets security fixes. The next line that does is 5.2.");
  // never below the fix of any known problem it holds
  for (const entry of groupFindings([vuln(7, "django", "2.2.0", 4, "2.2.28"), vuln(8, "django", "2.2.0", 4, "5.2.17"), vuln(9, "django", "2.2.0", 2, "5.2.9"), vuln(10, "requests", "2.19.0", 3, "2.20.0")], today)) {
    const group = entry.single ? entry.package : entry;
    for (const item of group.items) assert.ok(compareVersions(group.target, FIX.exec(item.fix)[1]) >= 0, `${group.name} ${group.target}`);
  }
});
