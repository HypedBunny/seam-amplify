// The page shell (shell.js): one light bar with the brand, the three places of a system (Home, Your system, Settings), the system
// selector and the account, the repository filter, the demo, and the earlier way's pages.
// Against the made-up host; no network.
//
//     node --test edge/tests/shell.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_PAGES } from "../src/demo.js";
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

const barOf = (page) => page.slice(page.indexOf('<header class="sh-top">'), page.indexOf("</header>"));
const placesOf = (page) => [...barOf(page).matchAll(/<a class="sh-tab" href="([^"]+)"(?: aria-current="page")?>([^<]+)/g)].map((one) => [one[2], one[1]]);
const hrefs = (text) => [...text.matchAll(/href="([^"]+)"/g)].map((one) => one[1].replaceAll("&amp;", "&"));

test("the bar of a system holds four places in order, Home, Ask Seam, Your system and Settings; the four stages and the old places are not in it", async () => {
  const { w, system } = await app();
  const page = (await w.ada.get(`/systems/${system.id}/`)).text;
  assert.deepEqual(placesOf(page), [["Home", `/systems/${system.id}/`], ["Ask Seam", `/systems/${system.id}/change`], ["Your system", `/systems/${system.id}/model`], ["Settings", `/systems/${system.id}/settings`]]);
  const bar = barOf(page);
  for (const gone of ["Check", "Fix and change", "Learn the application", "Look after it", "Security check", "Ask for a change", "History", "sh-stage", "sh-side", "sh-burger"]) assert.ok(!bar.includes(gone) && !page.includes('class="sh-side"') && !page.includes('id="sh-burger"'), gone);
  assert.match(bar, /<a class="sh-tab" href="\/systems\/\d+\/" aria-current="page">Home/); // you are here
  // the Learn place opens the model page, and is the one that is current there
  const model = (await w.ada.get(`/systems/${system.id}/model`)).text;
  assert.match(barOf(model), /<a class="sh-tab" href="\/systems\/\d+\/model" aria-current="page">Your system/);
  assert.ok(model.includes('id="model-map"') || !model.includes("The map"), "the anchor of Graphs is on the page that the place opens");
  // Ask Seam is the active place on its own page
  assert.match(barOf((await w.ada.get(`/systems/${system.id}/change`)).text), /<a class="sh-tab" href="\/systems\/\d+\/change" aria-current="page">Ask Seam/);
  // the system's name and the other systems, and the account, are in the bar
  assert.ok(bar.includes('<details class="sh-pop sh-sel">') && bar.includes("All systems") && bar.includes('class="sh-pop sh-acct"'));
  // a place in the bar goes to a page that exists; the others are the selector's
  for (const link of hrefs(bar)) assert.match(link, new RegExp(`^/systems/${system.id}/|^/systems/[0-9]+/$|^/systems/$|^/systems/add$|^/operator/|^/how-seam-works$|^/terms$|^/privacy$|^/$`), link);
  // what needs the person is a count on Home: a change that is ready for a yes
  assert.ok(!bar.includes("sh-count"));
  w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, step, cost, pr_number, pr_url, detail, branch) VALUES (?, 'change', 'change:a', 1, ?, 'done', 'done', 7, 21, 'https://example.com/pull/21', ?, 'seam/change/1')", system.id, w.p.state.now, JSON.stringify({ head: "abc", base: "main" }));
  assert.match(barOf((await w.ada.get(`/systems/${system.id}/`)).text), /Home<span class="sh-count is-bad">1<span class="sx-vh"> need you<\/span><\/span>/);
  // break: with SEAM_LEARN off the place is being built, and is text with no link
  w.p.context.settings = { ...w.p.context.settings, SEAM_LEARN: "0" };
  const off = barOf((await w.ada.get(`/systems/${system.id}/`)).text);
  assert.match(off, /<span class="sh-tab is-off">Your system/);
  assert.ok(!off.includes("/model"));
});

test("one landmark of each kind, a skip link that lands, no heading in the column, and nothing inline", async () => {
  const { w, system } = await app();
  for (const path of ["/systems/", `/systems/${system.id}/`, `/systems/${system.id}/settings`, `/systems/${system.id}/history`, "/how-seam-works"]) {
    const answer = await w.ada.get(path);
    const page = answer.text;
    assert.equal(page.match(/<main[ >]/g).length, 1, path);
    assert.ok(page.includes('<a class="sh-skip" href="#content">') && page.includes('id="content"'), path);
    assert.ok(!/<h[1-6]/.test(barOf(page)), `${path}: no heading in the bar`);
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
  const nav = barOf(page);
  assert.ok(!nav.includes("ada/shop") && !nav.includes("acme/api"), "the repositories are not in the bar: they are behind What Seam checked on the page, and in Settings");
  assert.ok(page.includes(`href="/systems/${system.id}/?repository=${second}">Show its problems only</a>`));
  const of = (id) => w.p.storage.one("SELECT count(*) AS n FROM finding WHERE system_id = ? AND gone IS NULL AND repository_id = ?", system.id, id).n;
  assert.equal(of(second), 1);
  const filtered = (await w.ada.get(`/systems/${system.id}/?repository=${second}`)).text;
  assert.ok(filtered.includes("This shows the problems of acme/api only."));
  assert.ok(filtered.includes("The 1 known problem"), "the card holds the one repository's problem only");
  assert.ok(!(await w.ada.get(`/systems/${system.id}/?repository=${first}`)).text.includes("acme/api only"));
  // break: a repository number that is not the system's changes nothing
  const bogus = (await w.ada.get(`/systems/${system.id}/?repository=99999`)).text;
  assert.ok(!bogus.includes("problems of acme/api only") && (bogus.match(/class="fx-card/g) ?? []).length === (page.match(/class="fx-card/g) ?? []).length);
});

test("the demo has the shell with no cookie, links only to the pages the demo may read, and sends to the sign-in for its own repositories", async () => {
  const p = await plane({ settings: { ...SETTINGS, SEAM_DEMO: "1" } });
  const page = (await browser(p).get("/demo")).text;
  assert.ok(page.includes('<nav class="sh-nav"') && page.includes('class="sx-brand"'));
  const nav = barOf(page);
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
