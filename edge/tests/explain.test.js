// SEAM-AMPLIFY-1: "Explain this finding" by Amazon Nova through the Amplify Bedrock integration. A
// made-up Converse answers through the test's context: no network, no model. The model is called only on
// the owner's press, gets the finding's words and no code, and each person's and the whole Seam's monthly
// limits hold, with the operator named when a person reaches theirs.

import assert from "node:assert/strict";
import { test } from "node:test";
import { costOf, LIMITS, PRICES, readExplain, reserveOf, SYSTEM } from "../src/explain.js";
import { connect, makeApp, runScans, setUp, testRepository } from "./madeuphost.mjs";

const MODEL = "eu.amazon.nova-2-lite-v1:0";
const ON = { BEDROCK_REGION: "eu-west-1", BEDROCK_MODEL_ID: MODEL };

async function site({ on = true, answer = "It means the package has a known hole.\n\nMove to the fixed version first." } = {}) {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].filter((one) => one.full_name === "ada/shop");
  testRepository(w);
  await connect(w);
  await runScans(w);
  if (on) w.p.context.settings = { ...w.p.context.settings, ...ON };
  const asked = [];
  w.p.context.converse = async (input) => {
    asked.push(input);
    if (answer instanceof Error) throw answer;
    return { output: { message: { role: "assistant", content: [{ text: answer }] } }, usage: { inputTokens: 900, outputTokens: 150 }, stopReason: "end_turn" };
  };
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  const findings = w.p.storage.all("SELECT * FROM finding WHERE system_id = ? AND gone IS NULL ORDER BY rank DESC, id", system.id);
  const home = async (who = w.ada) => (await who.get(`/systems/${system.id}/`)).text;
  const press = (finding, who = w.ada) => who.post(`/systems/${system.id}/findings/${finding.id}/explain`, {});
  const person = (login) => w.p.storage.one("SELECT id FROM person WHERE login = ?", login).id;
  return { w, system, findings, home, press, asked, person };
}

// The finding whose entry has the button: the top row of the page, or the first of a package.
const buttonFinding = (page, findings) => findings.find((one) => page.includes(`/findings/${one.id}/explain"`));

test("off without the integration's values: no button, a press calls nothing, the policy names no Bedrock", async () => {
  const { w, findings, home, press, asked } = await site({ on: false });
  assert.ok(findings.length > 0);
  assert.doesNotMatch(await home(), /Explain this/);
  const pressed = await press(findings[0]);
  assert.equal(pressed.status, 302);
  assert.equal(asked.length, 0);
  assert.equal(w.p.storage.all("SELECT * FROM explanation").length, 0);
  assert.doesNotMatch((await w.ada.get("/privacy")).text, /Bedrock/);
  assert.equal(readExplain((name) => ({ BEDROCK_REGION: "eu-west-1", BEDROCK_MODEL_ID: "some.other-model" })[name] ?? ""), null); // a model without a price: off
});

test("the owner's press: one call with the finding's words and no code, the words shown as the model's, kept, and counted at their real cost", async () => {
  const { w, findings, home, press, asked } = await site();
  const page = await home();
  const one = buttonFinding(page, findings);
  assert.ok(one, "an entry has the button");
  assert.match(page, /0 of 14 this month/);
  const pressed = await press(one);
  assert.equal(pressed.status, 302);
  assert.equal(pressed.headers.get("location"), `/systems/${one.system_id}/#entry-${one.id}`);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].modelId, MODEL);
  assert.equal(asked[0].system[0].text, SYSTEM);
  assert.equal(asked[0].inferenceConfig.maxTokens, 600);
  const sent = asked[0].messages[0].content[0].text;
  assert.ok(sent.includes(one.title) && sent.includes(one.fix));
  assert.ok(!sent.includes("node_modules/lodash") && !sent.includes("lockfileVersion"), "no file of the repository is sent");
  const after = await home();
  assert.match(after, /Explained by Amazon Nova 2 Lite\. It can be wrong/);
  assert.match(after, /<p>It means the package has a known hole\.<\/p><p>Move to the fixed version first\.<\/p>/);
  assert.match(after, /1 of 14 this month/);
  const row = w.p.storage.one("SELECT * FROM explanation");
  assert.equal(row.cost, costOf(PRICES[MODEL], 900, 150));
  assert.ok(row.done !== null);
  // kept: a second press, by anyone, calls nothing
  await press(one);
  assert.equal(asked.length, 1);
});

test("the reviewer may read an explanation but not press; the demo person never gets the button", async () => {
  const { findings, home, press, asked, w } = await site();
  const one = buttonFinding(await home(), findings);
  assert.equal((await press(one, w.reviewer)).status, 404); // the owner-only rule: not the reviewer's
  assert.equal(asked.length, 0);
  assert.doesNotMatch(await home(w.reviewer), /Explain this<\/button>/);
});

