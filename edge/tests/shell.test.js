// The page shell (shell.js): a left column of the platform's four stages and the system's repositories,
// the system selector at the top right, the repository filter, the demo, and the earlier way's pages.
// Against the made-up host; no network.
//
//     node --test edge/tests/shell.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_PAGES } from "../src/demo.js";
import { STAGES } from "../src/shell.js";
import { connect, makeApp, runScans, setUp, testRepository, WORKER } from "./madeuphost.mjs";
import { browser, plane, SETTINGS } from "./plane.mjs";

// A system of the application with findings and two repositories (SEAM_LEARN=1).
async function app() {
  const w = await setUp();
  w.p.context.settings = { ...WORKER, SEAM_LEARN: "1" };
  await makeApp(w);
  await w.ada.post(`/systems/${w.system}/settings/remove`, { sure: "yes" });
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  testRepository(w);
  await connect(w);
  await runScans(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  const first = w.p.storage.one("SELECT id FROM system_repository WHERE system_id = ?", system.id).id;
  w.p.storage.run("INSERT INTO system_repository (system_id, repository, branch, added) VALUES (?, 'acme/api', 'main', 1)", system.id);
  const second = w.p.storage.one("SELECT max(id) AS id FROM system_repository").id;
  w.p.storage.run("UPDATE finding SET repository_id = ? WHERE id = (SELECT max(id) FROM finding WHERE system_id = ?)", second, system.id);
  return { w, system, first, second };
}

const navOf = (page) => page.slice(page.indexOf('<nav class="sh-nav"'), page.indexOf("</nav>", page.indexOf('<nav class="sh-nav"')));
const hrefs = (text) => [...text.matchAll(/href="([^"]+)"/g)].map((one) => one[1].replaceAll("&amp;", "&"));

test("the left column shows the four stages in order with their state; the stages that do not exist are text, not links", async () => {
  const { w, system } = await app();
  const page = (await w.ada.get(`/systems/${system.id}/`)).text;
  const nav = navOf(page);
  const stages = [...nav.matchAll(/<span class="sh-stage-name">([^<]+)<\/span>(?:<span class="sh-state">([^<]+)<\/span>)?/g)].map((one) => [one[1], one[2] ?? ""]);
  assert.deepEqual(stages, [["Check", ""], ["Fix and change", ""], ["Learn the application", ""], ["Look after it", "Coming next"]]); // SEAM_LEARN=1: Learn is live, and a stage that is live has no tag
  assert.deepEqual(stages.map(([name]) => name), STAGES.map((one) => one.name));
  for (const label of ["Pipelines and environments", "Hosting provider", "Infrastructure", "Upgrades"]) assert.ok(!nav.includes(label), `${label}: the stage that is coming next has a name and no list`);
  for (const label of ["Security check", "Ask for a change", "Your system", "Your systems", "History", "Settings"]) assert.match(nav, new RegExp(`<a class="sh-link"[^>]* href="/systems/[^"]*"[^>]*>.*?<span class="sh-label">${label}</span>`), label);
  assert.ok(!nav.includes("Fix a problem"), "the owner removed this item: it opened the same page as Security check");
  assert.match(nav, /aria-current="page"><span class="sh-tile">.*?<span class="sh-label">Security check<\/span>/); // you are here
  // the Learn item opens the model page
  assert.ok(nav.includes(`href="/systems/${system.id}/model"`));
  const model = (await w.ada.get(`/systems/${system.id}/model`)).text;
  assert.match(navOf(model), /aria-current="page"><span class="sh-tile">.*?<span class="sh-label">Your system<\/span>/);
  assert.ok(model.includes('id="model-map"') || !model.includes("The map"), "the anchor of Graphs is on the page that the item opens");
  // "Your systems" stays in the column when a system is chosen, with the pinned items
  assert.match(nav.slice(nav.indexOf('<div class="sh-pinned">')), /href="\/systems\/"[\s\S]*Your systems[\s\S]*History[\s\S]*Settings/);
  // break: a stage that is not live may not offer a link; a link in the column goes to a page that exists
  for (const link of hrefs(nav)) assert.match(link, new RegExp(`^/systems/${system.id}/|^/systems/\d+/\?repository=\d+$|^/systems/$`), link);
  // break: with SEAM_LEARN off the stage is being built, and its two items are text
  w.p.context.settings = { ...w.p.context.settings, SEAM_LEARN: "0" };
  const off = navOf((await w.ada.get(`/systems/${system.id}/`)).text);
  assert.match(off, /Learn the application<\/span><span class="sh-state">Being built</);
  for (const label of ["Your system"]) assert.match(off, new RegExp(`<span class="sh-link is-off"><span class="sh-tile">.*?</span><span class="sh-label">${label}</span></span>`), label);
  assert.ok(!off.includes("/model"));
});

test("one landmark of each kind, a skip link that lands, no heading in the column, and nothing inline", async () => {
  const { w, system } = await app();
  for (const path of ["/systems/", `/systems/${system.id}/`, `/systems/${system.id}/settings`, `/systems/${system.id}/history`, "/how-seam-works"]) {
    const answer = await w.ada.get(path);
    const page = answer.text;
    assert.equal(page.match(/<main[ >]/g).length, 1, path);
    assert.ok(page.includes('<a class="sh-skip" href="#content">') && page.includes('id="content"'), path);
    assert.ok(!/<h[1-6]/.test(navOf(page)), `${path}: no heading in the left column`);
    assert.ok(!/<style|\sstyle=|<script(?![^>]*\ssrc="\/static\/)/.test(page), `${path}: nothing inline`);
    assert.match(answer.headers.get("content-security-policy"), /font-src 'self'/);
  }
  const font = await browser(w.p).get("/static/schibsted-grotesk.woff2");
  assert.equal(font.status, 200);
  assert.equal(font.headers.get("content-type"), "font/woff2");
});

test("the font is kept a day by the browser; the pages and every other static file stay no-store", async () => {
  const { w, system } = await app();
  assert.equal((await browser(w.p).get("/static/schibsted-grotesk.woff2")).headers.get("cache-control"), "public, max-age=86400");
  for (const path of ["/static/seam.css", "/static/seam.js", "/static/seam-mark.png", `/systems/${system.id}/`, "/terms"]) assert.equal((await w.ada.get(path)).headers.get("cache-control"), "no-store", path);
  // break: an answer that carries no word of its own gets no-store from the policy (the guard of the one exception)
  const { strictHeaders } = await import("../src/handle.js");
  const { Answer } = await import("../src/web.js");
  assert.equal(strictHeaders(new Answer(200, "x", "text/plain"), true, {}).headers.get("Cache-Control"), "no-store");
});

test("the system selector lists the person's systems; the repositories filter the problems of the system's page", async () => {
  const { w, system, first, second } = await app();
  const page = (await w.ada.get(`/systems/${system.id}/`)).text;
  assert.match(page, /<details class="sh-pop sh-sel">.*?<span class="sh-sum-val">shop<\/span>/s);
  assert.ok(page.includes(`<li><a href="/systems/${system.id}/" aria-current="true">shop</a></li>`));
  const nav = navOf(page);
  assert.ok(!nav.includes("ada/shop") && !nav.includes("acme/api"), "the repositories are not in the left column: they are behind Details of the page, and in Settings");
  assert.ok(page.includes(`href="/systems/${system.id}/?repository=${second}">Show its problems only</a>`));
  const of = (id) => w.p.storage.one("SELECT count(*) AS n FROM finding WHERE system_id = ? AND gone IS NULL AND repository_id = ?", system.id, id).n;
  assert.equal(of(second), 1);
  const filtered = (await w.ada.get(`/systems/${system.id}/?repository=${second}`)).text;
  assert.ok(filtered.includes("These are the problems of acme/api only."));
  assert.ok(filtered.includes("The 1 problem") || filtered.includes("has 1 known problem"), "the card holds the one repository's problem only");
  assert.ok(!(await w.ada.get(`/systems/${system.id}/?repository=${first}`)).text.includes("acme/api only"));
  // break: a repository number that is not the system's changes nothing
  const bogus = (await w.ada.get(`/systems/${system.id}/?repository=99999`)).text;
  assert.ok(!bogus.includes("problems of acme/api only") && (bogus.match(/class="ls-card"/g) ?? []).length === (page.match(/class="ls-card"/g) ?? []).length);
});

test("the demo has the shell with no cookie, links only to the pages the demo may read, and sends to the sign-in for its own repositories", async () => {
  const p = await plane({ settings: { ...SETTINGS, SEAM_DEMO: "1" } });
  const page = (await browser(p).get("/demo")).text;
  assert.ok(page.includes('<nav class="sh-nav"') && page.includes('class="sx-brand"'));
  const nav = navOf(page);
  assert.ok(page.includes('<a href="/try">Use your own repositories</a>'), "the selector's way to the sign-in");
  assert.ok(!page.includes('href="/systems/add"'), "the demo offers no way to connect");
  assert.ok(page.includes("This is the demo, with made-up data."));
  const paths = new Set(DEMO_PAGES);
  assert.ok(paths.has("home") && paths.has("history") && paths.has("settings") && paths.has("ask-change"));
  assert.ok(!hrefs(nav).some((link) => /\/(setup|stage|ai-account)\b/.test(link)));
});

test("a Seam with no application, no demo and no landing page keeps the earlier way's markup", async () => {
  const p = await plane();
  const front = (await browser(p).get("/")).text;
  assert.ok(front.includes('<div class="sx-frame">') && !front.includes("sh-top") && !front.includes("sh-nav"));
  assert.ok(!front.includes("schibsted-grotesk.woff2")); // the earlier way loads no new file
});
