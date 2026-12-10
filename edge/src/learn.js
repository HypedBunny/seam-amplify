// Learn the application, slice 2 (SEAM-LEARN-1, design D7 to D9): a graph for each repository of a system,
// built in the tick, one bounded step at a time. The steps of one repository:
//
//   fetch      the branch's head, then the archive of the code at that commit (limits of D8 checked)
//   parse      the archive fetched again for the same commit; the files read from the cursor on, until
//              the step's time is up; the facts of each file kept (extract.js), never the file
//   layers     the facts become nodes and links in graphify's schema (graph.js)
//   condense   at most 12 parts, at most 512 KB (graph.js); the full graph is dropped
//   done
//
// The state is in `repo_graph` (migration 10): `step`, `cursor` (the pinned commit, the index of the next file,
// the tries), `graph` (facts, then the full graph, then the condensed one) and `counts`. A step that fails
// is tried TRIES times, as the first look's steps; a limit that the repository passes is not retried today.
// The tick calls `runLearn` only when SEAM_LEARN is on, for a system whose first look has ended and whose
// repositories have no graph yet. This file loads node:zlib and web-tree-sitter: only hosting/amplify/serve.js
// imports it (the old Worker front must not).
//
// F6/F5: the request's turn holds the database's advisory lock (hosting/amplify/serve.js). A step holds it for its database work only:
// the read of the archive's body, the unpack and the parse run inside `away(ctx, ...)`, which lets the turn go and takes it again after
// (serve.js gives `ctx.away`; a test's ctx has none, and the work then runs under the turn as it did). The code inside `away` touches no
// storage. hosting/amplify/test/serve.test.js measures the longest hold.
// ponytail: the unpack of one archive (up to 100 MB) and the parse of one file are one block of CPU each, with no yield inside. The parse
// gives the event loop back between files (setImmediate). Ceiling: one such block. Upgrade path: a worker thread.
//
// Slice 4 (D7, D11b): the facts of each file now stay in `repo_facts` (migration 11), so that an update reads only the files that changed (update.js holds its rows).
// A repository with a graph is read again only as an update, or in full when more than half of its files changed. The tick starts with the watch (the head of each
// branch once a day, and the pull requests of Seam that are open), then the graph in each repository (a pull request), then the steps above.
//
// Stored: names, paths, line numbers, counts. Never stored: a file's contents, a function body, an
// archive, a token. The archive lives in memory for the length of one step.

import { AccessGone, jobToken, mayPush } from "./appauth.js";
import { DEMO_DIGEST } from "./demo.js";
import { HOST, MERGE_WORDS, REPOSITORY_APP } from "./facts.js";
import { askHost, HostError } from "./hostapp.js";
import { endClosed } from "./merge.js";
import { blank, classify, extractFile } from "./extract.js";
import { buildGraph, condense, GRAPH_MOST, readGraph } from "./graph.js";
import { note, systemRepositories } from "./model.js";
import { askDue, contactOf, metaOf, stepAsk, stepLink, stepRelink } from "./understand.js";
import { bytesOf, nextDaily, reach, TRIES, VIA_APP } from "./scan.js";
import { ArchiveError, gunzip, untar } from "./tar.js";
import { DAY_MS, doneOf, flagRelink, latestOf, OPEN_PULL_MS, startUpdate, updating } from "./update.js";

export const PACKED_MOST = 25 * 1024 * 1024; // the archive as sent
export const UNPACKED_MOST = 100 * 1024 * 1024; // the archive unpacked
const AGENT = "seam-control-plane";
const SHA = /^[A-Za-z0-9._+-]{1,64}$/;

// A limit of D8 that the repository passes: said in words, not tried again until the next day.
export class LearnLimit extends Error {}

// Run `work` with the request's turn let go (and so the database's lock), when the server gives a way to; else run it as it is.
const away = (ctx, work) => (typeof ctx.away === "function" ? ctx.away(work) : work());

const hostHeaders = (token) => ({ Accept: REPOSITORY_APP.accept, Authorization: `Bearer ${token}`, "User-Agent": AGENT, [REPOSITORY_APP.apiVersion[0]]: REPOSITORY_APP.apiVersion[1] });

// --- The archive: the head of the branch, then its code at that commit.

export async function headOf(ctx, token, repo) {
  const reply = await reach(ctx.fetch, REPOSITORY_APP.ref(repo.repository, `heads/${repo.branch}`), { method: "GET", headers: hostHeaders(token) }, ctx.settings.SEAM_HOST_TIMEOUT_MS, "learn-head");
  if (reply.status === 404) {
    await reply.body?.cancel().catch(() => {});
    throw new LearnLimit(`the branch ${repo.branch} is not in ${repo.repository}, so Seam could not read its code`);
  }
  const text = reply.status === 200 ? await bytesOf(reply, 64 * 1024) : (await reply.body?.cancel().catch(() => {}), null);
  let sha = null;
  try {
    sha = text === null ? null : JSON.parse(new TextDecoder().decode(text))?.object?.sha;
  } catch {
    sha = null;
  }
  if (typeof sha !== "string" || !SHA.test(sha)) throw new HostError(`${HOST} gave no commit for the branch ${repo.branch}`);
  return sha;
}

// The files of the code at one commit: [{ path, data }], or a LearnLimit.
export async function archive(ctx, token, repo, sha) { // also the hosting beta's download (hosting-run.js)
  const timeout = ctx.settings.SEAM_HOST_TIMEOUT_MS;
  let reply = await reach(ctx.fetch, REPOSITORY_APP.tarball(repo.repository, sha), { method: "GET", headers: hostHeaders(token) }, timeout, "learn-archive");
  if (reply.status === 302) {
    const location = reply.headers.get("location");
    await reply.body?.cancel().catch(() => {});
    if (typeof location !== "string" || !location.startsWith("https://") || location.length > 4096) throw new HostError(`${HOST} sent the archive to an address that Seam does not use`);
    // a temporary address: asked without Seam's token, which goes to the host's API alone
    reply = await reach(ctx.fetch, location, { method: "GET", headers: { "User-Agent": AGENT } }, timeout, "learn-download");
  }
  if (reply.status === 404) {
    await reply.body?.cancel().catch(() => {});
    throw new LearnLimit(`${HOST} has no code to give for ${repo.repository} at this commit (is it empty?)`);
  }
  if (reply.status !== 200) {
    await reply.body?.cancel().catch(() => {});
    throw new HostError(`${HOST} did not give the code (it answered ${reply.status})`);
  }
  const packed = await bytesOf(reply, PACKED_MOST);
  if (packed === null) throw new LearnLimit(`the code of ${repo.repository} is more than ${PACKED_MOST / (1024 * 1024)} MB packed, so Seam did not read it`);
  try {
    return untar(gunzip(packed, UNPACKED_MOST)).files;
  } catch (error) {
    if (error instanceof ArchiveError) throw new LearnLimit(`the code of ${repo.repository} could not be read: ${error.message}`);
    throw error;
  }
}

