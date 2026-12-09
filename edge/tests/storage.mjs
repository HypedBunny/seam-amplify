// The storage a test runs on: Node's SQLite by default, or, with SEAM_TEST_POSTGRES=1, a fresh schema
// of its own on the local Amplify backend (`aws amplifygen3 local run`), made by the same
// postgresStatements as the deployed baseline. SEAM_TEST_POSTGRES_URL names the local backend
// (default http://localhost:3001).
// Run it with `node --test --test-concurrency=1 ...`: the test files share one local database, and the timing test F5 of
// hosting/amplify/test/serve.test.js (the database lock's longest hold) fails when other files load that database.
//
// One test process holds ONE database connection: each test's storage is a view of it bound to the
// test's own schema, which it sets as the search path before a statement when another test's schema
// was the last one used. Every schema is dropped when the process ends.

import { openNode } from "../src/storage-node.js";

export const ON_POSTGRES = process.env.SEAM_TEST_POSTGRES === "1";
const BACKEND = process.env.SEAM_TEST_POSTGRES_URL ?? "http://localhost:3001";

const schemas = [];
let shared = null;
let current = null;

function bound(schema) {
  const use = () => {
    if (current !== schema) {
      shared.run(`SET search_path TO "${schema}"`);
      current = schema;
    }
  };
  return {
    kind: "postgres",
    all: (sql, ...values) => (use(), shared.all(sql, ...values)),
    one: (sql, ...values) => (use(), shared.one(sql, ...values)),
    run: (sql, ...values) => (use(), shared.run(sql, ...values)),
    transaction: (fn) => (use(), shared.transaction(fn)),
    close() {},
  };
}

export async function openTestStorage() {
  if (!ON_POSTGRES) return openNode();
  const { openPostgres } = await import("../src/storage-pg.js");
  const { postgresStatements } = await import("../src/storage-pg-schema.js");
  shared ??= await openPostgres({ backendUrl: BACKEND });
  const schema = `t_${process.pid}_${schemas.length}_${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
  shared.run(`CREATE SCHEMA "${schema}"`);
  for (const statement of postgresStatements(undefined, schema)) shared.run(statement);
  schemas.push(schema);
  return bound(schema);
}

// The names of the tables of a test's storage, on either database.
export function tableNames(storage) {
  return storage.kind === "postgres"
    ? storage.all("SELECT table_name AS name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' ORDER BY table_name")
    : storage.all("SELECT name FROM sqlite_master WHERE type = 'table'");
}

process.once("beforeExit", () => {
  if (shared === null) return;
  for (const schema of schemas.splice(0)) {
    try {
      shared.run(`DROP SCHEMA "${schema}" CASCADE`);
    } catch {}
  }
  try {
    shared.close();
  } catch {}
});

// The sorted names of a table's columns, on either database.
export function columnNames(storage, table) {
  const rows = storage.kind === "postgres"
    ? storage.all("SELECT column_name AS name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ?", table)
    : storage.all(`SELECT name FROM pragma_table_info('${table}')`);
  return rows.map((row) => row.name).sort();
}
