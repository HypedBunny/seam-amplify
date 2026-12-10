// The founder's way in (openspec/changes/improve-founder-ux): the landing doors, the sign-in steps, the first screen, one system for the
// repositories picked together, the line above each page, the kind of each card, the new problems and the next look, the tour and the
// demo. Made-up host and advisory service; no network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { HOST } from "../src/facts.js";
import { lookWords, verdictOf } from "../src/pages-app.js";
import { titleOf, urgencyOf } from "../src/words.js";
import { connect, makeApp, repository, runScans, sbom, setUp } from "./madeuphost.mjs";
import { signedIn } from "./plane.mjs";
import { world } from "./fixworld.mjs";
import { twoRepositories } from "./learnworld.mjs";

const visible = (page) => page.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");

async function front({ extra = {} } = {}) {
  const w = await setUp();
  w.p.context.settings = { ...w.p.context.settings, SEAM_LANDING: "1", SEAM_DEMO: "1", SEAM_LEARN: "1", ...extra };
  await makeApp(w);
  return w;
}

test("1: the landing page names what each door does", async () => {
  const w = await front();
  const page = (await w.nobody.get("/")).text;
  assert.ok(page.includes(`<a class="sx-btn sx-btn-primary" href="/try">Try it yourself now</a><p>Sign in with ${HOST}, then pick the repositories of your system. Seam starts to look at once.</p>`));
  assert.match(page, /<a class="sx-btn ln-quiet" href="\/demo">See the demo<\/a><p>A made-up bakery\. No sign-in\.<\/p>/);
});

test("2: the sign-in page gives the next steps, not the stages of the platform", async () => {
  const w = await front();
  const page = (await w.nobody.get("/try")).text;
  assert.ok(page.includes(`<h1>Sign in with ${HOST} to start.</h1>`) && page.includes("What happens next"));
  for (const step of [`Sign in with ${HOST}.`, "Pick your repositories.", "Seam looks and learns. You decide."]) assert.ok(page.includes(`<li>${step}</li>`), step); // the three steps of the first run
  for (const name of ["Sign in", "Pick your repositories", "Seam looks and learns"]) assert.ok(page.includes(name), `the first run says ${name}`);
  assert.ok(!page.includes("Learn the application"));
  assert.ok(page.includes(`Start with ${HOST}`));
});

test("3 and 4: the first screen leads with one action, and the agreement sits beside the button", async () => {
  const w = await front();
  const dee = await signedIn(w.p, "code-of-dee");
  const page = (await dee.get("/systems/")).text;
  assert.ok(page.includes("<h1>Connect your first system.</h1>"));
  for (const name of ["Sign in", "Pick your repositories", "Seam looks and learns"]) assert.ok(page.includes(`>${name}</li>`), name);
  assert.equal(page.split("sx-btn-primary").length - 1, 1);
  const agree = page.indexOf("By connecting, you agree to Seam&#x27;s") >= 0 ? page.indexOf("By connecting, you agree to Seam&#x27;s") : page.indexOf("By connecting, you agree to Seam's");
  assert.ok(agree > 0 && agree < page.indexOf("What Seam can and cannot do</summary>"));
  assert.equal(page.split("By connecting, you agree").length - 1, 1);
});

const picked = (n) => Array.from({ length: n }, (_, at) => repository(["ada/shop", "ada/web", "ada/api", "ada/jobs", "ada/docs", "ada/extra", "ada/more"][at]));

test("5: repositories picked together make one system, up to 5, when Learn is on; the rest are named", async () => {
  const w = await front();
  w.host.repositories[11] = picked(7);
  for (const one of w.host.repositories[11]) w.host.repo(one.full_name).sbom = null;
  const done = await connect(w);
  const systems = w.p.storage.all("SELECT id, repository FROM system WHERE via = 'app' AND removed IS NULL");
  assert.equal(systems.length, 1);
  assert.equal(done.back.headers.get("location"), `/systems/${systems[0].id}/`);
  assert.equal(w.p.storage.all("SELECT repository FROM system_repository WHERE system_id = ? AND removed IS NULL", systems[0].id).length, 5);
  const page = (await w.ada.get(done.back.headers.get("location"))).text;
  assert.ok(page.includes("Seam made one system of ada/shop, ada/web, ada/api, ada/jobs and ada/docs, and looks at it now."));
  assert.ok(page.includes("Seam did not add ada/extra, ada/more: a system holds up to 5 repositories. Connect again to start a second system."));
  assert.equal(w.p.storage.all("SELECT * FROM scan WHERE system_id = ?", systems[0].id).length, 1);
  // a second connection starts a second system with the repositories that are in none
  w.host.repositories[11] = [...w.host.repositories[11]];
  await connect(w, w.ada, { setupAction: "update" });
  assert.deepEqual(w.p.storage.all("SELECT repository FROM system WHERE via = 'app' AND removed IS NULL ORDER BY id").map((one) => one.repository), ["ada/shop", "ada/extra"]);
});

