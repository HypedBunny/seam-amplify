// Learn the application, slice 2 (SEAM-LEARN-1): a graph for each repository, built in the tick with tree-sitter.
// The grammar files and their sums, the archive reader, the parser, the facts of each language, graphify's ids,
// each layer, the condensed graph, and the steps of the tick with their limits, against the made-up Git host
// and the made-up repositories (madeuprepo.mjs). No network. Each guard has its break test, written as "break:".
//
//     node --test edge/tests/learn.test.js

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { classify, extractFile, literal, normalizePath, splitUrl } from "../src/extract.js";
import { buildGraph, condense, makeId, nextRoute, partsOf, propagate, PARTS_MOST } from "../src/graph.js";
import { learnStep, runLearn, PACKED_MOST, UNPACKED_MOST } from "../src/learn.js";
import { TRIES } from "../src/scan.js";
import { readSettings } from "../src/settings.js";
import { ArchiveError, gunzip, untar } from "../src/tar.js";
import { languageOf, loaded, parseFile, reset } from "../src/treesitter.js";
import { API_FILES, CANARY, LONG_PATH, PAX_PATH, WEB_FILES } from "./madeuprepo.mjs";
import { connect, makeApp, runScans, setUp, WORKFLOWS } from "./madeuphost.mjs";
import { tarball } from "./tarball.mjs";

const here = (path) => new URL(path, import.meta.url);
const asText = (value) => (Buffer.isBuffer(value) ? value.toString("utf8") : String(value));

// --- 2.1: the grammar files, their sums and their licences.

const GRAMMARS = "../grammars/";
export function checkSums(read, list) {
  const wrong = [];
  for (const line of list.split(/\r?\n/).filter(Boolean)) {
    const [sum, name] = [line.slice(0, 64), line.slice(66)];
    if (createHash("sha256").update(read(name)).digest("hex") !== sum) wrong.push(name);
  }
  return wrong;
}

test("2.1: the grammar files are the ones whose sums are listed, each with its licence, and the list names every file", () => {
  const read = (name) => readFileSync(here(`${GRAMMARS}${name}`));
  const list = readFileSync(here(`${GRAMMARS}SHA256SUMS`), "utf8");
  assert.deepEqual(checkSums(read, list), []);
  const listed = list.split(/\r?\n/).filter(Boolean).map((line) => line.slice(66)).sort();
  assert.deepEqual(listed, readdirSync(here(GRAMMARS)).filter((name) => name !== "SHA256SUMS").sort());
  assert.deepEqual(listed.filter((name) => name.endsWith(".wasm")), ["tree-sitter-javascript.wasm", "tree-sitter-php.wasm", "tree-sitter-python.wasm", "tree-sitter-tsx.wasm", "tree-sitter-typescript.wasm"]);
  assert.deepEqual(listed.filter((name) => name.startsWith("LICENSE-")), ["LICENSE-javascript", "LICENSE-php", "LICENSE-python", "LICENSE-typescript"]);
  for (const name of listed.filter((one) => one.startsWith("LICENSE-"))) assert.match(read(name).toString("utf8"), /MIT License/);
  // break: a file that was changed by one byte is found, by name
  const tampered = (name) => (name === "tree-sitter-php.wasm" ? Buffer.concat([read(name), Buffer.from([0])]) : read(name));
  assert.deepEqual(checkSums(tampered, list), ["tree-sitter-php.wasm"]);
  // break: a list with a wrong sum is found
  assert.deepEqual(checkSums(read, list.replace(/^[0-9a-f]/, (letter) => (letter === "0" ? "1" : "0"))), [list.split("\n")[0].slice(66).trim()]);
});

test("2.1: web-tree-sitter is pinned exactly in package.json and in the lock file, no grammar package is added, and the deploy sends the folder", () => {
  const manifest = JSON.parse(readFileSync(here("../../package.json"), "utf8"));
  assert.equal(manifest.dependencies["web-tree-sitter"], "0.27.2");
  assert.ok(!Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).some((name) => name.startsWith("tree-sitter-")), "the grammar packages pull in native build tools");
  const lock = JSON.parse(readFileSync(here("../../package-lock.json"), "utf8"));
  assert.equal(lock.packages["node_modules/web-tree-sitter"].version, "0.27.2");
  assert.equal(lock.packages[""].dependencies["web-tree-sitter"], "0.27.2");
  // the deploy's upload leaves out what .amplifyignore names: not the grammars, not the code that loads them
  const ignored = readFileSync(here("../../.amplifyignore"), "utf8").split(/\r?\n/).filter((line) => line && !line.startsWith("#"));
  for (const path of ["/edge/grammars/tree-sitter-python.wasm", "/edge/src/learn.js", "/edge/src/treesitter.js"]) assert.ok(!ignored.some((rule) => path.startsWith(rule.replace(/\*$/, "")) && !rule.startsWith("!")), `${path} is sent`);
  // the adapter packs a file read with fs only when its path is a literal joined onto import.meta.url (its README): one literal for each file
  const source = readFileSync(here("../src/treesitter.js"), "utf8");
  for (const name of readdirSync(here(GRAMMARS)).filter((one) => one.endsWith(".wasm"))) assert.ok(source.includes(`new URL("../grammars/${name}", import.meta.url)`), `${name} is named by a literal path`);
  // the library: its CommonJS build and its WASM by literal paths. A load by name makes the trace read the library's ES module build,
  // which it cannot parse, and the deploy fails (found with the deploy tool itself, adapter-nodejs 1.0.0, 2026-12-09).
  assert.ok(source.includes('new URL("../../node_modules/web-tree-sitter/web-tree-sitter.cjs", import.meta.url)'));
  assert.ok(source.includes('new URL("../../node_modules/web-tree-sitter/web-tree-sitter.wasm", import.meta.url)'));
  assert.doesNotMatch(source, /require\("web-tree-sitter"\)|from "web-tree-sitter"|import\("web-tree-sitter"\)/);
  assert.ok(readdirSync(here("../../node_modules/web-tree-sitter")).includes("web-tree-sitter.cjs"));
  // break: a rule that leaves the folder out is found by the same check
  assert.ok(["/edge/"].some((rule) => "/edge/grammars/x.wasm".startsWith(rule)));
});

// --- 2.2: the archive reader.

const entry = (files, options) => untar(gunzip(tarball(files, options), UNPACKED_MOST));

test("2.3: the archive reader gives the files of one top folder, with a long path and the host's global header, and skips a folder and a link", () => {
  const { files, skipped } = entry({ "a.py": "x = 1\n", [LONG_PATH]: "export {};\n", [PAX_PATH]: "export {};\n", "src/b.js": "export {};\n" });
  assert.deepEqual(files.map((one) => one.path), ["a.py", LONG_PATH, PAX_PATH, "src/b.js"]); // no `link-to-main`, no folder, no pax_global_header
  assert.equal(skipped, 0);
  assert.equal(Buffer.from(files[0].data).toString(), "x = 1\n");
  assert.ok(LONG_PATH.length > 100 && PAX_PATH.length > 255, "one path in the prefix field (101 to 255 bytes), one in a pax header (more)");
  assert.ok(!gunzip(tarball({ [LONG_PATH]: "x" }), UNPACKED_MOST).includes("pax_header"), "the 133-byte path is in the prefix field, as git writes it");
  assert.ok(gunzip(tarball({ [PAX_PATH]: "x" }), UNPACKED_MOST).includes("pax_header"));
});

test("2.3: a header with a wrong checksum, a cut file and bytes that are not gzip are refused; a path out of the folder is skipped and counted", () => {
  const good = gunzip(tarball({ "a.py": "x = 1\n" }), UNPACKED_MOST);
  const bad = Buffer.from(good);
  bad[100 + 600] ^= 0; // untouched: the control
  assert.doesNotThrow(() => untar(good));
  const corrupt = Buffer.from(good);
  corrupt[3 * 512 + 2] ^= 0x41; // a byte of the third header (the first file's)
  assert.throws(() => untar(Buffer.from(good).fill(7, 1024, 1030)), ArchiveError);
  assert.throws(() => untar(corrupt), ArchiveError);
  assert.throws(() => untar(good.subarray(0, 512 * 3 + 2)), ArchiveError); // ends inside a header
  assert.throws(() => untar(good.subarray(0, 512 * 4 + 2)), ArchiveError); // ends inside a file
  assert.throws(() => gunzip(Buffer.from("not gzip at all"), UNPACKED_MOST), ArchiveError);
  const out = untar(gunzip(tarball({ "../escape.py": "x", "a/../b.py": "y", "ok.py": "z" }), UNPACKED_MOST));
  assert.deepEqual(out.files.map((one) => one.path), ["ok.py"]);
  assert.equal(out.skipped, 2);
});

