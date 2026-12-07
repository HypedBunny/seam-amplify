// The one Durable Object that holds the whole control plane, and the storage interface of
// storage.js on its SQLite.
//
// The Worker's entry module makes the class from the provider's base class, so that this file
// imports nothing of the provider and runs under Node with a stand-in:
//
//     import { DurableObject } from "cloudflare:workers";
//     const ControlPlane = controlPlaneClass(DurableObject);   // hosting/front/src/front.js does this
//
// Every request is answered by `handle` (handle.js) with this object's storage, the Worker's
// values and secrets (`env`, as the settings), the clock, the random source and `fetch` of the runtime. One object holds the
// whole control plane, and its requests run one at a time between their awaits: every write of a
// request is made in a synchronous stretch, so nothing runs beside it (handle.js says how).

import { handle as defaultHandle } from "./handle.js";
import { changeDue, endLate, forgetChange, lockDue, stepChange } from "./jobs.js";
import { nextDue, runDue } from "./scan.js";
import { NotSetUp, readSettings } from "./settings.js";
import { migrate } from "./storage.js";
import { tidySignIns } from "./model.js";

// The storage interface on the Durable Object's SQL API (ctx.storage.sql and transactionSync).
export function durableStorage(storage) {
  const sql = storage.sql;
  return {
    all: (query, ...values) => sql.exec(query, ...values).toArray(),
    one: (query, ...values) => sql.exec(query, ...values).toArray()[0] ?? null,
    run: (query, ...values) => {
      sql.exec(query, ...values).toArray(); // consumed at once: a cursor kept across an await sees later writes
    },
    transaction: (fn) => storage.transactionSync(fn),
  };
}

export function randomBytes(length) {
  return crypto.getRandomValues(new Uint8Array(length));
}

// What answers every request when the database is newer than this code: after a going back
// across a migration (storage.js). Nothing is read or written; the newer version must come back.
export const OLDER = "This version of Seam is older than its database, so it serves nothing. Deploy the newer version again.";

// `values(env)` is what of the Worker's values the control plane is given (the entry gives only
// those it lists); by default all of them.
// The alarm's steps: the scans due, a lock job past its deadline (slice 2), one step of the one change
// job and one deletion at the AI provider (slice 3). Each runs in its own try, so that one step's
// failure stops neither the steps after it nor the rearm.
// ponytail: at most about 12 calls out beside the scans' 30; the free plan's 50 holds unless
// five lock jobs end late in the same alarm. Upgrade: give runDue's budget to the jobs too.
// SEAM-ONBOARD-1: the record of sign-ins past its keeping time goes too (each sign-in tidies it as well).
export const ALARM_STEPS = [runDue, endLate, stepChange, forgetChange, tidySignIns];
export async function alarmSteps(ctx, steps = ALARM_STEPS) {
  for (const step of steps) {
    try {
      await step(ctx);
    } catch (error) {
      if (!(error instanceof NotSetUp)) console.error(`Seam: a step of the alarm failed: ${error?.name}`);
    }
  }
}

export function controlPlaneClass(Base, handle = defaultHandle, values = (env) => env) {
  return class ControlPlaneEdge extends Base {
    constructor(ctx, env) {
      super(ctx, env);
      this.ctx = ctx;
      this.env = env;
      this.storage = durableStorage(ctx.storage);
      this.memory = {}; // what one object keeps between requests: the issuer's keys, the sessions' HMAC key
      // Only the Worker's entry reaches this object, and it sets the address and the protocol it saw.
      this.settings = Object.freeze({ ...values(env), SEAM_BEHIND_PROXY: "1" });
      this.older = false;
      this.armed = false;
      try {
        migrate(this.storage, Date.now()); // synchronous: no request is let in before it ends
      } catch (error) {
        if (!/older than the database/.test(error.message)) throw error;
        console.error(`Seam: ${error.message}`);
        this.older = true;
      }
    }

    async fetch(request) {
      if (this.older) {
        return new Response(OLDER, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
      }
      let woken = false;
      const answer = await handle(request, {
        storage: this.storage,
        settings: this.settings,
        clock: () => Date.now(),
        random: randomBytes,
        fetch: (...args) => fetch(...args),
        memory: this.memory,
        wake: () => {
          woken = true; // a scan was made due: the alarm is set after the request's writes
        },
      });
      // The alarm is set when a request made a scan due, and on the first request after this object
      // started: an alarm the provider gave up on (its six retries) is set again then.
      if (woken || !this.armed) {
        this.armed = true;
        await this.rearm();
      }
      return answer;
    }

    // SEAM-APP (3): the one alarm of this object is set to the earliest scan due (the provider's
    // page of alarms: one alarm at a time, setAlarm replaces it, at-least-once, retried only on an
    // uncaught error). Each alarm does bounded steps (scan.js, runDue) and is set again; an error is
    // caught and said, so the alarm is never left to the provider's six retries.
    async alarm() {
      if (this.older) return;
      try {
        const ctx = { storage: this.storage, settings: readSettings(this.settings), fetch: (...args) => fetch(...args), memory: this.memory, now: Date.now(), random: randomBytes };
        await alarmSteps(ctx);
      } catch (error) {
        if (!(error instanceof NotSetUp)) console.error(`Seam: a scan's step failed: ${error?.name}`);
      }
      await this.rearm();
    }

    async rearm() {
      const due = [nextDue(this.storage), lockDue(this.storage), changeDue(this.storage)].filter((at) => at !== null);
      const at = due.length ? Math.min(...due) : null;
      if (at === null) await this.ctx.storage.deleteAlarm();
      else await this.ctx.storage.setAlarm(Math.max(at, Date.now()));
    }
  };
}
