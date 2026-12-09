// Which branch of a repository is live in production (SEAM-LEARN-1, design D2b). When a repository joins
// a system, Seam reads three kinds of signal, strongest first, and suggests one branch with its reason:
//
//   1. a deploy workflow that names the branch (on.push.branches of a workflow whose environment, or
//      whose name, says production);
//   2. where the merged pull requests go (the base branch of most of the last 50);
//   3. the branch names: main, else the default branch.
//
// A hosting file (netlify.toml, vercel.json) is no signal: both hosts set the production branch in their
// own dashboards, so no key in those files can name it (the owner dropped it on 2026-12-09).
//
// If the deploy files disagree, or nothing names the branch, Seam takes main (the default branch when
// there is no main). "Not sure" means the same, except that a deploy file that names the branch is
// believed. Reading costs at most CALLS_MOST calls: the repository, its branches, the folder of its
// workflows and at most WORKFLOWS_MOST files in it, and the pull requests.
//
// The host's pages: D11 (a folder and a file), D16 (the repository), D25 (the branches), D26 (the pull
// requests). The reading of the workflow files is a line scan, not a YAML parser: it knows the usual
// shapes (a list in brackets, a list with dashes) and treats anything else as no signal.
// ponytail: a push filter with a pattern (`release/*`) names no branch and is skipped. Upgrade: a parser.

import { jobToken } from "./appauth.js";
import { parseBranch, REPOSITORY_APP, SETUP_PATH } from "./facts.js";
import { HostError } from "./hostapp.js";
import { reach, safeList, textOf } from "./scan.js";

export const WORKFLOWS_MOST = 5;
export const PULLS_MOST = 50;
export const CALLS_MOST = 4 + WORKFLOWS_MOST; // the repository, its branches, the folder, its files, the pull requests
const FILE_MOST = 64 * 1024;
const PRODUCTION = /\b(production|prod|live)\b/i;
const STAGING = /\b(staging|stage|preview|dev)\b/i;
const AGENT = "seam-control-plane";

// --- Reading the files (pure).

