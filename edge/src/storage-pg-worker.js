// The worker thread of storage-pg.js: it holds the one Postgres connection and runs one statement at a
// time for the main thread, which waits for it with Atomics.wait (storage-pg.js says why).
//
// signal[0]: 0 = no answer yet, 1 = an answer is on the port, 2 = this worker has died
// signal[1]: 1 = a request is on the port

import { workerData, receiveMessageOnPort } from "node:worker_threads";
import pg from "pg";

const { port, flag, schema, backendUrl, statementTimeoutMs, lockTimeoutMs } = workerData;
const signal = new Int32Array(flag);

const asNumber = (text) => {
  const n = Number(text);
  if (!Number.isSafeInteger(n) && !Number.isFinite(n)) throw new Error("a number from the database that JavaScript cannot hold");
  if (Number.isInteger(n) && !Number.isSafeInteger(n)) throw new Error("an integer from the database past 2^53");
  return n;
};
const types = {
  getTypeParser(oid, format) {
    if (oid === 20 || oid === 1700) return asNumber; // BIGINT, NUMERIC: numbers, as SQLite gives them
    if (oid === 16) return (text) => (text === "t" ? 1 : 0); // BOOLEAN: 1 or 0, as SQLite gives them
    return pg.types.getTypeParser(oid, format);
  },
};

let client = null;

async function connect() {
  const { createDatabaseConnector } = await import("@aws-amplifygen3/db-js");
  const config = await createDatabaseConnector(backendUrl ? { backendUrl } : undefined).pgConfig();
  const next = new pg.Client({ ...config, types });
  next.on("error", () => {
    if (client === next) client = null; // the relay closed the session: a new one on the next statement
  });
  await next.connect();
  await next.query(`SET search_path TO "${schema}"`);
  await next.query(`SET statement_timeout = ${Number(statementTimeoutMs)}`);
  await next.query(`SET lock_timeout = ${Number(lockTimeoutMs)}`); // 0: wait without end
  client = next;
}

async function run({ text, values }) {
  try {
    if (client === null) await connect();
    const result = await client.query(text, values);
    return { rows: result.rows };
  } catch (error) {
    if (/terminat|Connection terminated|ECONNRESET|closed/i.test(String(error?.message))) client = null;
    return { error: { message: String(error?.message ?? error), code: error?.code ?? null } };
  }
}

function answer(message) {
  port.postMessage(message);
  Atomics.store(signal, 0, 1);
  Atomics.notify(signal, 0);
}

try {
  await connect();
  port.postMessage({ ready: true });
  for (;;) {
    Atomics.wait(signal, 1, 0);
    Atomics.store(signal, 1, 0);
    const request = receiveMessageOnPort(port).message;
    if (request.close) {
      await client?.end().catch(() => {});
      answer({ rows: [] });
      break;
    }
    answer(await run(request));
  }
} catch (error) {
  port.postMessage({ died: String(error?.message ?? error) });
  Atomics.store(signal, 0, 2);
  Atomics.notify(signal, 0);
}
