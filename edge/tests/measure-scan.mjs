// Seam's own scan, measured under Node (SEAM-APP (3)): the CPU of each step of one alarm, for the
// largest inputs Seam reads: a package-lock.json just under the bound of a lock file, and an SBOM of
// as many packages as one scan checks. The made-up host's and the advisory service's answers are
// made once beforehand, so that only Seam's own work is counted. The free plan gives a Worker's
// invocation a small CPU: STATUS.md states these numbers against it.
//
//     node edge/tests/measure-scan.mjs

import { LOCK_MOST, PACKAGES_MOST, runDue } from "../src/scan.js";
import { readSettings } from "../src/settings.js";
import { connect, makeApp, sbom, setUp } from "./madeuphost.mjs";

const cpu = () => {
  const used = process.cpuUsage();
  return (used.user + used.system) / 1000;
};

// A package-lock.json of version 3, as large as the bound allows, of plain packages.
function bigLock() {
  const packages = { "": { name: "shop" }, "node_modules/lodash": { version: "4.17.11" } }; // first, so that an advisory is read
  let at = 0;
  let size = 100;
  while (size < LOCK_MOST - 400) {
    const entry = { version: `1.${at % 50}.${at % 7}`, resolved: `https://registry.example.com/package-${at}/-/package-${at}-1.0.0.tgz`, integrity: `sha512-${"A".repeat(86)}==`, dev: at % 3 === 0 };
    const key = `node_modules/package-${at}`;
    size += key.length + JSON.stringify(entry).length + 8;
    packages[key] = entry;
    at++;
  }
  return { text: JSON.stringify({ name: "shop", lockfileVersion: 3, requires: true, packages }), count: at + 1 };
}

async function measure(label, setUpRepository) {
  const w = await setUp({ tuning: { SEAM_HOST_TIMEOUT_MS: 10000 } });
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  setUpRepository(w.host.repo("ada/shop"));
  await connect(w);
  const system = w.p.storage.one("SELECT id FROM system WHERE via = 'app'");
  const answers = new Map();
  const real = w.p.context.fetch;
  const fetcher = async (address, init) => {
    const key = `${init.method ?? "GET"} ${address} ${init.body ?? ""}`.slice(0, 2000);
    // Every answer is made once and kept (a token too: the made-up host knows it); the SBOM's next answer goes to the made-up host each time.
    if (address.includes("/fetch-report/")) return real(address, init);
    if (!answers.has(key)) {
      const reply = await real(address, init);
      answers.set(key, { status: reply.status, headers: [...reply.headers], text: await reply.text() });
    }
    const kept = answers.get(key);
    return new Response(kept.status === 202 || kept.status === 302 ? null : kept.text, { status: kept.status, headers: kept.headers });
  };
  const rows = [];
  for (let round = 0; round < 60; round++) {
    const scan = w.p.storage.one("SELECT * FROM scan WHERE system_id = ?", system.id);
    if (scan.state === "done" && round > 0) break;
    const ctx = { storage: w.p.storage, settings: readSettings(w.p.context.settings, w.p.context.tuning), fetch: fetcher, memory: w.p.context.memory, now: w.p.state.now, random: w.p.context.random };
    const before = cpu();
    const done = await runDue(ctx, { steps: 1 });
    const used = cpu() - before;
    if (done.steps) rows.push([scan.state === "done" ? "start" : scan.step, used]);
    w.p.state.now += 30 * 1000;
  }
  return rows;
}

const RUNS = 7;
async function report(label, setUpRepository) {
  const each = new Map();
  for (let run = 0; run < RUNS; run++) {
    const worst = new Map();
    for (const [name, used] of await measure(label, setUpRepository)) worst.set(name, Math.max(worst.get(name) ?? 0, used));
    for (const [name, used] of worst) each.set(name, [...(each.get(name) ?? []), used]);
  }
  const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  console.log(`${label}: ${[...each].map(([name, list]) => `${name} ${median(list).toFixed(1)} ms (worst ${Math.max(...list).toFixed(1)})`).join(", ")}; CPU of one alarm under Node, the median of ${RUNS} runs`);
}

const lock = bigLock();
await report(`a package-lock.json of ${Math.round(lock.text.length / 1024)} KiB, ${lock.count} packages`, (repo) => {
  repo.sbom = null;
  repo.files["package-lock.json"] = lock.text;
});
for (const count of [1000, PACKAGES_MOST]) {
  const many = [["npm", "lodash", "4.17.11"], ...Array.from({ length: count - 1 }, (_, at) => ["npm", `package-${at}`, `1.${at % 50}.0`])];
  await report(`an SBOM of ${count} packages, ${Math.round(JSON.stringify(sbom(many)).length / 1024)} KiB`, (repo) => {
    repo.sbom = [sbom(many)];
  });
}