// The files that Seam reads, in a fixed order (by path), and what it skips and why.
function eligible(files) {
  const skipped = { vendor: 0, lock: 0, binary: 0, other: 0 };
  const list = [];
  for (const one of files) {
    const how = classify(one.path);
    if (how.use) list.push({ ...one, kind: how.use });
    else skipped[how.skip]++;
  }
  list.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { list, skipped };
}

// --- Facts kept between steps are small: a field with nothing in it is not written.

const compact = (facts) => Object.fromEntries(Object.entries(facts).filter(([, value]) => !(Array.isArray(value) && value.length === 0)));
const restore = (facts) => ({ ...blank(), ...facts });

// --- The steps.

const live = (storage, repo) => storage.one("SELECT id FROM system_repository WHERE id = ? AND removed IS NULL", repo.id) !== null;

// Written only if the row is still as this step read it (its step and its cursor): a step that was started twice, by two
// ticks that overlapped, writes once. `row.cursor` is what the row held; `row.read` is the same text before the tries were taken out.
function save(ctx, row, fields) {
  const merged = { step: row.step, cursor: row.cursor, graph: row.graph, counts: row.counts, built: row.built ?? null, checked: row.checked ?? null, ...fields };
  ctx.storage.run("UPDATE repo_graph SET step = ?, cursor = ?, graph = ?, counts = ?, built = ?, sha = ?, checked = ? WHERE id = ? AND step = ? AND cursor = ?", merged.step, merged.cursor, merged.graph, merged.counts, merged.built, merged.sha ?? row.sha, merged.checked, row.id, row.step, row.read);
}

// What the host says changed between two commits (page D20): the files and the commits, at most LIST_MOST of each in one call. `partial` is
// true when the host may have said less than all of it (or the two commits are not in line): then nobody trusts the list.
export const GRAPH_FILE = ".seam/graph.json"; // D11b: the graph of a repository, in the repository
const SEAM_FILES = ".seam/";
const LIST_MOST = 100;
async function compareOf(ctx, token, repo, from, to) {
  const reply = await reach(ctx.fetch, `${REPOSITORY_APP.compare(repo.repository, `${from}...${to}`)}?per_page=${LIST_MOST}`, { method: "GET", headers: hostHeaders(token) }, ctx.settings.SEAM_HOST_TIMEOUT_MS, "learn-compare");
  if (reply.status !== 200) {
    await reply.body?.cancel().catch(() => {});
    return null;
  }
  let found = null;
  try {
    found = JSON.parse(new TextDecoder().decode(await bytesOf(reply, 4 * 1024 * 1024)));
  } catch {
    return null;
  }
  const files = Array.isArray(found?.files) ? found.files : null;
  const commits = Array.isArray(found?.commits) ? found.commits : [];
  if (files === null || files.some((one) => typeof one?.filename !== "string")) return null;
  const total = Number.isSafeInteger(found.total_commits) ? found.total_commits : Number.isSafeInteger(found.ahead_by) ? found.ahead_by : commits.length;
  return { files, shas: commits.map((one) => one?.sha), total, partial: files.length >= LIST_MOST || commits.length < total || found.status === "diverged" || found.status === "behind" };
}

// The paths that an update reads again and the paths that went; null when the host could not list all of them.
async function changedFiles(ctx, token, repo, from, to) {
  const found = await compareOf(ctx, token, repo, from, to);
  if (found === null || found.partial) return null;
  const touched = [];
  const gone = [];
  for (const one of found.files.filter((one) => !one.filename.startsWith(SEAM_FILES))) { // the graph's own file (D11b) is no code
    if (one.status === "removed") gone.push(one.filename);
    else touched.push(one.filename);
    if (one.status === "renamed" && typeof one.previous_filename === "string") gone.push(one.previous_filename);
  }
  return { touched, gone };
}

async function stepFetch(ctx, system, repo, row) {
  const token = await jobToken(ctx, { installation: system.installation_id, repository: repo.repository, permissions: REPOSITORY_APP.changeRead });
  const update = JSON.parse(row.cursor).update ?? null;
  const base = update === null ? null : ctx.storage.one("SELECT repo_graph.*, repo_facts.facts FROM repo_graph LEFT JOIN repo_facts ON repo_facts.repo_graph_id = repo_graph.id WHERE repo_graph.system_repository_id = ? AND repo_graph.step = 'done' ORDER BY repo_graph.id DESC LIMIT 1", repo.id);
  const first = update === null && doneOf(ctx.storage, repo.id) === null; // the first read of this repository, as it joins a system
  const { sha, entries, list, skipped, changed, own } = await away(ctx, async () => {
    const found = await headOf(ctx, token, repo);
    const own = first ? await ownGraph(ctx, token, repo, found) : null;
    if (own !== null) return { sha: found, own };
    const files = await archive(ctx, token, repo, found);
    // D7: the files that changed, from the host's comparison (the watch listed them when it found them; a push may have come since)
    const changed = update !== null && !update.big && base !== null && base.facts ? await changedFiles(ctx, token, repo, update.from, found) : null;
    return { sha: found, entries: files.length, ...eligible(files), changed };
  });
  if (!live(ctx.storage, repo)) return;
  if (own) return reuse(ctx, system, repo, row, sha, own);
  const counts = { entries, eligible: list.length, skipped, parsed: 0, broken: 0, failed: 0, large: 0 };
  let cursor = { sha, next: 0, total: list.length };
  let stored = { stage: "facts", files: [] };
  if (update !== null && changed !== null) {
    // D7 and 4.0c: only the files that changed are read again; when more than half of the files changed, the repository is read again in full
    const kept = JSON.parse(base.facts);
    const move = new Set([...changed.touched, ...changed.gone]);
    const now = new Set(list.map((one) => one.path));
    const reread = list.filter((one) => changed.touched.includes(one.path));
    const moved = kept.filter((one) => move.has(one.path) || !now.has(one.path)).length + reread.filter((one) => !kept.some((had) => had.path === one.path)).length;
    if (moved * 2 <= Math.max(kept.length, 1)) {
      const before = JSON.parse(base.counts || "{}");
      stored = { stage: "facts", files: kept.filter((one) => !move.has(one.path) && now.has(one.path)) };
      cursor = { sha, next: 0, total: reread.length, update: { ...update, touched: changed.touched, moved } };
      Object.assign(counts, { parsed: stored.files.length, broken: before.broken ?? 0, failed: before.failed ?? 0, large: before.large ?? 0 }); // ponytail: a file that did not parse and was fixed stays counted until the next full read
    } else cursor = { ...cursor, rebuilt: moved };
  } else if (update !== null) cursor = { ...cursor, rebuilt: -1 }; // the host could not list the changes: read it again in full
  save(ctx, row, { step: "parse", sha, cursor: JSON.stringify(cursor), graph: JSON.stringify(stored), counts: JSON.stringify(counts), checked: ctx.now });
}

