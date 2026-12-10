// "Yes, put it live" (SEAM-FIXES-2): an owner or an admin merges a pull request that Seam opened (a fix, a
// grouped fix or a requested change). It is the one place where Seam merges, and the promise of every page is
// held to it: Seam merges only when an owner or admin presses Yes, put it live.
//
// The press (views-fixes.js) passes the rule ADMINS first. In that same synchronous stretch the job is claimed
// (`claimMerge`: a mark in its detail, so that a double press merges once). Then, after the rule, Seam asks the
// host with ONE token of the one repository (REPOSITORY_APP.merge) for the pull request, and merges only when every
// guard of MERGE_GUARDS holds. Whether the pull request is ready is the host's own word (`mergeable` is true and
// `mergeable_state` is "clean": the host's rules for checks and reviews included). Seam reads no check and no status,
// so it needs no permission beyond the pull request and its merge. The merge call carries the recorded commit as
// `sha`, so the host itself refuses (409) if the head moved after Seam's read.
//
// The host's pages: D28 a pull request, D29 its merge.

import { AccessGone, jobToken, mayPush } from "./appauth.js";
import { HOST, REPOSITORY_APP } from "./facts.js";
import { askHost, HostError } from "./hostapp.js";
import { note } from "./model.js";

const AGENT = "seam-control-plane";
export const MERGE_CLAIM_MS = 2 * 60 * 1000; // a press whose object stopped is let go after this

export const UNRECORDED = `Seam did not record the commit of this change, so it cannot put it live. A person can do it on ${HOST}.`;
export const GONE = `Seam's access to this system was taken away on ${HOST}, so Seam put nothing live.`;
export const MERGING = "Seam is putting this change live now.";
export const MERGED = "This change is live already.";

// A pull request that Seam opened (a fix, a group, a change), on a branch of Seam's own.
// A pull request of Seam that a person closed on the host without a merge: the item is not ready any more. Seam ends its job as
// "not done", so that every screen treats it as one (it leaves "Seam asks you", and Seam can suggest the thing again).
export const CLOSED_WORDS = `This was closed on ${HOST} before it went live.`;
export function endClosed(storage, jobId, now) {
  const row = storage.one("SELECT detail FROM job WHERE id = ? AND state = 'done'", jobId);
  if (row === null) return;
  storage.run("UPDATE job SET state = 'failed', said = ?, finished = ?, detail = ? WHERE id = ?", CLOSED_WORDS, now, JSON.stringify({ ...JSON.parse(row.detail || "{}"), merged: false }), jobId);
}

export const mergeable = (job) => job.state === "done" && job.pr_number > 0 && job.branch.startsWith(REPOSITORY_APP.branchPrefix) && ["pin", "lock", "change"].includes(job.kind);

// What a person sees for a job's pull request: "merged", "unknown" (no commit was recorded) or "ready".
export function mergeState(job) {
  const d = JSON.parse(job.detail || "{}");
  return d.merged ? "merged" : d.head ? "ready" : "unknown";
}

// The press, in the person's synchronous stretch: the job of this system, ready to merge, claimed once.
export function claimMerge(storage, systemId, jobId, now) {
  const job = storage.one("SELECT * FROM job WHERE id = ? AND system_id = ?", jobId, systemId);
  if (job === null || !mergeable(job)) return { said: "Seam has no change of its own to put live here." };
  const d = JSON.parse(job.detail || "{}");
  if (d.merged) return { said: MERGED };
  if (!d.head || !d.base) return { said: UNRECORDED };
  if (d.merging && now - d.merging < MERGE_CLAIM_MS) return { said: MERGING };
  storage.run("UPDATE job SET detail = ? WHERE id = ?", JSON.stringify({ ...d, merging: now }), job.id);
  return { job, d: { ...d, merging: now } };
}

// Why the host does not show a pull request ready to merge, by its `mergeable_state`. Anything not "clean" is refused.
const NOT_READY = {
  unstable: "A check of this change did not pass or has not ended yet, so Seam put nothing live.",
  blocked: "A rule of your system holds this change, for example a review or a check it needs, so Seam put nothing live.",
  dirty: "This change has a conflict with the main branch, so Seam put nothing live.",
  behind: "This change is behind the main branch, so Seam put nothing live.",
  unknown: "The host has not yet worked out if this change can go live, so Seam put nothing live. Try again in a minute.",
  draft: "This change is a draft, so Seam put nothing live.",
  has_hooks: "The host does not show this change as ready (a hook of your system is on it), so Seam put nothing live.",
};
export const MERGED_OUTSIDE = `This change was put live on ${HOST} already, so Seam put nothing live.`;
const NOT_READY_OTHER = "The host does not show this change as ready, so Seam put nothing live.";

