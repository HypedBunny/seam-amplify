// The ledger head that the control plane keeps, so that a rewrite of the record is noticed:
// control/api/record.py, rule by rule, with its words. Every function here is synchronous and runs
// inside the request's one transaction.

import { BRANCH, RUN } from "./documents.js";
import { PRIVATE } from "./facts.js";

export const ITEM = "record."; // the key of every item that this module raises; one is open at a time
export const STAGE = "check-up";
export const ACCEPT = "Accept the record as it is now";
export const SURE = "sure";
export const GIVES_UP =
  "If you accept, Seam lets go of the record it saw before and starts again from the record as it is now. Seam can then no longer tell you whether anything up to today was changed or removed. Accept only if you know who changed the record, and why.";
const SEEN = "Someone has looked";
export const JOB = "Seam's job";
const STOPPED = "Seam did not take the job's result. This needs you: see the system's home.";

const lines = (count) => `${count} line${count === 1 ? "" : "s"}`;
const refusal = (status, error, question, choice) => ({ status, error, question, choice });

function namesHead(system, visibility, head, count, kept, document) {
  if (document.ledger !== head) {
    return refusal(400, "the document does not name the ledger head that the call carries", "Seam's job sent a result that does not belong to the record it named. Seam did not take it, and shows what it had before. Someone technical should look at the job's log.", SEEN);
  }
  return null;
}

function publicKeepsNone(system, visibility, head, count, kept) {
  if (kept === BRANCH && !PRIVATE.includes(visibility)) return refusal(409, "a repository that everyone can read keeps no record branch", "", "");
  return null;
}

function staysOnTheBranch(system, visibility, head, count, kept) {
  if (system.ledgerKept && kept === RUN) {
    return refusal(409, "this system keeps its record on a branch, and the call says that it kept none", "Seam's job used to keep its record in your repository. This time it kept none, and started a new one that lasts for one run. The setup file may no longer let the job save its record, or the repository may now be public. Seam did not take the result. Accept only if you know why.", ACCEPT);
  }
  return null;
}

function neverShorter(system, visibility, head, count, kept) {
  if (system.ledgerKept && kept === BRANCH && count < system.ledgerLines) {
    return refusal(409, "the ledger is shorter than the one the control plane holds", `The record in your repository is shorter than the one Seam saw last: ${lines(count)} now, ${system.ledgerLines} then. Someone rewrote or removed the branch that holds it. Seam did not take the result. Accept only if you know why.`, ACCEPT);
  }
  return null;
}

function sameLengthSameHead(system, visibility, head, count, kept) {
  if (system.ledgerKept && kept === BRANCH && count === system.ledgerLines && head !== system.ledgerHead) {
    return refusal(409, "the ledger has the length that the control plane holds, and another head", `The record in your repository is not the one Seam saw last: it has the same ${lines(count)}, and its last line is another. Someone rewrote the branch that holds it. Seam did not take the result. Accept only if you know why.`, ACCEPT);
  }
  return null;
}

function goesOnFromTheHeldLine(system, visibility, head, count, kept, document, held) {
  const same = held !== null && held[0] === system.ledgerLines && held[1] === system.ledgerHead;
  if (system.ledgerKept && kept === BRANCH && count > system.ledgerLines && !same) {
    const n = system.ledgerLines;
    return refusal(409, "the ledger does not go on from the line that the control plane holds", `The record in your repository does not go on from the one Seam saw last. It is longer now, and its first ${n} line${n === 1 ? "" : "s"} are not the ${n} that Seam saw: something in them was changed or removed. Someone rewrote the branch that holds it. Seam did not take the result. Accept only if you know why.`, ACCEPT);
  }
  return null;
}

// Each rule alone refuses one thing; a break test takes one out of this list.
export const RULES = [namesHead, publicKeepsNone, staysOnTheBranch, neverShorter, sameLengthSameHead, goesOnFromTheHeldLine];

export function holds(system) {
  return system.ledgerKept ? { lines: system.ledgerLines, head: system.ledgerHead } : null;
}

export function judge(system, visibility, head, count, kept, document, held, rules = RULES) {
  for (const rule of rules) {
    const refused = rule(system, visibility, head, count, kept, document, held);
    if (refused !== null) return refused;
  }
  return null;
}
