// The custody of the application's private key and of every token Seam is given (SEAM-APP): a full
// flow runs against the made-up host, and every response (its status, every header, its body),
// every line written to the log, and every row of the database are searched for the key, in each
// form it could take, and for every token. The key is made at run time (madeuphost.mjs); the words a
// search looks for are joined here, never written whole. No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { createPrivateKey } from "node:crypto";
import { test } from "node:test";
import { REPOSITORY_APP } from "../src/facts.js";
import { jobToken } from "../src/appauth.js";
import { connect, KEY, listed, MADE, makeApp, runScans, setUp, signInClient, testRepository } from "./madeuphost.mjs";
import { tableNames } from "./storage.mjs";

// Every form the key could leak in: its PEM, its base64 body, its PKCS#8 and its JSON web key, and
// pieces of 24 letters of each every 16 letters, so that any run of 39 letters or more of one of
// them is found: long enough to be the key's and no one else's.
export function keyForms(pem) {
  const body = pem.split("\n").filter((line) => line && !line.startsWith("-----")).join("");
  const pkcs8 = createPrivateKey(pem).export({ type: "pkcs8", format: "der" }).toString("base64");
  const jwk = createPrivateKey(pem).export({ format: "jwk" });
  const forms = [pem, body, pkcs8, pkcs8.replaceAll("+", "-").replaceAll("/", "_"), jwk.d, jwk.p, jwk.q, ["PRIVATE", "KEY"].join(" ")];
  const pieces = [];
  for (const whole of [body, pkcs8, jwk.d]) for (let at = 0; at + 24 <= whole.length; at += 16) pieces.push(whole.slice(at, at + 24));
  for (const line of pem.split("\n").filter((one) => one.length === 64)) pieces.push(line); // one line of the PEM
  return [...forms, ...pieces];
}

// The recorder: every response and every log line of what runs between start() and stop().
export function record(w) {
  const responses = [];
  const lines = [];
  const send = w.p.send;
  w.p.send = async (request) => {
    const response = await send(request);
    responses.push(`${request.method} ${request.url} ${response.status}\n${[...response.headers].map(([name, value]) => `${name}: ${value}`).join("\n")}\n${await response.clone().text()}`);
    return response;
  };
  const kept = {};
  for (const level of ["log", "info", "warn", "error", "debug", "trace"]) {
    kept[level] = console[level];
    console[level] = (...args) => lines.push(args.map((one) => (typeof one === "string" ? one : JSON.stringify(one) ?? String(one))).join(" "));
  }
  return {
    responses,
    lines,
    stop() {
      w.p.send = send;
      for (const [level, fn] of Object.entries(kept)) console[level] = fn;
    },
  };
}

export const everyRow = (storage) => JSON.stringify(tableNames(storage).map(({ name }) => [name, storage.all(`SELECT * FROM "${name}"`)]));

export function assertNowhere(where, secrets) {
  for (const [label, texts] of Object.entries(where)) {
    for (const text of texts) {
      for (const secret of secrets) assert.ok(!text.includes(secret), `${label} holds a secret: ${secret.slice(0, 6)}...`);
    }
  }
}

// The flow of SEAM-APP: the operator makes the application, every page of it is seen, people sign in,
// list their repositories and connect them, every system's page is seen, a job's token is minted,
// and the application is forgotten and made again.
async function flow(w) {
  await makeApp(w);
  await w.ada.get("/operator/repository-app");
  await signInClient(w);
  await listed(w);
  await listed(w, w.reviewer);
  testRepository(w); // SEAM-JOBS-1: requirements.txt with django 2.2.0, whose fix is a pin
  w.advisories.advisories["GHSA-dj-1"] = { id: "GHSA-dj-1", summary: "A problem in django", aliases: [], database_specific: { severity: "CRITICAL" }, affected: [{ package: { name: "django", ecosystem: "PyPI" }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed: "5.2.17" }] }] }] };
  await connect(w); // SEAM-APP (2): connecting, and the systems it makes
  await connect(w, w.reviewer, { installation: "13", code: "code-of-ben-at-host" });
  await connect(w, w.ada, { installation: "13" }); // refused: not hers
  await runScans(w); // SEAM-APP (3): every system's scan, each step with its own token
  for (const one of w.p.storage.all("SELECT id FROM system")) await w.ada.get(`/systems/${one.id}/`);
  const shop = w.p.storage.one("SELECT id FROM system WHERE repository = 'ada/shop' AND via = 'app'").id;
  const first = w.p.storage.one("SELECT id FROM finding WHERE system_id = ? ORDER BY rank DESC LIMIT 1", shop);
  if (first) await w.ada.post(`/systems/${shop}/findings/${first.id}/issue`, {}); // SEAM-APP (4): an issue, with its own token
  await w.ada.post(`/systems/${shop}/findings/critical/issues`, {});
  const django = w.p.storage.one("SELECT id FROM finding WHERE system_id = ? AND key LIKE 'vuln:PyPI:django:%' LIMIT 1", shop);
  await w.ada.post(`/systems/${shop}/findings/${django.id}/fix`, {}); // SEAM-JOBS-1: a pin, with its own token that may write
  await w.ada.post(`/systems/${shop}/findings/${django.id}/fix`, {}); // and again: on it already
  const opened = w.p.storage.one("SELECT id FROM job WHERE system_id = ? AND state = 'done'", shop);
  await w.ada.post(`/systems/${shop}/jobs/${opened.id}/merge`, { back: "home" }); // SEAM-FIXES-2: Approve and merge, with its own token that reads the checks
  await w.ada.get(`/systems/${shop}/`);
  await w.ada.post(`/systems/${shop}/look-again`, {});
  w.host.gone.add("13"); // ben's access taken away: said, and stopped
  await runScans(w);
  await w.ada.get(`/systems/${shop}/`);
  const ctx = { storage: w.p.storage, memory: w.p.context.memory, settings: { secretKey: w.p.context.settings.SEAM_SECRET_KEY, SEAM_HOST_TIMEOUT_MS: 200 }, fetch: w.host.fetch, now: w.p.state.now };
  await jobToken(ctx, { installation: "11", repository: "ada/shop", permissions: REPOSITORY_APP.scan });
  w.host.gone.add("12");
  await jobToken(ctx, { installation: "12", repository: "acme-org/service-1", permissions: REPOSITORY_APP.scan }).catch((error) => console.warn(error.message));
  await w.ada.get("/operator/repository-app/back?code=again&state=none"); // refused: no state
  await w.ada.post("/operator/repository-app/forget", { sure: "yes" });
  await w.ada.get("/operator/repository-app");
  w.host.mode = "plain";
  await makeApp(w);
  w.host.pem = "x".repeat(200); // a host that sends something that is no key
  await w.ada.post("/operator/repository-app/forget", { sure: "yes" });
  await makeApp(w);
  w.host.pem = KEY.privateKey;
  await w.ada.post("/operator/repository-app/forget", { sure: "yes" });
  await makeApp(w);
  await w.ada.get("/operator/repository-app");
  await w.ada.get("/systems/");
}