// Each guard answers "" when it holds, or the words that say why not (a break test replaces the list without one).
export const MERGE_GUARDS = [
  function isOpen(c) {
    return c.pull.state === "open" && c.pull.merged !== true ? "" : "This change is not open any more, so Seam put nothing live.";
  },
  function ownBranch(c) {
    const ok = typeof c.pull.head?.ref === "string" && c.pull.head.ref === c.job.branch && mayPush(c.job.branch, c.pull.base?.ref) && c.pull.head.repo?.full_name?.toLowerCase() === c.system.repository.toLowerCase();
    return ok ? "" : "The branch of this change is not one of Seam's own, so Seam put nothing live.";
  },
  function recordedHead(c) {
    return typeof c.pull.head?.sha === "string" && c.pull.head.sha === c.d.head ? "" : "Someone added a commit to Seam's branch after Seam made this change, so Seam put nothing live. Read the change, and put it live on the host if you trust it.";
  },
  function chosenBase(c) {
    return c.d.base && c.pull.base?.ref === c.d.base ? "" : "This change no longer targets the branch that Seam chose, so Seam put nothing live.";
  },
  function readyToMerge(c) {
    const { draft, mergeable, mergeable_state: state } = c.pull;
    if (draft === true) return NOT_READY.draft;
    if (mergeable === true && state === "clean") return "";
    if (mergeable === null || mergeable === undefined) return NOT_READY.unknown; // the host is still working it out
    return NOT_READY[state] ?? NOT_READY_OTHER;
  },
];

const headersOf = (token) => ({ Accept: REPOSITORY_APP.accept, Authorization: `Bearer ${token}`, "User-Agent": AGENT, "Content-Type": "application/json", [REPOSITORY_APP.apiVersion[0]]: REPOSITORY_APP.apiVersion[1] });

// The job's detail with the claim let go (and anything else changed): a read of the row, so a press never writes an old copy.
function patch(ctx, jobId, changes) {
  const row = ctx.storage.one("SELECT detail FROM job WHERE id = ?", jobId);
  if (row !== null) ctx.storage.run("UPDATE job SET detail = ? WHERE id = ?", JSON.stringify({ ...JSON.parse(row.detail || "{}"), ...changes }), jobId);
}

// After the rule and the claim: ask the host, check the guards, merge. Returns { said } for the page. `guards` is the part that break tests replace.
export async function approveAndMerge(ctx, system, job, d, { guards = MERGE_GUARDS } = {}) {
  const timeout = ctx.settings.SEAM_HOST_TIMEOUT_MS;
  const release = (changes = {}) => patch(ctx, job.id, { merging: 0, ...changes });
  let token;
  try {
    token = await jobToken(ctx, { installation: system.installationId, repository: system.repository, permissions: REPOSITORY_APP.merge });
  } catch (error) {
    release();
    if (error instanceof AccessGone) return { said: GONE };
    if (!(error instanceof HostError)) throw error;
    return { said: `${HOST} did not let Seam put this change live (${error.message}). Seam put nothing live.` };
  }
  const headers = headersOf(token);
  const ask = (address, init = {}) => askHost(ctx.fetch, address, { headers, ...init }, { timeout });
  try {
    const pull = await ask(REPOSITORY_APP.pull(system.repository, job.pr_number));
    const c = { pull, d, job, system };
    if (pull?.state === "closed" && pull?.merged !== true) {
      endClosed(ctx.storage, job.id, ctx.now); // closed on the host: the question goes away, and Seam says why
      return { said: `${CLOSED_WORDS} Seam took it off your list.` };
    }
    if (pull?.merged === true) {
      // merged on the host, outside Seam: record it, so the page stops offering a button that can only refuse
      release({ merged: { by: "", at: Date.parse(pull.merged_at) || ctx.now, sha: typeof pull.merge_commit_sha === "string" ? pull.merge_commit_sha : "", outside: true } });
      return { said: MERGED_OUTSIDE };
    }
    const why = guards.map((guard) => guard(c)).find((words) => words !== "");
    if (why !== undefined) {
      release();
      return { said: why };
    }
    let merged;
    try {
      merged = await ask(REPOSITORY_APP.pullMerge(system.repository, job.pr_number), { method: "PUT", body: JSON.stringify({ sha: d.head, merge_method: "squash" }) });
    } catch (error) {
      release();
      if (!(error instanceof HostError)) throw error;
      if (error.status === 409) return { said: "The branch changed while Seam was putting it live, so the host did not do it. Seam put nothing live." };
      if (error.status === 405) return { said: `${HOST} does not allow this now: the branch may have a conflict, a rule of your system may hold it, or your system may not allow a squash merge. Seam put nothing live.` };
      return { said: `${HOST} did not let Seam put this change live (${error.message}). Seam put nothing live.` };
    }
    if (merged.merged !== true) {
      release();
      return { said: `${HOST} did not put this change live. Seam put nothing live.` };
    }
    patch(ctx, job.id, { merging: 0, merged: { by: ctx.who, at: ctx.now, sha: d.head } });
    note(ctx.storage, system.id, ctx.who, `Approved and merged pull request #${job.pr_number} on ${HOST}.`, ctx.now);
    return { said: `Live: change #${job.pr_number} on ${HOST}.`, merged: true };
  } catch (error) {
    release();
    if (!(error instanceof HostError)) throw error;
    return { said: `${HOST} did not let Seam put this change live (${error.message}). Seam put nothing live.` };
  }
}