async function stepParse(ctx, system, repo, row) {
  const began = performance.now();
  const cursor = JSON.parse(row.cursor);
  delete cursor.tries; // the count of failures starts again after a step that works
  delete cursor.retryAt;
  const token = await jobToken(ctx, { installation: system.installation_id, repository: repo.repository, permissions: REPOSITORY_APP.changeRead });
  const stored = JSON.parse(row.graph);
  const counts = JSON.parse(row.counts);
  const budget = ctx.settings.LEARN_STEP_MS;
  const at = await away(ctx, async () => {
    const files = await archive(ctx, token, repo, cursor.sha); // the same commit again, whatever the branch did meanwhile
    const all = eligible(files).list;
    const touched = cursor.update ? new Set(cursor.update.touched) : null;
    const list = touched === null ? all : all.filter((one) => touched.has(one.path)); // an update reads the files that changed, and no more
    if (list.length !== cursor.total) throw new LearnLimit("the code at this commit changed while Seam read it, so Seam will read it again");
    let next = cursor.next;
    while (next < list.length && (next === cursor.next || performance.now() - began < budget)) { // at least one file in each step, so that a step always moves on
      const one = list[next++];
      const read = await extractFile(one.path, new TextDecoder("utf-8").decode(one.data));
      if (read === null || read.facts === null) counts[read?.reason === "large" ? "large" : "failed"]++;
      else {
        counts.parsed++;
        if (read.broken) counts.broken++;
        stored.files.push({ path: one.path, kind: one.kind, facts: compact(read.facts) });
      }
      await new Promise((resolve) => setImmediate(resolve)); // the event loop serves the requests that wait
    }
    return next;
  });
  if (!live(ctx.storage, repo)) return;
  const done = at >= cursor.total;
  save(ctx, row, {
    step: done ? "layers" : "parse",
    cursor: JSON.stringify({ ...cursor, next: at }),
    graph: JSON.stringify(stored),
    counts: JSON.stringify(counts),
  });
}

function stepLayers(ctx, system, repo, row) {
  const stored = JSON.parse(row.graph);
  const findings = ctx.storage.all("SELECT id, key, kind, severity, title, place FROM finding WHERE system_id = ? AND repository_id = ? AND gone IS NULL ORDER BY id", system.id, repo.id);
  const graph = buildGraph({ repository: repo.repository, sha: row.sha, files: stored.files.map((one) => ({ ...one, facts: restore(one.facts) })), findings });
  // slice 4: the facts stay (names, paths, numbers), so that an update reads only the files that changed
  ctx.storage.run("INSERT INTO repo_facts (repo_graph_id, facts) VALUES (?, ?) ON CONFLICT (repo_graph_id) DO UPDATE SET facts = excluded.facts", row.id, JSON.stringify(stored.files));
  save(ctx, row, { step: "condense", graph: JSON.stringify({ stage: "full", ...graph }), counts: JSON.stringify({ ...JSON.parse(row.counts), ...graph.counts }) });
}

function stepCondense(ctx, system, repo, row) {
  const { stage, ...graph } = JSON.parse(row.graph);
  const condensed = condense(graph);
  const counts = { ...JSON.parse(row.counts), parts: condensed.nodes.filter((one) => one.kind === "part").length, bytes: JSON.stringify(condensed).length };
  const cursor = JSON.parse(row.cursor);
  const words = cursor.update !== undefined
    ? `Seam updated its graph of ${repo.repository} after ${cursor.update.why === "seam" ? "a pull request of Seam was merged" : "the owner pressed Sync"}: ${cursor.update.moved ?? 0} file${cursor.update.moved === 1 ? "" : "s"} changed, ${counts.parts} parts.`
    : cursor.rebuilt !== undefined
      ? `Seam read ${repo.repository} again in full${cursor.rebuilt > 0 ? ", because more than half of its files changed" : ", because the host could not list what changed"}: ${counts.parsed} files, ${counts.parts} parts.`
      : `Seam read ${repo.repository} at one commit: ${counts.parsed} files, ${counts.broken + counts.failed} that did not parse, ${counts.parts} parts.`;
  save(ctx, row, { step: "done", built: ctx.now, graph: JSON.stringify(condensed), counts: JSON.stringify(counts), cursor: "{}" });
  finish(ctx, system, repo, row, cursor, words);
}

// What ends a repository's graph, whichever way it came: this row is the graph now, and the history says so.
function finish(ctx, system, repo, row, cursor, words) {
  const own = ctx.storage.one("SELECT id FROM repo_graph WHERE id = ? AND step = 'done'", row.id) !== null;
  if (!own) return; // the row was changed by another step: it writes the end itself
  // slice 4: this row is the graph now; the older rows of the repository go, and what the owner saved in the repository is kept on this one
  const older = ctx.storage.all("SELECT id, saved FROM repo_graph WHERE system_repository_id = ? AND id < ? ORDER BY id", repo.id, row.id);
  let saved = older.map((one) => one.saved).filter(Boolean).pop();
  if (saved && cursor.update?.why === "seam" && JSON.parse(saved).sha === cursor.update.from) {
    // a pull request of Seam that carried the graph was merged: the repository's copy is of this commit now (D11b)
    const carried = ctx.storage.all("SELECT detail FROM job WHERE system_id = ? AND pr_number IS NOT NULL", system.id).some((one) => JSON.parse(one.detail).graph?.done && JSON.parse(one.detail).merged);
    if (carried) saved = JSON.stringify({ ...JSON.parse(saved), sha: row.sha });
  }
  if (saved && ctx.storage.one("SELECT saved FROM repo_graph WHERE id = ?", row.id).saved === "") ctx.storage.run("UPDATE repo_graph SET saved = ? WHERE id = ?", saved, row.id);
  for (const one of older) {
    ctx.storage.run("DELETE FROM repo_facts WHERE repo_graph_id = ?", one.id);
    ctx.storage.run("DELETE FROM repo_graph WHERE id = ?", one.id);
  }
  flagRelink(ctx.storage, system.id); // a system that has a model links again and shows what changed; one that has none yet is linked by `link`
  note(ctx.storage, system.id, "Seam", words, ctx.now);
}

