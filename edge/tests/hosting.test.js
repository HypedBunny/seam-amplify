// SEAM-HOST-1: the hosting beta, in each system's "Look after it". What Seam can host, the zip it uploads, the limits,
// who reaches the page (checked on the server), and one start, deploy, meter and pause against a made-up AWS.

import assert from "node:assert/strict";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";
import { CAPS, estimate, hostingPlan, KEPT_TEXT, overLimit, runsOn, uploadFiles, usesOf } from "../src/hosting.js";
import { KEPT_TEXT as ASK_KEPT_TEXT } from "../src/views.js";
import { runHosting, zip } from "../src/hosting-run.js";
import { plane, SETTINGS, signedIn, withSystem } from "./plane.mjs";

const ON = { ...SETTINGS, SEAM_HOSTING_ROLE: "arn:aws:iam::123456789012:role/seam-hosted-apps" };
const at = (id) => `/systems/${id}/look-after`;
const HOST = { do: "host", repository: "0" }; // a system of one repository, from the earlier way: its row is 0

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
  const nuxt = hostingPlan(files({ "package.json": '{"dependencies":{"nuxt":"4"}}' }));
  assert.match(nuxt.why, /This Nuxt app needs one small change in its code/);
  assert.match(nuxt.change, /@aws-amplifygen3\/adapter-nuxt/);
  assert.match(hostingPlan(files({ "package.json": '{"dependencies":{"express":"4"}}' })).why, /which file starts its server/);
  // break: a server with no public/ keeps the whole server
  assert.equal(hostingPlan(SHOP.filter((one) => !one.path.startsWith("public/"))).build.build, "npx @aws-amplifygen3/adapter-nodejs@1.0.0 build --entrypoint server.js");
  assert.equal(hostingPlan(files({ "README.md": "x" })).ok, false);
});

// SEAM-HOST-2: AJ's two React apps were "not ready" (12 Dec 2026): a built site served from public/, and a monorepo
// whose website is one package. Seam looked only at the top of the repository.
test("Seam finds the website where it is, not only at the top", () => {
  const built = hostingPlan(files({ "wrangler.jsonc": '{\n // the deploy root\n "pages_build_output_dir": "public"\n}', "README.md": "x", "public/index.html": "<h1>Hi</h1>", "public/assets/a.js": "" }));
  assert.deepEqual([built.ok, built.kind, built.build.output], [true, "Static site", "public"]);
  assert.equal(hostingPlan(files({ "site/index.html": "<h1>Hi</h1>" })).build.output, "site");
  const mono = files({
    "package.json": JSON.stringify({ workspaces: ["packages/*"], scripts: { build: "npm run build --workspaces" } }),
    "package-lock.json": "{}",
    "packages/frontend/package.json": JSON.stringify({ scripts: { build: "tsc && vite build" }, dependencies: { react: "18", "react-router-dom": "6" }, devDependencies: { vite: "5" } }),
    "packages/backend/package.json": JSON.stringify({ dependencies: { "aws-sdk": "2" } }),
    "packages/frontend/index.html": "<div id=root>",
  });
  const web = hostingPlan(mono);
  assert.deepEqual([web.ok, web.kind, web.spa], [true, "Static site (Vite)", true]);
  assert.deepEqual(web.build, { install: "npm ci", build: "npm run build --workspace=packages/frontend", output: "packages/frontend/dist" });
  // not a workspace: Seam works in the app's own folder
  const sub = hostingPlan(files({ "web/package.json": JSON.stringify({ scripts: { build: "react-scripts build" }, dependencies: { "react-scripts": "5" } }) }));
  assert.deepEqual(sub.build, { install: "cd web && npm install", build: "cd web && npm run build", output: "web/build" });
  // a Vite app with no build script still builds
  assert.equal(hostingPlan(files({ "package.json": '{"devDependencies":{"vite":"7"}}' })).build.build, "npx vite build");
  // break: two website packages, neither named like one, is a question, never a guess; the answer, or "I don't know", decides
  const two = files({ "b/package.json": '{"devDependencies":{"vite":"7"}}', "a/package.json": '{"devDependencies":{"vite":"7"}}' });
  assert.deepEqual(hostingPlan(two).ask, ["a", "b"]);
  assert.equal(hostingPlan(two, { folder: "b" }).folder, "b");
  assert.equal(hostingPlan(two, { folder: "?" }).folder, "a");
  assert.match(hostingPlan(files({ "README.md": "x" })).why, /found no website/);
});

