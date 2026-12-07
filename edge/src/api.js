// The runner's five calls: control/api/calls.py (admission), views.py (the calls), tokens.py (the
// counts and the token noted as used). runner/plane/README.md fixes the wire format.
//
// A call is answered in two parts. First everything that waits (`prepareCall`): the body is read,
// the token's signature checked against the issuer's keys, and the digests worked out. Then,
// synchronously and so with nothing beside it, what Django does in its order: the call's count in
// the rate limit and the token noted as used, each kept even when the call fails later, and then
// the call itself, in one transaction of its own.

import * as documents from "./documents.js";
import { jobIdentity, SETUP_PATH } from "./facts.js";
import { digest, digestBytes, getSystem, item as itemRow, note, relayReviewers, stamp } from "./model.js";
import { pyLen, pySlice, pyStrip } from "./py.js";
import { canonical, decodeBytes, isDict, isInt, isStr, parse } from "./pyjson.js";
import * as record from "./record.js";
import { dollars } from "./result.js";
import { checkToken, KeysUnavailable, TokenRefused } from "./tokens.js";
import { counted, json } from "./web.js";

export const WIRE = 2;
export const MAX_BODY = 2 * 1024 * 1024;
export const PATHS = { pair: "/runner/v1/pair", pull: "/runner/v1/pull", publish: "/runner/v1/publish", progress: "/runner/v1/progress", ask: "/runner/v1/ask" };
const JOB = record.JOB;
const STOPS_NOTED = ["safety-net", "plan"]; // views.STOPS_NOTED: stages whose stop History keeps

const answer = (status, fields = {}) => json(status, { ok: status === 200, ...fields });
export const refuse = (status, why) => answer(status, { error: why });

// tokens.count: one call of `who` in this window, in a transaction of its own. True past the limit.
export function overLimit(storage, settings, who, now) {
  const period = Math.floor(now / 1000 / settings.SEAM_RATE_WINDOW);
  const key = pySlice(who, 255);
  const used = storage.transaction(() => {
    const bumped = storage.one("UPDATE rate_count SET used = used + 1 WHERE key = ? AND period = ? RETURNING used", key, period);
    if (bumped !== null) return bumped.used;
    storage.run("DELETE FROM rate_count WHERE period < ?", period - 1); // the counts of windows that have ended
    storage.run("INSERT INTO rate_count (key, period, used) VALUES (?, ?, 1)", key, period);
    return 1;
  });
  return used > settings.SEAM_RATE_CALLS;
}

// tokens.once: note the token as used; false when it was noted before.
export function once(storage, settings, jti, expires, now) {
  return storage.transaction(() => {
    storage.run("DELETE FROM seen_token WHERE expires < ?", now - (2 * settings.SEAM_TOKEN_LEEWAY + 60) * 1000);
    if (storage.one("SELECT id FROM seen_token WHERE jti = ?", jti) !== null) return false;
    storage.run("INSERT INTO seen_token (jti, expires) VALUES (?, ?)", jti, expires * 1000);
    return true;
  });
}

function repositoryKey(claims) {
  const one = claims.repository;
  return isStr(one) && one.length > 0 && pyLen(one) <= 200 ? `repository:${one.toLowerCase()}` : "";
}

