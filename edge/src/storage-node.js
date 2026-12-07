// The storage interface of storage.js on Node's own SQLite (node:sqlite), for the tests and for the
// comparison with Django. The Worker never loads this file: its storage is the Durable Object's.

import { DatabaseSync } from "node:sqlite";

export function openNode(path = ":memory:") {
  const db = new DatabaseSync(path);
  const statements = new Map();
  const prepared = (sql) => {
    let statement = statements.get(sql);
    if (statement === undefined) {
      statement = db.prepare(sql);
      statements.set(sql, statement);
    }
    return statement;
  };
  let depth = 0;
  return {
    all: (sql, ...values) => prepared(sql).all(...values),
    one: (sql, ...values) => prepared(sql).get(...values) ?? null,
    run: (sql, ...values) => {
      prepared(sql).run(...values);
    },
    transaction(fn) {
      if (depth > 0) throw new Error("a transaction inside a transaction: the Durable Object's storage does not nest them either");
      depth++;
      db.exec("BEGIN");
      try {
        const result = fn();
        if (result instanceof Promise) throw new Error("a transaction is synchronous");
        db.exec("COMMIT");
        return result;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      } finally {
        depth--;
      }
    },
    close: () => db.close(),
  };
}
