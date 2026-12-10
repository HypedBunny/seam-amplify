// SEAM-HOST-1: the hosting beta. What Seam can host, the zip it uploads, the limits, the operator-only page (checked on
// the server), and one start, deploy, meter and pause against a made-up AWS.

import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { CAPS, estimate, hostingPlan, overLimit } from "../src/hosting.js";
import { runHosting, zip } from "../src/hosting-run.js";
import { plane, signedIn, withSystem } from "./plane.mjs";

const files = (map) => Object.entries(map).map(([path, text]) => ({ path, data: new TextEncoder().encode(text) }));
const SHOP = files({ "package.json": JSON.stringify({ scripts: { start: "node server.js" }, dependencies: { express: "4.22.3" } }), "package-lock.json": "{}", "server.js": "const app = require('express')(); app.get(\"/api/products\", f); app.use(\"/api\", g);", "public/index.html": "<h1>Shop</h1>" });

test("what Seam can host, from the repository's own files", () => {
  const shop = hostingPlan(SHOP);
  assert.equal(shop.kind, "Node.js server");
  assert.deepEqual(shop.build, { install: "npm ci", build: "npx @aws-amplifygen3/adapter-nodejs@1.0.0 build --entrypoint server.js --route /api --static-dir public", output: ".amplify" });
  assert.equal(hostingPlan(files({ "package.json": '{"dependencies":{"next":"16.2.0"}}' })).kind, "Next.js");
  assert.equal(hostingPlan(files({ "index.html": "<p>hi</p>" })).kind, "Static site");
  assert.equal(hostingPlan(files({ "package.json": '{"scripts":{"build":"vite build"},"devDependencies":{"vite":"7"}}' })).build.output, "dist");
  const own = hostingPlan(files({ "amplify.jsonc": '{\n // the app\n "deploy": {"build": "npm run build", "output_directory": "out",},\n "backend": {"migrationsDir": "db"}\n}' }));
  assert.deepEqual([own.kind, own.database, own.migrations, own.build.output], ["Amplify app", true, "db", "out"]);
  // break: what Seam cannot host says why, and is never a plan
  assert.match(hostingPlan(files({ "package.json": '{"dependencies":{"nuxt":"4"}}' })).why, /Nuxt needs Amplify's adapter/);
  assert.match(hostingPlan(files({ "package.json": '{"dependencies":{"express":"4"}}' })).why, /which file starts its server/);
  // break: a server with no public/ keeps the whole server
  assert.equal(hostingPlan(SHOP.filter((one) => !one.path.startsWith("public/"))).build.build, "npx @aws-amplifygen3/adapter-nodejs@1.0.0 build --entrypoint server.js");
  assert.equal(hostingPlan(files({ "README.md": "x" })).ok, false);
});

test("the zip holds every file as it was", () => {
  const body = zip(SHOP);
  let at = 0;
  for (const file of SHOP) {
    assert.equal(body.readUInt32LE(at), 0x04034b50);
    const size = body.readUInt32LE(at + 18);
    const nameLength = body.readUInt16LE(at + 26);
    assert.equal(body.toString("utf8", at + 30, at + 30 + nameLength), file.path);
    assert.deepEqual(new Uint8Array(inflateRawSync(body.subarray(at + 30 + nameLength, at + 30 + nameLength + size))), file.data);
    at += 30 + nameLength + size;
  }
  const end = body.length - 22;
  assert.equal(body.readUInt32LE(end), 0x06054b50);
  assert.equal(body.readUInt16LE(end + 10), SHOP.length);
  assert.equal(body.readUInt32LE(end + 16), at); // the central directory starts where the files end
  assert.deepEqual(zip(SHOP), body); // the same code, the same zip
});

test("the estimate and the limits; break: just under each limit nothing pauses", () => {
  const hour = 3600_000;
  assert.equal(estimate({ cpu_ms: hour, memory_mb_ms: 1024 * hour, build_ms: 0, bcu_milli: 1000 }), 120_000 + 15_900 + 100_000);
  const quiet = { cpu_ms: 0, memory_mb_ms: 0, requests: 0, bytes_out: 0 };
  assert.equal(overLimit(CAPS.app * 1e6 - 1, CAPS.all * 1e6 - 1, quiet), null);
  assert.match(overLimit(CAPS.app * 1e6, 0, quiet), /its limit of \$5/);
  assert.match(overLimit(0, CAPS.all * 1e6, quiet), /limit of \$10/);
  assert.equal(overLimit(0, 0, { ...quiet, requests: 799_999 }), null);
  assert.match(overLimit(0, 0, { ...quiet, requests: 800_000 }), /80% of its free requests/);
  assert.match(overLimit(0, 0, { ...quiet, cpu_ms: 4 * hour }), /free compute/);
});

test("only the operator reaches the page and its actions, on the server; it says Beta", async () => {
  const p = await plane();
  const { id } = await withSystem(p); // ada (the first account on the list) owns it and is the operator
  const ben = await signedIn(p, "code-of-ben");
  assert.equal((await ben.get("/operator/hosting")).status, 403);
  assert.equal((await ben.post("/operator/hosting", { do: "host", system: String(id) })).status, 403);
  assert.equal(p.storage.one("SELECT COUNT(*) AS n FROM hosted_app").n, 0);
  const ada = await signedIn(p);
  const page = await ada.get("/operator/hosting");
  assert.equal(page.status, 200);
  assert.match(page.text, /Hosting <span class="sx-tag">Beta<\/span>/);
  assert.match(page.text, /Host it/);
  assert.equal((await ada.post("/operator/hosting", { do: "host", system: String(id) })).status, 302);
  assert.equal(p.storage.one("SELECT step FROM hosted_app WHERE system_id = ?", id).step, "waiting");
  assert.equal((await ada.post("/operator/hosting", { do: "host", system: String(id) })).status, 400); // once
});

test("the tick starts it, follows the deploy, meters it and pauses it at its limit", async () => {
  const p = await plane();
  const { id } = await withSystem(p);
  const ada = await signedIn(p);
  await ada.post("/operator/hosting", { do: "host", system: String(id) });
  const calls = [];
  let status = "IN_PROGRESS";
  let cpu = 0;
  const aws = async (service, command, input) => {
    calls.push(command);
    if (command === "GetApp" && !calls.includes("CreateApp")) throw Object.assign(new Error("no app"), { name: "ResourceNotFoundException" });
    if (command === "CreateApp") assert.equal(input.DefaultEnvironmentsConfiguration[0].EnvironmentPermissionsConfig.ExecutionRoleArn, "arn:aws:iam::123456789012:role/seam-hosted-apps");
    if (command === "CreateSourceUpload") return { SourceUploadId: "up-1", ZipUpload: { UploadUrl: "https://upload.example.com/x" } };
    if (command === "CreateDeployment") return { DeploymentId: "d123456789" };
    if (command === "GetDeployment") return { Status: status, DomainName: "https://d123456789--seam-hosted-1.amplify.app", Aliases: [{ Type: "ENVIRONMENT", Url: "https://seam-hosted-1.amplify.app" }] };
    if (command === "ListDeploymentsForEnvironment") return { Deployments: [] };
    if (command === "GetMetricData") return { MetricDataResults: [{ Id: "cpu", Values: [cpu] }] };
    return {};
  };
  const puts = [];
  const ctx = { storage: p.storage, settings: { hostingAccount: "123456789012" }, aws, now: p.state.now, fetch: async (url, init) => (puts.push(init.headers["x-amz-checksum-sha256"]), new Response(null, { status: 200 })) };
  await runHosting(ctx, { code: async () => ({ sha: "abc1234", files: SHOP }) });
  assert.deepEqual(calls.slice(0, 5), ["GetApp", "CreateApp", "CreateSourceUpload", "CreateDeployment", "GetDeployment"]);
  assert.equal(puts.length, 1);
  status = "SUCCEEDED";
  ctx.now += 60_000;
  await runHosting(ctx);
  let app = p.storage.one("SELECT * FROM hosted_app WHERE system_id = ?", id);
  assert.deepEqual([app.step, app.address, app.kind, app.paused], ["live", "https://seam-hosted-1.amplify.app", "Node.js server", null]);
  cpu = 41.7 * 3600_000; // $5.00 of compute, read at the next hour's metering
  ctx.now += 3600_000;
  await runHosting(ctx);
  app = p.storage.one("SELECT * FROM hosted_app WHERE system_id = ?", id);
  assert.equal(puts.length, 2); // the code, then the paused page
  const use = p.storage.one("SELECT * FROM hosting_usage WHERE hosted_app_id = ?", app.id);
  assert.equal(use.person_id, p.storage.one("SELECT person_id FROM membership WHERE system_id = ? AND role = 'owner'", id).person_id); // against the owner's account
  assert.ok(use.cost >= CAPS.app * 1e6);
  assert.equal(app.step, "paused"); // the paused page went live in its place
  assert.equal(calls.filter((one) => one === "CreateDeployment").length, 2);
  assert.notEqual(app.paused, null);
  assert.match(app.said, /its limit of \$5 this month\. Paused/);
  // break: a paused app is not started again by the tick, until Resume
  calls.length = 0;
  ctx.now += 2 * 3600_000;
  await runHosting(ctx);
  assert.ok(!calls.includes("CreateDeployment"));
  assert.equal((await ada.post("/operator/hosting", { do: "resume", system: String(id) })).status, 302);
  assert.deepEqual([p.storage.one("SELECT step, paused FROM hosted_app WHERE id = ?", app.id)].map((one) => [one.step, one.paused]), [["waiting", null]]);
});

test("two ticks that overlap start one deploy; break: without the claim both would deploy", async () => {
  const p = await plane();
  const { id } = await withSystem(p);
  const ada = await signedIn(p);
  await ada.post("/operator/hosting", { do: "host", system: String(id) });
  let open;
  const gate = new Promise((resolve) => (open = resolve));
  const calls = [];
  const aws = async (service, command) => {
    calls.push(command);
    await gate; // both ticks wait for AWS at the same time
    if (command === "CreateSourceUpload") return { SourceUploadId: "up-1", ZipUpload: { UploadUrl: "https://upload.example.com/x" } };
    if (command === "CreateDeployment") return { DeploymentId: "d123456789" };
    if (command === "GetDeployment") return { Status: "IN_PROGRESS" };
    if (command === "GetMetricData") return { MetricDataResults: [] };
    if (command === "ListDeploymentsForEnvironment") return { Deployments: [] };
    return {};
  };
  const ctx = { storage: p.storage, settings: { hostingAccount: "123456789012" }, aws, now: p.state.now, fetch: async () => new Response(null, { status: 200 }) };
  const code = async () => ({ sha: "abc1234", files: SHOP });
  const both = Promise.all([runHosting(ctx, { code }), runHosting(ctx, { code })]);
  open();
  await both;
  assert.equal(calls.filter((one) => one === "CreateDeployment").length, 1);
  assert.equal(p.storage.one("SELECT deployment FROM hosted_app WHERE system_id = ?", id).deployment, "d123456789");
});

test("a metering that fails shows on the page, and clears when it works again", async () => {
  const p = await plane();
  const { id } = await withSystem(p);
  const ada = await signedIn(p);
  await ada.post("/operator/hosting", { do: "host", system: String(id) });
  p.storage.run("UPDATE hosted_app SET step = 'live', deployment = 'd123456789'");
  let broken = true;
  const aws = async (service, command) => {
    if (command === "GetMetricData" && broken) throw Object.assign(new Error("not allowed"), { name: "AccessDeniedException" });
    if (command === "GetMetricData") return { MetricDataResults: [] };
    if (command === "ListDeploymentsForEnvironment") return { Deployments: [] };
    return {};
  };
  const ctx = { storage: p.storage, settings: { hostingAccount: "123456789012" }, aws, now: p.state.now };
  await runHosting(ctx);
  assert.match((await ada.get("/operator/hosting")).text, /Seam could not measure its use \(AccessDeniedException/);
  broken = false;
  ctx.now += 2 * 3600_000;
  await runHosting(ctx);
  assert.doesNotMatch((await ada.get("/operator/hosting")).text, /could not measure/);
});