// The views: each takes the storage, the system, the job, the call and the time, and gives an answer.
const VIEWS = {
  pair: {
    fields: [],
    paired: false,
    run(storage, system, job, call, now) {
      const won = storage.one("UPDATE system SET paired = ?, repository_id = ? WHERE id = ? AND paired IS NULL RETURNING id", now, job.repositoryId, system.id);
      if (won === null) return refuse(409, "this pairing code was used before");
      storage.run("INSERT INTO work (system_id, job, asked) VALUES (?, ?, ?)", system.id, documents.QUICK, now);
      note(storage, system.id, JOB, "The setup file was committed. Seam's job is paired with the repository.", now);
      return answer(200, { system: system.name });
    },
  },
  pull: {
    fields: ["done"],
    optional: ["setup"],
    run(storage, system, job, call, now) {
      const applied = documents.done(call.done);
      const setup = Object.hasOwn(call, "setup") ? documents.setupVersion(call.setup) : 0; // the setup file's version: a page tells a repository with an earlier one
      if (setup !== system.setupVersion) storage.run("UPDATE system SET setup_version = ? WHERE id = ?", setup, system.id);
      if (storage.one("SELECT id FROM document WHERE system_id = ? AND kind IN (?, ?)", system.id, documents.PLAN_QUOTE, documents.PLAN) !== null) {
        relayReviewers(storage, system.id, now); // from the Plan on, the reviewer goes to the job as an answer: Changes cannot start without one
      }
      if (applied.length) {
        storage.run("UPDATE item SET applied = ? WHERE system_id = ? AND key IN (SELECT value FROM json_each(?)) AND applied IS NULL AND answer != ''", now, system.id, JSON.stringify(applied));
      }
      const work = storage.all("SELECT job, asked FROM work WHERE system_id = ? AND done IS NULL ORDER BY asked, id", system.id).map((one) => ({ job: one.job, asked: stamp(one.asked) }));
      const waiting = storage.all(
        "SELECT item.key, item.answer, item.answered, person.login FROM item LEFT JOIN person ON person.id = item.answered_by WHERE item.system_id = ? AND item.applied IS NULL AND item.answer != '' ORDER BY item.answered, item.id",
        system.id,
      );
      const answers = waiting.map((one) => ({ item: one.key, answer: one.answer, by: one.login ?? "", at: stamp(one.answered) }));
      return answer(200, { work, answers, ledger: record.holds(system) });
    },
  },
  progress: {
    fields: ["progress"],
    run(storage, system, job, call, now) {
      const said = documents.progress(call.progress);
      storage.run("UPDATE system SET progress = ? WHERE id = ?", JSON.stringify({ ...said, at: stamp(now) }), system.id);
      if (said.failed === true && STOPS_NOTED.includes(said.stage)) {
        // A later stage that stopped is kept in History, once, in the job's words.
        const last = storage.one("SELECT what FROM event WHERE system_id = ? ORDER BY at DESC, id DESC LIMIT 1", system.id);
        if (last === null || last.what !== said.step) note(storage, system.id, JOB, said.step, now);
      }
      return answer(200);
    },
  },
  ask: {
    fields: ["item"],
    run(storage, system, job, call, now, settings) {
      const said = documents.item(call.item);
      const there = storage.one("SELECT id FROM item WHERE system_id = ? AND key = ?", system.id, said.id) !== null;
      if (!there && storage.one("SELECT count(*) AS open FROM item WHERE system_id = ? AND answer = ''", system.id).open >= settings.SEAM_MAX_OPEN_ITEMS) {
        return refuse(429, "too many questions are open for this system");
      }
      if (!there) {
        storage.run("INSERT INTO item (system_id, key, stage, question, choices, asked) VALUES (?, ?, ?, ?, ?, ?)", system.id, said.id, said.stage, said.question, JSON.stringify(said.choices), now);
        note(storage, system.id, JOB, "Seam's job asked a question that needs you.", now);
      }
      return answer(200);
    },
  },
  publish: {
    fields: ["ledger", "document"],
    run(storage, system, job, call, now, settings, prepared, rules) {
      const { head, lines, kept, held } = documents.ledger(call.ledger);
      const notes = {};
      const document = documents.document(call.document, notes);
      const refused = record.judge(system, job.visibility, head, lines, kept, document, held, rules);
      if (refused === null && !take(storage, system, head, lines, kept)) {
        return refuse(409, "another call changed what the control plane holds of the ledger; try again at the next start");
      }
      if (refused !== null) {
        needsYou(storage, system, refused, now);
        return refuse(refused.status, refused.error);
      }
      // A lone surrogate (a text of the settings file may hold one) is kept as its escape: the storage
      // keeps UTF-8, which cannot hold it, and Django's JSON field keeps it the same way.
      const text = notes.sorted && prepared.documentText !== null ? prepared.documentText : canonical(document).replace(/\p{Cs}/gu, (one) => "\\u" + one.charCodeAt(0).toString(16).padStart(4, "0"));
      const last = storage.one("SELECT body FROM document WHERE system_id = ? AND kind = ?", system.id, document.kind);
      if (last === null || last.body !== text) {
        storage.run(
          "INSERT INTO document (system_id, kind, body, plain, received) VALUES (?, ?, ?, ?, ?) ON CONFLICT (system_id, kind) DO UPDATE SET body = excluded.body, plain = excluded.plain, received = excluded.received",
          system.id,
          document.kind,
          text,
          prepared.plain ? 1 : 0,
          now,
        );
      }
      if (last === null || withoutHead(last.body) !== withoutHead(text)) {
        // the same result under a later head is no news
        if (document.kind === documents.PLAN_QUOTE) {
          note(storage, system.id, JOB, document.calls ? `The plan's five tests are worked out by code, with no AI. The plan's AI costs ${dollars(document.low)} to ${dollars(document.high)}.` : "The plan's five tests are worked out by code, with no AI.", now);
        } else if (document.kind === documents.PLAN) {
          const parts = document.parts.length;
          note(storage, system.id, JOB, `The plan is made: ${parts} part${parts === 1 ? "" : "s"}, up to ${dollars(document.statement.ai.high)} of AI for its steps. AI so far for the plan ${dollars(document.cost.spent)}, paid to your AI provider.`, now, 0);
        } else if (document.kind === documents.QUOTE) {
          note(storage, system.id, JOB, `The price of the full check-up is worked out: ${dollars(document.low)} to ${dollars(document.high)} of AI. Nothing is spent before you start it.`, now);
        } else if (document.kind === documents.NET_QUOTE) {
          note(storage, system.id, JOB, `The price of the safety net is worked out: ${dollars(document.low)} to ${dollars(document.high)} of AI. Nothing is spent before you start it.`, now);
        } else if (document.kind === documents.NET_RECIPE) {
          note(storage, system.id, JOB, document.text ? "Seam wrote how to start your system for the safety net. It waits for you to add the file." : "Seam cannot start this kind of system by itself yet. The Safety net page says what it needs.", now);
        } else if (document.kind === documents.NET) {
          const started = !document.started.ok ? "did not start" : document.started.assisted.length ? "started with help" : "started by itself";
          note(storage, system.id, JOB, `The safety net is recorded: the system ${started}; ${document.cases.kept} test cases held in ${document.runs} runs. AI cost ${dollars(document.cost.spent)}, paid to your AI provider.`, now, Number(document.cost.spent));
        } else if (document.kind === documents.FULL) {
          const count = document.risks.length;
          note(storage, system.id, JOB, `The full check-up is done: ${count} risk${count === 1 ? "" : "s"}. AI cost ${dollars(document.cost.spent)}, paid to your AI provider.`, now, Number(document.cost.spent));
        } else {
          const count = document.findings.length;
          note(storage, system.id, JOB, `The quick check is done: ${count} finding${count === 1 ? "" : "s"}. No AI was used.`, now);
        }
      }
      storage.run("UPDATE work SET done = ? WHERE system_id = ? AND job = ? AND done IS NULL", now, system.id, document.kind);
      return answer(200, { digest: prepared.bodyDigest });
    },
  },
};

