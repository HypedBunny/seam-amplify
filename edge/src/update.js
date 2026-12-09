// Learn the application, slice 4 (SEAM-LEARN-1, design D7): updates of a graph after the code changed. This file holds the rows
// and the words of an update, and nothing that reads the host or parses a file, so that the request side may import it
// (the steps themselves are in learn.js, the tick's side).
//
// An update is a new row of `repo_graph` (step `fetch`, with `cursor.update`), made from the facts of the file that the last
// done row kept (`repo_facts`, migration 11). It reads only the files that changed. The last done row serves the model page
// and the prompts until the new row is done; then the older rows of that repository are dropped.
//
// Three ways in:
//   seam     the tick found that a pull request that Seam opened was merged, and every commit since the graph is Seam's
//   sync     the owner pressed Sync, after the daily look found changes made outside Seam
//   added    a repository joined a system that has a model (a full read of that repository, as an update of the system)
// And one way out that is not an update: more than half of the files changed, or the host could not say which, so the
// repository is read again in full.

import { metaOf } from "./understand.js";

export const READING = ["fetch", "parse", "layers", "condense"]; // the steps of a repository's graph that are running
export const DAY_MS = 24 * 60 * 60 * 1000;
export const OPEN_PULL_MS = 10 * 60 * 1000; // a Seam pull request not yet merged is looked at again after this
export const SYNC_BUSY = "Seam is updating this system now. Press Sync again when it is done.";
export const SYNC_NOTHING = "Seam found no change outside Seam to bring in.";
export const SYNC_OWNER = "Only the owner of this system can press Sync. Ask the owner.";

// The last row of a repository's graph, and its last done row.
export const latestOf = (storage, repositoryId) => storage.one("SELECT * FROM repo_graph WHERE system_repository_id = ? ORDER BY id DESC LIMIT 1", repositoryId);
export const doneOf = (storage, repositoryId) => storage.one("SELECT * FROM repo_graph WHERE system_repository_id = ? AND step = 'done' ORDER BY id DESC LIMIT 1", repositoryId);

// Is a graph of this system being read now (an update, or the first read of a repository that joined)?
export const updating = (storage, systemId) =>
  storage.one(
    `SELECT repo_graph.id FROM repo_graph JOIN system_repository ON system_repository.id = repo_graph.system_repository_id
     WHERE repo_graph.system_id = ? AND system_repository.removed IS NULL AND repo_graph.step IN ('fetch', 'parse', 'layers', 'condense') LIMIT 1`,
    systemId,
  ) !== null;

// A new row that reads the changes since the done row `from`. `why` is "seam" or "sync"; `big` says that the host could not list
// the changes, so the repository is read again in full.
export function startUpdate(storage, from, why, { big = false } = {}) {
  const cursor = { update: { from: from.sha, why, big, touched: [] } };
  storage.run("INSERT INTO repo_graph (system_id, system_repository_id, step, cursor) VALUES (?, ?, 'fetch', ?)", from.system_id, from.system_repository_id, JSON.stringify(cursor));
  storage.run("UPDATE repo_graph SET outside = '' WHERE id = ?", from.id);
}

// What the daily look saw outside Seam in each repository of the system: { files, commits, repositories } or null.
export function outsideOf(storage, system) {
  const rows = storage.all(
    `SELECT repo_graph.outside, system_repository.repository FROM system_repository JOIN repo_graph ON repo_graph.system_repository_id = system_repository.id
     WHERE system_repository.system_id = ? AND system_repository.removed IS NULL AND repo_graph.step = 'done' AND repo_graph.outside != ''
       AND repo_graph.id = (SELECT max(id) FROM repo_graph AS later WHERE later.system_repository_id = system_repository.id)`,
    system.id,
  );
  const seen = rows.map((one) => ({ repository: one.repository, ...JSON.parse(one.outside) }));
  if (seen.length === 0) return null;
  return { files: seen.reduce((sum, one) => sum + one.files, 0), commits: seen.reduce((sum, one) => sum + one.commits, 0), repositories: seen.map((one) => one.repository) };
}

export const outsideWords = (outside) => `Your code changed outside Seam: ${outside.files} file${outside.files === 1 ? "" : "s"} in ${outside.commits} commit${outside.commits === 1 ? "" : "s"}.`;

// Sync: every repository with changes outside Seam gets an update. Words when it may not; else the count of repositories started.
export function sync(storage, system) {
  if (updating(storage, system.id)) return { said: SYNC_BUSY };
  let started = 0;
  for (const repo of storage.all("SELECT id FROM system_repository WHERE system_id = ? AND removed IS NULL ORDER BY id", system.id)) {
    const done = doneOf(storage, repo.id);
    if (done === null || done.outside === "" || latestOf(storage, repo.id).id !== done.id) continue;
    const seen = JSON.parse(done.outside);
    startUpdate(storage, done, "sync", { big: Boolean(seen.big) });
    started++;
  }
  return started === 0 ? { said: SYNC_NOTHING } : { started };
}

// The repositories whose copy of the graph, in the repository, is older than Seam's (or could not be made), when nothing is asked yet: for the button
// "Save graph to repository" (D11b). A repository that Seam never offered the graph to is not on the list: its first pull request comes by itself.
export function staleGraphs(storage, system) {
  const stale = [];
  for (const repo of storage.all("SELECT id, repository FROM system_repository WHERE system_id = ? AND removed IS NULL ORDER BY id", system.id)) {
    const row = latestOf(storage, repo.id);
    if (row === null || row.step !== "done" || row.saved === "") continue;
    const saved = JSON.parse(row.saved);
    if (!saved.want && (saved.sha !== row.sha || saved.said)) stale.push({ ...repo, row, saved });
  }
  return stale;
}

// The model row asks for its links and its changes to be worked out again (a repository joined or left, or an update ended).
export function flagRelink(storage, systemId) {
  const row = storage.one("SELECT id, model FROM system_model WHERE system_id = ?", systemId);
  if (row !== null) storage.run("UPDATE system_model SET model = ? WHERE id = ?", JSON.stringify({ ...metaOf(row), relink: true }), row.id);
}

// The graph and the facts of a repository go (the repository left the system, or the system was removed). The facts go first: they name the row.
export function dropGraphs(storage, { repositoryId, systemId }) {
  const where = repositoryId === undefined ? "system_id = ?" : "system_repository_id = ?";
  const value = repositoryId ?? systemId;
  storage.run(`DELETE FROM repo_facts WHERE repo_graph_id IN (SELECT id FROM repo_graph WHERE ${where})`, value);
  storage.run(`DELETE FROM repo_graph WHERE ${where}`, value);
}
