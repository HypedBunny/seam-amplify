// A scanned test repository with the three files Seam reads, on a Seam whose jobs repository is set, for the tests of
// grouped fixes and "Approve and merge" (SEAM-FIXES-2). The lock-file job is played here by its calls, as lock.test.js does;
// runner/githost/tests/test_fixjob.py tests the real script.

import { REPOSITORY_APP } from "../src/facts.js";
import { blobSha, connect, makeApp, repository, REQUIREMENTS, runScans, setUp, testRepository } from "./madeuphost.mjs";
import { claims, KEYS, ORIGIN, sign } from "./plane.mjs";

export const JOBS = "ada/seam-jobs";
export const JOBS_ID = String(1000 + "seam-jobs".length);
const FIX_JOB = REPOSITORY_APP.fixJob;
const advisory = (id, ecosystem, name, fixed, severity) => ({ id, summary: `A problem in ${name} (${id})`, aliases: [], database_specific: { severity }, affected: [{ package: { name, ecosystem }, ranges: [{ type: "ECOSYSTEM", events: [{ introduced: "0" }, { fixed }] }] }] });
// lodash 4.17.15 and minimist 1.2.0 move within their major version; express 3.0.0 moves to a new major version.
const LOCK = JSON.stringify({ lockfileVersion: 3, packages: { "": { name: "shop" }, "node_modules/lodash": { version: "4.17.15" }, "node_modules/minimist": { version: "1.2.0" }, "node_modules/express": { version: "3.0.0" } } });
const PACKAGE_JSON = '{"name":"shop","dependencies":{"lodash":"^4.17.15","minimist":"^1.2.0","express":"^3.0.0"}}\n';

export async function world({ requirements = REQUIREMENTS } = {}) {
  const w = await setUp();
  await makeApp(w);
  w.host.repositories[11] = w.host.repositories[11].slice(0, 1);
  const repo = testRepository(w, requirements);
  Object.assign(repo.files, { "package-lock.json": LOCK, "package.json": PACKAGE_JSON });
  Object.assign(w.advisories.advisories, {
    "GHSA-mm-1": advisory("GHSA-mm-1", "npm", "minimist", "1.2.6", "HIGH"),
    "GHSA-ex-1": advisory("GHSA-ex-1", "npm", "express", "4.19.2", "HIGH"),
    "GHSA-dj-1": advisory("GHSA-dj-1", "PyPI", "django", "5.2.17", "CRITICAL"),
    "GHSA-rq-1": advisory("GHSA-rq-1", "PyPI", "requests", "2.20.0", "HIGH"),
    "GHSA-py-1": advisory("GHSA-py-1", "PyPI", "pyyaml", "5.4", "CRITICAL"),
  });
  await connect(w);
  await runScans(w);
  w.host.repositories[11].push(repository(JOBS, { isPrivate: true }));
  w.p.context.settings = { ...w.p.context.settings, SEAM_JOBS_REPOSITORY: JOBS };
  const inner = w.p.context.fetch;
  w.p.context.fetch = (address, init) => (address === KEYS ? Promise.resolve(new Response(JSON.stringify(w.p.issuer.jwks))) : inner(address, init));
  const system = w.p.storage.one("SELECT * FROM system WHERE via = 'app'");
  // ben (a reviewer of the first system) and cy take a part in this one
  const person = (login) => w.p.storage.one("SELECT id FROM person WHERE login = ?", login).id;
  const member = (login, role) => w.p.storage.run("INSERT INTO membership (system_id, person_id, role, task, since) VALUES (?, ?, ?, '', 1)", system.id, person(login), role);
  member("ben", "reviewer");
  const page = async (who = w.ada) => (await who.get(`/systems/${system.id}/`)).text;
  // the id of the recommendation whose card moves `part` (a package, named in the detail of the card), read from the page as a person's browser sends it
  const idOf = (html, part) => {
    for (const card of html.split('<section class="fx-card')) if (card.includes(`<td>${part}</td>`)) return /name="fix" value="([0-9a-f]+)"/.exec(card)?.[1] ?? null;
    return null;
  };
  const approve = async (title, who = w.ada) => {
    const id = idOf(await page(), title);
    return who.post(`/systems/${system.id}/fixes`, { fix: id ?? "none" });
  };
  const lead = (name) => w.p.storage.one("SELECT id FROM finding WHERE system_id = ? AND key LIKE ? ORDER BY rank DESC, id LIMIT 1", system.id, `vuln:%:${name}:%`).id;
  return { w, system, repo, page, idOf, approve, lead, member, jobs: () => w.p.storage.all("SELECT * FROM job ORDER BY id") };
}

const jobClaims = (w, more = {}) => claims(Math.floor(w.p.state.now / 1000) + 1, { repository: JOBS, repository_id: JOBS_ID, workflow_ref: `${JOBS}/${FIX_JOB.workflow}@refs/heads/main`, event_name: FIX_JOB.event, run_id: "9001", ...more });

export async function callSeam(w, which, body, { more = {}, bearer } = {}) {
  const token = bearer ?? (await sign(w.p.issuer, jobClaims(w, more)));
  const reply = await w.p.send(new Request(`${ORIGIN}/runner/v1/fix/${which}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
  return { status: reply.status, json: await reply.json().catch(() => null), token };
}

// The job, played by its calls: begin; a branch from main's head and the files written (every package of begin's list moved by
// `moved`, a map name -> version, or all of them to their targets); end. `files` replaces what is written; `report` and `extra` ride on end.
export async function runJob(w, { moved = null, files = null, outcome = "done", report = { moved: 1, audit: [2, 0] }, extra = {} } = {}) {
  const sent = w.host.dispatches.at(-1).body.client_payload;
  const begun = await callSeam(w, "begin", { job: sent.job, code: sent.code });
  if (begun.status !== 200) return { begun };
  const { token, repository: full, branch, file, manifest, packages } = begun.json;
  const repo = w.host.repo(full);
  const headers = { Authorization: `Bearer ${token}` };
  let lock = repo.files[file];
  for (const one of packages) if (moved === null || Object.hasOwn(moved, one.name)) lock = lock.replace(`"${one.from}"`, `"${moved?.[one.name] ?? one.to}"`);
  await w.host.fetch(REPOSITORY_APP.refs(full), { method: "POST", headers, body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: repo.head }) });
  for (const [path, text] of Object.entries(files ?? { [manifest]: "changed manifest\n", [file]: lock })) {
    await w.host.fetch(REPOSITORY_APP.contents(full, path), { method: "PUT", headers, body: JSON.stringify({ message: begun.json.title, content: Buffer.from(text).toString("base64"), sha: repo.files[path] === undefined ? undefined : blobSha(repo.files[path]), branch }) });
  }
  const ended = await callSeam(w, "end", { job: sent.job, outcome, ...(outcome === "done" ? report : {}), ...extra });
  return { begun, ended, sent };
}