test("5: with Learn off, each repository is a system as before", async () => {
  const w = await front({ extra: { SEAM_LEARN: "0" } });
  w.host.repositories[11] = picked(3);
  await connect(w);
  assert.equal(w.p.storage.all("SELECT id FROM system WHERE via = 'app' AND removed IS NULL").length, 3);
});

test("6, 7 and 8: the home names the repositories and says that Seam learns; the pages of Your system and Settings open with the system and the page", async () => {
  const w = await front();
  w.host.repositories[11] = picked(2);
  for (const one of w.host.repositories[11]) w.host.repo(one.full_name).sbom = null;
  const done = await connect(w);
  const home = (await w.ada.get(done.back.headers.get("location"))).text;
  assert.ok(home.includes("Seam is looking at: ada/shop, ada/web."));
  assert.ok(home.includes("Next Seam learns how your system fits together."));
  await runScans(w);
  const after = (await w.ada.get(done.back.headers.get("location"))).text;
  assert.ok(after.includes("Seam is learning how your system fits together."));
  const id = done.back.headers.get("location").split("/")[2];
  assert.equal((await w.ada.get(`/systems/${id}/change`)).headers.get("location"), `/systems/${id}/#ask`); // Ask for a change is the box on Home
  const mine = (await w.ada.get(`/systems/${id}/model`)).text;
  assert.ok(mine.includes('<main class="sx-body fx fx-model">') && !mine.includes("ls-where"), "Your system is a page of Home's style, with no line above the title");
});

test("12: no graph or model word reaches the founder on the home or on Your system", async () => {
  const x = await twoRepositories();
  await x.steps();
  for (const path of [`/systems/${x.system.id}/`, `/systems/${x.system.id}/model`]) {
    const text = visible((await x.w.ada.get(path)).text);
    assert.ok(!/\b(graph|model)\b/i.test(text), `${path}: ${/.{30}\b(graph|model)\b.{30}/i.exec(text)?.[0]}`);
  }
});

test("9: each card has one quiet urgency label and a plain title, with no kind chip; the old roadmap line is gone", async () => {
  const x = await world();
  const page = await x.page();
  assert.ok(!page.includes('class="ls-kind"') && !/Package problem|End of support|CDN library/.test(page.slice(page.indexOf("<main"), page.indexOf("</main>"))));
  assert.ok(page.includes('<span class="fx-urg">Urgent</span>') && page.includes('<span class="fx-urg">Soon</span>'));
  assert.ok(page.includes("Laravel is out of support") && page.includes("Guzzle is out of support"));
  assert.ok(!page.includes("Hosting providers and threats") && !page.includes("Coming next"));
});

test("9: the urgency is Urgent, Soon or No rush; a title names no version and no advisory", () => {
  assert.deepEqual(["critical", "high", "moderate", "low", "other"].map(urgencyOf), ["Urgent", "Soon", "No rush", "No rush", "No rush"]);
  const item = (more) => ({ id: 1, kind: "vulnerability", title: "Prototype pollution", what: "", why: "", fix: "", source: "advisories", rank: 3, severity: "high", place: "package-lock.json", ...more });
  const one = (more) => ({ kind: "person", entries: [{ single: item(more) }] });
  assert.equal(titleOf(one({ kind: "support", title: "Django 2.2 no longer gets security fixes" })), "Django is out of support");
  assert.equal(titleOf(one({ kind: "support", title: "Node.js 18 stops getting security fixes on 2026-04-30" })), "Node.js will soon be out of support");
  assert.equal(titleOf(one({ place: "index.html" })), "An outdated library on one of your pages");
  assert.equal(titleOf(one({ kind: "secret", title: "A token was left in the code" })), "A token was left in the code");
  const group = { name: "lodash", version: "4.17.11", items: [item({ id: 1, rank: 4 }), item({ id: 2 })], rank: 4, place: "package-lock.json", target: "4.17.19", person: "", major: false, support: null };
  assert.equal(titleOf({ kind: "person", entries: [group] }), "2 urgent security gaps");
  assert.equal(titleOf({ kind: "person", entries: [{ ...group, items: [item({ id: 1 })], rank: 3 }] }), "1 security gap");
  // the three states of the verdict
  assert.deepEqual(verdictOf({ asks: 2, working: 1, open: 3 }), { text: "2 things are waiting for your yes.", short: "2 things are waiting for your yes.", you: true });
  assert.deepEqual([[1, 0, 0], [0, 2, 3], [0, 1, 0], [0, 0, 2], [0, 0, 0]].map(([asks, working, open]) => verdictOf({ asks, working, open }).short), ["1 thing is waiting for your yes.", "Seam is working on 2 things.", "Seam is working on 1 thing.", "Seam can fix 2 things.", "All good."]);
  assert.equal(verdictOf({ asks: 1, working: 0, open: 0 }).text, "1 thing is waiting for your yes.");
  assert.deepEqual(verdictOf({ asks: 0, working: 2, open: 3 }), { text: "Nothing needs you. Seam is working on 2 things.", short: "Seam is working on 2 things.", you: false });
  assert.deepEqual(verdictOf({ asks: 0, working: 0, open: 0 }), { text: "All good. Nothing needs you.", short: "All good.", you: false });
  assert.equal(verdictOf({ asks: 0, working: 0, open: 2 }).text, "Nothing is waiting for your yes. Seam can fix 2 things.");
});

