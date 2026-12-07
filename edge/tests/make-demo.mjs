// Makes edge/src/demo-data.js: the public demo's one system, as Seam's own code leaves it after a
// real connect and a real first look, against the made-up Git host and the made-up advisory service
// (whose advisories are real ones: lodash, django). So every word of the demo is Seam's own output,
// not text written for the demo. Times are kept relative to the end of the look.
//
//     node edge/tests/make-demo.mjs        (then check the diff of edge/src/demo-data.js)

import { writeFileSync } from "node:fs";
import { HOST } from "../src/facts.js";
import { MODEL } from "../src/facts.js";
import { stepChange } from "../src/jobs.js";
import { readSettings } from "../src/settings.js";
import { AI_KEY, madeUpAgents } from "./madeupagents.mjs";
import { connect, makeApp, runScans, setUp, testRepository } from "./madeuphost.mjs";

// Only runner/githost/ may name the Git host: the data says {HOST}, and demo.js puts the name in.
const unnamed = (value) => JSON.parse(JSON.stringify(value).replaceAll(HOST, "{HOST}"));

const w = await setUp();
await makeApp(w);
w.host.repositories[11] = w.host.repositories[11].filter((one) => one.full_name === "ada/shop");
const repo = testRepository(w);
// lodash 4.17.11: the real critical advisory GHSA-jf85-cpcp-j695 (CVE-2019-10744) affects it, so the
// demo shows Seam's most important case, a critical finding.
repo.files["package-lock.json"] = repo.files["package-lock.json"].replace(/"node_modules\/lodash":\{"version":"4\.17\.15"\}/, '"node_modules/lodash":{"version":"4.17.11"}');
if (!repo.files["package-lock.json"].includes('"4.17.11"')) throw new Error("the demo's lodash version was not set");
await connect(w);
const system = w.p.storage.one("SELECT * FROM system WHERE repository = 'ada/shop' AND via = 'app'");
await runScans(w);
// Seam's next stage after the look: a change asked for in plain words, made by the AI agent (the made-up
// one) and opened as a pull request, as SEAM-JOBS-1 slice 3 does it.
const agents = madeUpAgents();
w.p.context.settings = { ...w.p.context.settings, SEAM_AI_KEY: AI_KEY };
const other = w.p.context.fetch;
w.p.context.fetch = (address, init) => (address.startsWith(MODEL.agents.address) ? agents.fetch(address, init) : other(address, init));
w.p.state.now += 60 * 60 * 1000;
await w.ada.get(`/systems/${system.id}/change`);
const pressed = await w.ada.post(`/systems/${system.id}/change`, { request: "Add a SECURITY.md that says how to report a problem", consent: "yes" });
if (pressed.status !== 302) throw new Error(`the change was not asked: ${pressed.status}`);
for (let i = 0; i < 20; i++) {
  w.p.state.now += 60 * 1000;
  await stepChange({ storage: w.p.storage, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: w.p.context.fetch, memory: w.p.context.memory, now: w.p.state.now });
  if (w.p.storage.one("SELECT state FROM job WHERE kind = 'change'").state === "done") break;
}
const change = w.p.storage.one("SELECT * FROM job WHERE kind = 'change'");
if (change.state !== "done") throw new Error(`the change did not end: ${change.state}`);
const scan = w.p.storage.one("SELECT * FROM scan WHERE system_id = ?", system.id);
if (scan.state !== "done") throw new Error(`the look did not end: ${scan.state} ${scan.error}`);
const end = scan.finished;
const rel = (at) => (at === null ? null : at - end);

const findings = w.p.storage
  .all("SELECT * FROM finding WHERE system_id = ? AND gone IS NULL ORDER BY rank DESC, key", system.id)
  .map((f) => ({ key: f.key, kind: f.kind, severity: f.severity, rank: f.rank, mark: f.mark, source: f.source, title: f.title, what: f.what, why: f.why, fix: f.fix, place: f.place, first_seen: rel(f.first_seen), last_seen: rel(f.last_seen) }));
const events = w.p.storage
  .all("SELECT at, who, what, cost FROM event WHERE system_id = ? ORDER BY at, id", system.id)
  .map((e) => ({ at: rel(e.at), who: e.who === "ada" ? DEMO_LOGIN() : e.who, what: e.what, cost: e.cost }));
function DEMO_LOGIN() {
  return "demo-founder";
}

// No address of the made-up host is kept: on the real host the demo's names could one day belong to someone.
const jobs = w.p.storage
  .all("SELECT * FROM job WHERE system_id = ? ORDER BY id", system.id)
  .map((j) => ({ kind: j.kind, target: j.target, asked: rel(j.asked), state: j.state, step: j.step, detail: j.detail, said: j.said, branch: j.branch, pr_number: j.pr_number, cost: j.cost, finished: rel(j.finished) }));
const data = {
  made: "edge/tests/make-demo.mjs",
  system: { name: "Bakery orders", repository: "mila-bakes/bakery-orders", branch: system.branch },
  scan: { said: scan.said, runs: scan.runs, started: rel(scan.started) },
  findings,
  events,
  jobs,
};
const kept = unnamed(data);
const out = `// The public demo's one system (SEAM_DEMO=1, edge/src/demo.js): made by \`node edge/tests/make-demo.mjs\`
// from Seam's own connect and first look against the made-up host and advisory service. Do not edit:
// make it again. Times are milliseconds before (negative) or after the end of the look.

export const DEMO_DATA = ${JSON.stringify(kept, null, 2)};
`;
writeFileSync(new URL("../src/demo-data.js", import.meta.url), out);
console.log(`demo-data.js: ${findings.length} findings, ${events.length} events, ${jobs.length} jobs`);
process.exit(0);