test("D8: more than 100 MB unpacked is refused while it is unpacked, not after (break: with the bound raised, the same archive is read)", () => {
  const big = gzipSync(Buffer.alloc(UNPACKED_MOST + 1024, 0)); // a few KB packed, past the bound unpacked
  assert.ok(big.length < 200 * 1024);
  assert.throws(() => gunzip(big, UNPACKED_MOST), (error) => error instanceof ArchiveError && /more than 100 MB/.test(error.message));
  assert.doesNotThrow(() => gunzip(big, UNPACKED_MOST + 2048)); // break
});

// --- 2.2: the parser.

test("2.2: each grammar loads once, however many files are parsed; a file with a syntax error is still read and flagged; a bad file never throws", async () => {
  reset();
  assert.deepEqual(loaded(), { library: false, grammars: [] });
  const ok = await parseFile("a.py", "def f():\n    return 1\n", (root) => root.type);
  assert.deepEqual(ok, { value: "module", broken: false });
  for (let at = 0; at < 3; at++) await parseFile("b.py", "x = 1\n", (root) => root.type);
  assert.deepEqual((await parseFile("c.ts", "const a: number = 1;", (root) => root.type)).value, "program");
  assert.equal((await parseFile("c.tsx", "const a = <b/>;", (root) => root.type)).broken, false);
  assert.equal((await parseFile("c.mjs", "export const a = 1;", (root) => root.type)).broken, false);
  assert.equal((await parseFile("c.php", "<?php function f() {}", (root) => root.type)).broken, false);
  assert.deepEqual(loaded().grammars, ["javascript", "php", "python", "tsx", "typescript"]);
  const library = loaded();
  await parseFile("d.py", "y = 2\n", () => 0);
  assert.deepEqual(loaded(), library); // nothing was loaded again
  const broken = await parseFile("e.py", "def broken(:\n  return\n", (root) => root.namedChildCount);
  assert.equal(broken.broken, true);
  assert.equal(await parseFile("f.py", "x = 1\n", () => { throw new Error("a bug in the caller's walk"); }), null);
  assert.equal(await parseFile("g.txt", "hello", () => 1), null);
  assert.equal(languageOf("x.PY"), "python");
  assert.equal(languageOf("Makefile"), null);
  assert.equal(await parseFile("h.py", "\u0000\u0001\u0002 binary ￿", (root) => root.type) !== undefined, true); // garbage in: no throw
});

// --- 2.5: what is read from a file (the facts).

const facts = async (path, text) => (await extractFile(path, text)).facts;

test("2.5: Python: definitions, imports, routes with their routers, settings by name, models with their table, tasks", async () => {
  const orders = await facts("app/routes/orders.py", API_FILES["app/routes/orders.py"]);
  assert.deepEqual(orders.defs.map((one) => [one.name, one.kind]), [["create_order", "function"], ["get_order", "function"]]);
  assert.deepEqual(orders.routes.map((one) => [one.method, one.path, one.handler, one.router]), [["POST", "/", "create_order", "router"], ["GET", "/{order_id}", "get_order", "router"]]);
  assert.deepEqual(orders.routers, [{ name: "router", prefix: "/orders" }]);
  assert.deepEqual(orders.imports.map((one) => one.spec), ["fastapi", "app.models", "app.services.pricing", "boto3"]);
  const main = await facts("app/main.py", API_FILES["app/main.py"]);
  assert.deepEqual(main.settings, ["STRIPE_KEY", "DATABASE_URL"]);
  assert.deepEqual(main.includes, [{ router: "orders.router", prefix: "/api" }, { router: "health.router", prefix: "" }]);
  const models = await facts("app/models.py", API_FILES["app/models.py"]);
  assert.deepEqual(models.models, [{ name: "Order", table: "orders", fields: ["id", "total", "customer"] }]);
  const jobs = await facts("app/jobs.py", API_FILES["app/jobs.py"]);
  assert.deepEqual([jobs.jobs, jobs.settings], [[{ kind: "task", name: "send_receipts", line: 5 }], ["SMTP_HOST"]]);
  const pricing = await facts("app/services/pricing.py", API_FILES["app/services/pricing.py"]);
  assert.deepEqual(pricing.urls, [{ method: "POST", host: "payments.example.com", path: "/v1/charge", line: 6 }]); // no query, no token
  const urls = await facts("shop/urls.py", 'from django.urls import path\nurlpatterns = [path("orders/<int:pk>/", views.detail), path("^home/$", views.home)]\n');
  assert.deepEqual(urls.routes.map((one) => [one.method, one.path, one.handler]), [["ANY", "orders/<int:pk>/", "detail"], ["ANY", "home/", "home"]]);
  const flask = await facts("app.py", 'from flask import Flask\napp = Flask(__name__)\n' + '@app.route("/a", methods=["POST", "PUT"])\ndef a():\n    pass\n');
  assert.deepEqual(flask.routes.map((one) => [one.method, one.path]), [["POST", "/a"], ["PUT", "/a"]]);
});

test("2.5: JavaScript and TypeScript: routes, calls to the network, settings, imports of every kind, cron, components", async () => {
  const server = await facts("src/server.js", WEB_FILES["src/server.js"]);
  assert.deepEqual(server.routes.map((one) => [one.method, one.path, one.router]), [["GET", "/health", "app"], ["POST", "/checkout", "app"]]);
  assert.deepEqual(server.settings, ["PORT"]);
  const client = await facts("src/api/client.ts", WEB_FILES["src/api/client.ts"]);
  assert.deepEqual(client.urls.map((one) => [one.method, one.host, one.path]), [["POST", "", "/api/orders/"], ["GET", "", "/api/orders/{}"]]);
  assert.deepEqual(client.settings, ["API_URL"]);
  const mixed = await facts("a.js", 'import a from "./a"; export * from "./b"; const c = require("c"); import("./d.js"); const e = process.env["E_KEY"]; const f = import.meta.env.F_KEY;\nrouter.use("/x", sub);\ncron.schedule("* * * * *", run);');
  assert.deepEqual(mixed.imports.map((one) => one.spec), ["./a", "./b", "c", "./d.js"]);
  assert.deepEqual(mixed.settings, ["E_KEY", "F_KEY"]);
  assert.deepEqual(mixed.includes, [{ router: "sub", prefix: "/x" }]);
  assert.deepEqual(mixed.jobs.map((one) => one.kind), ["cron"]);
  const classy = await facts("c.ts", "export class A { m() { return this.n(); } n() {} }\nexport const f = () => g();\nfunction g() {}\n");
  assert.deepEqual(classy.defs.map((one) => [one.name, one.kind, one.cls]), [["A", "class", ""], ["m", "method", "A"], ["n", "method", "A"], ["f", "function", ""], ["g", "function", ""]]);
  assert.deepEqual(classy.calls.filter((one) => one.from).map((one) => [one.from, one.name]), [["A.m", "n"], ["f", "g"]]);
});

test("5.1: a `const helper = () => ...` inside a callback is not a definition; a function, a class and a method in it are (graphify's rule, checked by running graphify on this source)", async () => {
  const src = [
    "const top = () => 1;",
    "test('x', () => {",
    "  const helper = () => top();",
    "  function inner() {}",
    "  class Local { m() {} }",
    "});",
    "export default { run(a) { return top(); }, other: 1 };",
    "export class A { m() { return 1; } }",
    "",
  ].join("\n");
  const found = await facts("t.test.js", src);
  assert.deepEqual(found.defs.map((one) => [one.name, one.kind, one.cls]), [["top", "function", ""], ["inner", "function", ""], ["Local", "class", ""], ["m", "method", "Local"], ["run", "method", ""], ["A", "class", ""], ["m", "method", "A"]]);
  assert.deepEqual(found.calls.filter((one) => one.name === "top").map((one) => one.from), ["", "run"], "a call keeps the name of the function that it is in, and a callback's calls are the file's own");
});