test("the next look: the line under the verdict says when Seam looked and when it looks next, and a new problem shows as a card", async () => {
  const w = await front();
  w.host.repositories[11] = picked(1);
  w.host.repo("ada/shop").sbom = ["wait", sbom([["npm", "lodash", "4.17.15"]])];
  const done = await connect(w);
  const url = done.back.headers.get("location");
  await runScans(w);
  const first = (await w.ada.get(url)).text;
  assert.match(first, /<p>Seam checked your software today at \d\d:\d\d\. It checks again (today|tomorrow)\.<\/p>/);
  assert.ok(!first.includes("published since your last look") && !first.includes("Seam checks every day"), "one sentence says it, not three");
  w.host.repo("ada/shop").sbom = ["wait", sbom([["npm", "lodash", "4.17.11"]])];
  await w.ada.post(`${url}look-again`, {});
  await runScans(w);
  const again = (await w.ada.get(url)).text;
  assert.ok(!again.includes("published since your last look") && again.includes('<h3 class="fx-t"'));
  assert.ok(again.includes("Prototype Pollution in lodash"), "the problem is in the detail");
  assert.ok(again.includes("CVE-2019-10744")); // the public id, beside the advisory id, in the detail
});

test("lookWords says when Seam looked and when it looks next: today, tomorrow, yesterday or the date, in UTC", () => {
  const now = Date.UTC(2026, 11, 9, 10, 0);
  assert.equal(lookWords({ finished: Date.UTC(2026, 11, 9, 5, 38), next_at: Date.UTC(2026, 11, 10, 5, 38) }, now), "Seam checked your software today at 05:38. It checks again tomorrow.");
  assert.equal(lookWords({ finished: Date.UTC(2026, 11, 9, 5, 38), next_at: Date.UTC(2026, 11, 9, 20, 0) }, now), "Seam checked your software today at 05:38. It checks again today.");
  assert.equal(lookWords({ finished: Date.UTC(2026, 11, 8, 5, 38), next_at: Date.UTC(2026, 11, 12, 5, 38) }, now), "Seam checked your software yesterday at 05:38. It checks again on 12 Dec.");
  assert.equal(lookWords({ finished: Date.UTC(2026, 11, 3, 5, 38), next_at: null }, now), "Seam checked your software on 3 Dec at 05:38.");
  assert.equal(lookWords(null, now), "");
});

test("10: the how-it-works page lists the five steps, and the first step makes no promise of its own", async () => {
  const w = await front();
  const page = (await w.ada.get("/how-seam-works")).text;
  assert.equal(page.split('<li class="fx-card">').length - 1, 5);
  assert.ok(page.includes("The first line says if something waits for your yes.") && !page.includes("never changes your code by itself"));
});

test("11: the demo home lists three things to try and the door to your own repositories", async () => {
  const w = await front();
  const demo = (await w.nobody.get("/demo")).text;
  for (const step of ["Read the first line: it says if something waits for your yes.", "Press What exactly is this? on a card to see the detail.", "Open Your system to see the tools your system depends on."]) assert.ok(demo.includes(`<li>${step}</li>`), step);
  assert.ok(demo.includes('<a class="sx-btn sx-btn-primary" href="/try">Use your own repositories</a>'));
  const tryBox = demo.slice(demo.indexOf('<section class="fx-card fx-try"'), demo.indexOf("</section>", demo.indexOf('<section class="fx-card fx-try"')));
  assert.equal(tryBox.split("<li>").length - 1, 3, "at most three things to try");
  assert.ok(demo.includes('<div class="fx-demo" role="note"><p>This is the demo, with made-up data.') && tryBox.includes('<h2 class="fx-q" id="try-title">What to try</h2>'), "the banner and the box are in Home's style");
  assert.ok(!(await w.nobody.get("/demo/model")).text.includes('id="try-title"'), "what to try is on Home only");
});

test("14: the pages and texts of this change hold no em dash and no en dash", async () => {
  const { readFileSync } = await import("node:fs");
  for (const name of ["pages-app.js", "pages-fixes.js", "pages-landing.js", "pages-model.js", "views.js", "views-model.js", "understand.js", "scan.js", "words.js", "fixes.js", "shell.js", "views-fixes.js"]) {
    assert.ok(!/[–—]/.test(readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8")), name);
  }
  assert.ok(!/[–—]/.test(readFileSync(new URL("../../control/static/seam.css", import.meta.url), "utf8")), "seam.css");
});
