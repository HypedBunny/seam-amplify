// The terms of use and the privacy policy (SEAM-LEGAL): anyone reads them; they say the
// application's permissions from the same table as its manifest; the operator's three things are
// shown as text once given, and each page says what is missing until then; and what the policy
// says is deleted when a system is removed, is. No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { MERGE_PLAIN, MERGE_WORDS, MODEL, REPOSITORY_APP } from "../src/facts.js";
import { escape } from "../src/html.js";
import { DRAFT_OF } from "../src/pages-legal.js";
import { MIGRATIONS } from "../src/storage.js";
import { readLegal } from "../src/views.js";
import { Fields } from "../src/py.js";
import { connect, makeApp, runScans, setUp } from "./madeuphost.mjs";
import { changeReady, CHECK_ON } from "./madeupagents.mjs";
import { world } from "./fixworld.mjs";
import { browser, plane, SETTINGS } from "./plane.mjs";

const form = (values) => new Fields(Object.entries(values));

test("anyone reads the two texts, signed in or not, and each links to the other", async () => {
  const w = await setUp();
  for (const who of [browser(w.p), w.ada, w.stranger]) {
    const terms = await who.get("/terms");
    const privacy = await who.get("/privacy");
    assert.deepEqual([terms.status, privacy.status], [200, 200]);
    assert.ok(terms.text.includes("<h1>Terms of use</h1>") && terms.text.includes('href="/privacy"'));
    assert.ok(privacy.text.includes("<h1>Privacy policy</h1>") && privacy.text.includes('href="/terms"'));
  }
  assert.equal((await browser(w.p).post("/terms", {})).status, 403); // nothing to send to them: a form with no token is refused before any view
});

test("the terms say the application's permissions in the manifest's own sentences, and what it never does", async () => {
  const w = await setUp();
  const terms = (await w.ada.get("/terms")).text;
  const scopes = Object.keys(REPOSITORY_APP.permissions);
  assert.equal(scopes.length, 6);
  for (const scope of scopes) assert.ok(terms.includes(escape(REPOSITORY_APP.plain[scope])), scope);
  assert.ok(terms.includes(escape(REPOSITORY_APP.never)));
});

test("until the operator has said who they are, both pages say that it is a draft and what is missing; then they say it, as text", async () => {
  const w = await setUp();
  for (const path of ["/terms", "/privacy"]) {
    const page = (await w.ada.get(path)).text;
    assert.ok(page.includes(`Draft of ${DRAFT_OF}.`) && page.includes("A lawyer has not read this text yet."));
    assert.ok(page.includes("Still to be filled in by the operator: the operator&#x27;s legal name, an address to write to, the law that governs."));
    assert.ok(page.includes("the operator of this Seam"));
    if (path === "/privacy") assert.ok(page.includes("<p>The operator of this Seam runs this Seam and decides what it does with your data."), "a sentence starts with a capital letter");
  }
  // the operator only
  assert.equal((await w.reviewer.get("/operator/legal")).status, 403);
  assert.equal((await w.reviewer.post("/operator/legal", { name: "Mallory" })).status, 403);
  assert.equal((await browser(w.p).get("/operator/legal")).status, 302);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM legal").n, 0);
  const sent = await w.ada.post("/operator/legal", { name: "  Acme <b>Works</b> Ltd ", contact: "hello@example.com", law: "The law of Utopia" });
  assert.equal(sent.headers.get("location"), "/operator/legal");
  assert.ok((await w.ada.get("/operator/legal")).text.includes("Saved. The terms and the privacy policy say it now."));
  for (const path of ["/terms", "/privacy"]) {
    const page = (await w.ada.get(path)).text;
    assert.ok(page.includes("Acme &lt;b&gt;Works&lt;/b&gt; Ltd") && !page.includes("<b>Works</b>")); // shown as text
    assert.ok(page.includes("<b>hello@example.com</b>"));
    assert.ok(!page.includes("Still to be filled in") && page.includes("A lawyer has not read this text yet.")); // a draft all the same
  }
  assert.ok((await w.ada.get("/terms")).text.includes("Governing law: The law of Utopia."));
  // a second save replaces the first: one row
  await w.ada.post("/operator/legal", { name: "Acme", contact: "", law: "" });
  assert.deepEqual(w.p.storage.all("SELECT name, contact, law FROM legal").map((row) => ({ ...row })), [{ name: "Acme", contact: "", law: "" }]);
  assert.ok((await w.ada.get("/privacy")).text.includes("Still to be filled in by the operator: an address to write to, the law that governs."));
});