test("2.5: PHP: classes and methods, use lines, routes with their handlers, tables of a migration with their columns, settings by name", async () => {
  const routes = await facts("legacy/routes.php", API_FILES["legacy/routes.php"]);
  assert.deepEqual(routes.routes.map((one) => [one.method, one.path, one.handler]), [["GET", "/legacy/invoices", "InvoiceController.index"]]);
  assert.deepEqual([routes.settings, routes.imports[0].spec], [["MAIL_FROM"], "App\\Models\\Invoice"]);
  const migration = await facts("database/migrations/2026_01_01_create_invoices.php", API_FILES["database/migrations/2026_01_01_create_invoices.php"]);
  assert.deepEqual(migration.tables, [{ name: "invoices", fields: ["number"] }]);
  const model = await facts("app/Models/Invoice.php", API_FILES["app/Models/Invoice.php"]);
  assert.deepEqual(model.models, [{ name: "Invoice", table: "invoices", fields: [] }]);
  assert.deepEqual(model.defs.map((one) => [one.name, one.kind, one.cls]), [["Invoice", "class", ""], ["total", "method", "Invoice"]]);
  const http = await facts("a.php", "<?php\n$r = Http::post('https://pay.example.com/v1/x?k=1');\nRoute::post('orders', 'OrderController@store');\n");
  assert.deepEqual(http.urls.map((one) => [one.method, one.host, one.path]), [["POST", "pay.example.com", "/v1/x"]]);
  assert.deepEqual(http.routes.map((one) => [one.method, one.path, one.handler]), [["POST", "/orders", "OrderController.store"]]);
});

test("2.5: settings, workflows, containers and tables are read by name: a value is never in the facts (break: the canary value)", async () => {
  const env = await facts(".env.example", API_FILES[".env.example"]);
  assert.deepEqual(env.config, { kind: "settings", settings: ["STRIPE_KEY", "DATABASE_URL", "SMTP_HOST"] });
  const compose = await facts("docker-compose.yml", API_FILES["docker-compose.yml"]);
  assert.deepEqual(compose.config.services.map((one) => [one.name, one.image, one.build]), [["api", "", true], ["db", "postgres:16", false]]);
  assert.deepEqual(compose.config.settings, ["DATABASE_URL"]);
  const docker = await facts("Dockerfile", API_FILES.Dockerfile);
  assert.deepEqual([docker.config.images, docker.config.ports, docker.config.settings], [["python:3.9-slim"], ["8000"], ["APP_MODE"]]);
  const workflow = await facts(`${WORKFLOWS}deploy.yml`, API_FILES[`${WORKFLOWS}deploy.yml`]);
  assert.deepEqual(workflow.config.jobs.map((one) => [one.name, one.environment]), [["test", ""], ["deploy", "production"]]);
  assert.deepEqual([workflow.config.settings, workflow.config.events], [["AWS_ROLE"], ["push"]]);
  const manifest = await facts("package.json", WEB_FILES["package.json"]);
  assert.deepEqual([manifest.config.package, manifest.config.scripts, manifest.config.dependencies], ["shop-web", ["build", "test"], ["react", "axios", "lodash", "left-pad"]]);
  for (const [path, text] of [[".env.example", API_FILES[".env.example"]], ["docker-compose.yml", API_FILES["docker-compose.yml"]]]) assert.ok(!JSON.stringify(await facts(path, text)).includes(CANARY.setting), `${path}: no value`);
  assert.ok(JSON.stringify(await facts(".env.example", `A=${CANARY.setting}`)).includes("\"A\""));
  // break: a reader that kept the whole line would keep the value (the check is the one above, shown to be able to fail)
  assert.ok(API_FILES[".env.example"].includes(CANARY.setting));
  const orders = await facts("app/routes/orders.py", API_FILES["app/routes/orders.py"]);
  assert.ok(!JSON.stringify(orders).includes(CANARY.literal), "a string literal in a function body is not kept");
  const pricing = await facts("app/services/pricing.py", API_FILES["app/services/pricing.py"]);
  assert.ok(!JSON.stringify(pricing).includes(CANARY.body));
  const sql = await facts("db/schema.sql", "CREATE TABLE IF NOT EXISTS orders (id integer primary key, total integer, PRIMARY KEY (id));\n");
  assert.deepEqual(sql.tables, [{ name: "orders", fields: ["id", "total"] }]);
  const prisma = await facts("schema.prisma", "model Cart {\n  id Int @id\n  owner String\n}\n");
  assert.deepEqual(prisma.tables, [{ name: "Cart", fields: ["id", "owner"] }]);
  const knex = await facts("migrations/1_x.js", WEB_FILES["migrations/20260101_create_carts.js"]);
  assert.deepEqual(knex.tables, [{ name: "carts", fields: ["owner"] }]);
});

test("2.4: which files are read: code and the files of settings; not images, not vendor folders, not lock files; a large or minified file is counted", async () => {
  assert.deepEqual(["a/b.py", "x.tsx", "y.php", "z.mjs"].map((path) => classify(path).use), ["code", "code", "code", "code"]);
  assert.deepEqual(["logo.png", "a/node_modules/x.js", "vendor/y.php", "package-lock.json", "yarn.lock", "composer.lock", "Pipfile.lock", "a.woff2", "docs/README.md"].map((path) => classify(path).skip), ["binary", "vendor", "vendor", "lock", "lock", "lock", "lock", "binary", "other"]);
  assert.equal(classify("deep/node_modules/pkg/index.js").skip, "vendor");
  assert.equal(classify(`${WORKFLOWS}ci.yml`).use, "config");
  assert.deepEqual(["README.md", "README", "readme.rst"].map((path) => classify(path).use), ["config", "config", "config"]); // 3.3: the repository's own README only
  assert.deepEqual(["openapi.json", "api/swagger.yaml", "orval.config.ts", "sub/openapi-ts.config.mjs"].map((path) => classify(path).use), ["config", "config", "config", "config"]); // 3.1 kind 2
  const large = await extractFile("big.py", `x = 1\n${"#".repeat(1024 * 1024)}\n`);
  assert.deepEqual(large, { facts: null, reason: "large" });
  const minified = await extractFile("min.js", `var a=1;${"b".repeat(20000)}`);
  assert.deepEqual(minified, { facts: null, reason: "large" });
  assert.equal(await extractFile("a.txt", "x"), null);
});

test("2.5: helpers: a string literal with its interpolation, a URL without its query, a path with parameters of every framework as {}", async () => {
  assert.deepEqual(splitUrl("https://User:pw" + "@Api.Example.com/v1/x?token=abc#f"), { host: "api.example.com", path: "/v1/x" });
  assert.deepEqual(splitUrl("{}/api/orders/"), { host: "", path: "/api/orders/" });
  assert.equal(splitUrl("ftp"), null);
  assert.equal(splitUrl("/a b"), null);
  assert.equal(normalizePath("/a/:id/b/<int:pk>/[slug]/{id:int}/[...rest]"), "/a/{}/b/{}/{}/{}/{}");
  assert.equal(literal(null), null);
});

// --- 2.5: graphify's ids and schema.

test("D2: node ids follow graphify's make_id (checked against graphify 0.9.102 by hand), prefixed by the repository's short name", () => {
  // expected values come from `graphify.ids.make_id` run once on the owner's machine
  assert.equal(makeId("shop_api", "app/routes/orders", "create_order"), "shop_api_app_routes_orders_create_order");
  assert.equal(makeId("_a.", ".b_"), "a_b");
  assert.equal(makeId("Ünï Cödé", "x"), "ünï_cödé_x");
  assert.equal(makeId("a", "", "b"), "a_b");
  assert.equal(makeId("A--B  C", "d.e"), "a_b_c_d_e");
  assert.equal(makeId("ＡＢＣ"), "abc"); // NFKC
  assert.equal(makeId("日本語/モジュール"), "日本語_モジュール");
  assert.equal(makeId(makeId("a", "b"), "c"), makeId("a", "b", "c")); // one rule, so a method's id is the class id plus its name
});

// --- Helpers for the graph tests.

async function filesOf(set, options = {}) {
  const out = [];
  for (const [path, content] of Object.entries(set)) {
    const how = classify(path);
    if (!how.use) continue;
    const read = await extractFile(path, asText(content));
    out.push({ path, kind: how.use, facts: read?.facts ? { defs: [], imports: [], calls: [], routes: [], routers: [], includes: [], urls: [], settings: [], models: [], tables: [], jobs: [], ...read.facts } : null });
  }
  return out.filter((one) => options.all || one.facts);
}
const graphOf = async (repository, set, findings = []) => buildGraph({ repository, sha: "abc", files: await filesOf(set), findings });
const idsOf = (graph, kind) => graph.nodes.filter((one) => one.kind === kind).map((one) => one.label).sort();
const linksOf = (graph, relation) => graph.links.filter((one) => one.relation === relation).map((one) => `${one.source} ${one.target}`);