const indentOf = (line) => line.length - line.trimStart().length;
const bare = (text) => text.trim().replace(/^["']|["']$/g, "");

// The lines under lines[at] that are deeper than it.
function under(lines, at) {
  const base = indentOf(lines[at]);
  const out = [];
  for (let next = at + 1; next < lines.length; next++) {
    const line = lines[next];
    if (line.trim() !== "" && indentOf(line) <= base) break;
    out.push(line);
  }
  return out;
}

const branchList = (text) => text.split(",").map(bare).filter((name) => name && !/[*!${}?[\]]/.test(name) && parseBranch(name) === name);

// The branches that `branches:` names under `push:` under `on:`, as a list in brackets or with dashes.
export function pushBranches(text) {
  const lines = String(text).split(/\r?\n/).map((line) => line.replace(/\s+#.*$/, ""));
  const on = lines.findIndex((line) => /^["']?on["']?\s*:/.test(line));
  if (on < 0) return [];
  const head = lines[on].replace(/^["']?on["']?\s*:\s*/, "");
  const flow = (inner) => /push\s*:\s*\{[^}]*?branches\s*:\s*\[([^\]]*)\]/.exec(inner)?.[1];
  if (head.startsWith("{")) return branchList(flow(head) ?? "");
  const block = under(lines, on);
  const push = block.findIndex((line) => /^\s*push\s*:/.test(line));
  if (push < 0) return [];
  const rest = block[push].replace(/^\s*push\s*:\s*/, "");
  if (rest.startsWith("{")) return branchList(flow(`push: ${rest}`) ?? "");
  const inside = under(block, push);
  const at = inside.findIndex((line) => /^\s*branches\s*:/.test(line));
  if (at < 0) return [];
  const value = inside[at].replace(/^\s*branches\s*:\s*/, "");
  if (value.startsWith("[")) return branchList(value.replace(/^\[|\]\s*$/g, ""));
  const names = [];
  for (const line of inside.slice(at + 1)) {
    const item = /^\s*-\s*(.+)$/.exec(line);
    if (item) names.push(item[1]);
    else if (line.trim() !== "") break;
  }
  return branchList(names.join(","));
}

const classify = (words) => {
  const production = words.some((one) => PRODUCTION.test(one));
  const staging = words.some((one) => STAGING.test(one));
  return production && !staging ? "production" : staging && !production ? "staging" : "";
};

// What a workflow is for: "production", "staging" or "" (not said, or both). Its environments decide
// when it has any; else its name and its jobs' names.
export function workflowKind(text) {
  const lines = String(text).split(/\r?\n/);
  const environments = [];
  const names = [];
  lines.forEach((line, at) => {
    const environment = /^\s*environment\s*:\s*(.*)$/.exec(line);
    if (environment) {
      if (environment[1].trim() !== "" && !environment[1].trim().startsWith("#")) environments.push(bare(environment[1].replace(/\s+#.*$/, "")));
      else for (const inner of under(lines, at)) environments.push(...[/^\s*name\s*:\s*(.+)$/.exec(inner)?.[1]].filter(Boolean).map(bare));
    }
    const name = /^\s*(?:-\s*)?name\s*:\s*(.+)$/.exec(line);
    if (name) names.push(bare(name[1].replace(/\s+#.*$/, "")));
    const job = /^ {2,4}([A-Za-z0-9_-]+)\s*:\s*$/.exec(line);
    if (job) names.push(job[1].replace(/[-_]/g, " "));
  });
  return classify(environments.length ? environments : names);
}

// --- The suggestion (pure).
// signals: { defaultBranch, branches, workflows: [{ file, text }], merged: [base branch of each merged pull request] }

// main, or the default branch when there is no main.
const fallbackOf = ({ defaultBranch = "", branches = [] }) => ((branches.length ? branches.includes("main") : defaultBranch === "main") ? "main" : defaultBranch);

export function suggest(signals) {
  const { branches = [], workflows = [], merged = [] } = signals;
  const exists = (name) => branches.length === 0 || branches.includes(name); // branches not read: nothing to check against
  const fallback = fallbackOf(signals);
  const hasMain = fallback === "main";
  const named = []; // [branch, file]
  const staged = [];
  for (const one of workflows) {
    const kind = workflowKind(one.text);
    if (kind === "") continue;
    for (const name of pushBranches(one.text)) (kind === "production" ? named : staged).push([name, one.file]);
  }
  const live = named.filter(([name]) => exists(name));
  const distinct = [...new Set(live.map(([name]) => name))];
  const stagingOf = (branch) => staged.map(([name]) => name).find((name) => name !== branch && exists(name)) ?? ""; // the staging branch is another than the one Seam takes
  if (distinct.length === 1) return { branch: distinct[0], reason: `live in production, from ${live[0][1]}`, staging: stagingOf(distinct[0]), named: true };
  if (distinct.length > 1) return { branch: fallback, reason: `Seam took ${fallback}: the deploy files name more than one branch (${live.map(([name, file]) => `${name} in ${file}`).join(", ")})`, staging: stagingOf(fallback), named: false };
  const counts = new Map();
  for (const base of merged) counts.set(base, (counts.get(base) ?? 0) + 1);
  const [top, count] = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0] ?? ["", 0];
  if (top && count * 2 > merged.length && exists(top)) return { branch: top, reason: `${count} of the last ${merged.length} merged pull requests went into it`, staging: stagingOf(top), named: false };
  if (hasMain) return { branch: "main", reason: "Seam took main: nothing in the repository says which branch is live", staging: stagingOf("main"), named: false };
  return { branch: fallback, reason: `Seam took ${fallback}, the default branch: there is no main branch`, staging: stagingOf(fallback), named: false };
}

// What Seam keeps for the owner's answer: a branch the owner named, or "unsure".
export function decide(signals, choice) {
  const best = suggest(signals);
  if (choice === "unsure") {
    if (best.named) return best;
    const fallback = fallbackOf(signals);
    return { ...best, branch: fallback, reason: `you were not sure, so Seam took ${fallback}` };
  }
  return choice === best.branch ? best : { ...best, branch: choice, reason: "chosen by you", staging: best.staging === choice ? "" : best.staging };
}

// --- Reading the host.

// The signals of one repository. A signal that cannot be read is missing, never an error; only a token
// that cannot be made fails (the caller says it).
export async function readSignals(ctx, installation, repository) {
  const token = await jobToken(ctx, { installation, repository, permissions: REPOSITORY_APP.branchRead });
  const timeout = ctx.settings.SEAM_HOST_TIMEOUT_MS;
  let calls = 0;
  const get = async (address, accept = REPOSITORY_APP.accept) => {
    if (calls >= CALLS_MOST) return null;
    calls++;
    try {
      const reply = await reach(ctx.fetch, address, { method: "GET", headers: { Accept: accept, Authorization: `Bearer ${token}`, "User-Agent": AGENT, [REPOSITORY_APP.apiVersion[0]]: REPOSITORY_APP.apiVersion[1] } }, timeout, "branch-signals");
      if (reply.status !== 200) {
        await reply.body?.cancel().catch(() => {});
        return null;
      }
      return await textOf(reply, accept === REPOSITORY_APP.raw ? FILE_MOST : 1024 * 1024);
    } catch (error) {
      if (error instanceof HostError) return null;
      throw error;
    }
  };
  const json = (text) => {
    try {
      return text === null ? null : JSON.parse(text);
    } catch {
      return null;
    }
  };
  const list = (text) => safeList(text ?? "") ?? [];
  const signals = { defaultBranch: "", branches: [], workflows: [], merged: [], calls: 0 };
  const repo = json(await get(REPOSITORY_APP.repository(repository)));
  signals.defaultBranch = typeof repo?.default_branch === "string" ? (parseBranch(repo.default_branch) ?? "") : "";
  signals.branches = list(await get(`${REPOSITORY_APP.branches(repository)}?per_page=100`)).map((one) => one?.name).filter((name) => typeof name === "string" && parseBranch(name) === name);
  const folder = `${REPOSITORY_APP.fixJob.ciFolder}workflows`;
  const own = new Set([SETUP_PATH, REPOSITORY_APP.fixJob.workflow].map((path) => path.slice(path.lastIndexOf("/") + 1)));
  const files = list(await get(REPOSITORY_APP.contents(repository, folder)))
    .filter((one) => one?.type === "file" && typeof one.name === "string" && /^[A-Za-z0-9._-]+\.ya?ml$/.test(one.name) && !own.has(one.name))
    .map((one) => one.name)
    .sort()
    .slice(0, WORKFLOWS_MOST);
  for (const name of files) {
    const text = await get(REPOSITORY_APP.contents(repository, `${folder}/${name}`), REPOSITORY_APP.raw);
    if (text !== null) signals.workflows.push({ file: name, text });
  }
  const pulls = list(await get(`${REPOSITORY_APP.pulls(repository)}?state=closed&sort=updated&direction=desc&per_page=${PULLS_MOST}`));
  signals.merged = pulls.filter((one) => typeof one?.merged_at === "string" && typeof one?.base?.ref === "string").map((one) => one.base.ref).slice(0, PULLS_MOST);
  signals.calls = calls;
  return signals;
}

// Does this branch exist (D17: one ref, which also answers where the list of branches was cut at 100)?
export async function branchExists(ctx, installation, repository, branch) {
  const token = await jobToken(ctx, { installation, repository, permissions: REPOSITORY_APP.branchRead });
  const reply = await reach(ctx.fetch, REPOSITORY_APP.ref(repository, `heads/${branch}`), { method: "GET", headers: { Accept: REPOSITORY_APP.accept, Authorization: `Bearer ${token}`, "User-Agent": AGENT, [REPOSITORY_APP.apiVersion[0]]: REPOSITORY_APP.apiVersion[1] } }, ctx.settings.SEAM_HOST_TIMEOUT_MS, "branch-exists");
  await reply.body?.cancel().catch(() => {});
  return reply.status === 200;
}
