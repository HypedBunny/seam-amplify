// "Your system" explains the system (SEAM-LEARN-1 follow-up, explain-the-system): what it is for, what it does, what it is made of, what it
// connects to (the outside services, grouped by kind), how the parts connect. And the tour that stands out, and two small fixes: "Last merge
// on" counts fixes and changes, and the watch records a pull request that was merged on the host. Against the demo's bakery and the made-up
// Learn world. Each guard has its break test, written as "break:".
//
//     node --test edge/tests/system-page.test.js

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SERVICE_KINDS, SERVICE_WORDS, serviceKind, serviceWords } from "../src/link.js";
import { mergedOf } from "../src/fixes.js";
import { mergeState } from "../src/merge.js";
import { browser, plane, SETTINGS } from "./plane.mjs";
import { twoRepositories } from "./learnworld.mjs";

const ON = { ...SETTINGS, SEAM_DEMO: "1", SEAM_LEARN: "1" };
const unescape = (text) => text.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const textOf = (html) => unescape(html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
const css = readFileSync(new URL("../../control/static/seam.css", import.meta.url), "utf8");
const script = readFileSync(new URL("../../control/static/seam.js", import.meta.url), "utf8");

async function demoPage() {
  const p = await plane({ settings: ON });
  return (await browser(p).get("/demo/model")).text;
}

const before = (html, one, two) => html.indexOf(one) >= 0 && html.indexOf(one) < html.indexOf(two);
const folds = (html) => html.slice(html.indexOf('id="fits"'));
const toolCards = (page) => [...page.replaceAll("<wbr>", "").matchAll(/<div class="fx-card"><span class="fx-k">([^<]*)<\/span><b>([^<]*)<\/b><small>([^<]*)<\/small>(.*?)<\/div>/g)].map((one) => ({ kind: one[1], name: one[2], line: one[3], state: textOf(one[4]).trim(), tail: one[4] }));

test("the demo's page says what you run, shows the tools, asks if the picture is right, and folds the rest, in that order", async () => {
  const html = await demoPage();
  const heads = ["This is what you run.", "The tools your system depends on", "How your system fits together", "Is this picture right?", "More about your system"];
  heads.reduce((a, b) => (assert.ok(before(html, `>${a}<`, `>${b}<`), `${a} comes before ${b}`), b));
  const main = html.slice(0, html.indexOf('id="fits"'));
  const text = textOf(main);
  assert.ok(text.includes("Bakery orders lets the customers"), "the purpose is the first line under the verdict");
  assert.ok(/confirmed it on \d+ \w+\. Seam keeps it up to date\./.test(text) && !text.includes("Yes, this is my system"), "a confirmed picture is one quiet row, and the demo has no button");
  // under "More about your system": at most three folds, in this order
  const names = [...folds(html).matchAll(/<details class="fx-more fx-fold"><summary>([^<]*)<\/summary>/g)].map((one) => one[1]);
  assert.deepEqual(names, ["What it does", "What it is made of", "For your developer"]);
  const fits = textOf(folds(html));
  for (const words of ["A customer orders", "The customer fills in the order form on the web site.", "The order desk", "Takes an order from the web site", "The shop window", "bakery-site calls the API of bakery-orders", "From The shop window to The order desk."]) assert.ok(fits.includes(words), words);
  assert.equal(fits.split("bakery-site calls the API of bakery-orders.").length - 1, 1, "two calls between the same two parts are one line");
  assert.ok(!/Seam's guess/.test(fits), "a confirmed picture has solid links and no guess");
  assert.ok(html.includes('id="picture"') && html.includes('id="pic-uses"'), "the picture and its list are on the face");
  const dev = folds(html).slice(folds(html).indexOf("For your developer"));
  assert.ok(dev.includes("Built from") && dev.includes("Cost"), "the legal and cost lines are for the developer");
  assert.ok(!main.includes("Built from"), "and not on the face");
});

test("the tools your system depends on: one card for each outside service of the bakery, with its kind, name, what it does and its state; an unknown one says that Seam found it in the code", async () => {
  const html = await demoPage();
  const cards = toolCards(html.slice(html.indexOf('id="tools"'), html.indexOf('id="model-card"')));
  const order = [["Payments", "Stripe", "Takes payments from your customers."], ["Your data", "SQL database", "Keeps your data."], ["E-mail", "SendGrid", "Sends e-mail to your customers."], ["Hosting", "AWS", "Runs your system."], ["Sign-in", "Google sign-in", "Lets people sign in."], ["Analytics and monitoring", "Sentry", "Tells your developer when something breaks."], ["Other", "kitchen.example.com", "Seam found it in the code."]];
  assert.deepEqual(cards.map((one) => [one.kind, one.name, one.line]), order);
  assert.ok(cards.every((one) => one.state === "Fine"), "nothing open touches a tool in the demo");
  assert.equal(cards.length, 7);
});

test("the words of a tool come from one small table: a kind says what it does, an analytics tool is told by its name, and an unknown kind says only that Seam found it", () => {
  assert.deepEqual(serviceWords({ kind: "payments", name: "Stripe" }), { label: "Payments", line: "Takes payments from your customers." });
  assert.equal(serviceWords({ kind: "analytics", name: "Sentry" }).line, "Tells your developer when something breaks.");
  assert.equal(serviceWords({ kind: "analytics", name: "posthog.com" }).line, "Counts your visitors.");
  assert.equal(serviceWords({ kind: "other", name: "x.example.org" }).line, "Seam found it in the code.");
  assert.equal(serviceWords({ kind: "nothing", name: "x" }).line, "Seam found it in the code.", "a kind that is not in the table claims nothing");
  assert.ok(Object.keys(SERVICE_WORDS).every((kind) => SERVICE_KINDS.some(([one]) => one === kind)), "the two tables name the same kinds");
});

test("a tool shows N suggestions on Home, with a link to Home, when an open item is about its building block; break: a block that is no tool touches nothing", async () => {
  const w = await twoRepositories();
  await w.steps();
  const storage = w.w.p.storage;
  const add = (name) => storage.run("INSERT INTO finding (system_id, key, kind, severity, rank, mark, source, title, what, why, fix, place, first_seen, last_seen) VALUES (?, ?, 'vulnerability', 'high', 3, 'Checked', 'OSV', ?, ?, 'Why.', ?, 'requirements.txt', 1, 1)", w.system.id, `vuln:PyPI:${name}:GHSA-${name}`, `${name} 1.0.0 has a known problem`, `${name} 1.0.0 has a known security problem (GHSA-${name}).`, `Move ${name} to version 2.0.0 or later.`);
  const page = async () => (await w.w.ada.get(`/systems/${w.system.id}/model`)).text;
  assert.ok(toolCards(await page()).every((one) => one.state === "Fine"));
  add("stripe");
  const cards = toolCards(await page());
  const stripe = cards.find((one) => one.name === "Stripe");
  assert.equal(stripe.state, "1 suggestion on Home");
  assert.ok(stripe.tail.includes(`href="/systems/${w.system.id}/"`));
  assert.ok(cards.filter((one) => one.name !== "Stripe").every((one) => one.state === "Fine"), "the other tools are fine");
  add("left-pad");
  assert.deepEqual(toolCards(await page()).map((one) => one.state).sort(), ["1 suggestion on Home", "Fine", "Fine", "Fine", "Fine"].sort(), "a building block that no table row maps to a tool touches no tool");
});

test("the page never claims a tool that the graphs do not show; break: a service in the graph is listed, and gone from it, it is gone from the page", async () => {
  const w = await twoRepositories();
  await w.steps();
  const page = async () => textOf((await w.w.ada.get(`/systems/${w.system.id}/model`)).text);
  const meta = JSON.parse(w.row().model);
  w.w.p.storage.run("UPDATE system_model SET model = ? WHERE system_id = ?", JSON.stringify({ ...meta, services: [...(meta.services ?? []), { name: "Bogus Pay", repos: ["shop"] }] }), w.system.id);
  let text = await page();
  assert.ok(text.includes("The tools your system depends on") && !text.includes("Bogus Pay"), "a stored service that no graph holds is not shown");
  assert.ok(text.includes("Stripe"), "a service that a graph holds is shown");
  for (const one of w.w.p.storage.all("SELECT id, graph FROM repo_graph WHERE system_id = ?", w.system.id)) {
    const graph = JSON.parse(one.graph);
    graph.nodes = graph.nodes.filter((node) => node.label !== "Stripe");
    graph.links = graph.links.filter((link) => !link.target.endsWith("_service_stripe"));
    w.w.p.storage.run("UPDATE repo_graph SET graph = ? WHERE id = ?", JSON.stringify(graph), one.id);
  }
  text = await page();
  assert.ok(!text.includes("Stripe"), "with the node out of the graph, the page does not list it");
});

test("a system with no outside tool says what Seam found, and that it can miss one; a system that is not read yet lists nothing", async () => {
  const w = await twoRepositories();
  await w.steps();
  for (const one of w.w.p.storage.all("SELECT id, graph FROM repo_graph WHERE system_id = ?", w.system.id)) {
    const graph = JSON.parse(one.graph);
    graph.nodes = graph.nodes.filter((node) => node.kind !== "service");
    graph.links = graph.links.filter((link) => link.relation !== "uses_service");
    w.w.p.storage.run("UPDATE repo_graph SET graph = ? WHERE id = ?", JSON.stringify(graph), one.id);
  }
  const text = textOf((await w.w.ada.get(`/systems/${w.system.id}/model`)).text);
  assert.ok(text.includes("Seam found no outside tool in the code. It can miss a tool that it does not know."));
  const early = await twoRepositories();
  const first = textOf((await early.w.ada.get(`/systems/${early.system.id}/model`)).text);
  assert.ok(!first.includes("The tools your system depends on") && !first.includes("How your system fits together") && !first.includes("More about your system") && first.includes("Seam is reading your system."), "before the repositories are read there is no section: the plain message");
});

test("the question card: a picture that waits asks Is this picture right? with Yes and Correct it; a confirmed one is one quiet row with Correct it, and Sync only when the code changed outside Seam; a reviewer sees no button", async () => {
  const w = await twoRepositories();
  await w.steps();
  const page = async (who = w.w.ada) => (await who.get(`/systems/${w.system.id}/model`)).text;
  const ask = (html) => html.slice(html.indexOf('<section class="fx-card is-ask" id="model-card"'), html.indexOf("</section>", html.indexOf('id="model-card"')));
  let card = ask(await page());
  assert.match(card, /<h3 class="fx-q" id="model-q">Is this picture right\?<\/h3>/);
  assert.ok(card.includes(">Yes, this is my system</button>") && card.includes("<summary>Correct it</summary>") && card.includes(`action="/systems/${w.system.id}/model/confirm"`));
  assert.ok(!(await page(w.w.reviewer)).includes(">Yes, this is my system</button>") && (await page(w.w.reviewer)).includes("Only the owner can answer this."));
  await w.w.ada.post(`/systems/${w.system.id}/model/confirm`, {});
  await w.steps();
  const html = await page();
  const row = html.slice(html.indexOf('<section class="fx-card" id="model-card"'), html.indexOf("</section>", html.indexOf('id="model-card"')));
  assert.match(textOf(row), /^\s*Is this picture right\? You confirmed it on \d+ \w+\. Seam keeps it up to date\. Correct it/);
  assert.ok(!row.includes(">Sync<") && !row.includes("fx-q"), "no Sync while nothing changed outside Seam, and no question");
});

test("the tour card and the element it points at glow in the accent colour, and pulse only when motion is allowed; on a phone the card docks at the foot", () => {
  const rule = (selector) => new RegExp(`\\.seam-ui ${selector.replaceAll(".", "\\.")} \\{([^}]*)\\}`);
  assert.match(rule(".sx-tour").exec(css)[1], /border: 2px solid var\(--sx-primary\)[\s\S]*box-shadow:[^;]*var\(--sx-glow\)/);
  assert.match(rule(".sx-tour-ring").exec(css)[1], /outline: 3px solid var\(--sx-focus\)[\s\S]*box-shadow:[^;]*var\(--sx-glow\)/);
  const motion = /@media \(prefers-reduced-motion: no-preference\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  assert.ok(/\.sx-tour \{ animation: sx-tour-pulse/.test(motion) && /\.sx-tour-ring \{ animation: sx-ring-pulse/.test(motion), "the pulse is inside the no-preference query");
  const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/, "");
  assert.ok(!/animation:\s*sx-(tour|ring)-pulse/.test(outside), "and nowhere else");
  const phone = /@media \(max-width: 600px\) \{([^@]*?\.sx-tour \{[^}]*\}[\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  assert.match(phone, /\.sx-tour \{[^}]*left: 0; right: 0; bottom: 0;[^}]*max-height: 40vh/);
  assert.match(phone, /body\.sx-has-tour \.seam-ui \.sx-body \{ padding-bottom: 44vh/);
  assert.ok(script.includes('step.rings[r].classList.add("sx-tour-ring")') && script.includes('body.classList.add("sx-has-tour")'), "the script puts the glow class on the target and room under the page");
  // the card blocks no click that the tour needs: it is a fixed card, and no overlay covers the page
  assert.ok(!/\.sx-tour-(overlay|scrim|dim)/.test(css));
  // break: a stylesheet whose pulse is outside the query is caught by the same check
  const broken = css.replace("@media (prefers-reduced-motion: no-preference) {", "@media screen {");
  assert.ok(/animation:\s*sx-tour-pulse/.test(broken.replace(/@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\n\}/, "")), "the check would catch a pulse that is always on");
});

test("the tour's card is in the page with the classes the stylesheet glows", async () => {
  const w = await twoRepositories();
  await w.steps();
  const html = (await w.w.ada.get(`/systems/${w.system.id}/`)).text;
  assert.match(html, /<form method="post" action="\/tour" id="sx-tour" class="sx-tour"[^>]*hidden>/);
  assert.match(html, /data-target="[^"]+"/);
});

// --- Fix A: Done lists the merged fixes and changes, newest first.
const lastMerge = (storage, systemId) => mergedOf(storage.all("SELECT * FROM job WHERE system_id = ? AND kind IN ('pin', 'lock', 'change') AND pr_number IS NOT NULL ORDER BY id DESC", systemId))[0]?.at ?? 0;
const INSERT = "INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, pr_number, pr_url, branch, finished) VALUES (?, ?, ?, ?, 1, 'done', ?, ?, 'x', ?, 2)";
function addJob(w, kind, number, merged) {
  const storage = w.w.p.storage;
  storage.run(INSERT, w.system.id, kind, kind === "change" ? `change ${number}` : `PyPI:x:1:${number}`, storage.one("SELECT id FROM person WHERE login = 'ada'").id, JSON.stringify(merged === undefined ? { head: "abc", base: "main" } : { head: "abc", base: "main", merged }), number, `seam/${kind}/${number}-x`);
}

test("Done: the latest merge of a fix or of a change comes first, Seam's own or recorded; break: a fix-only count gives the earlier day", async () => {
  const w = await twoRepositories();
  await w.steps();
  const DAY = 24 * 3600 * 1000;
  const [fix, change] = [Date.UTC(2026, 10, 3, 9), Date.UTC(2026, 10, 7, 9)];
  assert.equal(lastMerge(w.w.p.storage, w.system.id), 0);
  addJob(w, "pin", 101, { by: "ada", at: fix, sha: "a" });
  assert.equal(lastMerge(w.w.p.storage, w.system.id), fix);
  addJob(w, "change", 102, { by: "", at: change, sha: "b", outside: true }); // recorded as merged on the host
  addJob(w, "lock", 103, false); // a closed pull request: no merge
  assert.equal(lastMerge(w.w.p.storage, w.system.id), change);
  const text = textOf((await w.w.ada.get(`/systems/${w.system.id}/`)).text);
  assert.ok(text.includes("Done") && text.indexOf("7 Nov") > 0 && text.indexOf("7 Nov") < text.indexOf("3 Nov") && !text.includes("Last merge on"), text.match(/Done[^]*/)?.[0].slice(0, 200)); // the change of the 7th is above the fix of the 3rd
  const fixesOnly = w.w.p.storage.all("SELECT detail FROM job WHERE system_id = ? AND kind IN ('pin', 'lock') AND pr_number IS NOT NULL", w.system.id).reduce((most, row) => Math.max(most, JSON.parse(row.detail).merged?.at ?? 0), 0);
  assert.equal(fixesOnly, fix, "the old count would say 3 Nov");
  assert.ok(change - fix === 4 * DAY);
});

// --- Fix B: the watch records a pull request that was merged on the host.
test("the daily watch records a pull request of Seam that a person merged on the host, and the page stops offering Approve and merge; break: before the watch the button is offered", async () => {
  const w = await twoRepositories();
  await w.steps();
  await w.w.ada.post(`/systems/${w.system.id}/model/confirm`, {});
  await w.steps();
  const storage = w.w.p.storage;
  const number = 301;
  addJob(w, "pin", number, undefined);
  w.w.host.pulls.push({ repository: "ada/shop", number, title: "t", body: "b", head: `seam/pin/${number}-x`, base: "main" });
  const job = () => storage.one("SELECT * FROM job WHERE pr_number = ?", number);
  assert.equal(mergeState(job()), "ready", "before the watch: Seam offers the button");
  const pull = w.w.host.pulls.at(-1);
  pull.merged = true;
  pull.mergeSha = "sha-merged-outside";
  w.w.p.state.now += 26 * 3600 * 1000;
  await w.steps();
  const merged = JSON.parse(job().detail).merged;
  assert.equal(merged.outside, true);
  assert.equal(merged.at, Date.parse("2026-11-02T10:00:00Z"));
  assert.equal(merged.sha, "sha-merged-outside");
  assert.equal(mergeState(job()), "merged", "after the watch: no button");
  assert.equal(lastMerge(storage, w.system.id), merged.at);
  const calls = w.w.host.log?.length;
  await w.steps();
  assert.equal(w.w.host.log?.length, calls, "a record that has its time is not asked again");
});

test("an older record of the watch, with the shas and no time, is asked once more and gets its time; a record of a press, with no list of shas, does not stop the watch", async () => {
  const w = await twoRepositories();
  await w.steps();
  await w.w.ada.post(`/systems/${w.system.id}/model/confirm`, {});
  await w.steps();
  const storage = w.w.p.storage;
  addJob(w, "pin", 201, { shas: ["a".repeat(40)] });
  addJob(w, "change", 202, { by: "ada", at: 5, sha: "b".repeat(40) }); // Seam's own press: one sha, no list
  for (const number of [201, 202]) w.w.host.pulls.push({ repository: "ada/shop", number, title: "t", body: "b", head: `seam/pin/${number}-x`, base: "main", merged: true, mergeSha: "c".repeat(40) });
  w.w.p.state.now += 26 * 3600 * 1000;
  await w.steps();
  assert.equal(JSON.parse(storage.one("SELECT detail FROM job WHERE pr_number = 201").detail).merged.outside, true);
  assert.equal(JSON.parse(storage.one("SELECT detail FROM job WHERE pr_number = 202").detail).merged.at, 5, "a record that has its time is kept as it is");
});

test("a tool named by its web address may break after a dot, never in the middle of a word", async () => {
  const p = await plane({ settings: { ...SETTINGS, SEAM_DEMO: "1", SEAM_LEARN: "1" } });
  const page = (await browser(p).get("/demo/model")).text;
  assert.ok(page.includes("<b>kitchen.<wbr>example.<wbr>com</b>"), "break: without it the name is one unbreakable word");
});

test("the daily watch ends the job of a pull request that a person closed on the host without a merge, so Seam stops asking about it; break: before the watch it is still ready (seen live)", async () => {
  const w = await twoRepositories();
  await w.steps();
  await w.w.ada.post(`/systems/${w.system.id}/model/confirm`, {});
  await w.steps();
  const storage = w.w.p.storage;
  const number = 302;
  addJob(w, "pin", number, undefined);
  w.w.host.pulls.push({ repository: "ada/shop", number, title: "t", body: "b", head: `seam/pin/${number}-x`, base: "main" });
  const job = () => storage.one("SELECT * FROM job WHERE pr_number = ?", number);
  assert.equal(mergeState(job()), "ready", "before the watch: Seam still asks");
  w.w.host.pulls.at(-1).closed = true;
  w.w.p.state.now += 26 * 3600 * 1000;
  await w.steps();
  assert.deepEqual([job().state, JSON.parse(job().detail).merged], ["failed", false]);
  assert.match(job().said, /^This was closed on /);
});
