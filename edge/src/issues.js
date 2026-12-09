// Incidents (SEAM-APP (4), JavaScript only): what Seam found, filed as an issue in the system's own
// repository when its owner asks, through Seam's application with a token of one repository that
// may write issues and nothing else (REPOSITORY_APP.fileIssue). One issue for one finding, never two:
// the finding is claimed before the host is asked, and keeps the issue's number once it is filed.
//
// The host's page D12 ("create an issue"): POST with a title and a body; 201 with its number; 410
// when issues are switched off for the repository. Its page D13: at most 80 requests that make
// content in a minute, so one press files at most FILE_ALL_MOST issues.

import { HOST, REPOSITORY_APP } from "./facts.js";
import { AccessGone, jobToken } from "./appauth.js";
import { askHost, HostError } from "./hostapp.js";
import { note } from "./model.js";
import { dateFormat } from "./py.js";

export const FILE_ALL_MOST = 10; // issues one press of "File every critical problem" files
export const CLAIM_MS = 2 * 60 * 1000; // a claim of a filing that never ended (the object stopped) may be taken again after this
const AGENT = "seam-control-plane";
const NAMES = { critical: "Critical", high: "High", moderate: "Moderate", low: "Low" };

// A text from outside (an advisory, the host) put into the issue's Markdown as plain words: no
// markup, no link of its own, no mention of anyone (an @ would notify a person or a team).
export function plain(text, most = 600) {
  const cut = oneLine(text, most);
  // O3 (SEAM-JOBS-1): "-", "." and "+" are not escaped, so a version reads "5.2.17". They start a list
  // only at the start of a line, and this text is one line put after a label, never at a line's start.
  // F1 (slice 2): "(" and ")" are not escaped either: they start markup only as a link's address right
  // after "]", and every "[" and "]" stays escaped, so no "](" of markup can form.
  return cut
    .replace(/[\\`*_{}[\]#!|<>~]/g, "\\$&")
    .replace(/@/g, "@⁠")
    .replace(/:\/\//g, ":⁠//")
    .replace(/(www)\./gi, "$1⁠.");
}

// Words from outside as one line, cut to `most`.
function oneLine(text, most) {
  const flat = String(text ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim();
  return flat.length > most ? `${flat.slice(0, most - 1)}…` : flat;
}

// Words from outside in the title of an issue or a pull request. A title is plain text on the host,
// never Markdown, so nothing is escaped there (plain() would show "CODE\_OF\_CONDUCT"); an @ still
// notifies nobody. Every title Seam sends goes through here.
export const titleText = (text, most) => oneLine(text, most).replace(/@/g, "@\u2060");

export const issueTitle = (finding) => titleText(`Seam: ${NAMES[finding.severity] ?? "Moderate"}: ${finding.title}`, 200);

// The incident in a founder's words: what, why, what to do, where, and how Seam knows. A secret's
// finding holds its kind and its file only: Seam never had its value.
export function issueBody(finding) {
  return [
    "**Seam found a security problem in this repository.**",
    "",
    `**What it is:** ${plain(finding.what)}`,
    "",
    `**Why it matters:** ${plain(finding.why)}`,
    "",
    `**What to do:** ${plain(finding.fix)}`,
    "",
    `**Where:** ${plain(finding.place || "what the system is built from", 300)}`,
    "",
    `**How serious:** ${NAMES[finding.severity] ?? "Moderate"}. Found by Seam in ${plain(finding.source, 200)}, first on ${dateFormat(new Date(finding.first_seen), "j M Y")}.`,
    "",
    "Seam looks again every day. It does not close this issue: a person does, once the fix is in.",
  ].join("\n");
}

// Claim the findings for filing, in one synchronous stretch: only a finding with no issue, and no
// filing under way, is claimed. Returns the claimed rows.
export function claimFindings(storage, systemId, ids, now) {
  const claimed = [];
  for (const id of ids) {
    const row = storage.one(
      "UPDATE finding SET issue_number = 0, issue_url = ? WHERE id = ? AND system_id = ? AND gone IS NULL AND repository_id IN (0, COALESCE((SELECT min(id) FROM system_repository WHERE system_id = ? AND removed IS NULL), 0)) AND (issue_number IS NULL OR (issue_number = 0 AND issue_url < ?)) RETURNING *",
      `filing:${String(now).padStart(15, "0")}`,
      id,
      systemId,
      systemId,
      `filing:${String(now - CLAIM_MS).padStart(15, "0")}`,
    );
    if (row !== null) claimed.push(row);
  }
  return claimed;
}

// File the claimed findings, one after another, with one token. Each filed one keeps its issue;
// each that was not is let go, and the words say why.
export async function fileIssues(ctx, system, claimed) {
  const release = (rows) => {
    for (const row of rows) ctx.storage.run("UPDATE finding SET issue_number = NULL, issue_url = '' WHERE id = ? AND issue_number = 0", row.id);
  };
  let token;
  try {
    token = await jobToken(ctx, { installation: system.installationId, repository: system.repository, permissions: REPOSITORY_APP.fileIssue });
  } catch (error) {
    release(claimed);
    if (error instanceof AccessGone) {
      ctx.storage.run("UPDATE system SET access_lost = ? WHERE id = ?", ctx.now, system.id);
      ctx.storage.run("UPDATE scan SET state = 'stopped', cursor = '{}' WHERE system_id = ?", system.id);
      note(ctx.storage, system.id, "Seam", `Seam's access to this repository was taken away on ${HOST}, so Seam stopped looking at it.`, ctx.now);
      return { filed: [], said: `Seam's access to this repository was taken away on ${HOST}, so nothing was filed.` };
    }
    if (!(error instanceof HostError)) throw error;
    return { filed: [], said: error.status === 422 ? `Seam may not open issues in this repository: on ${HOST}, its installation was not given that permission. Nothing was filed.` : `${HOST} did not let Seam file it (${error.message}). Nothing was filed; try again.` };
  }
  const filed = [];
  const headers = { Accept: REPOSITORY_APP.accept, Authorization: `Bearer ${token}`, "User-Agent": AGENT, "Content-Type": "application/json", [REPOSITORY_APP.apiVersion[0]]: REPOSITORY_APP.apiVersion[1] };
  for (let at = 0; at < claimed.length; at++) {
    const row = claimed[at];
    let answer;
    try {
      answer = await askHost(ctx.fetch, REPOSITORY_APP.issues(system.repository), { method: "POST", headers, body: JSON.stringify({ title: issueTitle(row), body: issueBody(row) }) }, { timeout: ctx.settings.SEAM_HOST_TIMEOUT_MS, most: 256 * 1024 });
    } catch (error) {
      release(claimed.slice(at));
      if (!(error instanceof HostError)) throw error;
      const words = error.status === 410 ? `Issues are switched off for this repository on ${HOST}, so Seam cannot file them there. You can turn them on in the repository's settings on ${HOST}.` : `${HOST} did not take the issue (${error.message}). Try again.`;
      return { filed, said: filed.length ? `${words} ${filed.length} filed before that.` : words };
    }
    const number = answer.number;
    if (!Number.isSafeInteger(number) || number <= 0) {
      release(claimed.slice(at));
      return { filed, said: `${HOST}'s answer gave no issue number. Look on ${HOST} before you try again: it may be there.` };
    }
    const url = REPOSITORY_APP.issuePage(system.repository, number); // the address Seam makes itself, never one the host's answer gives
    ctx.storage.run("UPDATE finding SET issue_number = ?, issue_url = ? WHERE id = ?", number, url, row.id);
    note(ctx.storage, system.id, ctx.who, `Filed issue #${number} on ${HOST}: ${String(row.title).slice(0, 200)}`, ctx.now);
    filed.push({ id: row.id, number, url });
  }
  return { filed, said: "" };
}