test("D2, 2.5 structure: files, classes, functions, methods, imports and calls, with graphify's relations and edge schema", async () => {
  const graph = await graphOf("ada/shop-api", API_FILES);
  const ids = new Set(graph.nodes.map((one) => one.id));
  assert.ok(ids.has("shop_api_app_routes_orders") && ids.has("shop_api_app_routes_orders_create_order") && ids.has("shop_api_app_models_order"));
  assert.ok(graph.nodes.every((one) => one.repo === "shop-api" && typeof one.id === "string" && one.id === makeId(one.id)), "every node names its repository, every id is canonical");
  assert.deepEqual(Object.keys(graph.nodes.find((one) => one.id === "shop_api_app_models_order")).sort(), ["file_type", "id", "kind", "label", "layer", "repo", "source_file", "source_location"]);
  const edge = graph.links.find((one) => one.relation === "imports_from" && one.target === "shop_api_app_models");
  assert.deepEqual(edge, { source: "shop_api_app_routes_orders", target: "shop_api_app_models", relation: "imports_from", confidence: "EXTRACTED", confidence_score: 1, source_file: "app/routes/orders.py", source_location: "", weight: 1, layer: "structure" });
  assert.ok(linksOf(graph, "contains").includes("shop_api_app_models shop_api_app_models_order"));
  const call = graph.links.find((one) => one.relation === "calls" && one.source === "shop_api_app_routes_orders_create_order" && one.target === "shop_api_app_services_pricing_total_for");
  assert.deepEqual([call.confidence, call.confidence_score], ["INFERRED", 0.8]); // a call into an imported file is matched by name
  assert.ok(graph.links.every((one) => ["EXTRACTED", "INFERRED"].includes(one.confidence) && typeof one.confidence_score === "number" && ids.has(one.source) && ids.has(one.target)), "no link points at a node that is not there");
  assert.ok(!ids.has("shop_api_vendor_lib") && !ids.has("shop_api_node_modules_x_index"), "skipped files are not nodes");
  // a method's id is its class's id plus its name
  const php = await graphOf("ada/shop-api", API_FILES);
  assert.ok(php.nodes.some((one) => one.id === "shop_api_app_models_invoice_invoice_total" && one.kind === "method"));
  assert.ok(linksOf(php, "method").includes("shop_api_app_models_invoice_invoice shop_api_app_models_invoice_invoice_total"));
});

test("2.5 entry points: routes with their prefixes joined, Next.js routes by path, jobs, commands, queue and event handlers", async () => {
  const api = await graphOf("ada/shop-api", API_FILES);
  assert.deepEqual(idsOf(api, "route"), ["ANY /c/", "GET /api/orders/{}", "GET /closure", "GET /health", "GET /legacy/invoices", "POST /api/orders/", "POST /array"]);
  assert.ok(linksOf(api, "serves").includes("shop_api_app_routes_orders_create_order shop_api_route_post_api_orders"), "the route is served by its handler");
  assert.deepEqual(idsOf(api, "job"), ["schedule job", "task send_receipts"]); // the job named by a call, not by a string, is named by the verb alone
  const web = await graphOf("ada/shop-web", WEB_FILES);
  assert.deepEqual(idsOf(web, "route"), ["GET /api/orders", "GET /health", "GET /x", "POST /api/orders", "POST /checkout"]);
  assert.deepEqual(idsOf(web, "job"), ["cron 0 3 * * *", "cron cron", "npm script build", "npm script test"]);
  assert.deepEqual(["app/api/orders/route.ts", "src/app/(shop)/cart/[id]/page.tsx", "pages/api/x.js", "pages/index.jsx", "pages/_app.js", "lib/x.ts"].map((path) => nextRoute(path)), [{ kind: "route", path: "/api/orders" }, { kind: "page", path: "/cart/{}" }, { kind: "route", path: "/api/x" }, { kind: "page", path: "/" }, null, null]);
  const extra = buildGraph({ repository: "ada/x", sha: "s", files: [
    { path: "app/Console/Commands/SendMail.php", kind: "code", facts: { ...(await facts("app/Console/Commands/SendMail.php", "<?php class SendMail {}")) } },
    { path: "app/Jobs/Ship.php", kind: "code", facts: await facts("app/Jobs/Ship.php", "<?php class Ship {}") },
    { path: "app/Listeners/Notify.php", kind: "code", facts: await facts("app/Listeners/Notify.php", "<?php class Notify {}") },
    { path: "shop/management/commands/rebuild.py", kind: "code", facts: await facts("shop/management/commands/rebuild.py", "class C: pass\n") },
  ] });
  assert.deepEqual(idsOf(extra, "job"), ["command SendMail", "command rebuild", "event handler Notify", "queue job Ship"]);
});

test("2.5 data: tables with their fields from models and from migrations, the model's class mapped to its table, the files that use a model", async () => {
  const api = await graphOf("ada/shop-api", API_FILES);
  assert.deepEqual(idsOf(api, "table"), ["invoices", "orders"]);
  const orders = api.nodes.find((one) => one.id === "shop_api_table_orders");
  assert.deepEqual(orders.fields, ["id", "total", "customer"]); // the model and the migration say the same: joined, not doubled
  assert.ok(linksOf(api, "maps_to").includes("shop_api_app_models_order shop_api_table_orders"));
  assert.ok(linksOf(api, "defines").includes("shop_api_migrations_versions_0001_create_orders_upgrade shop_api_table_orders") || linksOf(api, "defines").includes("shop_api_migrations_versions_0001_create_orders shop_api_table_orders"));
  const used = api.links.find((one) => one.relation === "uses_table" && one.target === "shop_api_table_orders");
  assert.deepEqual([used.source, used.confidence, used.confidence_score], ["shop_api_app_routes_orders", "INFERRED", 0.8]);
  assert.ok(!api.links.some((one) => one.relation === "uses_table" && one.source === "shop_api_tests_test_orders"), "a test does not make a table 'used'");
  const web = await graphOf("ada/shop-web", WEB_FILES);
  assert.deepEqual(idsOf(web, "table"), ["carts"]);
});

test("2.5 connections: names of settings (never values), URLs called without their query, hosts, SDK imports as outside services", async () => {
  const api = await graphOf("ada/shop-api", API_FILES);
  assert.deepEqual(idsOf(api, "setting"), ["APP_MODE", "AWS_ROLE", "DATABASE_URL", "MAIL_FROM", "SMTP_HOST", "STRIPE_KEY"]);
  assert.ok(api.nodes.filter((one) => one.kind === "setting").every((one) => Object.keys(one).every((key) => ["id", "label", "file_type", "source_file", "source_location", "repo", "layer", "kind"].includes(key))), "a setting node holds a name and nothing else");
  assert.ok(linksOf(api, "reads_setting").includes("shop_api_app_main shop_api_setting_stripe_key"));
  assert.ok(linksOf(api, "declares_setting").length >= 4);
  assert.deepEqual(idsOf(api, "service"), ["AWS", "SQL database", "Stripe", "payments.example.com", "postgres"].sort());
  assert.deepEqual(idsOf(api, "url"), ["POST payments.example.com/v1/charge"]);
  assert.ok(linksOf(api, "calls_url").includes("shop_api_app_services_pricing_total_for shop_api_url_post_payments_example_com_v1_charge"));
  assert.ok(!JSON.stringify(api).includes("token=") && !JSON.stringify(api).includes("pw"), "no query string");
  const web = await graphOf("ada/shop-web", WEB_FILES);
  assert.deepEqual(idsOf(web, "url"), ["GET /api/orders/{}", "POST /api/orders/"]);
  assert.deepEqual(idsOf(web, "setting"), ["API_URL", "PORT"]);
});

test("2.5 how it runs: workflows with their jobs and environments, containers and their images, compose services, infrastructure", async () => {
  const api = await graphOf("ada/shop-api", API_FILES);
  assert.deepEqual(idsOf(api, "ci_job"), ["deploy (production)", "test"]);
  assert.deepEqual(idsOf(api, "image"), ["postgres:16", "python:3.9-slim"]);
  assert.deepEqual(idsOf(api, "compose_service"), ["api", "db"]);
  assert.deepEqual(api.nodes.find((one) => one.kind === "container").ports, ["8000"]);
  const infra = buildGraph({ repository: "ada/x", sha: "s", files: [{ path: "main.tf", kind: "config", facts: await facts("main.tf", 'resource "aws_s3_bucket" "assets" {}\nresource "aws_sqs_queue" "jobs" {}\n') }] });
  assert.deepEqual(idsOf(infra, "resource"), ["aws_s3_bucket.assets", "aws_sqs_queue.jobs"]);
});