// --- The graph that the repository holds already (SEAM-RECONNECT): a repository that joins a system with `.seam/graph.json` on the branch that Seam reads.
//
// Read-only and never believed: `readGraph` (graph.js) checks the shape and the name, and the file must be of the branch's head commit, or of an earlier one when
// the host lists only files under `.seam/` between the two (a pull request that added the file moves the head, as the watch below knows). The file never says
// whose repository this is, never confirms a model and never skips the owner's confirm. Any trouble with it, and Seam reads the code as always.
// ponytail: the facts of the files are not in the file, so the next update of this repository reads it in full once. Upgrade path: none needed.

async function ownGraph(ctx, token, repo, head) {
  try {
    const ask = await hostAsk(ctx, token, Math.ceil((GRAPH_MOST * 4) / 3) + 4096); // base64 of the largest graph, and the host's words around it
    const had = await fileOn(ask, repo.repository, repo.branch);
    const graph = had === null ? null : readGraph(had.text, repo.repository);
    if (graph === null || !SHA.test(graph.graph.sha)) return null;
    if (graph.graph.sha === head) return graph;
    // an earlier commit must be named by its own full name: the host answers with the name that it resolved, so a branch name or a short form is not it
    if ((await ask(REPOSITORY_APP.gitCommit(repo.repository, graph.graph.sha))).sha !== graph.graph.sha) return null;
    const between = await compareOf(ctx, token, repo, graph.graph.sha, head);
    return between !== null && !between.partial && between.files.every((one) => one.filename.startsWith(SEAM_FILES)) ? graph : null;
  } catch (error) {
    if (error instanceof HostError || error?.name === "InvalidCharacterError") return null; // the host's answer, or a file that is not base64: read the code instead
    throw error;
  }
}

// The file is this repository's graph: kept as the step that ends a read keeps it, and said once.
function reuse(ctx, system, repo, row, sha, graph) {
  const text = JSON.stringify(graph);
  const counts = { ...graph.graph.counts, parsed: graph.graph.counts.files, parts: graph.nodes.filter((one) => one.kind === "part").length, bytes: text.length };
  save(ctx, row, { step: "done", sha, built: ctx.now, graph: text, counts: JSON.stringify(counts), cursor: "{}", checked: ctx.now });
  finish(ctx, system, repo, row, {}, "Seam knew this repository from before, so it started faster.");
}

const STEPS = { fetch: stepFetch, parse: stepParse, layers: stepLayers, condense: stepCondense };

// --- What is due: the next repository of a system, with its row (made when it starts).

const busy = new Set(); // the systems whose step is running in this process (a step waits for the host, and another tick may start meanwhile): one learn at a time for each system

function nextWork(ctx) {
  const systems = ctx.storage.all(
    "SELECT system.* FROM system JOIN scan ON scan.system_id = system.id WHERE system.via = ? AND system.removed IS NULL AND system.access_lost IS NULL AND system.pairing_digest NOT LIKE ? AND scan.finished IS NOT NULL ORDER BY system.id",
    VIA_APP,
    `${DEMO_DIGEST}%`,
  );
  for (const system of systems) {
    if (busy.has(system.id)) continue;
    let everyOne = true; // every repository has its graph: the system is linked, and then asked about
    for (const repo of systemRepositories(ctx.storage, system)) {
      if (repo.id === 0) {
        everyOne = false; // a system with no row of its repository (before migration 10)
        continue;
      }
      let row = ctx.storage.one("SELECT * FROM repo_graph WHERE system_repository_id = ? ORDER BY id DESC LIMIT 1", repo.id);
      if (row === null) row = ctx.storage.one("INSERT INTO repo_graph (system_id, system_repository_id, step) VALUES (?, ?, 'fetch') RETURNING *", system.id, repo.id);
      if (row.step === "done") continue;
      everyOne = false;
      const cursor = JSON.parse(row.cursor);
      if (row.step === "failed") {
        if (cursor.again > ctx.now) continue;
        const again = JSON.stringify(cursor.update ? { update: cursor.update } : {}); // an update that failed is tried again as an update
        ctx.storage.run("UPDATE repo_graph SET step = 'fetch', cursor = ?, graph = '', counts = '{}' WHERE id = ?", again, row.id);
        row = { ...row, step: "fetch", cursor: again, graph: "", counts: "{}" };
      } else if (cursor.retryAt > ctx.now) continue;
      return { system, repo, row };
    }
    if (!everyOne) continue;
    // slice 3 (D8): `link` once, then `ask` while the model waits for its words
    const model = ctx.storage.one("SELECT * FROM system_model WHERE system_id = ?", system.id);
    if (model === null) return { system, step: "link" };
    if (metaOf(model).relink) return { system, step: "relink", model }; // slice 4: after an update, a repository that joined or left
    if (askDue(ctx.settings, model, ctx.now)) return { system, step: "ask", model };
  }
  return null;
}

function failed(ctx, system, repo, row, error, words) {
  const cursor = JSON.parse(row.cursor);
  const tries = (cursor.tries ?? 0) + 1;
  const limit = error instanceof LearnLimit;
  console.warn(`Seam learn: step ${row.step} failed: ${error?.how ?? error?.name}; try ${tries} of ${TRIES}`);
  if (limit || tries >= TRIES) {
    ctx.storage.run("UPDATE repo_graph SET step = 'failed', cursor = ?, graph = '' WHERE id = ?", JSON.stringify({ again: nextDaily(ctx.now, system.id), error: limit ? error.message : `Seam could not read ${repo.repository} (${words}). It tries again tomorrow.`, ...(cursor.update ? { update: cursor.update } : {}) }), row.id);
    note(ctx.storage, system.id, "Seam", limit ? error.message : `Seam could not learn ${repo.repository} (${words}).`, ctx.now);
  } else ctx.storage.run("UPDATE repo_graph SET cursor = ? WHERE id = ?", JSON.stringify({ ...cursor, tries, retryAt: ctx.now + 60 * 1000 * 5 ** tries }), row.id);
}

