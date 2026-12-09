// The heaviest requests, measured under Node: how long `handle` works on each, as a stand-in for
// the CPU time that the provider counts (on Node's SQLite in memory, with no network, a request's
// time is all CPU). Each is sent many times after a warm-up, and the median and the worst are said.
//
//     node edge/tests/measure.mjs [--json]
//     SEAM_MEASURE_FINDINGS=1200 node edge/tests/measure.mjs   # the "largest" document of that many findings
//     SEAM_MEASURE_BYTES=98304 SEAM_MEASURE_SMALL=1 node edge/tests/measure.mjs   # as many of the smallest findings as fit in that many bytes

import { performance } from "node:perf_hooks";
import { browser, call, claims, ORIGIN, plane, sign, withSystem } from "./plane.mjs";

const RUNS = 15;
const LARGE_RUNS = process.env.SEAM_MEASURE_BYTES ? RUNS : 5;

const SMALL = process.env.SEAM_MEASURE_SMALL === "1"; // the smallest finding the record takes: the most findings for a body's bytes

function finding(n) {
  if (SMALL) return { evidence: { advisories: [], date: null, file: null, fingerprint: null, line: null, name: null, repo: "r", severity: null, tool: "t", version: null }, harm: n % 4, id: n.toString(16).padStart(16, "0"), kind: "part", mark: "Read", part: "p", text: "t" };
  const evidence = { advisories: ["GHSA-jf85-cpcp-j695", "GHSA-4xc9-xhrj-v574"], date: null, file: `web/vendor/some/longer/path/to/a/file-${n}.json`, fingerprint: null, line: 4 + n, name: "lodash", repo: "shop", severity: "moderate", tool: "osv-scanner 2.7.1", version: "4.17.4" };
  return { evidence, harm: n % 4, id: n.toString(16).padStart(16, "0"), kind: n % 4 === 0 ? "part" : "vulnerability", mark: "Checked", part: `shop/web/part-${n % 7}`, text: `lodash 4.17.4 has 3 known flaws; one of them lets someone run code on the server (number ${n}).` };
}

function document(count, head) {
  const counts = { files: 14, left_out: 0, packages: 3, packages_not_looked_up: 0, parts: 3, repositories: 1, secrets: 1, vulnerabilities: count };
  return { counts, findings: Array.from({ length: count }, (_, n) => finding(n)), kind: "checkup.quick", ledger: head, made: "2026-11-15T13:04:55Z", tools: ["endoflife.date 2026-11-14", "gitleaks 8.30.1", "osv-scanner 2.7.1", "syft 1.57.1"], version: 1 };
}

// The record's canonical form, as the runner writes a body: sorted keys, no spaces.
function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  return JSON.stringify(value);
}

async function timed(label, make, runs = RUNS) {
  const times = [];
  for (let at = 0; at < runs + 3; at++) {
    const request = await make(at);
    const started = performance.now();
    const response = await request.send();
    await response.arrayBuffer();
    const spent = performance.now() - started;
    if (at >= 3) times.push(spent);
    if (response.status >= 400 && !request.refusal) throw new Error(`${label}: status ${response.status}`);
  }
  times.sort((a, b) => a - b);
  return { label, median: times[Math.floor(times.length / 2)], worst: times[times.length - 1], bytes: (await make(0)).bytes ?? 0 };
}

const p = await plane({ tuning: { SEAM_RATE_CALLS: 10 ** 9, SEAM_MAX_OPEN_ITEMS: 10 ** 9, SEAM_MAX_DOCUMENT_BYTES: null } });
const { owner, id, pairing } = await withSystem(p);
await call(p, "pair", {}, { pairing });
const token = async () => sign(p.issuer, claims(Math.floor(p.state.now / 1000) + 1));
const runner = (name, body) => async () => {
  const bearer = await token();
  return { bytes: body.length, send: () => p.send(new Request(`${ORIGIN}/runner/v1/${name}`, { method: "POST", headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" }, body })) };
};
const page = (path) => async () => ({ send: () => p.send(new Request(ORIGIN + path, { headers: { cookie: [...owner.jar].map(([name, value]) => `${name}=${value}`).join("; ") } })) });

// The largest document that fits in one call (2 MiB): as many findings as fit, in canonical form.
let count = 4000;
const head = "a".repeat(64);
const bodyOf = (n, kept = "run") => canonical({ document: document(n, head), ledger: { head, held: null, kept, lines: 1 }, pairing, wire: 2 });
while (new TextEncoder().encode(bodyOf(count + 50)).length < 2 * 1024 * 1024) count += 50;
if (process.env.SEAM_MEASURE_FINDINGS) count = Number(process.env.SEAM_MEASURE_FINDINGS); // a smaller "largest", to find the line
if (process.env.SEAM_MEASURE_BYTES) {
  const most = Number(process.env.SEAM_MEASURE_BYTES);
  count = 1;
  while (new TextEncoder().encode(bodyOf(count + 1)).length <= most) count += 1;
}
const largest = bodyOf(count);
const typical = bodyOf(11);

const results = [];
results.push(await timed("an identity token's check and pull (warm keys)", runner("pull", canonical({ done: [], pairing, wire: 2 }))));
p.context.memory = {};
results.push(await timed("an identity token's check with the issuer's keys read and imported (once an hour)", async () => {
  p.context.memory = {};
  return runner("pull", canonical({ done: [], pairing, wire: 2 }))();
}));
results.push(await timed(`publish of a typical quick check (11 findings, ${typical.length} bytes)`, runner("publish", typical)));
results.push(await timed(`publish of the largest quick check (${count} findings, ${largest.length} bytes)`, runner("publish", largest), LARGE_RUNS));
results.push(await timed(`the Check-up page with the largest document (${count} findings)`, page(`/systems/${id}/stage/check-up`), LARGE_RUNS));
results.push(await timed(`the system's home with the largest document`, page(`/systems/${id}/`), LARGE_RUNS));
await (await runner("publish", typical)()).send();
results.push(await timed("the Check-up page with a typical document", page(`/systems/${id}/stage/check-up`)));
for (let n = 0; n < 520; n++) p.storage.run("INSERT INTO event (system_id, at, who, what, cost) VALUES (?, ?, ?, ?, ?)", id, p.state.now + n, "ada", `One line of History, number ${n}, with a few words in it.`, n);
results.push(await timed("History with its most rows (500)", page(`/systems/${id}/history`)));
for (let n = 0; n < 49; n++) await owner.post("/systems/add", { name: `System ${n}`, repository: `acme/s${n}`, branch: "main" });
results.push(await timed("the Systems list with its most rows (50 systems)", page("/systems/")));
results.push(await timed("the landing page", async () => ({ send: () => p.send(new Request(ORIGIN + "/")) })));

if (process.argv.includes("--json")) console.log(JSON.stringify(results));
else for (const one of results) console.log(`${one.median.toFixed(2).padStart(8)} ms median, ${one.worst.toFixed(2).padStart(8)} ms worst  ${one.label}`);