test("a person's limit: 14 a month or $1, whichever comes first, then the operator is named; the next month starts again", async () => {
  const { w, findings, home, press, asked, person } = await site();
  await w.ada.post("/operator/legal", { name: "Acme", contact: "help@acme.example", law: "The law of Utopia" });
  const one = buttonFinding(await home(), findings);
  const ada = person("ada");
  const add = (cost, n = 1, who = ada) => {
    for (let i = 0; i < n; i++) w.p.storage.run("INSERT INTO explanation (finding_id, person_id, asked, model, cost, words, done) VALUES (?, ?, ?, ?, ?, 'old', ?)", findings.at(-1).id, who, w.p.state.now, MODEL, cost, w.p.state.now);
  };
  add(10, 14);
  await press(one);
  assert.equal(asked.length, 0);
  const page = await home();
  assert.match(page, /You have used this month&#x27;s explanations \(14 explanations or \$1\.00 a month\)\. They start again on the 1st\. To get more now, contact Acme at help@acme\.example\./);
  // the cost limit: a call that could take the person past $1 is refused
  w.p.storage.run("DELETE FROM explanation");
  add(LIMITS.personCost - reserveOf(PRICES[MODEL]) + 1);
  await press(one);
  assert.equal(asked.length, 0);
  // the next month: the same person may ask again
  w.p.state.now = Date.UTC(2026, 11, 1, 9, 0, 0);
  await press(one);
  assert.equal(asked.length, 1);
});

test("the whole Seam's $4 a month: one more call that could pass it is refused for everyone", async () => {
  const { w, findings, home, press, asked, person } = await site();
  const one = buttonFinding(await home(), findings);
  w.p.storage.run("INSERT INTO explanation (finding_id, person_id, asked, model, cost, words, done) VALUES (?, ?, ?, ?, ?, 'old', ?)", findings.at(-1).id, person("ben"), w.p.state.now, MODEL, LIMITS.allCost - reserveOf(PRICES[MODEL]) + 1, w.p.state.now);
  await press(one);
  assert.equal(asked.length, 0);
  assert.match(await home(), /This Seam has used its \$4\.00 of explanations for this month\./);
});

test("a failed call counts nothing and says so; the model's words are shown as text, never as markup", async () => {
  const failing = await site({ answer: new Error("throttled") });
  const one = buttonFinding(await failing.home(), failing.findings);
  await failing.press(one);
  assert.equal(failing.asked.length, 1);
  assert.equal(failing.w.p.storage.all("SELECT * FROM explanation").length, 0);
  assert.match(await failing.home(), /Seam could not get an explanation just now, and nothing was counted\./);
  const marked = await site({ answer: "<script>alert(1)</script> Update it." });
  const two = buttonFinding(await marked.home(), marked.findings);
  await marked.press(two);
  const page = await marked.home();
  assert.ok(!page.includes("<script>alert(1)</script>"));
  assert.ok(page.includes("&lt;script&gt;alert(1)&lt;/script&gt; Update it."));
});

test("with the feature on, the privacy policy names Amazon Bedrock, what it gets and that no code goes", async () => {
  const { w } = await site();
  const text = (await w.ada.get("/privacy")).text;
  assert.match(text, /<b>Amazon Bedrock<\/b>, the AI service of AWS: only when the owner of a system presses Explain this on a finding\./);
  assert.match(text, /never the system's code, and Amazon Nova 2 Lite answers from AWS's regions in the European Union\./);
});

// F1 (SEAM-LEARN-1, slice 2): "Remove Seam" deletes the findings of a system. An explanation holds a
// foreign key to its finding, and Postgres refuses the delete while one exists. Node's own SQLite
// enforces foreign keys too (node:sqlite turns them on), so this test fails here when the delete order is wrong.
test("F1: Remove Seam deletes the explanations of the system's findings first, so the delete is not refused", async () => {
  const { w, system, findings, home, press } = await site();
  if (w.p.storage.kind !== "postgres") assert.equal(w.p.storage.one("PRAGMA foreign_keys").foreign_keys, 1, "the test database enforces foreign keys, as Postgres does"); // PRAGMA is SQLite's own: Postgres always enforces them
  const one = buttonFinding(await home(), findings);
  await press(one);
  assert.equal(w.p.storage.all("SELECT * FROM explanation").length, 1);
  const removed = await w.ada.post(`/systems/${system.id}/settings/remove`, { sure: "yes" });
  assert.equal(removed.headers.get("location"), "/systems/");
  assert.equal(w.p.storage.all("SELECT * FROM finding WHERE system_id = ?", system.id).length, 0);
  assert.equal(w.p.storage.all("SELECT * FROM explanation").length, 0);
});
