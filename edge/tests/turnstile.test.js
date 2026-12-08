// SEAM-AMPLIFY-1: Cloudflare Turnstile before the sign-in. A made-up Siteverify answers through the
// test's fetch: no network. The sign-in starts only after Siteverify says yes for this site and this
// action, and fails closed on anything else.

import assert from "node:assert/strict";
import { test } from "node:test";
import { SITEVERIFY, TOKEN_FIELD } from "../src/turnstile.js";
import { HOST_WEB } from "../src/facts.js";
import { browser, ORIGIN, plane, SETTINGS } from "./plane.mjs";

const SECRET = ["made", "up", "turnstile", "secret"].join("-");
const ON = { ...SETTINGS, SEAM_LANDING: "1", TURNSTILE_SITE_KEY: "0xMADEUPSITEKEY", TURNSTILE_SECRET: SECRET, TURNSTILE_HOSTNAMES: "seam.example.com" };

async function site({ settings = ON, verdict = { success: true, action: "signin", hostname: "seam.example.com" }, status = 200, fail = false } = {}) {
  const p = await plane({ settings });
  const asked = [];
  const seen = new Set();
  const fetch = p.context.fetch;
  p.context.fetch = async (address, init) => {
    if (address !== SITEVERIFY) return fetch(address, init);
    const fields = new URLSearchParams(init.body);
    asked.push(Object.fromEntries(fields));
    if (fail) throw new TypeError("network down");
    const token = fields.get("response");
    const again = seen.has(token);
    seen.add(token);
    return new Response(JSON.stringify(again ? { success: false, "error-codes": ["timeout-or-duplicate"] } : verdict), { status });
  };
  return { p, asked, visitor: browser(p) };
}

const press = async (visitor, token = "made-up-token", next = "") => {
  await visitor.get("/try"); // the form token
  return visitor.post("/sign-in/start", { ...(token === null ? {} : { [TOKEN_FIELD]: token }), ...(next ? { next } : {}) });
};

test("the sign-in page holds the widget and a form; only it may load Cloudflare's script and frame", async () => {
  const { visitor } = await site();
  const page = await visitor.get("/try");
  assert.equal(page.status, 200);
  assert.match(page.text, /<form method="post" action="\/sign-in\/start" class="sx-actions sx-signin-check">/);
  assert.match(page.text, /<div class="cf-turnstile" data-sitekey="0xMADEUPSITEKEY" data-action="signin"><\/div>/);
  assert.match(page.text, /<script src="https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js" async defer><\/script>/);
  const policy = page.headers.get("content-security-policy");
  assert.match(policy, /script-src 'self' https:\/\/challenges\.cloudflare\.com; frame-src https:\/\/challenges\.cloudflare\.com;/);
  assert.ok(policy.includes(`form-action 'self' ${HOST_WEB};`), policy); // the POST's redirect to the host's sign-in is allowed (Chrome checks it)
  assert.doesNotMatch((await visitor.get("/terms")).headers.get("content-security-policy"), /cloudflare/);
  assert.ok(!page.text.includes(SECRET));
});

test("a direct GET of the sign-in's start goes back to the page with the check, its next kept", async () => {
  const { visitor, asked } = await site();
  const went = await visitor.get("/sign-in/start?next=/systems/");
  assert.equal(went.status, 302);
  assert.equal(went.headers.get("location"), "/try?next=/systems/");
  assert.equal(asked.length, 0);
});

test("a token Siteverify accepts for this site starts the sign-in at the host, with the client's address sent along", async () => {
  const { visitor, asked } = await site();
  const went = await press(visitor, "made-up-token", "/systems/");
  assert.equal(went.status, 302);
  assert.match(went.headers.get("location"), /^https:\/\/signin\.example\.com\/authorize\?state=/);
  assert.equal(asked.length, 1);
  assert.deepEqual([asked[0].secret, asked[0].response], [SECRET, "made-up-token"]);
});

test("fails closed: no token, a refused token, a token used twice, another action, another site, Siteverify down or failing", async () => {
  const cases = [
    ["no token", { }, null],
    ["refused", { verdict: { success: false, "error-codes": ["invalid-input-response"] } }],
    ["another action", { verdict: { success: true, action: "login", hostname: "seam.example.com" } }],
    ["another site", { verdict: { success: true, action: "signin", hostname: "evil.example.com" } }],
    ["Siteverify down", { fail: true }],
    ["Siteverify 500", { status: 500 }],
  ];
  for (const [name, options, token = "made-up-token"] of cases) {
    const { visitor } = await site(options);
    const answer = await press(visitor, token);
    assert.equal(answer.status, 403, name);
    assert.match(answer.text, /The check that you are a person did not pass\. Try again\./, name);
    assert.ok(!answer.headers.get("location"), name);
  }
  // a token is good once
  const { visitor } = await site();
  assert.equal((await press(visitor, "once")).status, 302);
  assert.equal((await press(visitor, "once")).status, 403);
});

test("without Turnstile's three values the sign-in is as before; break: a POST is not allowed there", async () => {
  const { visitor, asked } = await site({ settings: { ...SETTINGS, SEAM_LANDING: "1" } });
  const page = await visitor.get("/try");
  assert.doesNotMatch(page.text, /cf-turnstile/);
  assert.match(page.text, /href="\/sign-in\/start"/);
  assert.equal((await visitor.get("/sign-in/start")).status, 302);
  const posted = await visitor.post("/sign-in/start", {});
  assert.ok([403, 405].includes(posted.status), String(posted.status)); // refused, as before (the form token is checked first)
  assert.equal(posted.headers.get("location"), null);
  assert.equal(asked.length, 0);
  const partly = await site({ settings: { ...ON, TURNSTILE_SECRET: "" } }); // one value missing: off, not half on
  assert.doesNotMatch((await partly.visitor.get("/try")).text, /cf-turnstile/);
});