// A step of the system itself, after every repository has its graph: link them, then ask Nova. A failure is said and tried again, as the others.
async function systemStep(ctx, { system, step, model }) {
  busy.add(system.id);
  try {
    if (step === "link") stepLink(ctx, system);
    else if (step === "relink") stepRelink(ctx, system, model);
    else await stepAsk(ctx, system, model, contactOf(ctx.storage));
  } catch (error) {
    console.warn(`Seam learn: step ${step} failed: ${error?.name}`);
    if (step === "link") ctx.storage.run("INSERT INTO system_model (system_id, state, model, said) VALUES (?, 'learning', '{}', ?) ON CONFLICT DO NOTHING", system.id, "Seam could not link the repositories of this system. It tries again at the next look.");
  } finally {
    busy.delete(system.id);
  }
  return true;
}

// --- The watch (D7, 4.0a and 4.0b): the head of each branch once a day, and a pull request of Seam that is not merged yet every tick.
//
// The head of a branch that moved past the graph's commit is compared with it (one call). When every commit in between belongs to a pull
// request that Seam opened and that was merged, the graph updates by itself. Otherwise the daily look keeps "N files in M commits" for the
// owner, who presses Sync. A pull request that Seam did not open never updates anything by itself.
// ponytail: a commit is Seam's when it is the merge commit of one of its pull requests, its head, or one of its commits; a pull request merged
// by rebase leaves commits that carry other shas, so it reads as a change outside Seam, and Sync brings it in. The file of D11b (`.seam/`) is not code.



async function getJson(ctx, token, address) {
  const reply = await reach(ctx.fetch, address, { method: "GET", headers: hostHeaders(token) }, ctx.settings.SEAM_HOST_TIMEOUT_MS, "learn-pull");
  if (reply.status !== 200) {
    await reply.body?.cancel().catch(() => {});
    return null;
  }
  try {
    return JSON.parse(new TextDecoder().decode(await bytesOf(reply, 1024 * 1024)));
  } catch {
    return null;
  }
}

// The pull requests of Seam in this system (its fixes and changes) that a person merged: their shas. One that is not merged yet is asked again
// at the next tick; one that was closed without a merge is not asked again. The answer is kept in the job's detail.
const OPEN_MOST = 20;
const openPulls = (storage, systemId) =>
  storage.all("SELECT id, pr_number, detail FROM job WHERE system_id = ? AND pr_number IS NOT NULL AND state = 'done' ORDER BY id DESC LIMIT ?", systemId, OPEN_MOST).filter((one) => JSON.parse(one.detail).merged === undefined);

// Network only (it runs inside `away`): the shas of the merged pull requests among `jobs`, and what to keep in each job's detail.
async function resolveMerges(ctx, token, repository, jobs) {
  const shas = new Set();
  const updates = [];
  const pulls = REPOSITORY_APP.pulls(repository);
  for (const job of jobs) {
    const detail = JSON.parse(job.detail);
    let merged = detail.merged;
    if (merged === undefined || (merged && merged.at === undefined)) {
      // a record from before the watch kept the time has no `at`: it is asked once more
      const pull = await getJson(ctx, token, `${pulls}/${job.pr_number}`);
      if (pull?.merged === true) {
        const commits = await getJson(ctx, token, `${pulls}/${job.pr_number}/commits?per_page=100`);
        // `outside` and `at` are what merge.js records when a person presses Yes, put it live on a pull request that was merged on the host already (MERGED_OUTSIDE): the page then stops offering the button, and "Last merge on" has its day
        merged = { by: "", at: Date.parse(pull.merged_at) || ctx.now, sha: typeof pull.merge_commit_sha === "string" ? pull.merge_commit_sha : "", outside: true, shas: [pull.merge_commit_sha, pull.head?.sha, ...(Array.isArray(commits) ? commits.map((one) => one?.sha) : [])].filter((sha) => typeof sha === "string" && SHA.test(sha)) };
      } else if (pull?.state === "closed") merged = false;
      if (merged !== undefined) updates.push({ id: job.id, detail: JSON.stringify({ ...detail, merged }) });
    }
    for (const sha of merged ? (merged.shas ?? [merged.sha]) : []) if (typeof sha === "string" && sha !== "") shas.add(sha); // a press of Yes, put it live records one sha, the watch records a list
  }
  return { shas, updates };
}

// The repositories of systems that have a model, whose graph is done and not being read, and whose watch is due.
function watchDue(ctx) {
  const due = [];
  const systems = ctx.storage.all(
    "SELECT system.* FROM system JOIN system_model ON system_model.system_id = system.id WHERE system.via = ? AND system.removed IS NULL AND system.access_lost IS NULL AND system.pairing_digest NOT LIKE ? ORDER BY system.id",
    VIA_APP,
    `${DEMO_DIGEST}%`,
  );
  for (const system of systems) {
    if (busy.has(system.id) || updating(ctx.storage, system.id)) continue;
    const repos = systemRepositories(ctx.storage, system);
    for (const repo of repos) {
      if (repo.id === 0) continue;
      const row = latestOf(ctx.storage, repo.id);
      if (row === null || row.step !== "done") continue;
      const waiting = repo.id === repos[0].id && openPulls(ctx.storage, system.id).length > 0;
      if (row.checked === null || ctx.now - row.checked >= DAY_MS || (waiting && ctx.now - row.checked >= OPEN_PULL_MS)) due.push({ system, repo, row });
    }
  }
  return due;
}