test("the application's key and every token are in no response, no log line and no row of the database, but sealed", async () => {
  const w = await setUp();
  const seen = record(w);
  try {
    await flow(w);
  } finally {
    seen.stop();
  }
  assert.ok(seen.responses.length > 15);
  assert.ok(w.host.minted.length >= 1 && w.host.appJwts.length >= 2);
  assert.ok(w.host.issued.length >= 1 && w.host.minted.some((one) => one.permissions.issues === "write"));
  assert.ok(w.host.pulls.length === 1 && w.host.minted.some((one) => one.permissions.pull_requests === "write")); // the pin's token is searched for too
  assert.ok(w.host.merges.length === 1); // and the merge
  const secrets = [...keyForms(KEY.privateKey), ...w.host.minted.map((one) => one.token), ...w.host.appJwts, MADE.secret, MADE.token, ...Object.values(w.host.codes)];
  assertNowhere({ "a response": seen.responses, "a log line": seen.lines, "the database": [everyRow(w.p.storage)] }, secrets);
  assert.ok(w.p.storage.one("SELECT key_box FROM host_app").key_box.length > 100); // and yet it is kept, sealed
});

// SEAM-JOBS-1, slice 3: the operator's AI key. A change runs to its pull request, then the provider
// refuses the key and then answers 400, both with the key in its words; the key, and every token
// minted for the change, is in no response, no log line, no row, and in no request to the provider but its header.
test("the AI key and the change's tokens are in no response, no log line, no row, and no prompt", async () => {
  const { AI_KEY, changeReady } = await import("./madeupagents.mjs");
  const r = await changeReady();
  const seen = record(r.w);
  try {
    await r.home();
    await r.page();
    await r.press();
    await r.alarm();
    await r.home();
    await r.page();
    for (const mode of ["key", "echo"]) {
      r.agents.mode = mode;
      await r.press(`Add a CONTRIBUTING.md (${mode})`);
      await r.alarm();
      await r.home();
      await r.page();
    }
  } finally {
    seen.stop();
  }
  assert.equal(r.w.host.pulls.length, 1);
  assert.ok(r.job().said.includes("[the key]"), r.job().said); // the provider's words are shown, with the key taken out
  const secrets = [AI_KEY, ...r.w.host.minted.map((one) => one.token)];
  const told = r.agents.calls.map((one) => JSON.stringify({ ...one, headers: undefined, body: one.body?.resources ? { ...one.body, resources: undefined } : one.body }));
  assertNowhere({ "a response": seen.responses, "a log line": seen.lines, "the database": [everyRow(r.w.p.storage)], "a request to the provider": told }, secrets);
});

test("break: a page that showed the key, or a log line that wrote it, or a token kept in a row, is found", async () => {
  const secrets = keyForms(KEY.privateKey);
  const pieceOf = KEY.privateKey.split("\n")[5];
  assert.throws(() => assertNowhere({ "a response": [`<p>${pieceOf}</p>`] }, secrets), /a response holds a secret/);
  const pkcs8 = createPrivateKey(KEY.privateKey).export({ type: "pkcs8", format: "der" }).toString("base64");
  assert.throws(() => assertNowhere({ "a log line": [`kept ${pkcs8.slice(300, 340)}`] }, secrets), /a log line holds a secret/);
  const w = await setUp();
  const seen = record(w);
  try {
    await makeApp(w);
    console.warn(`the key was ${KEY.privateKey}`); // a log line of a careless change
  } finally {
    seen.stop();
  }
  assert.throws(() => assertNowhere({ "a log line": seen.lines }, secrets), /a log line holds a secret/);
  w.p.storage.run("UPDATE host_app SET owner = ?", "made-up-installation-token-1-" + "t".repeat(30));
  assert.throws(() => assertNowhere({ "the database": [everyRow(w.p.storage)] }, ["made-up-installation-token-1-" + "t".repeat(30)]), /the database holds a secret/);
});