test("the operator's three things are one bounded line each, and the address is an e-mail address", () => {
  const address = ["a.b", "example.co.uk"].join("@"); // joined here: the tree scan reads this file too
  assert.deepEqual(readLegal(form({ name: " Acme ", contact: ` ${address} `, law: " England " })), { name: "Acme", contact: address, law: "England" });
  assert.deepEqual(readLegal(form({})), { name: "", contact: "", law: "" });
  for (const bad of [{ name: "x".repeat(121) }, { law: "y".repeat(121) }, { contact: `${"c".repeat(190)}@example.com` }, { name: "two\nlines" }, { law: "a\u0000b" }]) assert.ok(readLegal(form(bad)).problem, JSON.stringify(bad).slice(0, 40));
  for (const contact of ["not an address", "https://example.com/contact", "a@b", "a b@example.com", "<a@example.com>", "a@example.com\nBcc: x@example.com", "@example.com"]) assert.ok(readLegal(form({ contact })).problem, contact);
});

test("removing a system deletes what Seam found there and its scan, as the privacy policy says", async () => {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  await connect(w);
  await runScans(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  assert.ok(w.p.storage.one("SELECT count(*) AS n FROM finding WHERE system_id = ?", system.id).n >= 1);
  assert.equal(w.p.storage.one("SELECT count(*) AS n FROM scan WHERE system_id = ?", system.id).n, 1);
  w.p.storage.run("INSERT INTO job (system_id, kind, target, asked_by, asked, state, pr_number) VALUES (?, 'pin', 'PyPI:django:2.2.0:5.2.17', 1, 1, 'done', 101)", system.id); // a fix (SEAM-JOBS-1)
  assert.equal((await w.ada.post(`/systems/${system.id}/settings/remove`, { sure: "yes" })).headers.get("location"), "/systems/");
  for (const table of ["finding", "scan", "document", "item", "work", "invite", "job"]) assert.equal(w.p.storage.one(`SELECT count(*) AS n FROM ${table} WHERE system_id = ?`, system.id).n, 0, table);
  assert.ok(w.p.storage.one("SELECT removed FROM system WHERE id = ?", system.id).removed !== null);
});

test("what the policy says Seam keeps about a person is all the table holds: no e-mail address, no password", () => {
  const made = MIGRATIONS.flatMap((one) => one.statements).join("\n");
  const person = /CREATE TABLE person \(([\s\S]*?)\)(?:\n|$)/.exec(made)[1];
  assert.deepEqual([...person.matchAll(/^\s*([a-z_]+) /gm)].map((found) => found[1]), ["id", "host_id", "login", "joined"]);
  // SEAM-ONBOARD-1: the sign-in record and the tour, each said in the policy's section 2; still no e-mail address, no password
  assert.deepEqual([...made.matchAll(/ALTER TABLE person ADD COLUMN ([a-z_]+) /g)].map((found) => found[1]), ["name", "last_sign_in", "sign_ins", "tour", "contact_email", "contact_consent", "contact_asked"]);
  // SEAM-AMPLIFY-1: an e-mail address only by consent: one place in the code writes it, the consent view
  const views = readFileSync(new URL("../src/views.js", import.meta.url), "utf8");
  const writes = [...views.matchAll(/SET contact_email = /g)].length;
  assert.equal(writes, 2); // save (with the box ticked) and withdraw (to empty)
  for (const name of readdirSync(new URL("../src/", import.meta.url)).filter((n) => n.endsWith(".js") && n !== "views.js")) {
    assert.doesNotMatch(readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8"), /SET contact_email|contact_email\s*\)\s*VALUES/, name);
  }
});

test("the policy names the e-mail address only where a person may give one; break: without the switch it says Seam keeps none", async () => {
  const on = await plane({ settings: { ...SETTINGS, SEAM_CONTACT_OPT_IN: "1" } });
  const off = await plane();
  const with_ = (await browser(on).get("/privacy")).text;
  const without = (await browser(off).get("/privacy")).text;
  assert.match(with_, /Only if you choose to give it: an e-mail address/);
  assert.match(with_, /no e-mail address that you did not give it/);
  assert.doesNotMatch(without, /Only if you choose to give it/);
  assert.match(without, /Seam keeps no password, no e-mail address,/);
});

test("where a person connects, the two texts are one click away", async () => {
  const w = await setUp();
  await makeApp(w);
  const page = (await w.ada.get("/systems/add")).text; // the connect step
  assert.ok(page.includes('By connecting, you agree to Seam&#x27;s <a href="/terms">terms of use</a> and its <a href="/privacy">privacy policy</a>.') || page.includes('By connecting, you agree to Seam\'s <a href="/terms">terms of use</a> and its <a href="/privacy">privacy policy</a>.'));
});

test("SEAM-JOBS-1, slices 1 and 2: the terms say that Seam opens a pull request of one package when the owner asks, with no AI model; the policy says what a fix keeps and which pass it uses", async () => {
  const w = await setUp();
  const terms = (await w.ada.get("/terms")).text;
  assert.ok(!terms.includes("It does not change your code for you today"));
  assert.ok(terms.includes("When the owner of a system asks, Seam opens a pull request that moves one package to a safer version: one line of requirements.txt, or a lock file and its manifest, worked out by the package manager in a job of Seam&#x27;s own that runs none of your code. It uses no AI model for that. A person reviews it. " + MERGE_WORDS + " You remain responsible for your system.") || terms.includes("When the owner of a system asks, Seam opens a pull request that moves one package to a safer version: one line of requirements.txt, or a lock file and its manifest, worked out by the package manager in a job of Seam's own that runs none of your code. It uses no AI model for that. A person reviews it. " + MERGE_WORDS + " You remain responsible for your system."));
  assert.ok(!terms.includes("Seam's own servers call no AI model.")); // slice 3: no longer true with the operator's AI key; the test below holds the new words
  const privacy = (await w.ada.get("/privacy")).text;
  for (const words of ["asking for a fix", "and of each pull request it opened for you, with the package and the two versions it moved", "for the issues and pull requests you ask Seam to make", "may write a branch and a pull request, for one hour, uses it at once, and throws it away", "its results, its fixes, its changes and its open questions at once", "a private repository of the operator of this Seam", "that may read and write its files but not open a pull request", "the job ends the pass when it is done"]) assert.ok(privacy.includes(words), words);
  // what the policy says a fix keeps is what the job table holds of it: no file, no token
  const made = MIGRATIONS.flatMap((one) => one.statements).join("\n");
  const columns = [.../CREATE TABLE job \(([\s\S]*?)\)(?:\n|$)/.exec(made)[1].matchAll(/^\s*([a-z_]+) /gm)].map((found) => found[1]);
  assert.ok(columns.includes("pr_url") && columns.length === 20, columns.join(","));
  assert.ok(!columns.some((name) => /token|file|content|code$/.test(name)), columns.join(","));
});

// SEAM-JOBS-1, slice 3: "Ask for a change". Each sentence is true with the operator's AI key and
// without it, names the provider through facts.js, and says of a change only what the job table keeps.
const AI = MODEL.agents;
const CHANGE_TERMS = [
  `When this Seam's operator has switched it on, the owner of a system can also ask for a change in their own words. An AI agent of ${AI.provider} makes the change, and Seam opens it as a pull request. An AI agent can be wrong: Seam checks only which files it changed, not whether the change is right or safe. A person reviews and tests it. ${MERGE_WORDS}`,
  `Seam's daily look, the issues it files and "Fix this" use no AI model. "Ask for a change" uses an AI model of ${AI.provider}, with the account of this Seam's operator and at the operator's cost, never yours: at most $3.00 a change, and each owner may ask for at most 2 changes in a calendar month. It works only when the operator has switched it on.`,
];
const CHANGE_PRIVACY = [
  "filing an issue, asking for a fix, asking for a change, inviting someone.",
  `For a change you asked for: the words of your request until the job ends, and then no longer; the numbers of its issue and its pull request; what it cost; what went wrong, in words, if it failed; and the number ${AI.provider} gave the job, until Seam has deleted the job's copy there. If the AI agent changed nothing, Seam keeps what it said, to show you why.`,
  "For a change, Seam reads the files the AI agent wrote, checks them and writes them to your repository; it does not keep them.",
  "<b>Amazon Bedrock</b>, for a change: before Seam sends a request to the AI provider, it sends the words of the request, and nothing else, to Amazon Nova in AWS's regions in the European Union, to check that the request is safe; when Seam recommends a change, it sends the words of the problem and a draft of the request to Amazon Nova the same way, to check the draft. AWS does not keep these words or use them to train its models.",
  `<b>${AI.provider}</b>, the AI provider: only when the owner of a system asks for a change and ticks the box to agree. It receives a copy of that repository's code, the words of the request, and what its AI agent writes, and runs the agent in a sandbox of its own, in the United States. It keeps them until Seam deletes the job's session and its files there: 7 days after the job ends, or within minutes when the system is removed. Until this Seam's operator switches changes on, Seam sends nothing to ${AI.provider}.`,
  `Of a change, Seam keeps only what it cost, because that counts against this Seam's AI budget, and the number ${AI.provider} gave the job, until Seam has deleted the job's copy there, within minutes.`,
  `for reading only, for one hour, and gives it to the sandbox at ${AI.provider} to copy the code. Nothing in the sandbox can write to your repository: Seam itself writes the change on a branch of its own and opens the pull request, with the pass of a fix. The key of this Seam's operator at ${AI.provider} is kept as a secret of Seam's hosting, and is never shown or written to a log.`,
];

// The page's own body (the element of class sx-body, a div or a main), without the shell around it.
function bodyOf(page) {
  const open = /<(div|main) class="sx-body[^"]*">/.exec(page);
  if (open === null) return page;
  let depth = 0;
  for (const tag of page.slice(open.index).matchAll(new RegExp(`<(/?)${open[1]}\\b[^>]*>`, "g"))) {
    depth += tag[1] ? -1 : 1;
    if (depth === 0) return page.slice(open.index, open.index + tag.index + tag[0].length);
  }
  return page;
}

test("SEAM-JOBS-1, slice 3: the terms and the policy name the AI provider, say what a change sends and keeps, and are the same with the AI key and without it", async () => {
  const off = await setUp();
  off.p.context.settings = { ...off.p.context.settings, ...CHECK_ON }; // the same Bedrock values on both sides: the AI key is the only difference
  const on = await changeReady();
  assert.equal(AI.caps.keepDays, 7);
  assert.equal(AI.caps.job, 300);
  const pages = {};
  for (const [state, who] of [["off", off.ada], ["on", on.w.ada]]) {
    const terms = (await who.get("/terms")).text;
    const privacy = (await who.get("/privacy")).text;
    for (const words of CHANGE_TERMS) assert.ok(terms.includes(words), `${state}: ${words.slice(0, 60)}`);
    for (const words of CHANGE_PRIVACY) assert.ok(privacy.includes(words), `${state}: ${words.slice(0, 60)}`);
    pages[state] = [terms, privacy].map((page) => bodyOf(page).replace(/<input type="hidden"[^>]*>/g, "")); // the page's own text: the shell around it differs with the application
  }
  assert.deepEqual(pages.on, pages.off); // one text for both states of the switch
  // what the policy says a change keeps, is what the job table keeps of it
  await on.press();
  await on.alarm();
  const done = on.job();
  assert.deepEqual(JSON.parse(done.detail), { issue: on.w.host.issued[0].number, head: "commit-made-1", base: "main" });
  assert.ok(done.pr_number > 0 && done.cost === 42 && done.session !== "");
  await on.w.ada.post(`/systems/${on.system.id}/settings/remove`, { sure: "yes" });
  const kept = on.job();
  assert.deepEqual({ detail: kept.detail, said: kept.said, pr_url: kept.pr_url, cost: kept.cost }, { detail: "{}", said: "", pr_url: "", cost: 42 });
  await on.alarm();
  assert.equal(on.job().session, ""); // and the provider's number, once the copy there is deleted
  assert.equal(on.agents.sessions[done.session].deleted, true);
});

test("SEAM-AMPLIFY-1: the policy names the host Seam runs on, AWS in Ireland, and Cloudflare only for the check on the sign-in page; break: no Cloudflare without the check", async () => {
  const withCheck = await plane({ settings: { ...SETTINGS, TURNSTILE_SITE_KEY: "0xMADEUP", TURNSTILE_SECRET: ["made", "up"].join("-"), TURNSTILE_HOSTNAMES: "seam.example.com" } });
  const policy = (await browser(withCheck).get("/privacy")).text;
  assert.match(policy, /<b>Amazon Web Services \(AWS\)<\/b>: hosts Seam and what Seam keeps, with AWS Amplify, in its Europe \(Ireland\) region\./);
  assert.match(policy, /stored by Amazon Web Services in its Europe \(Ireland\) region/);
  assert.match(policy, /<b>Cloudflare<\/b>: only on the sign-in page/);
  assert.doesNotMatch(policy, /Cloudflare<\/b>: hosts Seam/);
  assert.doesNotMatch(policy, /in front of (it|Seam)/);
  const without = (await browser(await plane()).get("/privacy")).text;
  assert.doesNotMatch(without, /Cloudflare/);
  assert.match(without, /Amazon Web Services/);
});

// SEAM-LEARN-1, slice 3 (3.6): what Learn keeps and sends is in the policy only when Learn is on, and Nova 2 Lite is named only when its model is set.
test("3.6: the policy says Learn keeps the names and paths of the files, never the code, and names Nova 2 Lite for Learn only when Learn is on and its model is set; break: off, it says nothing of Learn", async () => {
  const LEARN = { LEARN_BEDROCK_REGION: "eu-west-1", LEARN_BEDROCK_MODEL_ID: "eu.amazon.nova-2-lite-v1:0" };
  const read = async (settings) => (await browser(await plane({ settings: { ...SETTINGS, ...settings } })).get("/privacy")).text.replaceAll("&#x27;", "'");
  const both = await read({ SEAM_LEARN: "1", ...LEARN });
  assert.match(both, /the names and paths of the system's files, never its code/);
  assert.match(both, /the first 1,500 characters of each repository's README/);
  assert.match(both, /<b>Amazon Bedrock<\/b>, for Learn: once for each system that learns/);
  assert.match(both, /Amazon Nova 2 Lite answers from AWS's regions in the European Union/);
  assert.match(both, /never the value of a setting/);
  assert.match(both, /the names and line numbers that Seam read in each file/); // slice 4: the facts that an update starts from
  assert.match(both, /only in a pull request, as the file <code>\.seam\/graph\.json<\/code>: names, paths and counts, no code\. Seam merges a pull request only/);
  assert.ok(both.includes(MERGE_WORDS));
  const switchOnly = await read({ SEAM_LEARN: "1" });
  assert.match(switchOnly, /the names and paths of the system's files, never its code/);
  assert.doesNotMatch(switchOnly, /Nova 2 Lite|for Learn: once/, "no model is set: Seam sends nothing to one for Learn");
  const modelOnly = await read(LEARN);
  assert.doesNotMatch(modelOnly, /names and paths of the system's files|Nova 2 Lite|Learn|graph\.json/, "Learn is off: the policy is as it was");
  assert.doesNotMatch(await read({}), /Learn/);
});

// SEAM-FIXES-2: the promise is one sentence everywhere. "Seam never merges" is gone from every page and from the pull request's text;
// each says when Seam merges. A page that kept the old promise would be a lie told to a founder.
test("SEAM-FIXES-2: Seam merges a pull request only when an owner or admin presses Yes, put it live, on the terms, the policy, the pages and the pull request", async () => {
  const x = await world();
  await x.approve("pyyaml");
  await x.approve("django").catch(() => null); // a second job is refused while one runs: no matter
  const unescape = (page) => page.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
  const pages = {
    landing: (await browser(await plane({ settings: { ...SETTINGS, SEAM_LANDING: "1" } })).get("/")).text, // the landing page is a switch (SEAM_LANDING=1)
    terms: (await x.w.ada.get("/terms")).text,
    privacy: (await x.w.ada.get("/privacy")).text,
    howSeamWorks: (await x.w.ada.get("/how-seam-works")).text,
    systems: (await x.w.ada.get("/systems/")).text,
    home: await x.page(),
    settings: (await x.w.ada.get(`/systems/${x.system.id}/settings`)).text,
  };
  for (const [name, page] of Object.entries(pages)) assert.doesNotMatch(unescape(page), /never merges?|does not merge|merges nothing on its own|never writes? to (a|your) main branch/i, name);
  assert.ok(pages.terms.includes(MERGE_WORDS), "terms");
  assert.ok(unescape(pages.landing).includes(MERGE_PLAIN) && !unescape(pages.landing).includes(MERGE_WORDS), "landing: the plain words, with no pull request on its face");
  assert.ok(unescape(pages.howSeamWorks).includes("Nothing goes live until an owner or admin says yes"), "how Seam works");
  assert.ok(unescape(pages.home).includes(MERGE_PLAIN), "the founder's home says it in plain words, in the detail of a card"); // the precise sentence stays in the terms, the privacy page and the pull request
  assert.ok(!unescape(pages.home).includes(MERGE_WORDS) && /^Seam puts a change live only when you say yes, and only if \S+ shows it ready\.$/.test(MERGE_PLAIN));
  assert.ok(pages.privacy.includes("who approved the merge and when") && pages.privacy.includes("presses Yes, put it live"), "privacy");
  assert.ok(!pages.terms.includes("Approve and merge") && !pages.privacy.includes("Approve and merge") && !pages.landing.includes("Approve and merge"), "the old name of the button is gone");
  assert.ok(REPOSITORY_APP.plain.pull_requests.includes(MERGE_WORDS)); // the promise panel's own sentence, from the manifest's table
  assert.ok(unescape(pages.systems).includes(REPOSITORY_APP.plain.pull_requests) || unescape((await x.w.ada.get("/systems/add")).text).includes(REPOSITORY_APP.plain.pull_requests));
  for (const pull of x.w.host.pulls) {
    assert.ok(pull.body.includes(MERGE_WORDS), "the pull request");
    assert.doesNotMatch(pull.body, /never merges/i);
  }
  assert.ok(x.w.host.pulls.length >= 1);
  assert.match("Seam never merges. A person reviews it.", /never merges?|does not merge|merges nothing on its own/i);
  assert.match("Seam never writes to your main branch.", /never writes? to (a|your) main branch/i); // break: the second old promise // break: the old promise is what the test above would find
});
