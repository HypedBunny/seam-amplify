// The guards of the JavaScript control plane, each with its break test: the guard taken out (a
// part of makeHandle replaced, as Django's tests take a middleware out), the request that it
// refuses goes through, so the refusal test does test that guard.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { test } from "node:test";
import { CONTENT_POLICY, makeHandle } from "../src/handle.js";
import { RULES, PUBLIC, OPEN, PUBLIC_NAMES, OPEN_NAMES } from "../src/roles.js";
import { resolve, ROUTES } from "../src/routes.js";
import { CLAIM_RULES } from "../src/tokens.js";
import * as record from "../src/record.js";
import { SETUP_PATH } from "../src/facts.js";
import { browser, call, claims, ORIGIN, plane, SETTINGS, sign, signedIn, withSystem } from "./plane.mjs";

const strict = (headers) =>
  headers.get("content-security-policy") === CONTENT_POLICY &&
  headers.get("cache-control") === "no-store" &&
  headers.get("x-content-type-options") === "nosniff" &&
  headers.get("cross-origin-resource-policy") === "same-origin" &&
  headers.get("referrer-policy") === "same-origin" &&
  headers.get("cross-origin-opener-policy") === "same-origin" &&
  headers.has("permissions-policy");

// --- Every URL has a rule, and a URL without one answers nobody.

test("every address has one of the rules, and the public and open ones are short lists", () => {
  assert.ok(ROUTES.length >= 20);
  for (const route of ROUTES) assert.ok(RULES.includes(route.view.rule), route.name);
  assert.deepEqual(new Set(ROUTES.filter((route) => route.view.rule === PUBLIC).map((route) => route.name)), new Set(PUBLIC_NAMES));
  assert.deepEqual(new Set(ROUTES.filter((route) => route.view.rule === OPEN).map((route) => route.name)), new Set(OPEN_NAMES));
  assert.deepEqual(new Set(ROUTES.map((route) => route.view.rule)), new Set(RULES));
});

test("break: an address without a rule, or one that calls itself public or open, is refused at run time", async () => {
  const reached = { run: () => new Response("reached") };
  const routes = [
    { name: "bare", pattern: "bare", view: reached, regex: /^bare$/ },
    { name: "open", pattern: "open", view: { ...reached, rule: PUBLIC }, regex: /^open$/ },
    { name: "unread", pattern: "unread", view: { ...reached, rule: OPEN }, regex: /^unread$/ },
    { name: "made-up", pattern: "made-up", view: { ...reached, rule: Object.freeze({ name: "public", who: "anyone", roles: [] }) }, regex: /^made-up$/ },
  ];
  const p = await plane({ parts: { routes } });
  for (const path of ["/bare", "/open", "/unread", "/made-up"]) {
    const answer = await browser(p).get(path);
    assert.equal(answer.status, 403, path);
    assert.equal(answer.text, "No rule allows this.");
  }
  assert.equal(ROUTES.filter((route) => !RULES.includes(route.view.rule)).length, 0);
  assert.equal(routes.filter((route) => !RULES.includes(route.view.rule)).map((route) => route.name).join(), "bare,made-up"); // the list check finds them
});

test("break: without the rule's check a page is served to anyone", async () => {
  const p = await plane();
  assert.equal((await browser(p).get("/systems/elsewhere")).status, 302); // sent to sign in
  const open = await plane({ parts: { enforce: () => null } });
  assert.equal((await browser(open).get("/systems/elsewhere")).status, 200); // so the refusals above do test the rule's check
  const relabelled = await plane({ parts: { routes: ROUTES.map((route) => (route.name === "elsewhere" ? { ...route, view: { run: route.view.run, rule: PUBLIC } } : route)) } });
  assert.equal((await browser(relabelled).get("/systems/elsewhere")).status, 403); // public only for the named pages
});

// --- The strict headers on every answer.

