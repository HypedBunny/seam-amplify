// The storage interface of storage.js on Postgres: the platform's database (AWS Amplify's backend).
//
// storage.js is synchronous by design (every write of a request in one synchronous stretch), and so
// are its 194 callers. A Postgres client is not. So the client lives in a worker thread
// (storage-pg-worker.js), and each call here posts the statement and waits for the answer with
// Atomics.wait. Nothing else of the control plane changes.
//
// ponytail: each call blocks this thread for one round trip to the database (about 2 ms on Amplify,
// measured 2026-12-07), and a page makes at most a few dozen. Upgrade path: an asynchronous storage
// interface, one module at a time.
//
//   const storage = await openPostgres({ schema: "public" });
//   storage.all(sql, ...values) / one / run / transaction(fn) / close()
//
// The SQL is the same text as on SQLite. Two things are rewritten here: `?` becomes `$1`, `$2`, ...
// (every statement is a constant of edge/src, so no `?` is inside a string literal), and the few
// SQLite-only fragments in REWRITES. A BigInt value is sent as text.

import { Worker, MessageChannel, receiveMessageOnPort } from "node:worker_threads";

// ponytail: a table of exact fragments, not a parser. A SQLite JSON function in edge/src without its
// line here fails edge/tests/storage-pg.test.js.
export const REWRITES = [
  ["SELECT value FROM json_each(?)", "SELECT value FROM jsonb_array_elements_text(?::jsonb)"],
  // jsonb_set with a NULL value gives NULL, where SQLite's json_set writes a JSON null.
  ["json_set(detail, '$.issue', ?)", "jsonb_set(detail::jsonb, '{issue}', coalesce(to_jsonb(?::bigint), 'null'::jsonb))::text"],
];

export function toPostgres(sql) {
  let text = sql;
  for (const [from, to] of REWRITES) text = text.replaceAll(from, to);
  let n = 0;
  return text.replace(/\?/g, () => `$${++n}`);
}

function toValue(value) {
  if (value === undefined) throw new TypeError("a value of a statement is undefined");
  return typeof value === "bigint" ? value.toString() : value;
}

const WAIT_MS = 30_000;

export async function openPostgres({ schema = "public", backendUrl = undefined, statementTimeoutMs = 25_000, lockTimeoutMs = 0 } = {}) {
  const flag = new SharedArrayBuffer(8);
  const signal = new Int32Array(flag);
  const { port1, port2 } = new MessageChannel();
  const worker = new Worker(new URL("./storage-pg-worker.js", import.meta.url), {
    workerData: { port: port2, flag, schema, backendUrl, statementTimeoutMs, lockTimeoutMs },
    transferList: [port2],
    execArgv: [], // a worker inherits the process's flags, and refuses some (--input-type)
  });

  // The worker connects first; nothing is asked of it before it says it is ready, because a first
  // call that blocks this thread before the worker runs never returns.
  await new Promise((resolve, reject) => {
    port1.once("message", (message) => (message.ready ? resolve() : reject(new Error(`the database worker died: ${message.died}`))));
    worker.once("error", reject);
  });
  port1.removeAllListeners("message");
  port1.unref();
  worker.unref();

  let dead = null;
  function ask(request) {
    if (dead) throw new Error(`the database worker died: ${dead}`);
    Atomics.store(signal, 0, 0);
    port1.postMessage(request);
    Atomics.store(signal, 1, 1);
    Atomics.notify(signal, 1);
    if (Atomics.wait(signal, 0, 0, WAIT_MS) === "timed-out") throw new Error(`the database did not answer in ${WAIT_MS / 1000} seconds`);
    const reply = receiveMessageOnPort(port1)?.message;
    if (Atomics.load(signal, 0) === 2 || reply?.died) {
      dead = reply?.died ?? "unknown";
      throw new Error(`the database worker died: ${dead}`);
    }
    if (reply.error) {
      const error = new Error(reply.error.message);
      error.code = reply.error.code;
      throw error;
    }
    return reply.rows;
  }

  const query = (sql, values) => ask({ text: toPostgres(sql), values: values.map(toValue) });
  let depth = 0;
  return {
    kind: "postgres",
    all: (sql, ...values) => query(sql, values),
    one: (sql, ...values) => query(sql, values)[0] ?? null,
    run: (sql, ...values) => {
      query(sql, values);
    },
    transaction(fn) {
      if (depth > 0) throw new Error("a transaction inside a transaction: the Durable Object's storage does not nest them either");
      depth++;
      query("BEGIN", []);
      try {
        const result = fn();
        if (result instanceof Promise) throw new Error("a transaction is synchronous");
        query("COMMIT", []);
        return result;
      } catch (error) {
        query("ROLLBACK", []);
        throw error;
      } finally {
        depth--;
      }
    },
    close() {
      if (!dead) ask({ close: true });
      dead = "closed";
    },
  };
}
