// Seam's application acting as itself (SEAM-APP (1)): its key wrapped from PKCS#1 into PKCS#8 and
// kept sealed, the token of nine minutes it signs, the installation token of one job narrowed to one
// repository and the least permissions, and the one rule of Seam's writes to code. Every key is made
// at run time; the host is made up (madeuphost.mjs). No network.
//
//     node --test edge/tests/

import assert from "node:assert/strict";
import { createPrivateKey, createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { test } from "node:test";
import { AccessGone, APP_TOKEN_SECONDS, appToken, DRIFT_SECONDS, installationToken, jobToken, keptKey, mayPush, openKey, pemBody, pkcs1ToPkcs8 } from "../src/appauth.js";
import { REPOSITORY_APP } from "../src/facts.js";
import { current, HostError } from "../src/hostapp.js";
import { KEY, MADE, makeApp, setUp } from "./madeuphost.mjs";

const fromBase64 = (text) => new Uint8Array(Buffer.from(text, "base64"));
const pkcs1 = (bits) => generateKeyPairSync("rsa", { modulusLength: bits, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs1", format: "pem" } });

// --- The key: PKCS#1 from the host, PKCS#8 for WebCrypto.

test("the host's PKCS#1 key is wrapped into exactly the PKCS#8 that Node makes of it, for keys of 2048, 3072 and 4096 bits", async () => {
  for (const pair of [KEY, pkcs1(3072), pkcs1(4096)]) {
    assert.equal(pemBody(pair.privateKey).kind, "pkcs1");
    const kept = await keptKey(pair.privateKey);
    const node = createPrivateKey(pair.privateKey).export({ type: "pkcs8", format: "der" });
    assert.deepEqual(fromBase64(kept), new Uint8Array(node));
  }
  const already = createPrivateKey(KEY.privateKey).export({ type: "pkcs8", format: "pem" }); // a PKCS#8 key is kept as it is
  assert.equal(pemBody(already).kind, "pkcs8");
  assert.equal(await keptKey(already), await keptKey(KEY.privateKey));
});

test("break: the host's key as it comes does not import into WebCrypto, which is why it is wrapped", async () => {
  const { der } = pemBody(KEY.privateKey);
  await assert.rejects(crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]));
  const wrapped = pkcs1ToPkcs8(der);
  wrapped[12] ^= 0xff; // one byte of the algorithm's name changed: no longer rsaEncryption
  await assert.rejects(crypto.subtle.importKey("pkcs8", wrapped, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]));
});

test("a key that is not an RSA private key is refused in words, and never repeated", async () => {
  const ec = generateKeyPairSync("ec", { namedCurve: "P-256", privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  for (const pem of [undefined, "", "x", ec.privateKey, KEY.publicKey, KEY.privateKey.replace(/[A-Za-z]{8}/, "........")]) {
    await assert.rejects(keptKey(pem), (error) => error instanceof HostError && error.message === "the host's key is not a private key that Seam reads");
  }
});

// --- The application's own token.

test("the application's token is RS256, issued 60 seconds in the past, lasts nine minutes, and is issued by the client's id; the public key checks it", async () => {
  const kept = await keptKey(KEY.privateKey);
  const now = Date.UTC(2026, 10, 20, 12, 0, 0);
  const jwt = await appToken(kept, MADE.clientId, now);
  const [head, body, signature] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(head, "base64url")), { alg: "RS256", typ: "JWT" });
  const claims = JSON.parse(Buffer.from(body, "base64url"));
  assert.deepEqual(claims, { iat: now / 1000 - DRIFT_SECONDS, exp: now / 1000 + APP_TOKEN_SECONDS, iss: MADE.clientId });
  assert.ok(claims.exp - claims.iat <= 600); // the host takes ten minutes at most
  assert.ok(verify("sha256", Buffer.from(`${head}.${body}`), createPublicKey(KEY.publicKey), Buffer.from(signature, "base64url")));
  const other = pkcs1(2048);
  assert.ok(!verify("sha256", Buffer.from(`${head}.${body}`), createPublicKey(other.publicKey), Buffer.from(signature, "base64url")));
});

