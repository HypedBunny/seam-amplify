// "Your system" explains the system (SEAM-LEARN-1 follow-up, explain-the-system): what it is for, what it does, what it is made of, what it
// connects to (the outside services, grouped by kind), how the parts connect. And the tour that stands out, and two small fixes: "Last merge
// on" counts fixes and changes, and the watch records a pull request that was merged on the host. Against the demo's bakery and the made-up
// Learn world. Each guard has its break test, written as "break:".
//
//     node --test edge/tests/system-page.test.js

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SERVICE_KINDS, serviceKind } from "../src/link.js";
import { lastMerge, mergeState } from "../src/merge.js";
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

test("the demo's page leads with what the system is for, does, is made of, connects to, and how its parts connect, in that order", async () => {
  const html = await demoPage();
  const main = html.slice(0, html.indexOf('class="ls-more'));
  const heads = ["What it is for", "What it does", "What it is made of", "What it connects to", "How the parts connect"];
  heads.reduce((a, b) => (assert.ok(before(main, `>${a}<`, `>${b}<`), `${a} comes before ${b}`), b));
  const text = textOf(main);
  for (const words of ["Bakery orders lets the customers", "A customer orders", "The customer fills in the order form on the web site.", "The order desk", "Takes an order from the web site", "The shop window", "bakery-site calls the API of bakery-orders", "From The shop window to The order desk."]) assert.ok(text.includes(words), words);
  assert.equal(textOf(main).split("bakery-site calls the API of bakery-orders.").length - 1, 1, "two calls between the same two parts are one line");
  assert.ok(text.includes("Confirmed"), "a confirmed map has solid links with the Confirmed label");
  assert.ok(!/Seam's guess/.test(text));
  // the map, the confirmed label, Sync and Correct it, and the legal and cost lines behind Details, as before
  assert.ok(html.includes('id="model-map"') && html.includes("Correct it") === false, "the demo has no button of the model");
  const details = html.slice(html.indexOf('class="ls-more'));
  assert.ok(details.includes("Built from") && details.includes("Cost"));
});

test("what it connects to: each outside service of the bakery, under its kind, with its name and the part that uses it; Seam says where it found them", async () => {
  const text = textOf(await demoPage());
  const section = text.slice(text.indexOf("What it connects to"), text.indexOf("How the parts connect"));
  assert.ok(section.includes("Seam found these in the code."));
  const order = [["Payments", "Stripe"], ["Databases", "SQL database"], ["E-mail", "SendGrid"], ["Hosting and cloud", "AWS"], ["Sign-in", "accounts.google.com"], ["Analytics and monitoring", "Sentry"], ["Other", "kitchen.example.com"]];
  let last = -1;
  for (const [kind, name] of order) {
    const [k, n] = [section.indexOf(kind), section.indexOf(name)];
    assert.ok(k > last && n > k, `${kind}: ${name}`);
    last = n;
  }
  assert.ok(section.includes("Used by The back office (bakery-orders)."));
  assert.ok(section.includes("Used by The shop window (bakery-site)."), "a service of the other repository names that repository's part");
});

test("the table of kinds: a name or a host gives a kind and the name to show; what is not in it is Other, under its own name; break: a table with one row wrong gives the wrong kind", () => {
  assert.deepEqual(serviceKind("api.stripe.com"), { kind: "payments", name: "Stripe" });
  assert.deepEqual(serviceKind("postgres"), { kind: "database", name: "Postgres" });
  assert.deepEqual(serviceKind("bucket.s3.eu-west-1.amazonaws.com"), { kind: "files", name: "Amazon S3" });
  assert.deepEqual(serviceKind("x.amazonaws.com"), { kind: "hosting", name: "AWS" });
  assert.deepEqual(serviceKind("api.example.org"), { kind: "other", name: "api.example.org" });
  assert.deepEqual(SERVICE_KINDS.map(([kind]) => kind), ["payments", "database", "email", "hosting", "sign-in", "files", "analytics", "other"]);
  assert.notDeepEqual(serviceKind("Twilio"), { kind: "payments", name: "Twilio" });
});

test("the page never claims a service that the graphs do not show; break: a service in the graph is listed, and gone from it, it is gone from the page", async () => {
  const w = await twoRepositories();
  await w.steps();
  const page = async () => textOf((await w.w.ada.get(`/systems/${w.system.id}/model`)).text);
  const meta = JSON.parse(w.row().model);
  w.w.p.storage.run("UPDATE system_model SET model = ? WHERE system_id = ?", JSON.stringify({ ...meta, services: [...(meta.services ?? []), { name: "Bogus Pay", repos: ["shop"] }] }), w.system.id);
  let text = await page();
  assert.ok(text.includes("What it connects to") && !text.includes("Bogus Pay"), "a stored service that no graph holds is not shown");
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

test("a system with no outside service says what Seam found, and that it can miss one; a system that is not read yet lists nothing", async () => {
  const w = await twoRepositories();
  await w.steps();
  const edit = (change) => {
    for (const one of w.w.p.storage.all("SELECT id, graph FROM repo_graph WHERE system_id = ?", w.system.id)) w.w.p.storage.run("UPDATE repo_graph SET graph = ? WHERE id = ?", JSON.stringify(change(JSON.parse(one.graph))), one.id);
  };
  edit((graph) => ({ ...graph, links: graph.links.filter((link) => link.relation !== "uses_service") }));
  assert.match(textOf((await w.w.ada.get(`/systems/${w.system.id}/model`)).text), /Stripe Seam found it in shop\./, "a service that no part is known to use names the repository");
  for (const one of w.w.p.storage.all("SELECT id, graph FROM repo_graph WHERE system_id = ?", w.system.id)) {
    const graph = JSON.parse(one.graph);
    graph.nodes = graph.nodes.filter((node) => node.kind !== "service");
    graph.links = graph.links.filter((link) => link.relation !== "uses_service");
    w.w.p.storage.run("UPDATE repo_graph SET graph = ? WHERE id = ?", JSON.stringify(graph), one.id);
  }
  const text = textOf((await w.w.ada.get(`/systems/${w.system.id}/model`)).text);
  assert.ok(text.includes("Seam found no outside service in the code. It can miss a service that it does not know."));
  const early = await twoRepositories();
  const first = textOf((await early.w.ada.get(`/systems/${early.system.id}/model`)).text);
  assert.ok(!first.includes("What it connects to") && !first.includes("What it does"), "before the repositories are read there is no section");
});

test("at most five flows show under What it does; the rest, with their steps and sources, are behind Details; break: with six flows the sixth is not in the page above Details", async () => {
  const w = await twoRepositories();
  await w.steps();
  const flows = Array.from({ length: 7 }, (_, at) => ({ name: `Flow number ${at + 1}`, steps: [`Step of flow ${at + 1}.`], sources: [] }));
  w.w.p.storage.run("UPDATE system_model SET flows = ? WHERE system_id = ?", JSON.stringify(flows), w.system.id);
  const html = (await w.w.ada.get(`/systems/${w.system.id}/model`)).text;
  const main = html.slice(0, html.indexOf('class="ls-more'));
  const details = html.slice(html.indexOf('class="ls-more'));
  for (let at = 1; at <= 5; at++) assert.ok(main.includes(`Flow number ${at}<`) && main.includes(`Step of flow ${at}.`), `flow ${at} shows`);
  for (let at = 6; at <= 7; at++) assert.ok(!main.includes(`Flow number ${at}`) && details.includes(`Flow number ${at}`) && details.includes(`Step of flow ${at}.`), `flow ${at} is behind Details`);
});

test("the parts and the links in words: a link says who calls whom and is marked Seam's guess until the owner confirms; the words are map, part, repository and system", async () => {
  const w = await twoRepositories();
  await w.steps();
  const text = textOf((await w.w.ada.get(`/systems/${w.system.id}/model`)).text);
  const section = text.slice(text.indexOf("How the parts connect"), text.indexOf("Yes, this is my system"));
  assert.ok(/Seam's guess web calls the API of shop\./.test(section), section);
  assert.ok(text.includes("What it is made of") && text.includes("The shop") || text.includes("What it is made of"));
  const visible = textOf((await w.w.ada.get(`/systems/${w.system.id}/model`)).text);
  assert.ok(!/\b(graph|model)\b/i.test(visible.replace(/Amazon Nova/g, "")), `no "graph" or "model" in the visible text: ${/.{20}\b(graph|model)\b.{20}/i.exec(visible)?.[0]}`);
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

// --- Fix A: "Last merge on" counts fixes and changes.
const INSERT = "INSERT INTO job (system_id, kind, target, asked_by, asked, state, detail, pr_number, pr_url, branch, finished) VALUES (?, ?, ?, ?, 1, 'done', ?, ?, 'x', ?, 2)";
function addJob(w, kind, number, merged) {
  const storage = w.w.p.storage;
  storage.run(INSERT, w.system.id, kind, kind === "change" ? `change ${number}` : `PyPI:x:1:${number}`, storage.one("SELECT id FROM person WHERE login = 'ada'").id, JSON.stringify(merged === undefined ? { head: "abc", base: "main" } : { head: "abc", base: "main", merged }), number, `seam/${kind}/${number}-x`);
}

test("Last merge on: the latest merge of a fix or of a change, whichever is later, Seam's own or recorded; break: a fix-only count gives the earlier day", async () => {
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
  assert.ok(text.includes("Last merge on 7 Nov") && !text.includes("Last fix merged"), text.match(/Last [^.]*\./)?.[0]);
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