test("what Seam cannot host is one plain sentence, and where a site runs now is guessed from its files", () => {
  assert.equal(hostingPlan(files({ "composer.json": "{}", "index.php": "" })).why, "Seam cannot host this on Amplify: it is a PHP app, and Amplify runs JavaScript websites.");
  // break: a PHP app with a package.json for its styles is still a PHP app, not a Vite site
  assert.match(hostingPlan(files({ "composer.json": "{}", "package.json": '{"devDependencies":{"vite":"7"}}' })).why, /a PHP app/);
  assert.match(hostingPlan(files({ "Dockerfile": "FROM x" })).why, /runs in a container/);
  assert.equal(runsOn(files({ "wrangler.jsonc": "{}" })), "cloudflare");
  assert.equal(runsOn(files({ "infra/cdk.json": "{}" })), "aws");
  assert.equal(runsOn(files({ "README.md": "" })), "");
});

test("an app with its own routes gets the fallback page in the upload, and the repository's own amplify.jsonc wins", () => {
  const plan = { spa: true, build: { install: "npm ci", build: "npm run build", output: "dist" } };
  const out = uploadFiles(files({ "package.json": "{}" }), plan, "seam-hosted-9");
  assert.deepEqual(JSON.parse(new TextDecoder().decode(out.at(-1).data)), { name: "seam-hosted-9", deploy: { install: "npm ci", build: "npm run build", output_directory: "dist" }, spa_fallback: "/index.html" });
  assert.equal(uploadFiles(files({ "amplify.jsonc": "{}" }), plan, "x").length, 1);
  assert.equal(uploadFiles(files({ "package.json": "{}" }), { ...plan, spa: false }, "x").length, 1);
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

test("Look after it: every owner and admin, one app each in the beta (the operator excepted); break: a system that is not theirs, the setting off", async () => {
  const p = await plane({ settings: ON });
  const { id } = await withSystem(p); // ada, the first account on the list, is the operator and owns it
  const ben = await signedIn(p, "code-of-ben");
  const add = async (name, repository) => Number((await ben.post("/systems/add", { name, repository, branch: "main" })).headers.get("location").split("/")[2]);
  const bens = await add("Site", "ben/site");
  assert.equal((await ben.get(at(id))).status, 404); // not his system
  assert.equal((await ben.post(at(id), HOST)).status, 404);
  const ada = await signedIn(p);
  assert.equal((await ada.get(at(bens))).status, 404); // the operator cannot host a system that is not hers
  assert.equal((await ada.post(at(bens), HOST)).status, 404);
  assert.equal(p.storage.one("SELECT COUNT(*) AS n FROM hosted_app").n, 0);
  const page = await ben.get(at(bens));
  assert.equal(page.status, 200); // ben owns it: the stage is his too now
  assert.match(page.text, /Look after it <span class="sx-tag">Beta<\/span>/);
  assert.match(page.text, /Host it with Seam/);
  assert.match(page.text, /It already runs somewhere/);
  assert.equal((await ben.post(at(bens), HOST)).status, 302);
  const row = p.storage.one("SELECT * FROM hosted_app WHERE system_id = ?", bens);
  assert.deepEqual([row.step, row.repository, row.app], ["waiting", "ben/site", `seam-hosted-${bens}`]);
  assert.equal((await ben.post(at(bens), HOST)).status, 400); // once
  assert.equal((await ben.post(at(bens), { do: "host", repository: "999" })).status, 404); // a repository of no system of his
  // break: a second app of the same owner is refused, in words; the operator may host more
  const second = await add("Blog", "ben/blog");
  await ben.post(at(second), HOST);
  assert.equal(p.storage.one("SELECT COUNT(*) AS n FROM hosted_app WHERE person_id = ?", row.person_id).n, 1);
  assert.match((await ben.get(at(second))).text, /Seam hosts 1 app for each owner/);
  await ada.post(at(id), HOST);
  assert.equal(p.storage.one("SELECT step FROM hosted_app WHERE system_id = ?", id).step, "waiting");
  const off = await plane();
  const o = await withSystem(off);
  assert.equal((await o.owner.get(at(o.id))).status, 404); // without SEAM_HOSTING_ROLE the stage does not exist
});

test("the tick starts it, follows the deploy, meters it and pauses it at its limit", async () => {
  const p = await plane({ settings: ON });
  const { id } = await withSystem(p);
  const ada = await signedIn(p);
  await ada.post(at(id), HOST);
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
  // the dashboard (AJ, 12 Dec 2026): the verdict, "Open your site", and the production address at normal size
  const board = (await ada.get(at(id))).text;
  assert.match(board, /<b>shop is live and working\.<\/b>/);
  assert.match(board, /<a class="sx-btn sx-btn-primary" href="https:\/\/seam-hosted-1\.amplify\.app" rel="noopener">Open your site<\/a>/);
  assert.match(board, /<b>Production<\/b>.*From main\..*<a class="lk-addr" href="https:\/\/seam-hosted-1\.amplify\.app"/s);
  assert.match(board, /What Seam set up for you/);
  assert.doesNotMatch(board, / style="/); // the page's CSP allows no style attribute: seen live, the cost bar showed full at $0.00
  assert.match(board, /<progress class="lk-meter" max="5000000" value="0"/);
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
  assert.equal((await ada.post(at(id), { do: "resume", repository: "0" })).status, 302);
  assert.deepEqual([p.storage.one("SELECT step, paused FROM hosted_app WHERE id = ?", app.id)].map((one) => [one.step, one.paused]), [["waiting", null]]);
});

test("two ticks that overlap start one deploy; break: without the claim both would deploy", async () => {
  const p = await plane({ settings: ON });
  const { id } = await withSystem(p);
  const ada = await signedIn(p);
  await ada.post(at(id), HOST);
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
  const p = await plane({ settings: ON });
  const { id } = await withSystem(p);
  const ada = await signedIn(p);
  await ada.post(at(id), HOST);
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
  assert.match((await ada.get(at(id))).text, /Seam could not measure its use \(AccessDeniedException/);
  broken = false;
  ctx.now += 2 * 3600_000;
  await runHosting(ctx);
  assert.doesNotMatch((await ada.get(at(id))).text, /could not measure/);
});

// SEAM-HOST-2: the two ways in, the question, the prepared change, and the request for support.
test("Look after it: runs elsewhere, a question, a change to prepare, and support; break: a forged answer changes nothing", async () => {
  const p = await plane({ settings: ON });
  const { id } = await withSystem(p);
  const ada = await signedIn(p);
  const row = () => p.storage.one("SELECT * FROM hosted_app WHERE system_id = ?", id);
  // It already runs somewhere: three answers, kept; no Amplify app
  assert.equal((await ada.post(at(id), { do: "elsewhere", repository: "0", where: "cloudflare", address: "https://shop.example.com", who: "agency" })).status, 302);
  assert.deepEqual([row().step, JSON.parse(row().answers).where, JSON.parse(row().answers).address], ["elsewhere", "cloudflare", "https://shop.example.com"]);
  const page = await ada.get(at(id));
  assert.match(page.text, /It runs on Cloudflare at <a href="https:\/\/shop.example.com"/);
  assert.match(page.text, /Host it with Seam instead/);
  // break: an address that is not a web address, or a place Seam does not know, is refused
  assert.equal((await ada.post(at(id), { do: "elsewhere", repository: "0", where: "cloudflare", address: "javascript:alert(1)", who: "me" })).status, 400);
  assert.equal((await ada.post(at(id), { do: "elsewhere", repository: "0", where: "mars", address: "", who: "me" })).status, 400);
  // the tick finds two websites: a question, then the answer starts it again
  await ada.post(at(id), HOST);
  const two = files({ "b/package.json": '{"devDependencies":{"vite":"7"}}', "a/package.json": '{"devDependencies":{"vite":"7"}}' });
  const ctx = { storage: p.storage, settings: { hostingAccount: "123456789012" }, aws: async () => ({}), now: p.state.now, fetch: async () => new Response(null, { status: 200 }) };
  await runHosting(ctx, { code: async () => ({ sha: "abc1234", files: two }) });
  assert.equal(row().step, "question");
  assert.match((await ada.get(at(id))).text, /Which part is the website people visit\?/);
  assert.equal((await ada.post(at(id), { do: "answer", repository: "0", folder: "c" })).status, 400); // break: not one of the parts
  assert.equal((await ada.post(at(id), { do: "answer", repository: "0", folder: "b" })).status, 302);
  assert.deepEqual([row().step, JSON.parse(row().answers).folder], ["waiting", "b"]);
  // a change in the code: Seam prepares the words of Ask for a change
  await runHosting(ctx, { code: async () => ({ sha: "abc1234", files: files({ "package.json": '{"dependencies":{"astro":"5"}}' }) }) });
  assert.equal(row().step, "not-ready");
  assert.match((await ada.get(at(id))).text, /Prepare this change/);
  const prepared = await ada.post(at(id), { do: "prepare", repository: "0" });
  assert.equal(prepared.headers.get("location"), `/systems/${id}/change#ask`);
  assert.equal(KEPT_TEXT, ASK_KEPT_TEXT); // views.js opens the Ask for a change box with the words kept under this key
  // professional support: kept for the operator, on the operator's list, and done once
  assert.equal((await ada.post(at(id), { do: "support", repository: "0" })).status, 302);
  const asked = p.storage.one("SELECT * FROM support_request");
  assert.match(asked.said, /Not ready yet: This Astro app needs one small change/);
  assert.match((await ada.get("/operator/support")).text, /1 waiting for you/);
  await ada.post("/operator/support", { done: String(asked.id) });
  // a site with nothing to build says so in Details, not "install true, build true" (seen live, 12 Dec 2026)
  p.storage.run("UPDATE hosted_app SET step = 'live', answers = ? WHERE system_id = ?", JSON.stringify({ settings: { folder: "public", install: "true", build: "true", output: "public", fallback: false } }), id);
  const details = (await ada.get(at(id))).text;
  assert.match(details, /Nothing to build: Seam serves the folder <code>public<\/code> as it is\./);
  assert.doesNotMatch(details, /install <code>true<\/code>/);
  assert.notEqual(p.storage.one("SELECT done FROM support_request").done, null);
});

// SEAM-HOST-2 (AJ, 12 Dec 2026): every merge goes live by itself; develop goes to a staging environment with its own address.
test("a merge into main goes live in production, and develop gets a staging site of its own; break: an unchanged branch deploys nothing", async () => {
  const p = await plane({ settings: ON });
  const { id } = await withSystem(p);
  const ada = await signedIn(p);
  await ada.post(at(id), HOST);
  const calls = [];
  let n = 0;
  const aws = async (service, command, input) => {
    calls.push([command, input?.EnvironmentName ?? ""]);
    if (command === "GetApp" && !calls.some(([c]) => c === "CreateApp")) throw Object.assign(new Error("no"), { name: "ResourceNotFoundException" });
    if (command === "CreateSourceUpload") return { SourceUploadId: "u", ZipUpload: { UploadUrl: "https://upload.example.com/x" } };
    if (command === "CreateDeployment") return { DeploymentId: `d${++n}` };
    if (command === "GetDeployment") return { Status: "SUCCEEDED", Aliases: [{ Type: "ENVIRONMENT", Url: input.EnvironmentName === "preview" ? "https://preview-abc--seam-hosted-1.amplify.app" : "https://seam-hosted-1.amplify.app" }] };
    if (command === "ListDeploymentsForEnvironment") return { Deployments: [] };
    if (command === "GetMetricData") return { MetricDataResults: [] };
    return {};
  };
  const heads = { main: "a".repeat(40), develop: "b".repeat(40) };
  const code = async (ctx, app) => ({ sha: heads[app.branch], files: SHOP });
  const head = async (ctx, app) => heads[app.branch];
  const ctx = { storage: p.storage, settings: { hostingAccount: "123456789012" }, aws, now: p.state.now, fetch: async () => new Response(null, { status: 200 }) };
  const tick = async () => ((ctx.now += 300_000), runHosting(ctx, { code, head, stagingOf: async () => "develop" }));
  for (let i = 0; i < 4; i++) await tick();
  const rows = () => p.storage.all("SELECT environment, branch, step, sha, address FROM hosted_app WHERE system_id = ? ORDER BY id", id);
  assert.deepEqual(rows().map((one) => [one.environment, one.branch, one.step, one.address]), [["production", "main", "live", "https://seam-hosted-1.amplify.app"], ["staging", "develop", "live", "https://preview-abc--seam-hosted-1.amplify.app"]]);
  // staging is the app's own preview environment: break: a third environment, which the plan refuses (seen live)
  assert.ok(calls.some(([c, env]) => c === "CreateDeployment" && env === "preview"));
  assert.ok(!calls.some(([c]) => c === "CreateEnvironment"));
  const deploys = () => calls.filter(([c]) => c === "CreateDeployment").length;
  const before = deploys();
  await tick();
  assert.equal(deploys(), before); // break: nothing merged, nothing deployed
  heads.main = "c".repeat(40); // a merge into main
  await tick();
  await tick();
  assert.equal(deploys(), before + 1);
  assert.deepEqual(rows().map((one) => [one.environment, one.step, one.sha.slice(0, 1)]), [["production", "live", "c"], ["staging", "live", "b"]]);
  // the dashboard shows both addresses; Pause acts on one environment only
  const board = (await ada.get(at(id))).text;
  assert.match(board, /<b>Staging<\/b>.*From develop\..*preview-abc--seam-hosted-1\.amplify\.app/s);
  // a staging site that did not go live says why on its own card (seen live, 12 Dec 2026: only "Did not go live")
  p.storage.run("UPDATE hosted_app SET said = 'Amplify could not put it live: the build failed.' WHERE environment = 'staging'");
  assert.match((await ada.get(at(id))).text, /<b>Staging<\/b>.*Amplify could not put it live: the build failed\./s);
  await ada.post(at(id), { do: "pause", repository: "0", environment: "staging" });
  assert.deepEqual(rows().map((one) => one.step), ["live", "pausing"]);
  assert.equal((await ada.post(at(id), { do: "pause", repository: "0", environment: "mars" })).status, 400);
});

test("what the code uses, from Learn's graph: schedules, AI and services elsewhere", () => {
  const graph = { nodes: [{ kind: "job", job: "cron", label: "cron 0 7 * * *" }, { kind: "service", label: "bedrock" }, { kind: "service", label: "postgres" }, { kind: "service", label: "stripe" }, { kind: "job", job: "command", label: "npm script build" }] };
  assert.deepEqual(usesOf(graph), { schedules: ["0 7 * * *"], ai: ["bedrock"], database: ["Postgres"], other: ["Stripe"] });
  assert.deepEqual(usesOf(null), { schedules: [], ai: [], database: [], other: [] });
});
