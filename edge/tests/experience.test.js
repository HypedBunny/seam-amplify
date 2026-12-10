// The founder's experience on the other screens (apply-founder-experience, step 2): Your systems, Settings, the tour, the demo, the
// landing page, the words. Against the made-up host, provider and Nova. No network, no model, no money.
//
//     node --test edge/tests/experience.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { REPOSITORY_APP } from "../src/facts.js";
import { world } from "./fixworld.mjs";
import { twoRepositories } from "./learnworld.mjs";
import { changeReady } from "./madeupagents.mjs";
import { MADE, makeApp, setUp } from "./madeuphost.mjs";
import { browser, plane, SETTINGS, signedIn } from "./plane.mjs";

const unescape = (page) => page.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const main = (page) => page.slice(page.indexOf("<main"), page.indexOf("</main>"));
const cards = (page) => main(page).split('<section class="fx-card').slice(1).map((one) => one.split("</section>")[0]);
const verdictLine = (page, id) => /<p class="fx-s">([^<]*)<\/p>/.exec(cards(page).find((one) => one.includes(`href="/systems/${id}/"`)))?.[1];

test("Your systems: one card for each system with the verdict of its Home in short and Open; Add a system is the quiet action", async () => {
  const r = await changeReady();
  const list = async () => unescape((await r.w.ada.get("/systems/")).text);
  const first = await list();
  assert.ok(first.includes('<main class="sx-body fx">') && first.includes('<h2 class="fx-h" id="systems-h">Your systems</h2>'));
  const card = cards(first).find((one) => one.includes(`href="/systems/${r.system.id}/"`));
  assert.ok(card.includes(`<a class="sx-btn" href="/systems/${r.system.id}/" aria-label="Open ${r.system.name}">Open</a>`), "Open is one plain button");
  assert.match(first, /<p class="fx-see"><a class="sx-btn sx-btn-quiet" href="\/systems\/add">[\s\S]*?Add a system<\/a><\/p>/);
  assert.match(verdictLine(first, r.system.id), /^Seam can fix \d+ things\.$/);
  // Seam works on one thing
  await r.press("Add a page that lists our opening hours.");
  assert.equal(verdictLine(await list(), r.system.id), "Seam is working on 1 thing.");
  // one thing waits for the yes: the card asks, and its button is the one primary
  await r.alarm();
  const asks = await list();
  assert.equal(verdictLine(asks, r.system.id), "1 thing is waiting for your yes.");
  assert.ok(asks.includes('<section class="fx-card is-ask"') && /class="sx-btn sx-btn-primary" href="\/systems\/\d+\/" aria-label="Open/.test(asks));
  assert.ok(/<h1>\d of \d systems? needs? you\.<\/h1>/.test(asks));
  // nothing is open
  await r.w.ada.post(`/systems/${r.system.id}/jobs/${r.job().id}/merge`, {});
  r.w.p.storage.run("UPDATE finding SET gone = 1 WHERE system_id = ?", r.system.id);
  const calm = await list();
  assert.equal(verdictLine(calm, r.system.id), "All good.");
  assert.ok(!calm.includes("is-ask"));
  // before the first look: Seam says when it looks
  r.w.p.storage.run("UPDATE scan SET finished = NULL, state = 'waiting' WHERE system_id = ?", r.system.id);
  assert.match(verdictLine(await list(), r.system.id), /^Seam (looks at it soon|is looking at it now)\.$/);
});

test("the first run: Connect your first system, as a question card with the terms line at the button and the permissions folded under What Seam can and cannot do", async () => {
  const w = await setUp();
  await makeApp(w);
  const page = unescape((await (await signedIn(w.p, "code-of-dee")).get("/systems/")).text);
  assert.ok(page.includes("<h1>Connect your first system.</h1>") && page.includes('<h2 class="fx-h" id="connect-h">Seam asks you</h2>'));
  const ask = page.slice(page.indexOf('<section class="fx-card is-ask"'), page.indexOf("</section>", page.indexOf('<section class="fx-card is-ask"')));
  assert.ok(ask.includes('<h3 class="fx-q" id="connect-q">Which repositories make up your system?</h3>'));
  const button = ask.indexOf(`<a class="sx-btn sx-btn-primary" href="${REPOSITORY_APP.install(MADE.slug)}"`);
  const terms = ask.indexOf("By connecting, you agree to Seam's");
  const fold = ask.indexOf("<summary>What Seam can and cannot do</summary>");
  assert.ok(button > 0 && terms > button && fold > terms, "the button, then the terms line, then the fold");
  assert.ok(ask.slice(fold).includes(REPOSITORY_APP.never.replaceAll("'", "'")) && !ask.slice(0, fold).includes(REPOSITORY_APP.never), "the permission list is inside the fold only");
  assert.ok(ask.includes("take this access away at any time"), "the right to take access away stays");
});

const eventsOf = (page) => [...page.matchAll(/<li><span>([^<]*)<\/span><span class="fx-when">/g)].map((one) => one[1]);

test("Settings: the same card style, with The full log and Limits and cost inside; the old sentence is gone and what Seam keeps is said as the code makes it true", async () => {
  const r = await changeReady();
  await r.press("Add a page that lists our opening hours.");
  const page = unescape(await r.settings());
  assert.ok(page.includes("<h1>Settings.</h1>") && page.includes('<main class="sx-body fx">') && !page.includes("ls-where"));
  for (const id of ["system", "limits", "log", "needs", "remove", "tour"]) assert.ok(page.includes(`<section class="fx-grp" id="${id}"`), id);
  // Limits and cost: the changes a month, the money caps, what a change costs
  const limits = page.slice(page.indexOf('id="limits"'), page.indexOf('id="log"'));
  for (const words of ["Changes a month", "Each person can ask for 20 changes a month. You used 1.", "Money limits", "Today: $", "One change costs at most $3.00."]) assert.ok(limits.includes(words), words);
  // The full log: every line, newest first, with the download; /history shows the same lines
  const log = page.slice(page.indexOf('id="log"'), page.indexOf('id="needs"'));
  assert.ok(log.includes("Download all") && log.includes("<summary>Show every line</summary>"));
  const lines = eventsOf(log);
  assert.ok(lines.length > 0 && lines.some((one) => /opening hours/i.test(one) || /change/i.test(one)));
  const own = unescape((await r.w.ada.get(`/systems/${r.system.id}/history`)).text);
  assert.ok(own.includes("<h1>The full log.</h1>") && own.includes("Download all") && own.includes('<main class="sx-body fx">'));
  assert.deepEqual(eventsOf(own), lines, "the page of the log and Settings hold the same lines, newest first");
  // what Seam keeps
  assert.ok(page.includes("Seam keeps what it found, and its picture of your system: names and paths, never your source code. It also keeps the first 1,500 characters of each README."));
  assert.ok(!/keeps none of your code/.test(page));
  // a reviewer reads Settings with no limits and no button of the owner
  r.w.p.storage.run("INSERT OR IGNORE INTO membership (system_id, person_id, role, task, since) SELECT ?, id, 'reviewer', '', 1 FROM person WHERE login = 'ben'", r.system.id);
  const reviewer = unescape(await r.settings(r.w.reviewer));
  assert.ok(!reviewer.includes('id="limits"') && !reviewer.includes("Invite someone") && !reviewer.includes("Remove Seam</button>"));
  assert.ok(reviewer.includes('id="log"'));
});

test("Home: two suggestions with the same title get the building block's name as a quiet label after the title; one with its own title has none; the version stays in the detail", async () => {
  const r = await changeReady();
  const storage = r.w.p.storage;
  r.w.p.storage.run("UPDATE finding SET gone = 1 WHERE system_id = ?", r.system.id);
  const add = (name, version) => storage.run("INSERT INTO finding (system_id, key, kind, severity, rank, mark, source, title, what, why, fix, place, first_seen, last_seen) VALUES (?, ?, 'vulnerability', 'high', 3, 'Checked', 'OSV', ?, ?, 'Why.', ?, 'requirements.txt', 1, 1)", r.system.id, `vuln:PyPI:${name}:GHSA-${name}`, `${name} ${version} has a known problem`, `${name} ${version} has a known security problem (GHSA-${name}).`, "No fixed version yet.");
  add("alpha", "1.0.0");
  const one = unescape(await r.home());
  assert.ok(!one.includes('class="fx-block"'), "a title that is its own has no label");
  add("beta", "2.5.1");
  const two = unescape(await r.home());
  const titles = [...two.matchAll(/<h3 class="fx-t" id="s-[^"]+">(1 security gap) <span class="fx-urg">[^<]*<\/span>( <span class="fx-block">([^<]*)<\/span>)?<\/h3>/g)];
  assert.deepEqual(titles.map((one) => one[3]).sort(), ["alpha", "beta"], "both cards of the same title carry their block");
  const cardOf = (name) => cards(two).find((one) => one.includes(`<span class="fx-block">${name}</span>`));
  assert.ok(!face(cardOf("alpha")).includes("1.0.0") && cardOf("alpha").includes("1.0.0"), "the version is in the detail, not on the face");
  assert.ok(!face(cardOf("beta")).includes("2.5.1"));
});
const face = (card) => card.replace(/<details[\s\S]*?<\/details>/g, "");

// --- Words everywhere: one word for one thing. What a founder reads, outside the folds that open on request ("For your developer"), has no
// pull request, merge, model, graph or package; "repository" shows only where the founder picks one (connect, Settings, the landing door).
const visible = (html) => unescape(html.replace(/<head>[\s\S]*?<\/head>/, "").replace(/<(script|style|svg|noscript|code)[\s\S]*?<\/\1>/g, " ").replace(/<details[\s\S]*?<\/details>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
const STRICT = /pull requests?|Approve and merge|\bmodels?\b|\bgraphs?\b|\bpackages?\b|\bmerg(?:e|es|ed|ing)\b|read-only|\bfree\b/gi;
const REPOSITORY = /\brepositor(?:y|ies)\b/gi;
const FORBIDDEN = /keeps none of your code|never merges|read-only|Approve and merge/i;
const hits = (html, re) => [...visible(html).matchAll(re)].map((one) => visible(html).slice(Math.max(0, one.index - 30), one.index + 40));

test("words everywhere: no pull request, merge, model, graph or package on a founder's face, and the four old sentences are on no page", async () => {
  const fix = await world();
  await fix.approve("pyyaml");
  const r = await changeReady();
  await r.press("Add a page that lists our opening hours.");
  const l = await twoRepositories();
  await l.steps();
  const demo = await plane({ settings: { ...SETTINGS, SEAM_DEMO: "1", SEAM_LEARN: "1", SEAM_LANDING: "1" } });
  const bar = browser(demo);
  const first = await setUp();
  await makeApp(first);
  const dee = await signedIn(first.p, "code-of-dee");
  const id = r.system.id;
  const founder = {
    "home with a question": await fix.page(),
    "home while Seam works": await r.home(),
    "your systems": (await r.w.ada.get("/systems/")).text,
    "your system": (await l.w.ada.get(`/systems/${l.system.id}/model`)).text,
    "home of two repositories": (await l.w.ada.get(`/systems/${l.system.id}/`)).text,
    history: (await r.w.ada.get(`/systems/${id}/history`)).text,
    "how seam works": (await r.w.ada.get("/how-seam-works")).text,
    "the demo": (await bar.get("/demo")).text,
    "the demo's system": (await bar.get("/demo/model")).text,
  };
  const connecting = {
    settings: await r.settings(),
    "first run": (await dee.get("/systems/")).text,
    "add a system": (await r.w.ada.get("/systems/add")).text,
    landing: (await browser(demo).get("/")).text,
    "sign in": (await browser(demo).get("/try")).text,
  };
  for (const [name, html] of Object.entries(founder)) {
    assert.deepEqual(hits(html, STRICT).filter((one) => !/app\/Models/.test(one)), [], name); // a folder of the made-up code, named "Models", is a part's name on the face
    assert.deepEqual(hits(html, REPOSITORY).filter((one) => !/Seam is looking at:|ada\/|own repositories/.test(one)), [], `${name}: repository`);
  }
  for (const [name, html] of Object.entries(connecting)) assert.deepEqual(hits(html, STRICT).filter((one) => !/Seam.s application reads the code|opens pull requests when you ask|keeps? them until Seam deletes/.test(one)), [], name);
  // the four old sentences are on no page at all, the terms and the privacy page included
  const every = { ...founder, ...connecting, terms: (await bar.get("/terms")).text, privacy: (await bar.get("/privacy")).text, old: (await (await setUp()).nobody.get("/")).text };
  for (const [name, html] of Object.entries(every)) assert.doesNotMatch(unescape(html.replace(/<head>[\s\S]*?<\/head>/, "")), FORBIDDEN, name);
  // break: a page that says one of them is found by the same check
  assert.match("Seam keeps none of your code.", FORBIDDEN);
  assert.match("Free, read-only, about ten minutes.", FORBIDDEN);
  assert.ok(hits("<main><p>Seam opened a pull request.</p></main>", STRICT).length === 1);
});
