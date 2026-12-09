// Learn the application, slice 3, 3.1 (SEAM-LEARN-1, design D5): the links between the repositories of a system, the four kinds of
// contract, the outside services, the questions. Pure functions over condensed graphs of made-up repositories. Each guard has its
// break test, written as "break:".
//
//     node --test edge/tests/link.test.js

import assert from "node:assert/strict";
import { test } from "node:test";
import { linkGraphs, sameRoute } from "../src/link.js";
import { graphOf } from "./graphs.mjs";
import { API_FILES, CANARY, WEB_FILES } from "./madeuprepo.mjs";

const api = (extra = {}) => graphOf("ada/shop-api", { ...API_FILES, ...extra });
const web = (extra = {}) => graphOf("ada/shop-web", { ...WEB_FILES, ...extra });
const kinds = (found) => found.links.map((one) => `${one.kind}: ${one.from.repo} -> ${one.to.repo} (${one.via})`);

test("3.1 route: a URL called and a route served agree on the method and the path, segment by segment; the link is inferred at 0.85", async () => {
  const found = linkGraphs([await web(), await api()]);
  assert.deepEqual(kinds(found), ["route: shop-web -> shop-api (POST /api/orders/)", "route: shop-web -> shop-api (GET /api/orders/{})"]);
  for (const one of found.links) assert.deepEqual([one.confidence, one.confidence_score], ["INFERRED", 0.85]);
  assert.deepEqual(found.questions, []);
  assert.deepEqual(found.links[0].from.label, "POST /api/orders/");
  // exact matches only
  const route = { method: "POST", path: "/api/orders/" };
  assert.equal(sameRoute(route, { method: "POST", path: "/api/orders/" }), true);
  assert.equal(sameRoute(route, { method: "GET", path: "/api/orders/" }), false, "another method");
  assert.equal(sameRoute(route, { method: "POST", path: "/api/orders" }), false, "the slash at the end is part of the path");
  assert.equal(sameRoute(route, { method: "POST", path: "/api/orders/{}" }), false, "one more segment");
  assert.equal(sameRoute({ method: "GET", path: "/api/orders/{}" }, { method: "GET", path: "/api/orders/42" }), true, "a parameter takes any one segment");
  assert.equal(sameRoute({ method: "GET", path: "/api/orders/me" }, { method: "GET", path: "/api/orders/{}" }), false, "a parameter of the call takes only a parameter");
  assert.equal(sameRoute({ method: "ANY", path: "/c/" }, { method: "DELETE", path: "/c/" }), true, "a route for every method");
  // the order of the graphs does not change the answer
  assert.deepEqual(linkGraphs([await api(), await web()]), found);
});

test("3.1 route: a call to the repository's own route, to another host or with a base URL read from a setting links nothing across", async () => {
  const own = linkGraphs([await web({ "src/self.js": "export const x = () => fetch('/health');\n" }), await api()]);
  assert.ok(!kinds(own).some((one) => one.includes("/health")), "the web's own route /health is the web's: no link to the API's");
  const elsewhere = linkGraphs([await web({ "src/pay.js": "export const pay = () => fetch('https://api.example.com/api/orders/', { method: 'POST' });\n" }), await api()]);
  assert.ok(elsewhere.services.some((one) => one.name === "api.example.com"), "a call to a host is an outside service");
  assert.equal(kinds(elsewhere).filter((one) => one.includes("(POST /api/orders/)")).length, 1, "the URL with a host adds no link of its own"); // only the call without a host
  assert.deepEqual(linkGraphs([await web()]).links, []); // one repository has no contract with itself
});

test("3.1 route: a client calling a route that the other repository no longer serves becomes a question, and no graph changes", async () => {
  const [one, two] = [await web(), await api()];
  const before = JSON.stringify([one, two]);
  const orders = API_FILES["app/routes/orders.py"].split("@router.get").at(0); // one route is gone (the last one of the file), the others stay
  assert.notEqual(orders, API_FILES["app/routes/orders.py"]);
  const gone = await api({ "app/routes/orders.py": orders });
  const answer = linkGraphs([one, gone]);
  assert.deepEqual(kinds(answer), ["route: shop-web -> shop-api (POST /api/orders/)"]);
  assert.deepEqual(answer.questions.map((q) => q.text), ["shop-web calls GET /api/orders/{}, but shop-api does not serve that route. Which of the two is right?"]);
  assert.ok(answer.questions.every((q) => q.sources.length === 1 && one.nodes.some((node) => node.id === q.sources[0])));
  assert.equal(JSON.stringify([one, two]), before, "linking changes no graph");
  // a call that no repository could mean (its first segment is nobody's) is no question
  const stranger = linkGraphs([await web({ "src/x.js": "export const z = () => fetch('/elsewhere/thing');\n" }), await api()]);
  assert.ok(!stranger.questions.some((q) => q.text.includes("/elsewhere/thing")));
});

