// The list of repositories, measured under Node: the CPU of the request that trades the host's
// code, asks for the accounts and one page of repositories, and shows the page (/systems/add/chosen),
// with the made-up host's answers made once beforehand, so that only Seam's own work is counted.
// The host's answers are as large as it sends them: every repository with all its fields.
//
//     node edge/tests/measure-list.mjs            # 100 accounts, 300 repositories in the first; a page of 30, of 50 (Seam's) and of 100
//     node edge/tests/measure-list.mjs --json

import { performance } from "node:perf_hooks";
import { installation, MADE, makeApp, madeUpHost, repository, setUp } from "./madeuphost.mjs";

const RUNS = 25;
const cpu = () => {
  const used = process.cpuUsage();
  return (used.user + used.system) / 1000;
};

async function measure(perPage) {
  const w = await setUp({ tuning: { SEAM_REPOSITORIES_PAGE: perPage, SEAM_HOST_TIMEOUT_MS: 10000 } });
  await makeApp(w);
  const host = madeUpHost();
  host.installations = Array.from({ length: 100 }, (_, at) => installation(11 + at, `account-${at}`));
  host.reach[MADE.token] = host.installations.map((one) => one.id); // this person reaches all of them
  host.repositories[11] = Array.from({ length: 300 }, (_, at) => repository(`account-0/a-repository-with-a-long-name-${at}`, { isPrivate: at % 3 === 0 }));
  const answers = new Map(); // each answer of the host made once: its text, as it would arrive
  w.p.context.fetch = async (address, init) => {
    const key = `${init.method ?? "GET"} ${address}`;
    if (!answers.has(key)) {
      const reply = await host.fetch(address, init);
      answers.set(key, { status: reply.status, text: await reply.text() });
    }
    const made = answers.get(key);
    return new Response(made.text, { status: made.status, headers: { "content-type": "application/json" } });
  };
  const times = [];
  let bytes = 0;
  for (let at = 0; at < RUNS + 3; at++) {
    const asked = await w.ada.get("/systems/add/choose?page=2");
    const state = new URL(asked.headers.get("location")).searchParams.get("state");
    const address = `/systems/add/chosen?code=made-up-code&state=${state}`;
    const started = cpu();
    const wall = performance.now();
    const page = await w.ada.get(address);
    const spent = Math.min(cpu() - started, performance.now() - wall); // the process's CPU counts the runtime's own compiler and collector threads too: the smaller of the two is this request's
    if (page.status !== 200) throw new Error(`the list was not shown: ${page.status}`);
    if (at >= 3) times.push(spent);
    bytes = [...answers.values()].reduce((sum, one) => sum + one.text.length, 0);
  }
  times.sort((a, b) => a - b);
  return { perPage, median: times[Math.floor(times.length / 2)], worst: times[times.length - 1], hostBytes: bytes };
}

await measure(50); // a warm-up of the runtime, not counted
const results = [await measure(30), await measure(50), await measure(100)];
if (process.argv.includes("--json")) console.log(JSON.stringify(results));
else for (const one of results) console.log(`a page of ${one.perPage} (of 300), with 100 accounts: ${one.median.toFixed(2)} ms median, ${one.worst.toFixed(2)} ms worst, CPU under Node; the host's answers ${Math.round(one.hostBytes / 1024)} KiB in all`);