// One repository's watch. It always ends by saying when it looked (a failure too: it is looked at again when the next look is due).
async function stepWatch(ctx, { system, repo, row }) {
  busy.add(system.id);
  const looked = (outside = row.outside) => ctx.storage.run("UPDATE repo_graph SET checked = ?, outside = ? WHERE id = ?", ctx.now, outside, row.id);
  try {
    const token = await jobToken(ctx, { installation: system.installation_id, repository: repo.repository, permissions: REPOSITORY_APP.branchRead });
    const first = systemRepositories(ctx.storage, system)[0].id === repo.id;
    const jobs = first ? ctx.storage.all("SELECT id, pr_number, detail FROM job WHERE system_id = ? AND pr_number IS NOT NULL AND state = 'done' ORDER BY id DESC LIMIT ?", system.id, OPEN_MOST) : []; // Seam opens pull requests in the first repository only
    // the host's answers are asked with the request's turn let go (F5): this part touches no storage
    const asked = await away(ctx, async () => {
      const merges = await resolveMerges(ctx, token, system.repository, jobs);
      const head = await headOf(ctx, token, repo);
      return { ...merges, head, found: head === row.sha ? null : await compareOf(ctx, token, repo, row.sha, head) };
    });
    for (const one of asked.updates) ctx.storage.run("UPDATE job SET detail = ? WHERE id = ?", one.detail, one.id);
    // a pull request that was closed without a merge (now, or recorded by an older version) ends its job as not done
    for (const one of ctx.storage.all("SELECT id, detail FROM job WHERE system_id = ? AND pr_number IS NOT NULL AND state = 'done'", system.id)) if (JSON.parse(one.detail || "{}").merged === false) endClosed(ctx.storage, one.id, ctx.now);
    const { shas: seam, head, found } = asked;
    if (head === row.sha) return looked("");
    const code = found === null ? [] : found.files.map((one) => one.filename).filter((name) => !name.startsWith(SEAM_FILES));
    if (found !== null && !found.partial && code.length === 0) {
      const kept = savedOf(row); // the repository's copy moves with the commit: it is the file that moved
      return ctx.storage.run("UPDATE repo_graph SET sha = ?, checked = ?, outside = '', saved = ? WHERE id = ?", head, ctx.now, kept !== null && kept.sha === row.sha ? JSON.stringify({ ...kept, sha: head }) : row.saved, row.id); // only the graph's own file moved
    }
    const big = found === null || found.partial;
    if (!big && found.shas.length > 0 && found.shas.every((sha) => seam.has(sha))) {
      ctx.storage.transaction(() => startUpdate(ctx.storage, row, "seam"));
      return;
    }
    looked(JSON.stringify({ files: big ? Math.max(code.length, LIST_MOST) : code.length, commits: found === null ? 1 : found.total, big }));
  } catch (error) {
    console.warn(`Seam learn: the watch of a branch failed: ${error?.name}`);
    looked();
  } finally {
    busy.delete(system.id);
  }
}

// --- The graph in each repository (D11b, 4.5): `.seam/graph.json` reaches a repository only in a pull request, from a branch of Seam's own prefix, never as a push to
// a branch that the owner merges into (appauth.js mayPush). Three ways, each a step of the tick:
//   first    after the owner confirms the model (D-1): one pull request that adds the file for each repository (once: a pull request that is closed is not made again)
//   save     the owner pressed "Save graph to repository": the stored graph, in a pull request again (the file is rebuilt, never merged line by line)
//   carry    a pull request of Seam for Fix this or Ask for a change, when the repository holds the file: one more commit on its branch, with the graph updated
//            for that pull request's files (the facts that Seam kept, and the files that changed read at the branch's head)
// What is in the file is the condensed graph (at most 512 KB): names, paths, counts and the first 1,500 characters of the README. Never code.
// ponytail: a pull request that carries the graph gets it in the tick that follows it (at most 15 minutes); one merged before that has no copy, and the next pull
// request or "Save graph to repository" brings it. Upgrade path: build the graph inside the job that makes the change.

const ENCODE = (text) => {
  const bytes = new TextEncoder().encode(text);
  let letters = "";
  for (let at = 0; at < bytes.length; at += 8192) letters += String.fromCharCode(...bytes.subarray(at, at + 8192));
  return btoa(letters);
};
const DECODE = (base64) => new TextDecoder("utf-8").decode(Uint8Array.from(atob(String(base64).replace(/\s+/g, "")), (letter) => letter.charCodeAt(0)));
const jsonHeaders = (token) => ({ ...hostHeaders(token), "Content-Type": "application/json" });
const slug = (text) => String(text).toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+/, "").slice(0, 40) || "x";
export const graphBranch = (repo, row) => `${REPOSITORY_APP.branchPrefix}graph/${repo.id}-${slug(row.sha)}`;
export const GRAPH_TITLE = "Seam: Seam's graph of this repository";
export const graphBody = (existing) =>
  [
    existing ? "Seam opened this pull request to bring its graph of this repository up to date." : "Seam opened this pull request to add its graph of this repository.",
    "",
    "## What this is",
    "",
    `One file, \`${GRAPH_FILE}\`: the graph that Seam made of this repository. It holds names, paths, counts and the first 1,500 characters of the README. It holds no code.`,
    "Developers and their own tools can read it. Seam works without it.",
    "",
    "## What Seam did not do",
    "",
    `Seam did not change any other file. ${MERGE_WORDS}`,
  ].join("\n");

async function hostAsk(ctx, token, most = 4 * 1024 * 1024) {
  const headers = jsonHeaders(token);
  return (address, init = {}) => askHost(ctx.fetch, address, { headers, ...init }, { timeout: ctx.settings.SEAM_HOST_TIMEOUT_MS, most });
}

// The file as the repository holds it on a branch: { sha, text }, or null when it is not there.
async function fileOn(ask, repository, ref) {
  try {
    const found = await ask(`${REPOSITORY_APP.contents(repository, GRAPH_FILE)}?ref=${encodeURIComponent(ref)}`);
    if (found.encoding !== "base64" || typeof found.content !== "string" || typeof found.sha !== "string" || !SHA.test(found.sha)) throw new HostError("the host's answer has another shape");
    return { sha: found.sha, text: DECODE(found.content) };
  } catch (error) {
    if (error instanceof HostError && error.status === 404) return null;
    throw error;
  }
}

