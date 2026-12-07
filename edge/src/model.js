// The rows of the control plane, read into plain objects, and the few writes that many places make.

import { isAccount } from "./facts.js";
import { pySlice } from "./py.js";
import { sha256Text } from "./sha256.js";

export const OWNER = "owner";
export const REVIEWER = "reviewer";
export const INVITED = "invited";
export const SETUP_TASK = "setup";
export const ROLE_NAMES = { owner: "Owner", reviewer: "Technical reviewer", invited: "Invited to one task" };

export function system(row) {
  if (row === null) return null;
  return {
    id: row.id,
    name: row.name,
    repository: row.repository,
    branch: row.branch,
    pairing: row.pairing,
    pairingDigest: row.pairing_digest,
    paired: row.paired,
    repositoryId: row.repository_id,
    created: row.created,
    removed: row.removed,
    progress: JSON.parse(row.progress),
    ledgerHead: row.ledger_head,
    ledgerLines: row.ledger_lines,
    ledgerKept: row.ledger_kept === 1,
    aiAccess: row.ai_access,
    setupVersion: Number(row.setup_version),
    via: row.via ?? "", // "app": it came in through Seam's application (SEAM-APP); "": the setup file's way
    installationId: row.installation_id ?? "",
    accessLost: row.access_lost ?? null,
  };
}

export function getSystem(storage, id) {
  return system(storage.one("SELECT * FROM system WHERE id = ?", id));
}

export function person(row) {
  return row === null ? null : { id: row.id, hostId: row.host_id, login: row.login, tour: row.tour ?? "", contactAsked: row.contact_asked ?? null };
}

// SEAM-ONBOARD-1: who signed in and when. A row of sign-in, and of a refused sign-in, is kept this
// long (the privacy policy says it); the refused list keeps at most REFUSED_MOST rows, so that a
// flood of accounts off the list cannot grow it. A step of the alarm, and each sign-in, tidy them.
// ponytail: the alarm runs only while a system is watched; with none, the next sign-in tidies.
// Upgrade: arm the alarm for the oldest row's end too.
export const SIGN_IN_KEEP_DAYS = 365;
export const REFUSED_MOST = 500;
export function tidySignIns({ storage, now }) {
  const before = now - SIGN_IN_KEEP_DAYS * 24 * 60 * 60 * 1000;
  storage.run("DELETE FROM sign_in WHERE at < ?", before);
  storage.run("DELETE FROM refused_sign_in WHERE at < ? OR id <= (SELECT id FROM refused_sign_in ORDER BY id DESC LIMIT 1 OFFSET ?)", before, REFUSED_MOST);
}

export function item(row) {
  return {
    id: row.id,
    systemId: row.system_id,
    key: row.key,
    stage: row.stage,
    question: row.question,
    choices: JSON.parse(row.choices),
    asked: row.asked,
    answer: row.answer,
    answeredBy: row.answered_by,
    answered: row.answered,
    applied: row.applied,
  };
}

// systems.models.note: one line of History.
export function note(storage, systemId, who, what, now, cost = 0) {
  storage.run("INSERT INTO event (system_id, at, who, what, cost) VALUES (?, ?, ?, ?, ?)", systemId, now, pySlice(who, 100), pySlice(what, 300), cost);
}

// The time as the runner's calls write it: "%Y-%m-%dT%H:%M:%SZ".
export function stamp(ms) {
  return new Date(ms).toISOString().slice(0, 19) + "Z";
}

const hex = (bytes) => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");

// systems.models.digest: SHA-256 of the code's UTF-8, in hex.
export async function digest(text) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

export async function digestBytes(bytes) {
  return hex(await crypto.subtle.digest("SHA-256", bytes));
}

// systems.models.new_code: secrets.token_urlsafe(32).
export function newCode(random) {
  const bytes = random(32, "code");
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

// views.relay_reviewers: each reviewer of the system, as an answered item the job reads (Changes
// cannot start without a named reviewer). Made once for each reviewer; the job reads it at its pull.
export const PLAN_REVIEWER = "plan.reviewer.";
export function relayReviewers(storage, systemId, now) {
  const reviewers = storage.all("SELECT membership.person_id, membership.since, person.login FROM membership JOIN person ON person.id = membership.person_id WHERE membership.system_id = ? AND membership.role = ? ORDER BY membership.id", systemId, REVIEWER);
  for (const one of reviewers) {
    if (!isAccount(one.login)) continue;
    const key = PLAN_REVIEWER + sha256Text(one.login).slice(0, 16);
    // get_or_create: looked for first, as Django does (an insert that is ignored would still use up an id)
    if (storage.one("SELECT id FROM item WHERE system_id = ? AND key = ?", systemId, key) !== null) continue;
    storage.run(
      "INSERT INTO item (system_id, key, stage, question, choices, asked, answer, answered_by, answered) VALUES (?, ?, 'plan', 'The technical reviewer', ?, ?, ?, ?, ?)",
      systemId,
      key,
      JSON.stringify([one.login]),
      now,
      one.login,
      one.person_id,
      one.since,
    );
  }
}