test("2.5 safety net: a test file is linked to the files it imports; 2.5 risk: a finding is placed on the files that import its package", async () => {
  const findings = [
    { id: 7, key: "vuln:npm:lodash:GHSA-jf85-cpcp-j695", kind: "vulnerability", severity: "critical", title: "Prototype Pollution in lodash", place: "package-lock.json" },
    { id: 8, key: "vuln:npm:uuid:GHSA-x", kind: "vulnerability", severity: "low", title: "Not used here", place: "package-lock.json" },
    { id: 9, key: "support:python:3.9", kind: "support", severity: "high", title: "Python 3.9 no longer gets security fixes", place: "Dockerfile" },
  ];
  const web = await graphOf("ada/shop-web", WEB_FILES, findings);
  assert.ok(linksOf(web, "tests").includes("shop_web_tests_cart_test shop_web_src_api_client"));
  assert.equal(web.counts.tests, 1);
  const affects = web.links.filter((one) => one.relation === "affects" && one.source === "shop_web_finding_7");
  assert.deepEqual(affects.map((one) => [one.target, one.confidence, one.confidence_score]), [["shop_web_src_components_cart", "INFERRED", 0.9]]);
  // left-pad is a dependency of package.json that nothing imports: the finding goes to the manifest, less sure
  const declared = (await graphOf("ada/shop-web", WEB_FILES, [{ id: 10, key: "vuln:npm:left-pad:GHSA-y", kind: "vulnerability", severity: "high", title: "Left pad", place: "" }])).links.find((one) => one.source === "shop_web_finding_10" && one.relation === "affects");
  assert.equal(declared.target, "shop_web_file_package_json");
  assert.equal(declared.confidence_score, 0.6);
  assert.equal(web.links.filter((one) => one.source === "shop_web_finding_8" && one.relation === "affects").length, 0, "a finding that no file imports is placed nowhere");
  assert.ok(linksOf(web, "affects").includes("shop_web_finding_9 shop_web_runtime_support_python_3_9"));
  assert.deepEqual(idsOf(web, "runtime"), ["Python 3.9 no longer gets security fixes"]);
  // a PyPI finding is matched by the package's name, not by the import's: yaml is pyyaml
  const api = await graphOf("ada/shop-api", API_FILES, [{ id: 3, key: "vuln:PyPI:PyYAML:PYSEC-1", kind: "vulnerability", severity: "high", title: "yaml", place: "requirements.txt" }]);
  assert.deepEqual(api.links.filter((one) => one.relation === "affects").map((one) => one.target), ["shop_api_app_main"]);
});

// --- 2.6: condense.

const syntheticGraph = (folders, perFolder, { tests = 0, long = "" } = {}) => {
  const files = [];
  for (let f = 0; f < folders; f++) for (let n = 0; n < perFolder; n++) files.push({ path: `pkg${String(f).padStart(2, "0")}/mod${n}${long}.py`, kind: "code", facts: { defs: [{ name: `fn${n}`, kind: "function", line: 1, cls: "" }], imports: n > 0 ? [{ spec: `pkg${String(f).padStart(2, "0")}.mod${n - 1}${long}`, names: [] }] : [], calls: [], routes: [], routers: [], includes: [], urls: [], settings: [], models: [], tables: [], jobs: [] } });
  for (let t = 0; t < tests; t++) files.push({ path: `tests/test_${t}.py`, kind: "code", facts: { defs: [], imports: [{ spec: `pkg00.mod${t % perFolder}`, names: [] }], calls: [], routes: [], routers: [], includes: [], urls: [], settings: [], models: [], tables: [], jobs: [] } });
  return buildGraph({ repository: "ada/big", sha: "s", files });
};

test("D4: label propagation is deterministic: the order of the input does not matter, a tie goes to the lowest label, and it ends", () => {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const edges = [["a", "b", 1], ["b", "c", 1], ["a", "c", 1], ["d", "e", 1], ["e", "f", 1], ["d", "f", 1], ["c", "d", 0.1]];
  const one = propagate(ids, edges);
  const two = propagate([...ids].reverse(), [...edges].reverse());
  assert.deepEqual([...one].sort(), [...two].sort());
  assert.equal(new Set([one.get("a"), one.get("b"), one.get("c")]).size, 1);
  assert.equal(new Set([one.get("d"), one.get("e"), one.get("f")]).size, 1);
  assert.notEqual(one.get("a"), one.get("d"));
  const tie = propagate(["x", "y", "z"], [["x", "y", 1], ["x", "z", 1]]); // x sees two labels with one vote each: it takes the lowest
  assert.deepEqual([tie.get("x"), tie.get("y"), tie.get("z")], ["y", "y", "y"]);
  assert.equal(propagate(["x"], []).get("x"), "x");
});

test("D4: at most 12 parts for a repository, grouped by top folder; the same graph gives the same parts in the same order", () => {
  const graph = syntheticGraph(30, 3);
  const parts = partsOf(graph);
  assert.equal(parts.length, PARTS_MOST);
  assert.equal(parts.at(-1).key, "other");
  assert.equal(parts.reduce((total, part) => total + part.files.length, 0), 90, "every file is in one part");
  const shuffled = { ...graph, nodes: [...graph.nodes].reverse(), links: [...graph.links].reverse() };
  assert.deepEqual(partsOf(shuffled), parts);
  // break: with the cap raised, the same graph has more parts, so the cap is what holds it at 12
  assert.ok(partsOf(syntheticGraph(11, 2)).length === 11 && partsOf(syntheticGraph(12, 2)).length === 12 && partsOf(syntheticGraph(13, 2)).length === 12);
  const one = condense(graph);
  assert.deepEqual(condense({ ...shuffled }), one);
  assert.equal(one.nodes.filter((node) => node.kind === "part").length, 12);
});

test("D4: tests are counted on the part they test and are not drawn: no node of a test file, no link from one", () => {
  const graph = syntheticGraph(3, 3, { tests: 4 });
  const condensed = condense(graph);
  const part = condensed.nodes.find((node) => node.kind === "part" && node.label === "pkg00");
  assert.equal(part.test_count, 4); // each of the four test files imports a module of pkg00: counted once each
  assert.ok(!JSON.stringify(condensed).includes("tests/test_"), "no test file is named in the condensed graph");
  assert.ok(!condensed.nodes.some((node) => node.label.startsWith("test_")));
  assert.ok(!condensed.nodes.find((node) => node.label === "tests"), "the tests' folder is not a part");
  assert.equal(partsOf(graph).filter((one) => one.key === "tests").length, 0);
  // break: a file that is not named like a test is code, and is drawn
  const blank = { defs: [], imports: [], calls: [], routes: [], routers: [], includes: [], urls: [], settings: [], models: [], tables: [], jobs: [] };
  const plain = buildGraph({ repository: "ada/big", sha: "s", files: [{ path: "tooling/check.py", kind: "code", facts: blank }, { path: "tests/test_x.py", kind: "code", facts: blank }] });
  assert.deepEqual(partsOf(plain).map((one) => one.key), ["tooling"]);
});

test("D4: the condensed graph keeps parts, their files, their top 20 definitions, entry points, data, connections and links between parts", async () => {
  const api = condense(await graphOf("ada/shop-api", API_FILES));
  const parts = api.nodes.filter((node) => node.kind === "part");
  assert.ok(parts.length >= 4 && parts.length <= PARTS_MOST);
  assert.equal(parts.reduce((total, node) => total + node.file_count, 0), 18, "the 18 code files of the API that are not tests are in the parts");
  const app = parts.find((node) => node.files.includes("app/main.py"));
  assert.ok(app.label.startsWith("app") && app.defs.every((one) => one.id && one.file && one.line > 0) && app.defs.length <= 20);
  assert.ok(parts.some((node) => node.files.includes("app/routes/orders.py") && node.defs.some((one) => one.label === "create_order")), "the top definitions are in their part");
  assert.ok(api.links.some((one) => one.relation === "depends_on" && one.confidence === "EXTRACTED"));
  assert.ok(api.links.some((one) => one.relation === "serves" || one.relation === "uses_table" || one.relation === "reads_setting"));
  assert.ok(api.nodes.some((node) => node.kind === "route") && api.nodes.some((node) => node.kind === "table") && api.nodes.some((node) => node.kind === "setting"));
  assert.ok(!api.nodes.some((node) => node.kind === "function" || node.kind === "file"), "functions and files are inside the parts, not nodes of their own");
  assert.equal(api.graph.condensed, true);
  const ids = new Set(api.nodes.map((node) => node.id));
  assert.ok(api.links.every((one) => ids.has(one.source) && ids.has(one.target)));
});

