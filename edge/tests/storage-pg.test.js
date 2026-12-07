// The Postgres storage (storage-pg.js) and its schema (storage-pg-schema.js). These run without a
// database; the whole suite runs on Postgres with SEAM_TEST_POSTGRES=1 (tests/storage.mjs).

import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { MIGRATIONS } from "../src/storage.js";
import { BASELINE_LAST, baselineFile, migrationFile, postgresStatements } from "../src/storage-pg-schema.js";
import { REWRITES, toPostgres } from "../src/storage-pg.js";

const ROOT = new URL("../../", import.meta.url);
const SRC = new URL("../src/", import.meta.url);

test("the baseline in migrations/ is the schema made from MIGRATIONS; break: a changed migration makes another file", () => {
  const files = readdirSync(new URL("migrations/", ROOT)).filter((name) => /^\d{14}_seam_baseline\.sql$/.test(name));
  assert.equal(files.length, 1);
  assert.equal(readFileSync(new URL(`migrations/${files[0]}`, ROOT), "utf8").replace(/\r\n/g, "\n"), baselineFile());
  const changed = MIGRATIONS.map((m) => (m.number === 7 ? { ...m, statements: [...m.statements, "CREATE INDEX extra ON person (login)"] } : m));
  assert.notEqual(baselineFile(changed), baselineFile()); // break
});

test("the schema holds no SQLite-only text, keeps SQLite's types and order, and shuts the Data API out of every table", () => {
  const sql = postgresStatements().join("\n");
  assert.doesNotMatch(sql, /AUTOINCREMENT|INSERT OR|json_|PRAGMA/);
  assert.doesNotMatch(sql, /\bINTEGER\b/);
  assert.doesNotMatch(sql, /\bTEXT\b(?! COLLATE "C")/);
  const tables = [...sql.matchAll(/^CREATE TABLE "public"\.(\w+)/gm)].map((m) => m[1]);
  assert.ok(tables.includes("migration") && tables.includes("person") && tables.includes("job"));
  for (const table of tables) assert.match(sql, new RegExp(`ALTER TABLE "public"\\.${table} ENABLE ROW LEVEL SECURITY`));
  assert.doesNotMatch(sql, /\bGRANT\b|CREATE POLICY/); // only the server's admin role reads them
  const recorded = [...sql.matchAll(/INSERT INTO "public"\.migration \(number, about, applied\) VALUES \((\d+),/g)].map((m) => Number(m[1]));
  assert.deepEqual(recorded, MIGRATIONS.map((m) => m.number)); // migrate() finds nothing to do
  assert.throws(() => postgresStatements(undefined, 'x"; DROP'), /plain schema name/); // break: a schema name is never text of a request
});

test("placeholders are numbered and the SQLite-only fragments are rewritten", () => {
  assert.equal(toPostgres("SELECT a FROM t WHERE b = ? AND c = ?"), "SELECT a FROM t WHERE b = $1 AND c = $2");
  assert.equal(
    toPostgres("UPDATE item SET applied = ? WHERE key IN (SELECT value FROM json_each(?))"),
    "UPDATE item SET applied = $1 WHERE key IN (SELECT value FROM jsonb_array_elements_text($2::jsonb))",
  );
  assert.match(toPostgres("UPDATE job SET target = ?, detail = json_set(detail, '$.issue', ?) WHERE id = ?"), /jsonb_set\(detail::jsonb, '\{issue\}', coalesce\(to_jsonb\(\$2::bigint\)/);
});

test("every SQLite JSON function in edge/src has its rewrite; break: one without is found", () => {
  const covered = (fragment) => REWRITES.some(([from]) => from.includes(fragment));
  const missing = [];
  for (const name of readdirSync(SRC).filter((n) => n.endsWith(".js") && n !== "static.js" && !n.startsWith("storage-pg"))) {
    const text = readFileSync(new URL(name, SRC), "utf8");
    for (const m of text.matchAll(/json_(?:each|set|extract|insert|replace|remove|array|object|group_array|group_object|tree|type|valid|quote|patch)\([^)]*\)/g)) {
      if (!covered(m[0])) missing.push(`${name}: ${m[0]}`);
    }
  }
  assert.deepEqual(missing, []);
  assert.equal(covered("json_extract(detail, '$.x')"), false); // break
});

test("each migration after the baseline has its own file in migrations/, made from MIGRATIONS; break: a changed one differs", () => {
  const folder = new URL("migrations/", ROOT);
  const files = readdirSync(folder).filter((name) => /^\d{14}_[a-z0-9_]+\.sql$/.test(name)).map((name) => readFileSync(new URL(name, folder), "utf8").replaceAll("\r\n", "\n"));
  for (const migration of MIGRATIONS.filter((m) => m.number > BASELINE_LAST)) {
    const mine = files.filter((text) => text.startsWith(`-- Seam migration ${migration.number} `));
    assert.equal(mine.length, 1, `migration ${migration.number}`);
    assert.equal(mine[0], migrationFile(migration));
    assert.notEqual(migrationFile({ ...migration, statements: [...migration.statements, "CREATE INDEX x ON person (login)"] }), mine[0]); // break
  }
});