// A document's canonical text without its "ledger": what it says (views._said). In a document that
// passed, the only "ledger" key that can stand for a hash is the top one.
function withoutHead(text) {
  return text.replace(/(^\{|,)"ledger":"[0-9a-f]{64}"(,?)/, (whole, before, after) => (before === "{" ? "{" : after ? "," : ""));
}

// record.take: keep the new head only if the system still holds what judge saw.
function take(storage, system, head, lines, kept) {
  const kept2 = system.ledgerKept || kept === documents.BRANCH ? 1 : 0;
  return (
    storage.one(
      "UPDATE system SET ledger_head = ?, ledger_lines = ?, ledger_kept = ?, progress = '{}' WHERE id = ? AND ledger_head = ? AND ledger_lines = ? AND ledger_kept = ? RETURNING id",
      head,
      lines,
      kept2,
      system.id,
      system.ledgerHead,
      system.ledgerLines,
      system.ledgerKept ? 1 : 0,
    ) !== null
  );
}

// record.needs_you: put the refusal before the owner, once.
function needsYou(storage, system, refused, now) {
  if (!refused.question) return;
  storage.run("UPDATE system SET progress = ? WHERE id = ?", JSON.stringify({ stage: record.STAGE, step: "Seam did not take the job's result. This needs you: see the system's home.", counts: {}, failed: true, at: stamp(now) }), system.id);
  const mine = storage.all("SELECT answer FROM item WHERE system_id = ? AND substr(key, 1, 7) = ?", system.id, record.ITEM);
  if (mine.some((one) => one.answer === "")) return;
  storage.run("INSERT INTO item (system_id, key, stage, question, choices, asked) VALUES (?, ?, ?, ?, ?, ?)", system.id, `${record.ITEM}${mine.length + 1}`, record.STAGE, refused.question, JSON.stringify([refused.choice]), now);
  note(storage, system.id, JOB, "Seam did not take a result from its job: the record is not the one Seam saw last. This needs you.", now);
}

// record.answered: the owner's answer to an item of the record. Applied here and now, relayed to nobody.
export function recordAnswered(storage, system, item, choice, who, now) {
  storage.run("UPDATE item SET applied = ? WHERE id = ?", now, item.id);
  if (choice !== record.ACCEPT) {
    note(storage, system.id, who, "Said that someone has looked at the result that Seam did not take.", now);
    return;
  }
  const before = `${system.ledgerLines} line${system.ledgerLines === 1 ? "" : "s"} ending in ${system.ledgerHead.slice(0, 12)}`;
  storage.run("UPDATE system SET ledger_head = '', ledger_lines = 0, ledger_kept = 0, progress = '{}' WHERE id = ?", system.id);
  note(storage, system.id, who, `Accepted the record as it is now, on purpose. Seam held ${before} and has let go of it: Seam can no longer say whether anything up to now was changed or removed. It starts again from what the job publishes next.`, now);
}

// Where the call's document stands in a body that came in the form JSON.stringify writes: then the
// text is kept as it came, and nothing writes it again.
function documentText(text, call) {
  try {
    return documentSlice(text, call);
  } catch {
    return null; // a part nested deeper than JSON.stringify's stack: the document is written again
  }
}

function documentSlice(text, call) {
  const keys = Object.keys(call);
  const at = keys.indexOf("document");
  if (at < 0 || !isDict(call.document)) return null;
  const part = (key) => `${JSON.stringify(key)}:${JSON.stringify(call[key])}`;
  const before = "{" + keys.slice(0, at).map(part).join(",") + (at > 0 ? "," : "") + '"document":';
  const after = (at < keys.length - 1 ? "," : "") + keys.slice(at + 1).map(part).join(",") + "}";
  if (!text.startsWith(before) || !text.endsWith(after)) return null;
  return text.slice(before.length, text.length - after.length);
}

// The part of a call that waits. Returns the synchronous rest: (storage) -> answer.
// `deps` holds what the call needs, and the guards themselves, so that a break test can take one
// out: `verify` (the signature), `claimRules`, `once`, `jobIdentity`, `rules` (the record's).
export async function prepareCall(request, name, deps) {
  const { settings, now, memory, fetcher, verify, rules, claimRules } = deps;
  const noteOnce = deps.once ?? once;
  const identityOf = deps.jobIdentity ?? jobIdentity;
  if (request.method !== "POST") return () => refuse(405, "a call is a POST");
  const raw = request.body;
  if (request.bodyTooBig || raw.length > MAX_BODY) return () => refuse(413, "the body is too large");
  // The free plan's bound: a document that Seam could not then show is not stored (settings.js).
  const most = settings.SEAM_MAX_DOCUMENT_BYTES;
  if (name === "publish" && most !== null && raw.length > most) return () => refuse(413, `this result is too large for the plan this Seam runs on: ${raw.length} bytes, at most ${most}`);
  // The limit counts a valid token's repository; a call without one counts its caller's address.
  const address = `address:${counted(request.remote)}`;
  const limited = (storage, who) => (overLimit(storage, settings, who, now) ? refuse(429, "too many calls; wait a minute") : null);
  const authorization = request.headers.get("authorization") ?? "";
  const space = authorization.indexOf(" ");
  const scheme = space < 0 ? authorization : authorization.slice(0, space);
  const token = space < 0 ? "" : authorization.slice(space + 1);
  if (scheme !== "Bearer" || pyStrip(token) === "") return (storage) => limited(storage, address) ?? refuse(401, "the call carries no identity token");
  let claims;
  try {
    claims = await checkToken(pyStrip(token), { settings, memory, fetcher, now, verify, rules: claimRules });
  } catch (error) {
    if (error instanceof KeysUnavailable) return () => refuse(503, "the issuer's keys could not be read; try again");
    if (error instanceof TokenRefused) return (storage) => limited(storage, address) ?? refuse(401, error.message);
    throw error;
  }
  // Worked out now, used below in Django's order: the call, the pairing code's digest, the body's digest.
  let call = null;
  let plain = false;
  let text = null;
  try {
    text = decodeBytes(raw);
    const read = parse(text);
    call = read.value;
    plain = read.plain;
  } catch {
    call = null;
  }
  const pairing = isDict(call) ? call.pairing : undefined;
  const pairingDigest = isStr(pairing) ? await digest(pairing) : null;
  const prepared = {
    plain,
    documentText: plain && name === "publish" && isDict(call) ? documentText(text, call) : null,
    bodyDigest: name === "publish" ? await digestBytes(raw) : null,
  };
  return (storage) => {
    const repository = repositoryKey(claims);
    const over = limited(storage, repository || address);
    if (over !== null) return over;
    if (!noteOnce(storage, settings, claims.jti, Number(claims.exp), now)) return limited(storage, address) ?? refuse(401, "the token was used before");
    let job;
    try {
      job = identityOf(claims);
    } catch (error) {
      return limited(storage, address) ?? refuse(401, error.message);
    }
    if (!isDict(call) || !isInt(call.wire) || call.wire != WIRE) return refuse(400, "the body is not a call of this wire format");
    if (!isStr(pairing) || pairing.length === 0 || pyLen(pairing) > 200) return refuse(400, "the body carries no pairing code");
    const found = storage.one("SELECT id FROM system WHERE pairing_digest = ? AND removed IS NULL", pairingDigest);
    const system = found === null ? null : getSystem(storage, found.id);
    const fits =
      system !== null &&
      job.repository.toLowerCase() === system.repository.toLowerCase() &&
      job.branch === system.branch &&
      job.workflow === SETUP_PATH &&
      (system.paired === null || job.repositoryId === system.repositoryId);
    if (!fits) return refuse(403, "the pairing code does not fit the token's repository, branch and setup file");
    const view = VIEWS[name];
    const keys = Object.keys(call).filter((key) => !(view.optional ?? []).includes(key));
    const wanted = ["wire", "pairing", ...view.fields];
    if (keys.length !== wanted.length || !wanted.every((key) => keys.includes(key))) return refuse(400, "the body has other fields than this call takes");
    if (view.paired !== false && system.paired === null) return refuse(409, "this repository has not paired yet");
    try {
      return storage.transaction(() => view.run(storage, system, job, call, now, settings, prepared, rules));
    } catch (error) {
      if (error instanceof documents.BadShape) return refuse(400, `the body has another shape (${error.message})`);
      throw error;
    }
  };
}

export { itemRow };