test("3.1 api_description: a generated client points at the description that another repository keeps, or that its framework makes, with no URL in its code", async () => {
  const client = (script) => graphOf("ada/shop-web", { "package.json": JSON.stringify({ name: "shop-web", scripts: { gen: script }, dependencies: { axios: "1" } }), "src/api.ts": "export const x = 1;\n" });
  const keeps = await graphOf("ada/shop-api", { "openapi.json": "{\"openapi\": \"3.1.0\"}", "app/main.py": "x = 1\n" });
  const one = linkGraphs([await client("openapi-typescript ../shop-api/openapi.json -o src/schema.d.ts"), keeps]);
  assert.deepEqual(kinds(one), ["api_description: shop-web -> shop-api (../shop-api/openapi.json)"]);
  assert.equal(one.links[0].to.label, "openapi.json");
  // the framework makes it: a URL input and the framework's own path
  const framework = await graphOf("ada/shop-api", API_FILES); // requirements.txt names fastapi
  const two = linkGraphs([await graphOf("ada/shop-web", { "orval.config.ts": "export default { api: { input: 'http://localhost:8000/openapi.json', output: './src/api.ts' } };\n" }), framework]);
  assert.deepEqual(kinds(two), ["api_description: shop-web -> shop-api (/openapi.json)"]);
  assert.match(two.links[0].to.label, /openapi\.json \(made by the framework\)/);
  // break: another file, another repository's name, or another path is no match
  assert.deepEqual(linkGraphs([await client("openapi-typescript ../other/openapi.json"), keeps]).links, []);
  assert.deepEqual(linkGraphs([await client("openapi-typescript ../shop-api/other.json"), keeps]).links, []);
  assert.deepEqual(linkGraphs([await graphOf("ada/shop-web", { "orval.config.ts": "export default { input: 'http://localhost:8000/docs.json' };\n" }), framework]).links, []);
  assert.deepEqual(linkGraphs([await client("vite build"), keeps]).links, [], "no generator, no link");
});

test("3.1 database: the same table in two repositories, or the repository that holds the migrations and a repository that only reads its setting", async () => {
  const owner = await graphOf("ada/shop-api", { "migrations/001_orders.sql": "CREATE TABLE orders (id int, total int);\n", ".env.example": "DATABASE_URL=\n" });
  const reader = await graphOf("ada/shop-reports", { "app/models.py": "class Order(Base):\n    __tablename__ = 'orders'\n    id = Column(Integer)\n" });
  const one = linkGraphs([reader, owner]);
  assert.deepEqual(kinds(one), ["database: shop-reports -> shop-api (the table orders)"]);
  // no table of its own, and the same database setting
  const only = await graphOf("ada/shop-jobs", { "app/job.py": "import os\nURL = os.environ['DATABASE_URL']\n" });
  const two = linkGraphs([owner, only]);
  assert.deepEqual(kinds(two), ["database: shop-jobs -> shop-api (the setting DATABASE_URL (the migrations are in shop-api))"]);
  // break: a repository with a table of its own has a database of its own; another setting name is no match; a table with another name is none
  const own = await graphOf("ada/shop-jobs", { "app/job.py": "import os\nURL = os.environ['DATABASE_URL']\n", "app/models.py": "class Job(Base):\n    __tablename__ = 'jobs'\n" });
  assert.deepEqual(linkGraphs([owner, own]).links, []);
  assert.deepEqual(linkGraphs([owner, await graphOf("ada/shop-jobs", { "app/job.py": "import os\nURL = os.environ['CACHE_URL']\n" })]).links, []);
  assert.deepEqual(linkGraphs([owner, await graphOf("ada/shop-reports", { "app/models.py": "class Order(Base):\n    __tablename__ = 'order_lines'\n" })]).links, []);
});

test("3.1 package: a repository that depends on the name that another publishes", async () => {
  const lib = await graphOf("ada/shop-ui", { "package.json": JSON.stringify({ name: "@shop/ui", dependencies: { react: "18" } }) });
  const app = await graphOf("ada/shop-web", { "package.json": JSON.stringify({ name: "shop-web", dependencies: { "@shop/ui": "1.0.0", react: "18" } }) });
  const found = linkGraphs([app, lib]);
  assert.deepEqual(kinds(found), ["package: shop-web -> shop-ui (@shop/ui)"]);
  const py = linkGraphs([await graphOf("ada/shop-core", { "pyproject.toml": "[project]\nname = \"Shop_Core\"\n" }), await graphOf("ada/shop-api", { "requirements.txt": "shop-core==1.0\nflask\n" })]);
  assert.deepEqual(kinds(py), ["package: shop-api -> shop-core (Shop_Core)"], "a Python name is compared the way the package index compares it");
  // break: react is published by nobody here, a near name is not the name
  assert.deepEqual(linkGraphs([await graphOf("ada/shop-web", { "package.json": JSON.stringify({ name: "w", dependencies: { "@shop/ui-kit": "1" } }) }), lib]).links, []);
});

test("3.1 services and settings: outside services by name, the setting names that more than one repository reads; break: a value of a setting is never kept", async () => {
  const one = await api();
  const two = await web({ "src/more.js": "export const m = process.env.STRIPE_KEY;\n" });
  const found = linkGraphs([one, two]);
  assert.ok(found.services.some((entry) => entry.name === "Stripe" && entry.repos.join() === "shop-api"));
  assert.deepEqual(found.settings.find((entry) => entry.name === "STRIPE_KEY"), { name: "STRIPE_KEY", repos: ["shop-api", "shop-web"] });
  assert.ok(found.settings.every((entry) => entry.repos.length > 1));
  // the made-up repositories hold a canary as the value of a setting, in a .env.example, a compose file and a default in code
  const all = JSON.stringify([one, two, found]);
  for (const value of Object.values(CANARY)) assert.ok(!all.includes(value), `${value} is in a graph or a link`);
  // break: put a value in the graph on purpose, and the same check finds it
  const dirty = JSON.stringify([{ ...one, nodes: [...one.nodes, { id: "x", kind: "setting", label: `STRIPE_KEY=${CANARY.setting}` }] }]);
  assert.ok(dirty.includes(CANARY.setting));
});