// --- The installation token of one job.

function oneAnswer(status, value) {
  const seen = [];
  const fetcher = async (address, init) => {
    seen.push({ address, init });
    return new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
  };
  return { seen, fetcher };
}

const ASK = { appJwt: "a.b.c", installation: "11", repository: "ada/shop", permissions: REPOSITORY_APP.scan, timeout: 200 };
const GIVEN = { token: "made-up-installation-token-x", expires_at: "2026-11-20T13:00:00Z", permissions: { ...REPOSITORY_APP.scan }, repository_selection: "selected", repositories: [{ full_name: "ada/shop", name: "shop" }] };

test("the installation token is asked for one repository and the least permissions, with the application's token, and its answer is checked", async () => {
  const { seen, fetcher } = oneAnswer(201, GIVEN);
  assert.equal(await installationToken(fetcher, ASK), GIVEN.token);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].address, REPOSITORY_APP.accessTokens("11"));
  assert.equal(seen[0].init.method, "POST");
  assert.equal(seen[0].init.redirect, "manual");
  assert.equal(seen[0].init.headers.Authorization, "Bearer a.b.c");
  assert.equal(seen[0].init.headers[REPOSITORY_APP.apiVersion[0]], REPOSITORY_APP.apiVersion[1]);
  assert.deepEqual(JSON.parse(seen[0].init.body), { repositories: ["shop"], permissions: { metadata: "read", contents: "read", vulnerability_alerts: "read", secret_scanning_alerts: "read" } });
  // the scan reads; filing an issue writes issues alone; neither asks for code to be written
  assert.ok(!Object.values(REPOSITORY_APP.scan).includes("write"));
  assert.deepEqual(REPOSITORY_APP.fileIssue, { metadata: "read", issues: "write" });
});

test("break: a token wider than asked, of other repositories, or of none, is not used", async () => {
  for (const wider of [
    { ...GIVEN, permissions: { ...GIVEN.permissions, contents: "write" } },
    { ...GIVEN, permissions: { ...GIVEN.permissions, administration: "read" } },
    { ...GIVEN, repositories: [{ full_name: "ada/shop" }, { full_name: "ada/site" }] },
    { ...GIVEN, repositories: [{ full_name: "ada/site" }] },
    { ...GIVEN, repositories: undefined, repository_selection: "all" },
    { ...GIVEN, token: undefined },
    { ...GIVEN, token: "a token\nwith a line" },
  ]) {
    await assert.rejects(installationToken(oneAnswer(201, wider).fetcher, ASK), HostError);
  }
});

test("the host's 404 and 403 mean Seam's access was taken away; its 401, that the application must be made again; and odd names are never asked", async () => {
  for (const status of [404, 403]) await assert.rejects(installationToken(oneAnswer(status, { message: "x" }).fetcher, ASK), (error) => error instanceof AccessGone && error.status === status);
  await assert.rejects(installationToken(oneAnswer(401, { message: "x" }).fetcher, ASK), (error) => !(error instanceof AccessGone) && /operator makes it again/.test(error.message));
  await assert.rejects(installationToken(oneAnswer(422, { message: "x" }).fetcher, ASK), (error) => !(error instanceof AccessGone));
  for (const odd of [{ installation: "11/../12" }, { installation: "" }, { repository: "ada/sh op" }, { repository: "ada/" }]) {
    const { seen, fetcher } = oneAnswer(201, GIVEN);
    await assert.rejects(installationToken(fetcher, { ...ASK, ...odd }), HostError);
    assert.equal(seen.length, 0);
  }
});