// A pull request that writes the graph's text on a branch of Seam's own. `branchOf` and `rule` are what the break tests replace.
export async function savePull(ctx, system, repo, text, options) {
  const token = await jobToken(ctx, { installation: system.installation_id, repository: repo.repository, permissions: REPOSITORY_APP.fix });
  return away(ctx, () => writePull(ctx, token, repo, text, options)); // the host's calls with the turn let go: no storage inside
}
async function writePull(ctx, token, repo, text, { branchOf = graphBranch, rule = mayPush, row }) {
  const ask = await hostAsk(ctx, token);
  let made = "";
  try {
    const base = (await ask(REPOSITORY_APP.repository(repo.repository))).default_branch;
    if (typeof base !== "string" || base === "" || base.length > 255) throw new HostError("the host's answer has another shape");
    const head = (await ask(REPOSITORY_APP.ref(repo.repository, `heads/${base}`))).object?.sha;
    if (typeof head !== "string" || !SHA.test(head)) throw new HostError("the host's answer has another shape");
    const had = await fileOn(ask, repo.repository, base);
    if (had !== null && had.text === text) return { same: true };
    const branch = branchOf(repo, row);
    if (!rule(branch, base) || !branch.startsWith(`${REPOSITORY_APP.branchPrefix}graph/`)) return { said: "Seam's rule for its own branches refused to write the graph, so nothing was written." };
    await ask(REPOSITORY_APP.refs(repo.repository), { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: head }) });
    made = branch;
    await ask(REPOSITORY_APP.contents(repo.repository, GRAPH_FILE), { method: "PUT", body: JSON.stringify({ message: GRAPH_TITLE, content: ENCODE(text), branch, ...(had ? { sha: had.sha } : {}) }) });
    const pull = await ask(REPOSITORY_APP.pulls(repo.repository), { method: "POST", body: JSON.stringify({ title: GRAPH_TITLE, head: branch, base, body: graphBody(had !== null), maintainer_can_modify: false }) });
    if (!Number.isSafeInteger(pull?.number) || pull.number <= 0) throw new HostError(`${HOST}'s answer gave no pull request number`);
    made = "";
    return { pr: pull.number, branch };
  } catch (error) {
    if (!(error instanceof HostError)) throw error;
    if (made) await ctx.fetch(REPOSITORY_APP.refDelete(repo.repository, `heads/${made}`), { method: "DELETE", headers: hostHeaders(token), redirect: "manual", signal: AbortSignal.timeout(ctx.settings.SEAM_HOST_TIMEOUT_MS) }).then((reply) => reply.body?.cancel()).catch(() => {}); // ponytail: one try; the branch stays if the host fails here too
    return { said: `${HOST} did not let Seam open the pull request for the graph (${error.message}). Nothing was left behind.` };
  }
}

// The saved column: '' never; else { pr, branch, at, sha } of the last pull request, `want` when the owner pressed Save, `said` when it could not be made.
export const savedOf = (row) => (row.saved ? JSON.parse(row.saved) : null);

// The graph of the repository's files at `ref`, from the facts that Seam kept and the files that changed since the graph's commit: its text, or null when that cannot be known.
async function graphAt(ctx, token, repo, row, ref, kept, findings) {
  if (!kept) return null;
  const changed = await changedFiles(ctx, token, repo, row.sha, ref);
  if (changed === null) return null;
  const move = new Set([...changed.touched, ...changed.gone]);
  const files = JSON.parse(kept).filter((one) => !move.has(one.path));
  for (const path of changed.touched) {
    const how = classify(path);
    if (!how.use) continue;
    const reply = await reach(ctx.fetch, `${REPOSITORY_APP.contents(repo.repository, path)}?ref=${encodeURIComponent(ref)}`, { method: "GET", headers: { ...hostHeaders(token), Accept: REPOSITORY_APP.raw } }, ctx.settings.SEAM_HOST_TIMEOUT_MS, "learn-file");
    if (reply.status !== 200) {
      await reply.body?.cancel().catch(() => {});
      continue;
    }
    const bytes = await bytesOf(reply, 1024 * 1024);
    const read = bytes === null ? null : await extractFile(path, new TextDecoder("utf-8").decode(bytes));
    if (read !== null && read.facts !== null) files.push({ path, kind: how.use, facts: compact(read.facts) });
  }
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const graph = buildGraph({ repository: repo.repository, sha: ref, files: files.map((one) => ({ ...one, facts: restore(one.facts) })), findings });
  return JSON.stringify(condense(graph));
}

// A pull request of Seam that is open gets one more commit on its own branch: the graph, updated for its files. Once for each pull request.
async function carryGraph(ctx, system, repo, row, job, { rule = mayPush } = {}) {
  const detail = JSON.parse(job.detail);
  const keep = (graph, extra = {}) => ctx.storage.run("UPDATE job SET detail = ? WHERE id = ?", JSON.stringify({ ...detail, ...extra, graph }), job.id);
  const kept = ctx.storage.one("SELECT facts FROM repo_facts WHERE repo_graph_id = ?", row.id)?.facts;
  const findings = ctx.storage.all("SELECT id, key, kind, severity, title, place FROM finding WHERE system_id = ? AND repository_id = ? AND gone IS NULL ORDER BY id", system.id, repo.id);
  const token = await jobToken(ctx, { installation: system.installation_id, repository: repo.repository, permissions: REPOSITORY_APP.branchRead }); // reads only
  // the reading, with the request's turn let go (F5): the host's answers and the parse touch no storage
  const plan = await away(ctx, async () => {
    const ask = await hostAsk(ctx, token);
    const pull = await getJson(ctx, token, `${REPOSITORY_APP.pulls(repo.repository)}/${job.pr_number}`);
    if (pull !== null && (pull.merged === true || pull.state === "closed")) return { skip: "ended" };
    const base = (await ask(REPOSITORY_APP.repository(repo.repository))).default_branch;
    if (typeof base !== "string" || base === "") throw new HostError("the host's answer has another shape");
    if ((await fileOn(ask, repo.repository, base)) === null) return { skip: "none" }; // the repository holds no graph: nothing to carry
    if (!rule(job.branch, base)) return { skip: "refused" };
    const head = (await ask(REPOSITORY_APP.ref(repo.repository, `heads/${job.branch}`))).object?.sha;
    if (typeof head !== "string" || !SHA.test(head)) throw new HostError("the host's answer has another shape");
    const text = await graphAt(ctx, token, repo, row, head, kept, findings);
    if (text === null) return { skip: "unknown" };
    const there = await fileOn(ask, repo.repository, job.branch);
    return there !== null && there.text === text ? { skip: "same" } : { text, there, head };
  });
  if (plan.skip) return keep(plan.skip === "same" ? { done: true } : { skip: plan.skip });
  const writer = await hostAsk(ctx, await jobToken(ctx, { installation: system.installation_id, repository: repo.repository, permissions: REPOSITORY_APP.lock })); // the one write: contents, on the pull request's own branch
  const written = await away(ctx, () => writer(REPOSITORY_APP.contents(repo.repository, GRAPH_FILE), { method: "PUT", body: JSON.stringify({ message: "Seam: update Seam's graph of this repository", content: ENCODE(plan.text), branch: job.branch, ...(plan.there ? { sha: plan.there.sha } : {}) }) }));
  // Seam's own commit moves the head that Yes, put it live checks (merge.js). Record it, but only when the branch was still at the
  // recorded head: a commit of someone else before it keeps the old head, so the merge still refuses.
  const moved = written?.commit?.sha;
  keep({ done: true }, detail.head && plan.head === detail.head && typeof moved === "string" && SHA.test(moved) ? { head: moved } : {});
  note(ctx.storage, system.id, "Seam", `Seam added its updated graph of ${repo.repository} to pull request #${job.pr_number}.`, ctx.now);
}

