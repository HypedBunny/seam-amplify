// The founder's way in (openspec/changes/improve-founder-ux): the landing doors, the sign-in steps, the first screen, one system for the
// repositories picked together, the line above each page, the kind of each card, the new problems and the next look, the tour and the
// demo. Made-up host and advisory service; no network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { HOST } from "../src/facts.js";
import { nextWords } from "../src/pages-app.js";
import { kindLine } from "../src/pages-fixes.js";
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
  for (const step of [`Sign in with ${HOST}.`, "Pick the repositories of your system.", "Seam looks and learns. You decide."]) assert.ok(page.includes(`<li>${step}</li>`), step);
  assert.ok(!page.includes("Learn the application"));
  assert.ok(page.includes(`Start with ${HOST}`));
});

test("3 and 4: the first screen leads with one action, and the agreement sits beside the button", async () => {
  const w = await front();
  const dee = await signedIn(w.p, "code-of-dee");
  const page = (await dee.get("/systems/")).text;
  assert.ok(page.includes("<h1>Connect your first system.</h1>"));
  for (const name of ["Sign in", "Pick your repositories", "Seam looks and learns"]) assert.ok(page.includes(`<span class="sx-st-name">${name}</span>`), name);
  assert.equal(page.split("sx-btn-primary").length - 1, 1);
  const agree = page.indexOf("By connecting, you agree to Seam&#x27;s") >= 0 ? page.indexOf("By connecting, you agree to Seam&#x27;s") : page.indexOf("By connecting, you agree to Seam's");
  assert.ok(agree > 0 && agree < page.indexOf("What Seam can and cannot do with this access"));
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

test("6, 7 and 8: the home names the repositories and says that Seam learns; each page opens with the system and the page", async () => {
  const w = await front();
  w.host.repositories[11] = picked(2);
  for (const one of w.host.repositories[11]) w.host.repo(one.full_name).sbom = null;
  const done = await connect(w);
  const home = (await w.ada.get(done.back.headers.get("location"))).text;
  assert.ok(home.includes("Seam is looking at: ada/shop, ada/web."));
  assert.ok(home.includes("Next Seam learns how your system fits together."));
  assert.ok(home.includes('<p class="ls-where">shop · Security check</p>'));
  await runScans(w);
  const after = (await w.ada.get(done.back.headers.get("location"))).text;
  assert.ok(after.includes("Seam is learning how your system fits together."));
  const id = done.back.headers.get("location").split("/")[2];
  assert.ok((await w.ada.get(`/systems/${id}/change`)).text.includes('<p class="ls-where">shop · Ask for a change</p>'));
  assert.ok((await w.ada.get(`/systems/${id}/model`)).text.includes('<p class="ls-where">shop · Your system</p>'));
});

test("12: no graph or model word reaches the founder on the home or on Your system", async () => {
  const x = await twoRepositories();
  await x.steps();
  for (const path of [`/systems/${x.system.id}/`, `/systems/${x.system.id}/model`]) {
    const text = visible((await x.w.ada.get(path)).text);
    assert.ok(!/\b(graph|model)\b/i.test(text), `${path}: ${/.{30}\b(graph|model)\b.{30}/i.exec(text)?.[0]}`);
  }
});

test("9: each card has its kind, the line counts the kinds, and hosting and threats are Coming next without a control", async () => {
  const x = await world();
  const page = await x.page();
  assert.ok(page.includes('<span class="ls-kind">Package problem</span>') && page.includes('<span class="ls-kind">End of support</span>'));
  assert.match(page, /<p class="ls-kinds">[^<]*\d+ package problems?, \d+ end of support\. Worst first\.<\/p>/);
  const line = /<li>(?:(?!<\/li>)[^])*Hosting providers and threats(?:(?!<\/li>)[^])*<\/li>/.exec(page)?.[0] ?? "";
  assert.ok(line.includes("<b>Coming next</b>, in Look after it.") && !/<a |<button|<form/.test(line));
});

test("9: the kind line counts the cards in a fixed order, with one noun for each count", () => {
  const card = (kind, place = "package-lock.json") => ({ entries: [{ single: { kind, place, rank: 3 } }] });
  assert.equal(kindLine([card("secret"), card("vulnerability"), card("support"), card("vulnerability", "index.html"), card("vulnerability", "index.html"), card("vulnerability")]), "2 package problems, 1 end of support, 2 CDN libraries, 1 alert.");
  assert.equal(kindLine([]), "");
});

test("the next look and the new problems: the line says when, and a problem first seen in the latest look leads", async () => {
  const w = await front();
  w.host.repositories[11] = picked(1);
  w.host.repo("ada/shop").sbom = ["wait", sbom([["npm", "lodash", "4.17.15"]])];
  const done = await connect(w);
  const url = done.back.headers.get("location");
  await runScans(w);
  const first = (await w.ada.get(url)).text;
  assert.match(first, /Seam checks again (today|tomorrow) at \d\d:\d\d\./);
  assert.ok(first.includes("Seam checks every day for new security problems.") && !first.includes("published since your last look"));
  w.host.repo("ada/shop").sbom = ["wait", sbom([["npm", "lodash", "4.17.11"]])];
  await w.ada.post(`${url}look-again`, {});
  await runScans(w);
  const again = (await w.ada.get(url)).text;
  assert.match(again, /<h2 id="new-title">1 new security problem was published since your last look\.<\/h2>/);
  assert.ok(again.indexOf('id="new-title"') < again.indexOf('<div id="problems">'));
  assert.match(again, /<b>lodash<\/b><span class="note">Prototype Pollution in lodash\. Found \d+ \w+\.<\/span>/);
  assert.ok(again.includes("CVE-2019-10744")); // the public id, beside the advisory id, behind Details
});

test("nextWords says today, tomorrow or the date, in UTC", () => {
  const now = Date.UTC(2026, 11, 9, 10, 0);
  assert.equal(nextWords({ next_at: Date.UTC(2026, 11, 9, 20, 0) }, now), "Seam checks again today at 20:00.");
  assert.equal(nextWords({ next_at: Date.UTC(2026, 11, 10, 5, 38) }, now), "Seam checks again tomorrow at 05:38.");
  assert.equal(nextWords({ next_at: Date.UTC(2026, 11, 12, 5, 38) }, now), "Seam checks again on 12 Dec at 05:38.");
  assert.equal(nextWords(null, now), "");
});

test("10: the how-it-works page lists the seven steps, and the first step makes no promise of its own", async () => {
  const w = await front();
  const page = (await w.ada.get("/how-seam-works")).text;
  assert.equal(page.split('<li class="sx-panel sx-stack-s">').length - 1, 7);
  assert.ok(page.includes("Press Connect Seam to your repositories") && !page.includes("never changes your code by itself"));
});

test("11: the demo home lists three things to try and the door to your own repositories", async () => {
  const w = await front();
  const demo = (await w.nobody.get("/demo")).text;
  for (const step of ["Read the first line: it says how many things need you.", "Press Details on a card to see the problems.", "Open Your system to see how Seam learned the application."]) assert.ok(demo.includes(`<li>${step}</li>`), step);
  assert.ok(demo.includes('<a class="sx-btn sx-btn-primary" href="/try">Use your own repositories</a>'));
});

test("14: the pages and texts of this change hold no em dash and no en dash", async () => {
  const { readFileSync } = await import("node:fs");
  for (const name of ["pages-app.js", "pages-fixes.js", "pages-landing.js", "pages-model.js", "views.js", "views-model.js", "understand.js", "scan.js"]) {
    assert.ok(!/[–—]/.test(readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8")), name);
  }
  assert.ok(!/[–—]/.test(readFileSync(new URL("../../control/static/seam.css", import.meta.url), "utf8")), "seam.css");
});