test("a job's token comes from the kept key: the made-up host checks the signature and narrows it; another key or no key gets none", async () => {
  const w = await setUp();
  const ctx = () => ({ storage: w.p.storage, memory: w.p.context.memory, settings: { secretKey: w.p.context.settings.SEAM_SECRET_KEY, SEAM_HOST_TIMEOUT_MS: 200 }, fetch: w.host.fetch, now: w.p.state.now });
  await assert.rejects(jobToken(ctx(), { installation: "11", repository: "ada/shop", permissions: REPOSITORY_APP.scan }), /holds no key/);
  await makeApp(w);
  const token = await jobToken(ctx(), { installation: "11", repository: "ada/shop", permissions: REPOSITORY_APP.scan });
  assert.deepEqual(w.host.minted, [{ token, installation: "11", repositories: ["ada/shop"], permissions: { ...REPOSITORY_APP.scan } }]);
  assert.ok(!JSON.stringify(w.p.storage.all("SELECT * FROM host_app")).includes(token)); // used and dropped: never kept
  w.host.gone.add("11");
  await assert.rejects(jobToken(ctx(), { installation: "11", repository: "ada/shop", permissions: REPOSITORY_APP.scan }), AccessGone);
  // break: a key the host does not know signs a token the host refuses
  const row = current(w.p.storage);
  const { sealKey } = await import("../src/appauth.js");
  const otherBox = await sealKey(w.p.context.memory, w.p.context.settings.SEAM_SECRET_KEY, await keptKey(pkcs1(2048).privateKey), row.app_id, w.p.context.random);
  w.p.storage.run("UPDATE host_app SET key_box = ?", otherBox);
  await assert.rejects(jobToken(ctx(), { installation: "12", repository: "acme-org/service-1", permissions: REPOSITORY_APP.scan }), /operator makes it again/);
  // a key box moved to another application's number does not open
  w.p.storage.run("UPDATE host_app SET app_id = '4243'");
  assert.equal(await openKey(w.p.context.memory, w.p.context.settings.SEAM_SECRET_KEY, current(w.p.storage)), null);
});

// --- The one rule of Seam's writes to code.

const MAY = ["seam/fix-lodash-4.17.21", "seam/fix/composer/symfony-http-kernel", "seam/a", "seam/2026-11-20.update"];
const MAY_NOT = ["main", "trunk", "seam/", "seam", "seam/../main", "seam/a..b", "seam/x.lock", "seam/x.", "seam/Fix", "seam/a b", "seam//a", "seam/a/", "seam/-a", "feature/x", "refs/heads/seam/x", "Seam/x", "seam/a/b/c/d/e", "seam/" + "a".repeat(80)];

const judged = (rule) => [...MAY.filter((branch) => !rule(branch, "main")), ...MAY_NOT.filter((branch) => rule(branch, "main")), ...(rule("seam/main", "seam/main") ? ["the default branch under the prefix"] : [])];

test("Seam may push only to a branch of its own prefix, of plain letters, and never to the default branch", () => {
  assert.equal(REPOSITORY_APP.branchPrefix, "seam/");
  assert.deepEqual(judged(mayPush), []);
  assert.equal(mayPush("seam/main", "main"), true); // a branch of Seam's own, named like the default one, is not the default one
  assert.equal(mayPush("seam/main", "seam/main"), false);
  for (const odd of [undefined, null, 7, ["seam/a"]]) assert.equal(mayPush(odd, "main"), false);
});

test("break: a rule without the prefix, or without the default branch's check, or without the dots' check, is caught", () => {
  const broken = [
    (branch, main) => branch !== main, // no prefix
    (branch) => branch.startsWith(REPOSITORY_APP.branchPrefix) && branch.length > REPOSITORY_APP.branchPrefix.length, // anything under the prefix, the default branch too
    (branch, main) => branch.startsWith(REPOSITORY_APP.branchPrefix) && branch !== main && /^[a-z0-9./_-]+$/.test(branch.slice(5)), // dots and slashes unchecked
  ];
  for (const rule of broken) assert.notDeepEqual(judged(rule), [], rule.toString());
});
