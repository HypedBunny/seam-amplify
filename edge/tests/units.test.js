// The plain functions of edge/src/: the template helper, JSON as Python reads it, Python's rules
// for texts, the storage adapters and the migrations, and the Durable Object class.

import assert from "node:assert/strict";
import { test } from "node:test";
import { controlPlaneClass, durableStorage, OLDER } from "../src/durable.js";
import { escape, html, isFragment, page } from "../src/html.js";
import { dateFormat, isPrintable, parseQs, pyLen, pySlice, pyStrip, quote, quotePlus, strptime, TooManyFields } from "../src/py.js";
import { canonical, dumps, isInt, JsonError, MAX_DEPTH, parse, parseExact, PyFloat } from "../src/pyjson.js";
import { MIGRATIONS, migrate } from "../src/storage.js";
import { openNode } from "../src/storage-node.js";
import { SETTINGS, StandInBase, standInStorage } from "./plane.mjs";

const SCRIPT = "<script>alert('x')</script>";

// --- The template helper: every value is text.

test("a value is text: each special character is written as Django writes it", () => {
  assert.equal(page(html`<p title="${`"&'<>`}">${SCRIPT}</p>`), '<p title="&quot;&amp;&#x27;&lt;&gt;">&lt;script&gt;alert(&#x27;x&#x27;)&lt;/script&gt;</p>');
  assert.equal(escape("plain"), "plain");
  assert.equal(page(html`${[html`<b>${1}</b>`, 2, null, undefined, false, "<i>"]}`), "<b>1</b>2&lt;i&gt;");
});

test("there is no way to mark a text as markup", () => {
  const fake = { text: SCRIPT, toString: () => SCRIPT };
  assert.equal(page(html`${fake}`), "&lt;script&gt;alert(&#x27;x&#x27;)&lt;/script&gt;");
  assert.ok(!isFragment(fake) && !isFragment(Object.create(Object.getPrototypeOf(html``))));
  assert.throws(() => html`${Object.create(Object.getPrototypeOf(html`<b>`))}`); // a copy of a fragment's kind is no fragment, and has no text to give
  assert.throws(() => page(fake));
  assert.throws(() => page("<p>"));
});

test("break: text joined without the helper would run as markup", () => {
  const joined = `<p>${SCRIPT}</p>`;
  assert.ok(joined.includes("<script>"));
  assert.ok(!page(html`<p>${SCRIPT}</p>`).includes("<script>"));
});

// --- JSON as Python reads it.

test("an integer is not a number with a fraction, and an integer has no size limit", () => {
  const read = (text) => parse(text).value;
  assert.equal(read("1"), 1);
  assert.ok(isInt(read("1")) && !isInt(read("1.0")) && !isInt(read("1e2")) && !isInt(read("true")));
  assert.ok(read("1.0") instanceof PyFloat && read("2e0") instanceof PyFloat);
  assert.equal(read("12345678901234567890"), 12345678901234567890n);
  assert.ok(isInt(read("12345678901234567890")));
  assert.ok(isInt(read("9007199254740992")));
  assert.ok(!isInt(read("1e21")) && !isInt(read("1E+21")));
  assert.equal(read("-0"), 0);
  assert.ok(read("NaN") instanceof PyFloat && read("-Infinity").value === -Infinity);
  assert.throws(() => read("1".repeat(4301)), JsonError);
  assert.deepEqual(read('{"a": 1, "a": 2}'), { a: 2 });
  assert.equal(Object.getPrototypeOf(read('{"__proto__": {"x": 1}}')).x, undefined);
});

test("the fast way is taken only for the form JSON.stringify writes", () => {
  assert.equal(parse('{"a":[1,"x"]}').plain, true);
  for (const text of ['{"a": 1}', '{"a":1.0}', '{"a":-0}', '{"a":"\\u0041"}', '{"10":1,"9":2}', '{"a":1,"a":2}']) assert.equal(parse(text).plain, false, text);
});

test("nesting deeper than Python's limit is refused, and no deeper", () => {
  const nested = (depth) => '{"done":' + "[".repeat(depth) + "]".repeat(depth) + "}";
  assert.doesNotThrow(() => parse(nested(MAX_DEPTH)));
  assert.throws(() => parse(nested(MAX_DEPTH + 1)), JsonError);
  assert.throws(() => parseExact("[".repeat(100_000)), JsonError);
});

test("what Python refuses is refused", () => {
  for (const text of ["", "[1,]", '{"a":1,}', "1 2", "'x'", '"\\x"', '"a\nb"', "﻿{}", "{1: 2}", "[", "01", "+1", ".5", "NaNa"]) assert.throws(() => parseExact(text), JsonError, JSON.stringify(text));
});

test("JSON is written as Python writes it: the canonical form, and Django's answers", () => {
  assert.equal(canonical({ b: 1, a: ["é", "\n", 12345678901234567890n] }), '{"a":["é","\\n",12345678901234567890],"b":1}');
  assert.equal(dumps({ ok: true, error: "é\u007f " }), '{"ok": true, "error": "\\u00e9\\u007f\\u2028"}');
  assert.throws(() => canonical(new PyFloat(1.5)));
});

// --- Python's rules for texts.

test("lengths in code points, printable as Python says, strip as Python strips", () => {
  assert.equal(pyLen("😀😀"), 2);
  assert.equal(pyLen("\ud800"), 1);
  assert.equal(pySlice("😀😀😀", 2), "😀😀");
  assert.ok(isPrintable("a b é 😀") && !isPrintable("a\nb") && !isPrintable(" ") && !isPrintable(" ") && !isPrintable("\ud800") && isPrintable(""));
  assert.equal(pyStrip("\x1c　 a \x85"), "a");
  assert.equal(pyStrip("﻿a"), "﻿a"); // not a space for Python
});

test("a URL part is quoted as Python's urllib quotes it", () => {
  assert.equal(quote("a b/c~!*'()é", ""), "a%20b%2Fc~%21%2A%27%28%29%C3%A9");
  assert.equal(quote("a/b c"), "a/b%20c");
  assert.equal(quotePlus("a b&c=d"), "a+b%26c%3Dd");
});

test("a query is read as Django reads it, and too many fields are refused", () => {
  assert.deepEqual(parseQs("a=1&b&c=x+y&a=2&=z&d=%FF"), [["a", "1"], ["b", ""], ["c", "x y"], ["a", "2"], ["", "z"], ["d", "�"]]);
  assert.equal(parseQs(Array.from({ length: 50 }, (_, n) => `f${n}=1`).join("&"), 50).length, 50);
  assert.throws(() => parseQs(Array.from({ length: 51 }, (_, n) => `f${n}=1`).join("&"), 50), TooManyFields);
});

test("a time is read as Python's strptime reads it, and is null where Python raises", () => {
  assert.equal(strptime("2026-11-15T13:04:55Z").toISOString(), "2026-11-15T13:04:55.000Z");
  assert.equal(strptime("٢٠٢٦-11-15T13:04:55Z").getUTCFullYear(), 2026);
  for (const text of ["2026-13-01T00:00:00Z", "2026-02-30T00:00:00Z", "2026-11-15T13:04:60Z", "0000-01-01T00:00:00Z", "٢٠٢٦-١١-١٥T١٣:٠٤:٥٥Z", "2026-11-15"]) assert.equal(strptime(text), null, text);
  assert.equal(dateFormat(new Date(Date.UTC(2026, 10, 18, 9, 5)), "l j M Y, H:i"), "Wednesday 18 Nov 2026, 09:05");
});

// --- The storage, its two adapters, and the migrations.

for (const [name, open] of [["Node's", () => openNode()], ["the Durable Object's", () => durableStorage(standInStorage())]]) {
  test(`${name} storage keeps a transaction's writes together, or none of them`, () => {
    const storage = open();
    migrate(storage, 1);
    storage.run("INSERT INTO person (host_id, login, joined) VALUES (?, ?, ?)", "101", "ada", 1);
    assert.throws(() =>
      storage.transaction(() => {
        storage.run("INSERT INTO person (host_id, login, joined) VALUES (?, ?, ?)", "102", "ben", 1);
        throw new Error("half way");
      }),
    );
    assert.equal(storage.one("SELECT count(*) AS n FROM person").n, 1);
    assert.equal(storage.one("UPDATE person SET login = ? WHERE host_id = ? RETURNING id", "ada", "101").id, 1);
    assert.equal(storage.one("SELECT id FROM person WHERE host_id = ?", "nobody"), null);
    assert.deepEqual(migrate(storage, 2), []); // applied once
  });
}

test("the migrations are numbered in order and only go forward", () => {
  const storage = openNode();
  assert.deepEqual(migrate(storage, 1), MIGRATIONS.map((one) => one.number));
  storage.run("INSERT INTO migration (number, about, applied) VALUES (?, ?, ?)", 99, "a later build", 1);
  assert.throws(() => migrate(storage, 2), /older than the database/);
  assert.throws(() => migrate(openNode(), 1, [{ number: 2, about: "", statements: [] }, { number: 1, about: "", statements: [] }]), /in order/); // break: a list out of order
});

test("the Durable Object class answers with handle, on its own SQLite, with the migrations applied first", async () => {
  const ControlPlane = controlPlaneClass(StandInBase);
  const object = new ControlPlane({ storage: standInStorage() }, { ...SETTINGS });
  assert.equal(object.storage.one("SELECT count(*) AS n FROM migration").n, MIGRATIONS.length);
  const health = await object.fetch(new Request(SETTINGS.SEAM_ORIGIN + "/health", { headers: { "x-forwarded-proto": "https" } }));
  assert.equal(health.status, 200);
  assert.equal(await health.text(), "up");
  const landing = await object.fetch(new Request(SETTINGS.SEAM_ORIGIN + "/", { headers: { "x-forwarded-proto": "https", "x-forwarded-for": "203.0.113.7" } }));
  assert.equal(landing.status, 200);
  const plain = await object.fetch(new Request(SETTINGS.SEAM_ORIGIN + "/")); // not through the entry: no protocol was set
  assert.equal(plain.status, 301);
});

test("the class gives the control plane only the values it is told to, and starts again on the same storage", async () => {
  const storage = standInStorage();
  const ControlPlane = controlPlaneClass(StandInBase, undefined, (env) => ({ SEAM_ORIGIN: env.SEAM_ORIGIN, SEAM_SECRET_KEY: env.SEAM_SECRET_KEY }));
  const object = new ControlPlane({ storage }, { ...SETTINGS, SEAM_DEBUG: "1" });
  assert.equal(object.settings.SEAM_DEBUG, undefined);
  assert.equal(object.settings.SEAM_BEHIND_PROXY, "1");
  object.storage.run("INSERT INTO person (host_id, login, joined) VALUES (?, ?, ?)", "101", "ada", 1);
  const again = new ControlPlane({ storage }, { ...SETTINGS }); // the object is evicted and made again: the migrations are not applied twice
  assert.equal(again.storage.one("SELECT count(*) AS n FROM person").n, 1);
  const Every = controlPlaneClass(StandInBase);
  assert.equal(new Every({ storage: standInStorage() }, { ...SETTINGS, SEAM_DEBUG: "1" }).settings.SEAM_DEBUG, "1"); // break: by default, all of them
});

test("code older than its database serves nothing, and says so, and the database is not touched", async () => {
  const storage = standInStorage();
  const ControlPlane = controlPlaneClass(StandInBase);
  new ControlPlane({ storage }, { ...SETTINGS });
  storage.sql.exec("INSERT INTO migration (number, about, applied) VALUES (?, ?, ?)", 99, "a later build", 1);
  const error = console.error;
  console.error = () => {};
  try {
    const older = new ControlPlane({ storage }, { ...SETTINGS });
    for (const path of ["/health", "/", "/runner/v1/pull"]) {
      const answer = await older.fetch(new Request(SETTINGS.SEAM_ORIGIN + path, { headers: { "x-forwarded-proto": "https" } }));
      assert.equal(answer.status, 503, path);
      assert.equal(await answer.text(), OLDER);
    }
  } finally {
    console.error = error;
  }
  assert.equal(storage.sql.exec("SELECT max(number) AS n FROM migration").toArray()[0].n, 99);
});

test("the settings refuse to start without https, or with a name on the list", async () => {
  const { readSettings, NotSetUp } = await import("../src/settings.js");
  const key = { SEAM_SECRET_KEY: "made-up-" + "k".repeat(40) };
  assert.throws(() => readSettings({}), NotSetUp);
  assert.throws(() => readSettings({ SEAM_ORIGIN: "https://seam.example.com" }), /SEAM_SECRET_KEY/);
  assert.throws(() => readSettings({ ...key, SEAM_ORIGIN: "http://seam.example.com" }), /SEAM_ORIGIN/);
  assert.throws(() => readSettings({ ...key, SEAM_ORIGIN: "https://seam.example.com", SEAM_ALLOWED_ACCOUNTS: "ada" }), /not an account number/);
  assert.deepEqual([...readSettings({ ...key, SEAM_ORIGIN: "https://seam.example.com/", SEAM_ALLOWED_ACCOUNTS: " 101, 102 ,," }).allowed], ["101", "102"]);
  assert.equal(readSettings({ ...key, SEAM_ORIGIN: "https://seam.example.com/" }).origin, "https://seam.example.com");
  assert.equal(readSettings({ SEAM_DEBUG: "1" }).origin, "http://127.0.0.1:8000"); // a developer's machine: a key of its own
});

test("a picture's bytes are the same from the runtime's own decoder and from the copy that Node uses", async () => {
  const { fromBase64 } = await import("../src/views.js");
  const { PICTURES } = await import("../src/static.js");
  const { readFileSync } = await import("node:fs");
  const native = (text) => Uint8Array.from(Buffer.from(text, "base64")); // a stand-in for Uint8Array.fromBase64, which Node 22 has not
  for (const name of Object.keys(PICTURES)) {
    const file = readFileSync(new URL(`../../control/static/${name}`, import.meta.url));
    assert.ok(Buffer.from(fromBase64(PICTURES[name], null)).equals(file), name);
    assert.ok(Buffer.from(fromBase64(PICTURES[name], native)).equals(file), name);
  }
  assert.deepEqual(Object.keys(PICTURES).sort(), ["icon-256.png", "icon-32.png", "schibsted-grotesk.woff2", "seam-mark.png"]);
});

// --- The Plan's sums, and the relay key of a reviewer.

test("a plan whose sums do not hold is refused; break: without the check of the sums it is taken", async () => {
  const { planDocument, BadShape } = await import("../src/documents.js");
  const { STEP_BOUNDS } = await import("../src/facts.js");
  const [least] = STEP_BOUNDS;
  const step = (n, cap) => ({ n, goal: "Do one thing.", checks: ["It works."], cap, likely: least, risk: "ordinary", touches: [] });
  const card = (outcome, caps, fromSeam = true) => {
    const steps = caps.map((cap, at) => step(at + 1, cap));
    return { outcome, steps, stops: [], ai: { likely: steps.reduce((sum, one) => sum + one.likely, 0), high: steps.reduce((sum, one) => sum + one.cap, 0) }, review: { likely: 30, high: 60 }, ci: { likely: 1, high: 2 }, weeks: { likely: 1, high: 2 }, from_seam: fromSeam, stack: "", rung: "", after: [] };
  };
  const tests = ["successor", "risks", "costs", "behaviour", "hire"].map((name, at) => ({ test: name, points: "upgrade", words: "Because.", item: at < 3 ? "" : `plan.q.${at === 3 ? "b" : "h"}.0123456789abcdef`, relayed: false }));
  const part = { id: "0123456789abcdef", name: "shop/web", language: "PHP", built_on: "", state: "supported", dead: false, target: "", rungs: [], tests, points: 0, recommend: "Upgrade", offered: ["Upgrade", "Rebuild"], chosen: "Upgrade", chosen_by: "code", why: "", planned: true, item: "plan.card.0123456789abcdef", cards: [card("Upgrade", [least, 2 * least]), card("Rebuild", [least], false)], second: null, rebuild_plan: false };
  const high = 3 * least;
  const body = {
    version: 1, kind: "plan.run", made: "2026-11-18T10:00:00Z", ledger: "a".repeat(64), parts: [part],
    statement: { ai: { likely: 2 * least, high }, ci: { likely: 1, high: 2 }, review: { likely: 30, high: 60 }, weeks: { likely: 1, high: 2 }, hosting: { likely: 0, high: 0 }, upkeep: { likely: 0, high: 0 }, githost: "maybe", stop: null, budget: { plan: Math.ceil(high / 1e6), step: Math.ceil((2 * least) / 1e6) }, after: { rungs: 0, likely: 0, high: 0 }, quote: null, developer: [], steps: 2 },
    budget: { plan: Math.ceil(high / 1e6), step: Math.ceil((2 * least) / 1e6), now_plan: 0, now_step: 0, enough: false, file: false, settings: { name: "Shop", record_branch: "seam-record", monthly_budget_usd: 40, runner_image: "", exclude: [] } },
    approval: { item: "plan.approve.0123456789abcdef", approved: false, by: "" }, requote: null, reviewer: { named: false, login: "" }, stopped: false, net: { recorded: false }, unsure: [], second_note: "",
    cut: { parts: 0, steps: 0, caps: 0, texts: 0, figures: 0, missing: 0 }, cost: { spent: 0, calls: 0 }, models: [], checks: { planned: "pass", caps: "pass", second: "pass", net: "pass" },
  }; // prettier-ignore
  assert.equal(planDocument(structuredClone(body)).kind, "plan.run");
  const forged = structuredClone(body);
  forged.statement.budget.plan = forged.budget.plan = 999_999;
  assert.throws(() => planDocument(structuredClone(forged)), BadShape);
  const zero = structuredClone(body);
  zero.statement.ai = { likely: 0, high: 0 };
  assert.throws(() => planDocument(structuredClone(zero)), BadShape);
  assert.equal(planDocument(structuredClone(forged), () => {}).kind, "plan.run"); // the break: the forged budget is taken
});

test("the relay key of a reviewer is hashlib's sha256, cut to 16", async () => {
  const { sha256Text } = await import("../src/sha256.js");
  const { createHash } = await import("node:crypto");
  for (const login of ["ben", "a", "x".repeat(39), "é"]) assert.equal(sha256Text(login), createHash("sha256").update(login, "utf8").digest("hex"));
});