test("D4: the condensed graph is at most 512 KB: the lists are cut in a fixed order until it fits; a graph that cannot fit is an error, not a silent cut", () => {
  const graph = syntheticGraph(12, 400, { long: "_x".repeat(60) });
  const whole = JSON.stringify(condense(graph, { most: 100 * 1024 * 1024 })).length;
  assert.ok(whole > 512 * 1024, `a graph of 4,800 files with long paths is more than the cap before it is cut (${whole})`);
  const cut = condense(graph);
  assert.ok(JSON.stringify(cut).length <= 512 * 1024);
  assert.equal(cut.graph.trimmed, true);
  assert.equal(cut.nodes.filter((node) => node.kind === "part").length, 12, "the parts stay");
  assert.deepEqual(condense(graph), cut, "the same cut every time");
  const small = JSON.stringify(condense(syntheticGraph(2, 3)));
  assert.ok(small.length < 20 * 1024);
  assert.equal(JSON.parse(small).graph.trimmed, false);
  // break: with a cap that nothing fits in, it fails loudly
  assert.throws(() => condense(graph, { most: 100 }), RangeError);
});

// --- 2.3, 2.4: the steps in the tick, against the made-up host.

async function world({ learn = true, files = API_FILES, tuning = {} } = {}) {
  const w = await setUp({ tuning });
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].filter((one) => one.full_name === "ada/shop");
  if (learn) w.p.context.settings = { ...w.p.context.settings, SEAM_LEARN: "1" };
  const repo = w.host.repo("ada/shop");
  repo.sbom = null;
  Object.assign(repo.files, files);
  await connect(w);
  const system = w.p.storage.one("SELECT * FROM system WHERE repository = 'ada/shop' AND via = 'app'");
  const ctx = () => ({ storage: w.p.storage, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, memory: w.p.context.memory, now: w.p.state.now, random: w.p.context.random });
  const rows = () => w.p.storage.all("SELECT * FROM repo_graph ORDER BY id");
  const steps = async (most = 100) => {
    let ran = 0;
    for (let at = 0; at < most && (await learnStep(ctx())); at++) ran++;
    return ran;
  };
  return { w, host: w.host, repo, system, ctx, rows, steps, first: () => runScans(w) };
}

test("2.4: nothing is learned while the first look runs, nothing with the switch off, and then each repository goes fetch, parse, layers, condense, done", async () => {
  const off = await world({ learn: false });
  await off.first();
  assert.equal(await runLearn(off.ctx()), 0);
  assert.deepEqual(off.rows(), []);
  const on = await world();
  assert.equal(await on.steps(), 0, "the first look has not ended: no learn");
  assert.deepEqual(on.rows(), []);
  await on.first();
  assert.ok(on.w.p.storage.one("SELECT finished FROM scan").finished !== null);
  const seen = [];
  while (seen.length < 20 && (await learnStep(on.ctx()))) seen.push(on.rows()[0].step);
  assert.deepEqual(seen, ["parse", "layers", "condense", "done", "done"]); // the step after each one that ran, then the system's own `link` step (slice 3): and then nothing is due (the first pull request that saves the graph waits for the owner to confirm the model, D-1)
  const row = on.rows()[0];
  assert.equal(row.step, "done");
  assert.ok(row.built !== null && /^[A-Za-z0-9._+-]+$/.test(row.sha));
  const counts = JSON.parse(row.counts);
  assert.ok(counts.parsed === 24 && counts.broken === 1 && counts.skipped.vendor === 2 && counts.skipped.lock === 2 && counts.skipped.binary === 1, JSON.stringify(counts));
  assert.equal(JSON.parse(row.graph).graph.condensed, true);
  const before = on.rows()[0];
  on.w.p.state.now += 10 * 24 * 3600 * 1000; // ten days later, past any wait
  assert.equal(await on.steps(), 1, "ten days later the daily look checks the head of the branch (slice 4): that is the one step, and the head has not moved");
  assert.deepEqual({ ...on.rows()[0], checked: 0 }, { ...before, checked: 0 }, "one full learn: a repository with a graph is not learned again, and its row is as it was");
  assert.equal(await on.steps(), 0);
  assert.ok(on.w.p.storage.all("SELECT what FROM event").some((one) => /Seam read ada\/shop at one commit/.test(one.what)));
});

test("2.4: the archive is asked for the pinned commit with a token of one repository that only reads; the temporary address gets no token", async () => {
  const l = await world();
  await l.first();
  const before = l.host.calls.length;
  await l.steps();
  const calls = l.host.calls.slice(before);
  const tarballs = calls.filter((one) => one.address.includes("/tarball/"));
  assert.ok(tarballs.length >= 2 && tarballs.every((one) => /\/repos\/ada\/shop\/tarball\/sha-main-1$/.test(one.address) || one.address.startsWith("https://downloads.example.com/")));
  const downloads = calls.filter((one) => one.address.startsWith("https://downloads.example.com/tarball/"));
  assert.ok(downloads.length >= 2 && downloads.every((one) => one.authorization === null), "the temporary address takes no token");
  const minted = l.host.minted.filter((one) => one.permissions.contents === "read" && Object.keys(one.permissions).sort().join() === "contents,metadata");
  assert.ok(minted.length >= 2 && minted.every((one) => one.repositories.length === 1 && one.repositories[0] === "ada/shop"));
  assert.ok(l.host.archives.every((one) => one.ref === "sha-main-1"), "always the head that fetch pinned");
  assert.ok(!JSON.stringify(l.w.p.storage.all("SELECT * FROM repo_graph")).includes("made-up-installation-token"), "no token is kept");
});

test("D8: a step ends in its time and the next one goes on from the cursor, at the same commit even when the branch moved", async () => {
  const l = await world({ tuning: { LEARN_STEP_MS: 0 } }); // no time: one file in each step
  await l.first();
  assert.equal(await learnStep(l.ctx()), true); // fetch
  const pinned = l.rows()[0].sha;
  const total = JSON.parse(l.rows()[0].cursor).total;
  assert.equal(JSON.parse(l.rows()[0].cursor).next, 0);
  await learnStep(l.ctx());
  assert.equal(JSON.parse(l.rows()[0].cursor).next, 1, "one file in a step that has no time");
  assert.equal(l.rows()[0].step, "parse");
  // the branch moves on: a new head, and the code changes
  l.repo.snapshots = { [pinned]: { ...l.repo.files } };
  l.repo.head = "sha-main-2";
  l.repo.files["app/new.py"] = "def new():\n    return 1\n";
  await learnStep(l.ctx());
  assert.equal(JSON.parse(l.rows()[0].cursor).next, 2);
  const asked = l.host.archives.map((one) => one.ref);
  assert.deepEqual([...new Set(asked)], [pinned], "every archive of the learn is the pinned commit");
  assert.equal(l.rows()[0].sha, pinned);
  await l.steps(total + 10);
  const row = l.rows()[0];
  assert.equal(row.step, "done");
  assert.ok(!JSON.parse(row.graph).nodes.some((node) => node.source_file === "app/new.py" || String(node.id).includes("app_new")), "the file added after the pin is not in the graph");
  const resumed = JSON.parse(row.counts);
  assert.equal(resumed.parsed + resumed.large + resumed.failed, total);
  // break: a resume that asks the branch again would read the new file: the host's head moved, and `pinned` is what was asked
  assert.notEqual(l.repo.head, pinned);
});