test("every answer carries the strict headers, and a static file too", async () => {
  const p = await plane();
  const { owner, id } = await withSystem(p);
  const nobody = browser(p);
  const answers = [await nobody.get("/"), await owner.get(`/systems/${id}/`), await nobody.get("/static/seam.css"), await nobody.get("/nope"), await nobody.post("/sign-out"), await nobody.get("/health")];
  answers.push(await call(p, "pair", {}, { pairing: "x" }).then(() => nobody.get("/health")));
  for (const answer of answers) assert.ok(strict(answer.headers), answer.status);
  assert.equal(answers[0].headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
  for (const part of ["default-src 'none'", "script-src 'self'", "form-action 'self'", "frame-ancestors 'none'", "base-uri 'none'"]) assert.ok(CONTENT_POLICY.includes(part));
  assert.ok(!/unsafe|\*|http/.test(CONTENT_POLICY));
});

test("a picture is served as the file's own bytes, with its type, the strict headers and the policy's images from this site only", async () => {
  const { readFileSync } = await import("node:fs");
  const p = await plane();
  for (const name of ["seam-mark.png", "icon-32.png", "icon-256.png"]) {
    const file = readFileSync(new URL(`../../control/static/${name}`, import.meta.url));
    for (let time = 0; time < 2; time++) {
      // the second answer comes from the bytes turned back once, and must be the same
      const response = await p.send(new Request(`${ORIGIN}/static/${name}`));
      const body = Buffer.from(await response.arrayBuffer());
      assert.equal(response.status, 200, name);
      assert.equal(response.headers.get("content-type"), "image/png");
      assert.equal(response.headers.get("content-disposition"), `inline; filename="${name}"`);
      assert.ok(strict(response.headers), name);
      assert.ok(body.equals(file), name);
    }
    assert.equal((await p.send(new Request(`${ORIGIN}/static/${name}`, { method: "HEAD" }))).status, 200);
    assert.equal((await p.send(new Request(`${ORIGIN}/static/${name}`, { method: "POST" }))).status, 403);
  }
  assert.ok(CONTENT_POLICY.includes("img-src 'self';"));
  const page = await browser(p).get("/");
  assert.ok(page.text.includes('<img class="sx-logo" src="/static/seam-mark.png" width="34" height="34" alt="">'));
  assert.ok(page.text.includes('<link rel="icon" type="image/png" sizes="32x32" href="/static/icon-32.png">'));
  assert.ok(page.text.includes('<link rel="apple-touch-icon" sizes="256x256" href="/static/icon-256.png">'));
  assert.equal((await browser(p).get("/favicon.ico")).status, 404);
});

test("break: without the header guard the policy is missing", async () => {
  const p = await plane({ parts: { strictHeaders: (answer) => answer } });
  const answer = await browser(p).get("/");
  assert.equal(answer.headers.get("content-security-policy"), null);
});

// --- No uploads.

test("no file upload is taken, and break: without the guard a multipart request is read", async () => {
  const p = await plane();
  const { owner, id } = await withSystem(p);
  for (const where of ["/systems/add", `/systems/${id}/settings/name`, "/runner/v1/publish", "/"]) {
    const answer = await owner.go("POST", where, { body: "--x\r\nContent-Disposition: form-data; name=\"name\"\r\n\r\nChanged\r\n--x--", type: "multipart/form-data; boundary=x" });
    assert.equal(answer.status, 415, where);
  }
  const loose = await plane({ parts: { refuseUploads: false } });
  const other = await withSystem(loose);
  const read = await other.owner.go("POST", `/systems/${other.id}/settings/name`, { body: "name=Changed", type: "multipart/form-data; boundary=x" });
  assert.notEqual(read.status, 415);
});

// --- The form token and the origin.

test("no page changes anything on a POST without this site's own token, or from another site", async () => {
  const p = await plane();
  const { owner, id } = await withSystem(p);
  const name = () => p.storage.one("SELECT name FROM system WHERE id = ?", id).name;
  for (const options of [{ token: false }, { headers: { origin: "https://evil.example.com" } }, { origin: false }]) {
    const answer = await owner.post(`/systems/${id}/settings/name`, { name: "Changed" }, options);
    assert.equal(answer.status, 403);
    assert.equal(answer.text, "This request did not come from a Seam page. Go back and try again.");
    assert.equal(name(), "Shop");
  }
  assert.equal((await owner.post(`/systems/${id}/settings/name`, { name: "Renamed" })).status, 302);
  assert.equal(name(), "Renamed");
  assert.equal((await owner.post(`/systems/${id}/settings/name`, { name: "Again" }, { origin: false, headers: { referer: ORIGIN + "/systems/" } })).status, 302);
});

test("break: without the form token's check the POST goes through", async () => {
  const p = await plane({ parts: { fromThisSite: () => true } });
  const { owner, id } = await withSystem(p);
  assert.equal((await owner.post(`/systems/${id}/settings/name`, { name: "Changed" }, { token: false, headers: { origin: "https://evil.example.com" } })).status, 302);
  assert.equal(p.storage.one("SELECT name FROM system WHERE id = ?", id).name, "Changed");
});

// --- Sessions and the sign-in list.

test("the session cookie is for this host only, over HTTPS, and not for scripts; signing in gives a new key", async () => {
  const p = await plane();
  const one = browser(p);
  const start = await one.get("/sign-in/start");
  const line = start.cookies.find((cookie) => cookie.startsWith("__Host-session="));
  assert.match(line, /; HttpOnly; Path=\/; SameSite=Lax; Secure$/);
  assert.ok(!/Domain=/i.test(line));
  const before = one.jar.get("__Host-session");
  const state = start.headers.get("location").split("state=")[1];
  await one.get(`/sign-in/back?code=code-of-ada&state=${state}`);
  assert.notEqual(one.jar.get("__Host-session"), before);
  const page = await one.get("/systems/add");
  assert.match(page.cookies.find((cookie) => cookie.startsWith("__Host-csrftoken=")), /; HttpOnly; Path=\/; SameSite=Lax; Secure$/);
  assert.equal((await one.post("/sign-out")).status, 302);
  assert.equal((await one.get("/systems/")).status, 302);
});

test("the sessions table holds no key that signs in; break: kept as it is, a copy of the table signs its holder in", async () => {
  for (const broken of [false, true]) {
    const p = await plane({ parts: broken ? { sessionDigest: async (memory, secret, key) => key } : {} });
    const ada = await signedIn(p);
    const kept = p.storage.one("SELECT key FROM session").key;
    assert.equal(kept === ada.jar.get("__Host-session"), broken);
    const thief = browser(p);
    thief.jar.set("__Host-session", kept);
    assert.equal((await thief.get("/systems/")).status, broken ? 200 : 302);
  }
});

test("an account taken off the list loses every page at its next request; break: without that check it keeps them", async () => {
  for (const broken of [false, true]) {
    const settings = { SEAM_SECRET_KEY: "made-up-" + "k".repeat(40), SEAM_ORIGIN: ORIGIN, SEAM_ALLOWED_ACCOUNTS: "101" };
    const p = await plane({ settings, parts: broken ? { allowedAtRequest: () => true } : {} });
    const ada = await signedIn(p);
    p.context.settings = { ...settings, SEAM_ALLOWED_ACCOUNTS: "102" };
    const page = await ada.get("/systems/");
    if (broken) assert.equal(page.status, 200);
    else {
      assert.equal(page.status, 403);
      assert.ok(page.text.includes("any more, so you have been signed out") && page.text.includes("<b>101</b>"));
      p.context.settings = settings;
      assert.equal((await ada.get("/systems/")).status, 302); // the old session is gone all the same
    }
  }
});

test("an account off the list cannot sign in; break: without that check it signs in", async () => {
  for (const broken of [false, true]) {
    const p = await plane({ parts: broken ? { allowedAtSignIn: () => true } : {} });
    const eve = browser(p);
    const state = (await eve.get("/sign-in/start")).headers.get("location").split("state=")[1];
    const back = await eve.get(`/sign-in/back?code=code-of-eve&state=${state}`);
    assert.equal(back.status, broken ? 302 : 403);
    assert.equal(p.storage.one("SELECT count(*) AS n FROM person").n, broken ? 1 : 0);
  }
});

test("the state must be the one this browser started with, once", async () => {
  const p = await plane();
  const one = browser(p);
  const other = browser(p);
  const state = (await one.get("/sign-in/start")).headers.get("location").split("state=")[1];
  assert.equal((await other.get(`/sign-in/back?code=code-of-ada&state=${state}`)).status, 403);
  assert.equal((await one.get(`/sign-in/back?code=code-of-ada&state=${state}x`)).status, 403);
  assert.equal((await one.get(`/sign-in/back?code=code-of-ada&state=${state}`)).status, 403); // used up
});

// --- The runner's calls: the token, each check with its break.

test("a forged token is refused; break: without the signature check it passes", async () => {
  const p = await plane();
  const { pairing } = await withSystem(p);
  const other = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign"]);
  const forged = await sign(p.issuer, claims(Math.floor(p.state.now / 1000)), undefined, other.privateKey);
  assert.equal((await call(p, "pair", {}, { pairing, token: forged })).status, 401);
  const loose = await plane({ parts: { verify: async () => true } });
  const shop = await withSystem(loose);
  const forgedThere = await sign(loose.issuer, claims(Math.floor(loose.state.now / 1000)), undefined, other.privateKey);
  assert.equal((await call(loose, "pair", {}, { pairing: shop.pairing, token: forgedThere })).status, 200);
});

const WRONG = {
  issuedAt: { iat: 4_000_000_000 },
  notBefore: { nbf: 4_000_000_000 },
  expiry: { exp: 1_700_000_000 },
  issuer: { iss: "https://another-ci.example.com" },
  audience: { aud: "https://another.example.com" },
};

test("each check of the claims refuses its wrong token; break: without it the token passes", async () => {
  for (const [rule, wrong] of Object.entries(WRONG)) {
    const p = await plane();
    const { pairing } = await withSystem(p);
    assert.equal((await call(p, "pair", {}, { pairing, claimsMore: wrong })).status, 401, rule);
    const loose = await plane({ parts: { claimRules: CLAIM_RULES.filter((one) => one.name !== rule) } });
    const shop = await withSystem(loose);
    assert.equal((await call(loose, "pair", {}, { pairing: shop.pairing, claimsMore: wrong })).status, 200, rule);
  }
});

test("a token used twice is refused; break: without the note of used tokens a replay passes", async () => {
  for (const broken of [false, true]) {
    const p = await plane({ parts: broken ? { once: () => true } : {} });
    const { pairing } = await withSystem(p);
    await call(p, "pair", {}, { pairing });
    const token = await sign(p.issuer, claims(Math.floor(p.state.now / 1000) + 1));
    assert.equal((await call(p, "pull", { done: [] }, { pairing, token })).status, 200);
    assert.equal((await call(p, "pull", { done: [] }, { pairing, token })).status, broken ? 200 : 401);
  }
});

test("a token of another repository, branch or workflow is refused; break: if the place were not read from the token it passes", async () => {
  for (const wrong of [{ repository: "acme/other" }, { branch: "feature" }, { workflow_ref: "evil/shop/x.yml@refs/heads/main" }]) {
    const p = await plane();
    const { pairing } = await withSystem(p);
    assert.equal((await call(p, "pair", {}, { pairing, claimsMore: wrong })).status, 403);
    const loose = await plane({ parts: { jobIdentity: () => ({ repository: "acme/shop", repositoryId: "5001", branch: "main", workflow: SETUP_PATH, run: "1-1", visibility: "" }) } });
    const shop = await withSystem(loose);
    assert.equal((await call(loose, "pair", {}, { pairing: shop.pairing, claimsMore: wrong })).status, 200);
  }
});

test("the rate limit holds for a repository and for an address; break: without the cap more calls pass", async () => {
  for (const broken of [false, true]) {
    const p = await plane({ tuning: { SEAM_RATE_CALLS: broken ? 10 ** 6 : 3 } });
    const { pairing } = await withSystem(p);
    const codes = [];
    for (let n = 0; n < 5; n++) codes.push((await call(p, "pull", { done: [] }, { pairing, token: "not-a-token" })).status);
    assert.deepEqual(codes, broken ? [401, 401, 401, 401, 401] : [401, 401, 401, 429, 429]);
  }
});

test("the cap on open questions holds; break: without it more questions are taken", async () => {
  for (const broken of [false, true]) {
    const p = await plane({ tuning: { SEAM_MAX_OPEN_ITEMS: broken ? 10 ** 6 : 2 } });
    const { pairing } = await withSystem(p);
    await call(p, "pair", {}, { pairing });
    const codes = [];
    for (let n = 0; n < 3; n++) codes.push((await call(p, "ask", { item: { id: `q${n}`, stage: "check-up", question: "Which?", choices: ["A", "B"] } }, { pairing })).status);
    assert.deepEqual(codes, broken ? [200, 200, 200] : [200, 200, 429]);
  }
});

test("the second pair is refused, and the pairing code is compared", async () => {
  const p = await plane();
  const { pairing } = await withSystem(p);
  assert.equal((await call(p, "pair", {}, { pairing: "another-pairing-code-000000001" })).status, 403);
  assert.equal((await call(p, "pair", {}, { pairing })).status, 200);
  assert.equal((await call(p, "pair", {}, { pairing })).status, 409);
});

test("each rule of the record refuses its publish; break: without the rule it is taken", async () => {
  const A = "a".repeat(64);
  const B = "b".repeat(64);
  const doc = (head) => ({ version: 1, kind: "checkup.quick", made: "2026-11-15T13:04:55Z", ledger: head, tools: ["syft 1.57.1"], counts: { repositories: 1, files: 1, parts: 0, packages: 0, packages_not_looked_up: 0, vulnerabilities: 0, secrets: 0, left_out: 0 }, findings: [] });
  for (const rule of ["neverShorter", "sameLengthSameHead"]) {
    for (const broken of [false, true]) {
      const p = await plane({ parts: broken ? { recordRules: record.RULES.filter((one) => one.name !== rule) } : {} });
      const { pairing } = await withSystem(p);
      const privateRepo = { claimsMore: { repository_visibility: "private" }, pairing };
      await call(p, "pair", {}, privateRepo);
      assert.equal((await call(p, "publish", { ledger: { head: A, lines: 3, kept: "branch", held: null }, document: doc(A) }, privateRepo)).status, 200);
      const again = rule === "neverShorter" ? { head: B, lines: 2, kept: "branch", held: null } : { head: B, lines: 3, kept: "branch", held: { lines: 3, head: B } };
      assert.equal((await call(p, "publish", { ledger: again, document: doc(B) }, privateRepo)).status, broken ? 200 : 409, rule);
    }
  }
});

// --- One transaction for each request.

test("a call that fails half-way leaves none of its writes, and its token stays used and counted; break: without the transaction its first write stays", async () => {
  for (const broken of [false, true]) {
    const p = await plane();
    const { pairing } = await withSystem(p);
    await call(p, "pair", {}, { pairing });
    const real = p.storage;
    const failing = {
      ...real,
      run(sql, ...values) {
        if (sql.startsWith("INSERT INTO event") && values.includes("Seam's job asked a question that needs you.")) throw new Error("made-up failure after the first write");
        return real.run(sql, ...values);
      },
      transaction: broken ? (fn) => fn() : real.transaction,
    };
    p.context.storage = failing;
    const token = await sign(p.issuer, claims(Math.floor(p.state.now / 1000) + 1));
    const item = { id: "q-half", stage: "check-up", question: "Which?", choices: ["A", "B"] };
    assert.equal((await call(p, "ask", { item }, { pairing, token })).status, 500);
    assert.equal(real.one("SELECT count(*) AS n FROM item WHERE key = 'q-half'").n, broken ? 1 : 0);
    assert.equal(real.one("SELECT count(*) AS n FROM seen_token").n, 2);
    p.context.storage = real;
    if (!broken) assert.equal((await call(p, "ask", { item }, { pairing, token })).status, 401);
  }
});

test("the routes are read as Django reads them: first match, slashes, numbers", () => {
  assert.equal(resolve(ROUTES, "systems/007/").args.system, 7);
  assert.equal(resolve(ROUTES, "systems/99999999999999999999/").args.system, -1);
  assert.equal(resolve(ROUTES, "systems/x/"), null);
  assert.equal(resolve(ROUTES, "systems"), null);
  assert.equal(resolve(ROUTES, "static/seam.css").args.name, "seam.css");
});

// --- Every Location as Django's iri_to_uri writes it, and no header value that escapes as an exception.

test("a hostile next is written as Django writes it, and stays on this site", async () => {
  const { Answer, iriToUri } = await import("../src/web.js");
  const p = await plane();
  const ada = await signedIn(p);
  for (const [value, written] of [["/%09/evil.example", "/%09/evil.example"], ["/%0a/x", "/%0A/x"], ["/%0d/x", "/%0D/x"], ["/%00/x", "/%00/x"], ["/%C3%A9%E4%B8%AD", "/%C3%A9%E4%B8%AD"]]) {
    const answer = await ada.get(`/?next=${value}`);
    assert.equal(answer.status, 302, value);
    assert.equal(answer.headers.get("location"), written);
    assert.equal(new URL(answer.headers.get("location"), ORIGIN).host, "seam.example.com", value);
  }
  // The break: the address written as it came, as the redirect did before, is another site to a browser.
  const raw = new Answer(302).set("Location", "/\t/evil.example").headers.get("Location");
  assert.equal(new URL(raw, ORIGIN).host, "evil.example");
  assert.equal(new URL(iriToUri("/\t/evil.example"), ORIGIN).host, "seam.example.com");
});

test("a header value that a header cannot hold is a server error, never an exception that escapes", async () => {
  const { toResponse } = await import("../src/handle.js");
  const { Answer, BadHeader, headerValue } = await import("../src/web.js");
  assert.throws(() => new Answer(200).set("X-Made-Up", "a\nb"), BadHeader); // Django's BadHeaderError
  assert.equal(headerValue("café"), "café"); // Latin-1 stays
  assert.equal(headerValue("中"), "=?utf-8?b?5Lit?="); // past Latin-1: one MIME word, as Django's Header writes it
  const answer = new Answer(200, "x");
  answer.headers.set("X-Made-Up", "a\u0000b"); // past the guard of set(): only a fault of the code could do this
  const error = console.error;
  console.error = () => {};
  try {
    const sent = toResponse(answer, "GET");
    assert.equal(sent.status, 500);
    assert.equal(sent.headers.get("cache-control"), "no-store");
  } finally {
    console.error = error;
  }
  assert.throws(() => new Headers().set("X-Made-Up", "a\u0000b"), TypeError); // the break: the raw write throws
});

// --- The free plan's bound on a publish: a document Seam could not then show is not stored.

test("a publish past the free plan's bound is refused in words and nothing is stored; break: with the bound lifted it is", async () => {
  const head = "a".repeat(64);
  const finding = (n) => ({ evidence: { advisories: [], date: null, file: null, fingerprint: null, line: null, name: null, repo: "r", severity: null, tool: "t", version: null }, harm: 0, id: n.toString(16).padStart(16, "0"), kind: "part", mark: "Read", part: "p", text: "t" });
  const doc = (count) => ({ version: 1, kind: "checkup.quick", made: "2026-11-15T13:04:55Z", ledger: head, tools: ["syft 1.57.1"], counts: { repositories: 1, files: 1, parts: count, packages: 0, packages_not_looked_up: 0, vulnerabilities: 0, secrets: 0, left_out: 0 }, findings: Array.from({ length: count }, (_, n) => finding(n)) });
  const fields = (count) => ({ ledger: { head, lines: 3, kept: "run", held: null }, document: doc(count) });
  const size = (count, pairing) => new TextEncoder().encode(JSON.stringify({ wire: 2, pairing, ...fields(count) })).length;
  for (const lifted of [false, true]) {
    const p = await plane({ tuning: lifted ? { SEAM_MAX_DOCUMENT_BYTES: null } : {} });
    const { id, pairing } = await withSystem(p);
    await call(p, "pair", {}, { pairing });
    let count = 1;
    while (size(count + 1, pairing) <= 65536) count++;
    const over = await call(p, "publish", fields(count + 1), { pairing });
    const stored = p.storage.one("SELECT count(*) AS n FROM document WHERE system_id = ?", id).n;
    if (lifted) {
      assert.equal(over.status, 200); // the break: past the bound, the document is stored, and its page may not fit in 10 ms
      assert.equal(stored, 1);
      continue;
    }
    assert.equal(over.status, 413);
    assert.deepEqual(over.json, { ok: false, error: `this result is too large for the plan this Seam runs on: ${size(count + 1, pairing)} bytes, at most 65536` });
    assert.equal(stored, 0);
    assert.equal((await call(p, "publish", fields(count), { pairing })).status, 200); // at the bound: taken
    assert.equal(p.storage.one("SELECT count(*) AS n FROM document WHERE system_id = ?", id).n, 1);
  }
});

// AJ, 12 Dec 2026: after Sign out, the next sign-in must let a person choose another account on the host.
test("the sign-in asks the host to show its account picker; break: without it the host signs the same account in again", async () => {
  const { signIn, SIGNIN } = await import("../src/facts.js");
  assert.match(signIn.begin({ [SIGNIN.clientId]: "id-1" }, "s1", "https://seam.example.com/sign-in/back"), /[?&]prompt=select_account(&|$)/);
});

// AJ, 13 Dec 2026: AI agents may read and score the site. robots.txt allows every agent; llms.txt names the pages an agent can try.
test("robots.txt lets every agent in, and llms.txt points to the demo; break: a robots.txt that disallows anything", async () => {
  const nobody = browser(await plane({ settings: { ...SETTINGS, SEAM_DEMO: "1", SEAM_LEARN: "1" } }));
  const robots = await nobody.get("/robots.txt");
  assert.equal(robots.status, 200);
  assert.match(robots.text, /^User-agent: \*$/m);
  assert.match(robots.text, /^Allow: \/$/m);
  assert.doesNotMatch(robots.text, /Disallow/);
  const llms = await nobody.get("/llms.txt");
  assert.equal(llms.status, 200);
  assert.match(llms.text, /^# Seam$/m);
  assert.match(llms.text, /\[The demo\]\(\/demo\)/);
  for (const path of [...llms.text.matchAll(/\]\((\/[^)]*)\)/g)].map((one) => one[1])) assert.notEqual((await nobody.get(path)).status, 404, path); // every page it names exists
  // break: with the demo off, llms.txt names no demo page
  assert.doesNotMatch((await browser(await plane()).get("/llms.txt")).text, /\/demo/);
});