// What is due for the graph in a repository: the first pull request, a pull request that the owner asked for, or the carry. One thing at a time.
function graphDue(ctx) {
  const systems = ctx.storage.all(
    "SELECT system.*, system_model.state AS model_state FROM system JOIN system_model ON system_model.system_id = system.id WHERE system.via = ? AND system.removed IS NULL AND system.access_lost IS NULL AND system.pairing_digest NOT LIKE ? ORDER BY system.id",
    VIA_APP,
    `${DEMO_DIGEST}%`,
  );
  for (const system of systems) {
    if (busy.has(system.id) || updating(ctx.storage, system.id)) continue;
    const repos = systemRepositories(ctx.storage, system);
    for (const repo of repos) {
      if (repo.id === 0) continue;
      const row = latestOf(ctx.storage, repo.id);
      if (row === null || row.step !== "done") continue;
      const saved = savedOf(row);
      if ((saved === null && system.model_state === "confirmed") || saved?.want) return { system, repo, row, kind: saved === null ? "first" : "save" };
    }
    const first = repos[0];
    const row = first.id === 0 ? null : latestOf(ctx.storage, first.id);
    if (row === null || row.step !== "done") continue;
    const job = ctx.storage.all("SELECT * FROM job WHERE system_id = ? AND pr_number IS NOT NULL AND state = 'done' AND branch LIKE ? ORDER BY id DESC LIMIT 20", system.id, `${REPOSITORY_APP.branchPrefix}%`).find((one) => JSON.parse(one.detail).merged === undefined && JSON.parse(one.detail).graph === undefined);
    if (job !== undefined) return { system, repo: first, row, kind: "carry", job };
  }
  return null;
}

export async function graphStep(ctx, options = {}) {
  const due = graphDue(ctx);
  if (due === null) return false;
  const { system, repo, row } = due;
  busy.add(system.id);
  try {
    if (due.kind === "carry") await carryGraph(ctx, system, repo, row, due.job, options);
    else {
      const said = (words) => ctx.storage.run("UPDATE repo_graph SET saved = ? WHERE id = ?", JSON.stringify({ at: ctx.now, sha: row.sha, said: words }), row.id);
      const done = await savePull(ctx, system, repo, row.graph, { ...options, row });
      if (done.pr) {
        ctx.storage.run("UPDATE repo_graph SET saved = ? WHERE id = ?", JSON.stringify({ pr: done.pr, branch: done.branch, at: ctx.now, sha: row.sha }), row.id);
        note(ctx.storage, system.id, "Seam", `Opened pull request #${done.pr} on ${HOST} that ${due.kind === "first" ? "adds" : "updates"} Seam's graph of ${repo.repository}.`, ctx.now);
      } else if (done.same) ctx.storage.run("UPDATE repo_graph SET saved = ? WHERE id = ?", JSON.stringify({ at: ctx.now, sha: row.sha }), row.id); // the repository holds this graph already
      else {
        said(done.said);
        note(ctx.storage, system.id, "Seam", done.said, ctx.now);
      }
    }
  } catch (error) {
    if (error instanceof AccessGone) ctx.storage.run("UPDATE system SET access_lost = ? WHERE id = ?", ctx.now, system.id);
    else if (due.kind === "carry") ctx.storage.run("UPDATE job SET detail = ? WHERE id = ?", JSON.stringify({ ...JSON.parse(due.job.detail), graph: { skip: "failed" } }), due.job.id);
    else ctx.storage.run("UPDATE repo_graph SET saved = ? WHERE id = ?", JSON.stringify({ at: ctx.now, sha: row.sha, said: "Seam could not open the pull request for the graph just now." }), row.id);
    console.warn(`Seam learn: the graph in a repository failed: ${error?.name}`);
  } finally {
    busy.delete(system.id);
  }
  return true;
}

// One watch that is due; false when none is.
export async function watchStep(ctx) {
  const [one] = watchDue(ctx);
  if (one === undefined) return false;
  await stepWatch(ctx, one);
  return true;
}

// One step of the next repository that is due; false when none is. The watch comes first: an update that it starts is the next repository's step.
export async function learnStep(ctx) {
  if (await watchStep(ctx)) return true;
  if (await graphStep(ctx)) return true;
  const work = nextWork(ctx);
  if (work === null) return false;
  const { system, repo, row } = work;
  if (work.step) return systemStep(ctx, work);
  row.read = row.cursor;
  const cursor = JSON.parse(row.cursor);
  delete cursor.retryAt;
  row.cursor = JSON.stringify(cursor); // the tries stay; they are saved only when the step succeeds
  busy.add(system.id);
  try {
    await STEPS[row.step](ctx, system, repo, row);
  } catch (error) {
    if (error instanceof AccessGone && systemRepositories(ctx.storage, system).length > 1) {
      // F6: one repository that Seam cannot read does not stop the system: its graph fails in words that name it (the daily look decides whether the whole system lost access)
      failed(ctx, system, repo, row, new LearnLimit(`Seam could not read ${repo.repository}: ${HOST} no longer gives Seam access to it`), "no access");
      return true;
    }
    if (error instanceof AccessGone) {
      ctx.storage.run("UPDATE system SET access_lost = ? WHERE id = ?", ctx.now, system.id);
      note(ctx.storage, system.id, "Seam", `Seam's access to this repository was taken away on ${HOST}, so Seam stopped looking at it.`, ctx.now);
      return true;
    }
    failed(ctx, system, repo, row, error, error instanceof HostError ? error.message : "a step failed");
  } finally {
    busy.delete(system.id);
  }
  return true;
}

// The tick's part: steps, one after another, until nothing is due or the tick's time is up.
export async function runLearn(ctx) {
  if (!ctx.settings.learn) return 0;
  const began = performance.now();
  let steps = 0;
  while (performance.now() - began < ctx.settings.LEARN_TICK_MS && (await learnStep(ctx))) steps++;
  return steps;
}