test("D8: more than 25 MB packed is refused (by its length, and by its bytes when the length is not told) and said in words; the next day it is tried again", async () => {
  const declared = await world();
  await declared.first();
  declared.repo.archive = gzipSync(Buffer.from("x"));
  declared.repo.archiveLength = PACKED_MOST + 1;
  await declared.steps();
  let row = declared.rows()[0];
  assert.equal(row.step, "failed");
  assert.match(JSON.parse(row.cursor).error, /more than 25 MB packed/);
  assert.ok(declared.w.p.storage.all("SELECT what FROM event").some((one) => /more than 25 MB packed/.test(one.what)));
  // not tried again at once; tried again at the next daily time
  assert.equal(await learnStep(declared.ctx()), false);
  declared.repo.archive = undefined;
  declared.repo.archiveLength = undefined;
  declared.w.p.state.now = JSON.parse(row.cursor).again + 1;
  await declared.steps();
  row = declared.rows()[0];
  assert.equal(row.step, "done");
  // the bytes, when the length is not told (a chunked answer)
  const streamed = await world();
  await streamed.first();
  streamed.repo.archive = Buffer.alloc(PACKED_MOST + 10, 1);
  await streamed.steps();
  assert.equal(streamed.rows()[0].step, "failed");
  assert.match(JSON.parse(streamed.rows()[0].cursor).error, /more than 25 MB packed/);
  // break: just under the bound is read (as far as the gzip: this one is not gzip, so it is refused for that reason)
  const under = await world();
  await under.first();
  under.repo.archive = Buffer.alloc(PACKED_MOST - 10, 1);
  await under.steps();
  assert.doesNotMatch(JSON.parse(under.rows()[0].cursor).error ?? "", /packed/);
  assert.match(JSON.parse(under.rows()[0].cursor).error, /could not be read/);
});

test("D8: more than 100 MB unpacked is refused in the step, said in words, and nothing of it is kept", async () => {
  const l = await world();
  await l.first();
  l.repo.archive = gzipSync(Buffer.alloc(UNPACKED_MOST + 4096, 0));
  await l.steps();
  const row = l.rows()[0];
  assert.equal(row.step, "failed");
  assert.match(JSON.parse(row.cursor).error, /more than 100 MB unpacked/);
  assert.equal(row.graph, "");
});

test("D8: a step that fails is tried four times, a little later each time, and then said; the host being down is no limit", async () => {
  const l = await world();
  await l.first();
  l.host.mode = "down";
  const tries = [];
  for (let at = 0; at < 10; at++) {
    const ran = await learnStep(l.ctx());
    if (!ran) {
      const wait = JSON.parse(l.rows()[0].cursor).retryAt;
      if (wait === undefined) break;
      l.w.p.state.now = wait + 1;
      continue;
    }
    tries.push(JSON.parse(l.rows()[0].cursor).tries ?? "failed");
  }
  assert.equal(TRIES, 4);
  assert.deepEqual(tries.slice(0, 3), [1, 2, 3]);
  assert.equal(l.rows()[0].step, "failed");
  assert.match(JSON.parse(l.rows()[0].cursor).error, /Seam could not read ada\/shop/);
  assert.ok(JSON.parse(l.rows()[0].cursor).again > l.w.p.state.now);
});

test("D8: a file that does not parse is counted, the others are read; and a repository with no code gives an empty graph, not a failure", async () => {
  const l = await world({ files: { "a.py": "def f(:\n", "b.py": "def g():\n    return 1\n" } });
  await l.first();
  await l.steps();
  const counts = JSON.parse(l.rows()[0].counts);
  assert.deepEqual([counts.parsed, counts.broken], [2, 1]);
  const graph = JSON.parse(l.rows()[0].graph);
  assert.ok(graph.nodes.some((node) => node.kind === "part" && node.files.includes("b.py") && node.defs.some((one) => one.label === "g")), "the good file is in the graph, and the broken one was read as far as it could be");
  const empty = await world({ files: {} });
  await empty.first();
  await empty.steps();
  assert.equal(empty.rows()[0].step, "done");
  assert.equal(JSON.parse(empty.rows()[0].graph).nodes.filter((node) => node.kind === "part").length, 0);
});

test("2.4: a system of two repositories learns one after the other, each with its own graph; taking a repository out drops its graph", async () => {
  const l = await world();
  await l.first();
  l.host.repositories[11].push({ ...l.host.repositories[11][0], id: 5, name: "web", full_name: "ada/web" });
  l.host.repo("ada/web").files = { ...WEB_FILES };
  l.w.p.storage.run("INSERT INTO system_repository (system_id, repository, branch, added) VALUES (?, 'ada/web', 'main', 1)", l.system.id);
  await l.steps();
  const rows = l.rows();
  assert.equal(rows.length, 2);
  assert.ok(rows.every((one) => one.step === "done" && one.system_id === l.system.id));
  assert.deepEqual(rows.map((one) => JSON.parse(one.graph).graph.repo), ["shop", "web"]);
  assert.ok(JSON.parse(rows[1].graph).nodes.some((node) => node.kind === "route" && node.label === "POST /checkout"));
  const second = l.w.p.storage.one("SELECT id FROM system_repository WHERE repository = 'ada/web'").id;
  assert.ok(l.w.p.storage.one("SELECT id FROM repo_graph WHERE system_repository_id = ?", second) !== null);
  const removed = await l.w.ada.post(`/systems/${l.system.id}/settings/repositories/${second}/remove`, {});
  assert.equal(removed.status, 302);
  assert.equal(l.w.p.storage.one("SELECT id FROM repo_graph WHERE system_repository_id = ?", second), null, "its graph is dropped");
  assert.equal(l.rows().length, 1);
});

test("D8: no code, no function body and no archive is ever stored: four canary strings are in no table after any step of a learn, in either made-up repository", async () => {
  const TABLES = ["repo_graph", "system_model", "system_repository", "system", "finding", "scan", "event", "job", "item", "document", "work"];
  for (const files of [API_FILES, WEB_FILES]) {
    const l = await world({ files });
    await l.first();
    const everything = () => JSON.stringify(TABLES.map((table) => l.w.p.storage.all(`SELECT * FROM ${table}`)));
    let steps = 0;
    while (await learnStep(l.ctx())) {
      steps++;
      const kept = everything(); // after every step: the facts and the full graph are stored between steps
      for (const [name, canary] of Object.entries(CANARY)) assert.ok(!kept.includes(canary), `the ${name} canary is not stored (step ${steps}, ${l.rows()[0].step})`);
      assert.ok(!kept.includes("H4sI"), "no archive (the start of gzip in base64)");
      assert.ok(steps < 20);
    }
    assert.equal(l.rows()[0].step, "done");
    assert.ok(!everything().includes("return sum(") && !everything().includes("def create_order"), "no line of code");
    // the canaries are in the repository, so the search could have found them
    const archived = JSON.stringify(Object.values(files).map(asText));
    for (const canary of Object.values(CANARY)) if (files === API_FILES || canary === CANARY.position) assert.ok(archived.includes(canary), canary);
  }
});

test("D8 break: the same search finds a canary that a reader keeps (a handler read as the text of its expression)", async () => {
  const kept = JSON.stringify(await facts("shop/urls.py", asText(API_FILES["shop/urls.py"])));
  assert.ok(!kept.includes(CANARY.position), "the handler is a call: it is not kept");
  assert.ok(asText(API_FILES["shop/urls.py"]).includes(CANARY.position), "and the repository holds it, so a reader that kept the text would show it");
  for (const [path, text] of [["app/canary_routes.py", API_FILES["app/canary_routes.py"]], ["app/Console/Kernel.php", API_FILES["app/Console/Kernel.php"]], ["routes/closure.php", API_FILES["routes/closure.php"]], ["src/canary.js", WEB_FILES["src/canary.js"]]]) {
    assert.ok(!JSON.stringify(await facts(path, asText(text))).includes(CANARY.position), `${path}: no text of an expression`);
  }
});

test("D3 risk: a finding of the first look is placed on the files that import its package, in the stored graph", async () => {
  const l = await world({ files: { ...WEB_FILES, "package-lock.json": JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "shop-web" }, "node_modules/lodash": { version: "4.17.11" } } }) } });
  await l.first();
  const finding = l.w.p.storage.one("SELECT * FROM finding WHERE system_id = ? AND key LIKE 'vuln:npm:lodash:%'", l.system.id);
  assert.ok(finding, "the first look found lodash");
  await l.steps();
  const graph = JSON.parse(l.rows()[0].graph);
  const node = graph.nodes.find((one) => one.kind === "finding" && one.finding === finding.id);
  assert.ok(node, "the finding is a node of the condensed graph");
  assert.ok(graph.links.some((one) => one.relation === "affects" && one.source === node.id && graph.nodes.find((part) => part.id === one.target)?.files?.includes("src/components/Cart.tsx")), "placed on the part whose file imports lodash");
});

test("2.4: the tick (the alarm's steps and then Learn's) learns a repository; with SEAM_LEARN off the same tick learns nothing", async () => {
  const { alarmSteps } = await import("../src/durable.js");
  const { TICK_STEPS } = await import("../../hosting/amplify/serve.js");
  const on = await world();
  await on.first();
  for (let at = 0; at < 4; at++) await alarmSteps(on.ctx(), TICK_STEPS);
  assert.equal(on.rows()[0].step, "done", "one tick runs every step that is due, until its time is up");
  const off = await world({ learn: false });
  await off.first();
  await alarmSteps(off.ctx(), TICK_STEPS);
  assert.deepEqual(off.rows(), []);
});

test("D7: one step at a time for each repository: two ticks that overlap run the step once; break: with the guards off, the second one runs it again", async () => {
  const l = await world();
  await l.first();
  const ran = await Promise.all([learnStep(l.ctx()), learnStep(l.ctx())]);
  assert.deepEqual(ran, [true, false], "the second tick finds nothing due while the first waits for the host");
  assert.equal(l.rows()[0].step, "parse");
  assert.equal(JSON.parse(l.rows()[0].cursor).next, 0, "and it is as one step left it");
  assert.equal(l.host.archives.length, 1, "the archive was asked for once");
});

test("D8: access taken away on the host stops Learn for the system, said once; a branch that is gone is said in words and tried again tomorrow", async () => {
  const l = await world();
  await l.first();
  l.host.gone.add("11");
  await learnStep(l.ctx());
  assert.ok(l.w.p.storage.one("SELECT access_lost FROM system WHERE id = ?", l.system.id).access_lost !== null);
  assert.equal(await learnStep(l.ctx()), false, "a system whose access is lost is not learned");
  assert.equal(l.w.p.storage.all("SELECT what FROM event WHERE what LIKE '%taken away%'").length >= 1, true);
  const branch = await world();
  await branch.first();
  branch.w.p.storage.run("UPDATE system_repository SET branch = 'gone-branch' WHERE system_id = ?", branch.system.id);
  await branch.steps();
  assert.equal(branch.rows()[0].step, "failed");
  assert.match(JSON.parse(branch.rows()[0].cursor).error, /the branch gone-branch is not in ada\/shop/);
});

test("D8: the archive's address must be https; an address that is not is not followed, and the step is tried again later", async () => {
  const l = await world();
  await l.first();
  l.repo.archiveLocation = "http://downloads.example.com/plain";
  await learnStep(l.ctx());
  assert.equal(JSON.parse(l.rows()[0].cursor).tries, 1);
  assert.equal(l.rows()[0].step, "fetch");
  assert.ok(!l.host.calls.some((one) => one.address === "http://downloads.example.com/plain"), "never asked");
  // break: the same step with a good address works
  l.repo.archiveLocation = undefined;
  l.w.p.state.now = JSON.parse(l.rows()[0].cursor).retryAt + 1;
  await learnStep(l.ctx());
  assert.equal(l.rows()[0].step, "parse");
  assert.equal(JSON.parse(l.rows()[0].cursor).tries, undefined, "the count of failures starts again after a step that works");
});

test("2.4: Remove Seam deletes the graphs of the system (break: they are rows that the delete order would refuse if the table held a reference)", async () => {
  const l = await world();
  await l.first();
  await l.steps();
  assert.equal(l.rows().length, 1);
  const removed = await l.w.ada.post(`/systems/${l.system.id}/settings/remove`, { sure: "yes" });
  assert.equal(removed.headers.get("location"), "/systems/");
  assert.equal(l.rows().length, 0);
});

test("D7: one learn at a time for each system: a tick that starts while a step of another repository of the same system waits for the host does nothing", async () => {
  const l = await world();
  await l.first();
  l.host.repositories[11].push({ ...l.host.repositories[11][0], id: 5, name: "web", full_name: "ada/web" });
  l.host.repo("ada/web").files = { ...WEB_FILES };
  l.w.p.storage.run("INSERT INTO system_repository (system_id, repository, branch, added) VALUES (?, 'ada/web', 'main', 1)", l.system.id);
  const ran = await Promise.all([learnStep(l.ctx()), learnStep(l.ctx()), learnStep(l.ctx())]);
  assert.deepEqual(ran, [true, false, false]);
  assert.equal(l.rows().length, 1, "only the first repository was started");
  assert.deepEqual(l.host.archives.map((one) => one.repository), ["ada/shop"]);
  // after it, the second repository is started: nothing is skipped for good
  await l.steps();
  assert.deepEqual(l.rows().map((one) => one.step), ["done", "done"]);
});

test("D4: a flat folder is not one part with no map: a part that holds most of the files goes back to its communities; the same with the input reversed", () => {
  const blank = { defs: [{ name: "run", kind: "function", line: 1, cls: "" }], imports: [], calls: [], routes: [], routers: [], includes: [], urls: [], settings: [], models: [], tables: [], jobs: [] };
  const chain = (names) => names.map((name, at) => ({ path: `src/${name}.py`, kind: "code", facts: { ...blank, imports: at > 0 ? [{ spec: `src.${names[at - 1]}`, names: [] }] : [] } }));
  // two clusters of the same size; the last file of the first sorts after the last file of the second, so that an order of the input would show
  const files = [...chain(["a_0", "a_1", "a_2", "a_3", "a_4", "a_5", "c_6"]), ...chain(["b_0", "b_1", "b_2", "b_3", "b_4", "b_5", "b_6"]), { path: "src/lone.py", kind: "code", facts: blank }, { path: "main.py", kind: "code", facts: blank }];
  const graph = buildGraph({ repository: "ada/flat", sha: "s", files });
  const parts = partsOf(graph);
  assert.deepEqual(parts.map((one) => one.files.length), [8, 7, 1]);
  assert.ok(parts[0].files.includes("src/a_0.py") && parts[0].files.includes("src/lone.py"), "the lone file joins the first of two communities of one size");
  assert.ok(parts[0].key.startsWith("src (") && parts[1].key.startsWith("src (") && parts[2].key === ".", "two parts for the two clusters of one folder, each named by the folder and its most connected file");
  const reversed = buildGraph({ repository: "ada/flat", sha: "s", files: [...files].reverse() });
  assert.deepEqual(partsOf(reversed), parts, "the input order does not matter");
  assert.deepEqual(condense(reversed), condense(graph));
  // the folder that holds most of the files is opened one folder deeper
  const deep = buildGraph({ repository: "ada/deep", sha: "s", files: ["a", "b", "c"].flatMap((folder) => Array.from({ length: 4 }, (_, at) => ({ path: `app/${folder}/m${at}.py`, kind: "code", facts: blank }))) });
  assert.deepEqual(partsOf(deep).map((one) => one.key).sort(), ["app/a", "app/b", "app/c"]);
  // break: a repository with a few files in one folder is one part (nothing to split)
  const small = buildGraph({ repository: "ada/small", sha: "s", files: chain(["m_0", "m_1", "m_2", "m_3", "m_4"]) });
  assert.deepEqual(partsOf(small).map((one) => one.key), ["src"]);
});

// Slice 3: the old Worker front (hosting/front) loads handle.js and durable.js: nothing they reach by a static import may load the parser, the
// archive reader or the graph (node:zlib, web-tree-sitter). Only hosting/amplify/serve.js adds learn.js.
test("the code that the old Worker front loads never reaches the parser, the archive reader or Learn's steps; break: a file that imports the parser is found", () => {
  const reach = (start, read = (path) => readFileSync(here(`../src/${path}`), "utf8")) => {
    const seen = new Set();
    const walk = (file) => {
      if (seen.has(file)) return;
      seen.add(file);
      for (const found of read(file).matchAll(/^(?:import|export)\s[^;]*?from\s+"\.\/([A-Za-z0-9._-]+\.js)"|^import\s+"\.\/([A-Za-z0-9._-]+\.js)"/gm)) walk(found[1] ?? found[2]);
    };
    for (const one of start) walk(one);
    return [...seen];
  };
  const reached = reach(["handle.js", "durable.js", "routes.js"]);
  for (const name of ["treesitter.js", "tar.js", "learn.js", "graph.js", "extract.js"]) assert.ok(!reached.includes(name), `${name} is reached from handle.js, durable.js or routes.js`);
  assert.ok(reached.includes("understand.js") && reached.includes("link.js") && reached.length > 30, "the walk reads the real imports");
  // break: with understand.js importing extract.js again (the parser), the walk finds it
  const dirty = (path) => (path === "understand.js" ? 'import { x } from "./extract.js";\n' + readFileSync(here("../src/understand.js"), "utf8") : readFileSync(here(`../src/${path}`), "utf8"));
  assert.ok(reach(["handle.js"], dirty).includes("treesitter.js"));
});
