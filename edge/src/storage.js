// The control plane's storage: one SQLite database, behind a small interface that two adapters
// give, the Durable Object's (durable.js) and Node's (storage-node.js, for the tests).
//
//   storage.all(sql, ...values)  -> the rows, as objects
//   storage.one(sql, ...values)  -> the first row, or null
//   storage.run(sql, ...values)  -> nothing; a statement that must say what it changed uses RETURNING
//   storage.transaction(fn)      -> fn(), with every write in it kept together or, when fn throws,
//                                   none of them; fn is synchronous, so nothing runs beside it
//
// A value is a string, a number, a BigInt or null; a flag is written as 0 or 1. Times are
// milliseconds since 1970, in UTC. Every statement is a constant of this folder, and every value
// is bound: no text of a request is ever part of SQL.
//
// The schema is a list of numbered migrations, applied in order at start, each in its own
// transaction, and remembered in the table `migration`. They only go forward: a migration once
// written is never changed, and the next change is the next number.

export const MIGRATIONS = [
  {
    number: 1,
    about: "the tables of the Django control plane (control/*/models.py), as of systems 0003 and api 0002, and the sessions",
    statements: [
      `CREATE TABLE person (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        host_id TEXT NOT NULL UNIQUE,
        login TEXT NOT NULL,
        joined INTEGER NOT NULL)`,
      `CREATE TABLE system (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        repository TEXT NOT NULL,
        branch TEXT NOT NULL,
        pairing TEXT NOT NULL,
        pairing_digest TEXT NOT NULL UNIQUE,
        paired INTEGER,
        repository_id TEXT NOT NULL DEFAULT '',
        created INTEGER NOT NULL,
        removed INTEGER,
        progress TEXT NOT NULL DEFAULT '{}',
        ledger_head TEXT NOT NULL DEFAULT '',
        ledger_lines INTEGER NOT NULL DEFAULT 0,
        ledger_kept INTEGER NOT NULL DEFAULT 0,
        ai_access TEXT NOT NULL DEFAULT '')`,
      `CREATE TABLE membership (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        person_id INTEGER NOT NULL REFERENCES person (id),
        role TEXT NOT NULL,
        task TEXT NOT NULL DEFAULT '',
        since INTEGER NOT NULL,
        UNIQUE (system_id, person_id))`,
      `CREATE TABLE invite (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        role TEXT NOT NULL,
        task TEXT NOT NULL DEFAULT '',
        code_digest TEXT NOT NULL UNIQUE,
        made_by INTEGER NOT NULL REFERENCES person (id),
        made INTEGER NOT NULL,
        expires INTEGER NOT NULL,
        taken_by INTEGER REFERENCES person (id))`,
      `CREATE TABLE document (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        kind TEXT NOT NULL,
        body TEXT NOT NULL,
        plain INTEGER NOT NULL,
        received INTEGER NOT NULL,
        UNIQUE (system_id, kind))`,
      `CREATE TABLE work (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        job TEXT NOT NULL,
        asked INTEGER NOT NULL,
        done INTEGER)`,
      `CREATE TABLE item (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        key TEXT NOT NULL,
        stage TEXT NOT NULL,
        question TEXT NOT NULL,
        choices TEXT NOT NULL,
        asked INTEGER NOT NULL,
        answer TEXT NOT NULL DEFAULT '',
        answered_by INTEGER REFERENCES person (id),
        answered INTEGER,
        applied INTEGER,
        UNIQUE (system_id, key))`,
      `CREATE TABLE event (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        at INTEGER NOT NULL,
        who TEXT NOT NULL,
        what TEXT NOT NULL,
        cost INTEGER NOT NULL DEFAULT 0)`,
      `CREATE TABLE seen_token (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        jti TEXT NOT NULL UNIQUE,
        expires INTEGER NOT NULL)`,
      `CREATE INDEX seen_token_expires ON seen_token (expires)`,
      `CREATE TABLE rate_count (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT NOT NULL,
        period INTEGER NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        UNIQUE (key, period))`,
      `CREATE INDEX rate_count_period ON rate_count (period)`,
      `CREATE TABLE session (
        key TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        expires INTEGER NOT NULL)`,
      `CREATE INDEX session_expires ON session (expires)`,
      `CREATE INDEX membership_person ON membership (person_id)`,
      `CREATE INDEX event_system ON event (system_id, at)`,
      `CREATE INDEX item_system ON item (system_id)`,
      `CREATE INDEX work_system ON work (system_id)`,
    ],
  },
  {
    number: 2,
    about: "the repository application (edge/src/hostapp.js): one row at most, its client's secret sealed",
    statements: [
      `CREATE TABLE host_app (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        app_id TEXT NOT NULL,
        slug TEXT NOT NULL,
        name TEXT NOT NULL,
        owner TEXT NOT NULL,
        client_id TEXT NOT NULL,
        secret_box TEXT NOT NULL,
        made_by INTEGER NOT NULL REFERENCES person (id),
        made INTEGER NOT NULL)`,
    ],
  },
  {
    number: 3,
    about: "the setup file's version as the job's last pull said it (systems 0004)",
    statements: [`ALTER TABLE system ADD COLUMN setup_version INTEGER NOT NULL DEFAULT 0`],
  },
  {
    number: 4,
    about: "Seam's application acting as itself (SEAM-APP, JavaScript only): its key sealed, a system that came in through it, its scan and its findings",
    statements: [
      `ALTER TABLE host_app ADD COLUMN key_box TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE system ADD COLUMN via TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE system ADD COLUMN installation_id TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE system ADD COLUMN access_lost INTEGER`,
      `CREATE TABLE scan (
        system_id INTEGER PRIMARY KEY REFERENCES system (id),
        state TEXT NOT NULL,
        step TEXT NOT NULL,
        cursor TEXT NOT NULL DEFAULT '{}',
        started INTEGER,
        finished INTEGER,
        next_at INTEGER NOT NULL,
        said TEXT NOT NULL DEFAULT '[]',
        error TEXT NOT NULL DEFAULT '',
        runs INTEGER NOT NULL DEFAULT 0)`,
      `CREATE TABLE finding (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        key TEXT NOT NULL,
        kind TEXT NOT NULL,
        severity TEXT NOT NULL,
        rank INTEGER NOT NULL,
        mark TEXT NOT NULL,
        source TEXT NOT NULL,
        title TEXT NOT NULL,
        what TEXT NOT NULL,
        why TEXT NOT NULL,
        fix TEXT NOT NULL,
        place TEXT NOT NULL,
        first_seen INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        gone INTEGER,
        issue_number INTEGER,
        issue_url TEXT NOT NULL DEFAULT '',
        UNIQUE (system_id, key))`,
      `CREATE INDEX finding_system ON finding (system_id, rank)`,
      `CREATE INDEX scan_next ON scan (next_at)`,
    ],
  },
  {
    number: 5,
    about: "the operator's name, address to write to and governing law, as the terms and the privacy policy say them (SEAM-LEGAL, JavaScript only)",
    statements: [`CREATE TABLE legal (id INTEGER PRIMARY KEY CHECK (id = 1), name TEXT NOT NULL, contact TEXT NOT NULL, law TEXT NOT NULL, set_at INTEGER NOT NULL)`],
  },
  {
    number: 6,
    about: "the jobs of Fix this and Ask for a change, and the one row of the AI provider's objects (SEAM-JOBS-1, design.md D8): the live Seam cannot go back past it",
    statements: [
      `CREATE TABLE job (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        kind TEXT NOT NULL,
        target TEXT NOT NULL,
        asked_by INTEGER NOT NULL REFERENCES person (id),
        asked INTEGER NOT NULL,
        state TEXT NOT NULL,
        step TEXT NOT NULL DEFAULT '',
        next_at INTEGER,
        tries INTEGER NOT NULL DEFAULT 0,
        detail TEXT NOT NULL DEFAULT '{}',
        code_digest TEXT NOT NULL DEFAULT '',
        said TEXT NOT NULL DEFAULT '',
        branch TEXT NOT NULL DEFAULT '',
        pr_number INTEGER,
        pr_url TEXT NOT NULL DEFAULT '',
        session TEXT NOT NULL DEFAULT '',
        cost INTEGER NOT NULL DEFAULT 0,
        finished INTEGER,
        forget_at INTEGER)`,
      `CREATE UNIQUE INDEX job_target ON job (system_id, target)`,
      `CREATE UNIQUE INDEX job_one_active ON job (system_id) WHERE state IN ('waiting', 'running', 'publishing')`,
      `CREATE UNIQUE INDEX job_one_agent ON job (kind) WHERE kind = 'change' AND state IN ('waiting', 'running', 'publishing')`,
      `CREATE INDEX job_next ON job (next_at)`,
      `CREATE TABLE ai_setup (id INTEGER PRIMARY KEY CHECK (id = 1), environment TEXT NOT NULL, agent TEXT NOT NULL, agent_version INTEGER NOT NULL, spec_hash TEXT NOT NULL, made INTEGER NOT NULL)`,
    ],
  },
  {
    number: 7,
    about: "who signed in and when, a refused sign-in, and the first-time tour (SEAM-ONBOARD-1): the live Seam cannot go back past it",
    statements: [
      `ALTER TABLE person ADD COLUMN name TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE person ADD COLUMN last_sign_in INTEGER`,
      `ALTER TABLE person ADD COLUMN sign_ins INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE person ADD COLUMN tour TEXT NOT NULL DEFAULT ''`,
      `CREATE TABLE sign_in (id INTEGER PRIMARY KEY AUTOINCREMENT, person_id INTEGER NOT NULL REFERENCES person (id), at INTEGER NOT NULL)`,
      `CREATE INDEX sign_in_at ON sign_in (at)`,
      `CREATE TABLE refused_sign_in (id INTEGER PRIMARY KEY AUTOINCREMENT, login TEXT NOT NULL, at INTEGER NOT NULL)`,
      `CREATE INDEX refused_sign_in_at ON refused_sign_in (at)`,
    ],
  },
  {
    number: 8,
    about: "a person's e-mail address and consent to be written to, opt-in only (SEAM-AMPLIFY-1, JavaScript only): the live Seam cannot go back past it",
    statements: [
      `ALTER TABLE person ADD COLUMN contact_email TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE person ADD COLUMN contact_consent INTEGER`,
      `ALTER TABLE person ADD COLUMN contact_asked INTEGER`,
    ],
  },
  {
    number: 9,
    about: "the explanations of findings by Amazon Nova, and what each cost, for the monthly limits (SEAM-AMPLIFY-1, JavaScript only): the live Seam cannot go back past it",
    statements: [
      `CREATE TABLE explanation (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        finding_id INTEGER NOT NULL REFERENCES finding (id),
        person_id INTEGER NOT NULL REFERENCES person (id),
        asked INTEGER NOT NULL,
        model TEXT NOT NULL,
        cost INTEGER NOT NULL,
        words TEXT NOT NULL DEFAULT '',
        done INTEGER)`,
      `CREATE INDEX explanation_finding ON explanation (finding_id)`,
      `CREATE INDEX explanation_person ON explanation (person_id, asked)`,
      `CREATE INDEX explanation_asked ON explanation (asked)`,
    ],
  },
  {
    number: 10,
    about: "a system of one to five repositories, a graph of each, and the model of the system; each finding names its repository (SEAM-LEARN-1, JavaScript only): the live Seam cannot go back past it",
    statements: [
      `CREATE TABLE system_repository (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        repository TEXT NOT NULL,
        repository_id TEXT NOT NULL DEFAULT '',
        branch TEXT NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        staging TEXT NOT NULL DEFAULT '',
        added INTEGER NOT NULL,
        removed INTEGER)`,
      `CREATE INDEX system_repository_system ON system_repository (system_id)`,
      `INSERT INTO system_repository (system_id, repository, repository_id, branch, added, removed) SELECT id, repository, repository_id, branch, created, removed FROM system`,
      `CREATE TABLE repo_graph (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        system_repository_id INTEGER NOT NULL REFERENCES system_repository (id),
        sha TEXT NOT NULL DEFAULT '',
        built INTEGER,
        step TEXT NOT NULL DEFAULT '',
        cursor TEXT NOT NULL DEFAULT '{}',
        graph TEXT NOT NULL DEFAULT '',
        counts TEXT NOT NULL DEFAULT '{}')`,
      `CREATE INDEX repo_graph_system ON repo_graph (system_id)`,
      `CREATE TABLE system_model (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        state TEXT NOT NULL,
        asked INTEGER,
        done INTEGER,
        model TEXT NOT NULL DEFAULT '',
        cost INTEGER NOT NULL DEFAULT 0,
        purpose TEXT NOT NULL DEFAULT '',
        parts TEXT NOT NULL DEFAULT '[]',
        flows TEXT NOT NULL DEFAULT '[]',
        questions TEXT NOT NULL DEFAULT '[]',
        correction TEXT NOT NULL DEFAULT '',
        confirmed INTEGER,
        confirmed_by INTEGER REFERENCES person (id),
        said TEXT NOT NULL DEFAULT '')`,
      `CREATE UNIQUE INDEX system_model_system ON system_model (system_id)`,
      `ALTER TABLE finding ADD COLUMN repository_id INTEGER NOT NULL DEFAULT 0`,
      `UPDATE finding SET repository_id = COALESCE((SELECT min(system_repository.id) FROM system_repository WHERE system_repository.system_id = finding.system_id), 0)`,
    ],
  },
  {
    number: 11,
    about: "the facts of each file kept for updates, what the daily look saw of each branch, and the pull request that saves a graph in its repository (SEAM-LEARN-1, slice 4, JavaScript only): the live Seam cannot go back past it",
    statements: [
      `CREATE TABLE repo_facts (
        repo_graph_id INTEGER PRIMARY KEY REFERENCES repo_graph (id),
        facts TEXT NOT NULL)`,
      `ALTER TABLE repo_graph ADD COLUMN checked INTEGER`,
      `ALTER TABLE repo_graph ADD COLUMN outside TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE repo_graph ADD COLUMN saved TEXT NOT NULL DEFAULT ''`,
    ],
  },
  {
    number: 12,
    about: "the hosting beta: each hosted app, and what it used each month against its owner, with an estimated cost (SEAM-HOST-1, JavaScript only)",
    statements: [
      `CREATE TABLE hosted_app (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        person_id INTEGER NOT NULL REFERENCES person (id),
        app TEXT NOT NULL,
        repository TEXT NOT NULL,
        branch TEXT NOT NULL,
        step TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT '',
        has_database INTEGER NOT NULL DEFAULT 0,
        deployment TEXT NOT NULL DEFAULT '',
        address TEXT NOT NULL DEFAULT '',
        said TEXT NOT NULL DEFAULT '',
        paused INTEGER,
        metered INTEGER,
        made INTEGER NOT NULL,
        changed INTEGER NOT NULL)`,
      `CREATE UNIQUE INDEX hosted_app_system ON hosted_app (system_id)`,
      `CREATE TABLE hosting_usage (
        hosted_app_id INTEGER NOT NULL REFERENCES hosted_app (id),
        month TEXT NOT NULL,
        person_id INTEGER NOT NULL REFERENCES person (id),
        requests INTEGER NOT NULL,
        bytes_out INTEGER NOT NULL,
        cpu_ms INTEGER NOT NULL,
        memory_mb_ms INTEGER NOT NULL,
        build_ms INTEGER NOT NULL,
        bcu_milli INTEGER NOT NULL,
        cost INTEGER NOT NULL,
        at INTEGER NOT NULL,
        PRIMARY KEY (hosted_app_id, month))`,
    ],
  },
  {
    number: 13,
    about: "hosting in each system's Look after it: one hosted app for each repository of a system, not one for each system (SEAM-HOST-1, JavaScript only)",
    statements: [`DROP INDEX hosted_app_system`, `CREATE UNIQUE INDEX hosted_app_repository ON hosted_app (system_id, repository)`],
  },
  {
    number: 14,
    about: "smart hosting: the owner's answers for each hosted repository, and the requests for professional support (SEAM-HOST-2, JavaScript only)",
    statements: [
      `ALTER TABLE hosted_app ADD COLUMN answers TEXT NOT NULL DEFAULT ''`,
      `CREATE TABLE support_request (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        system_id INTEGER NOT NULL REFERENCES system (id),
        person_id INTEGER NOT NULL REFERENCES person (id),
        repository TEXT NOT NULL,
        said TEXT NOT NULL,
        made INTEGER NOT NULL,
        done INTEGER)`,
    ],
  },
  {
    number: 15,
    about: "hosting environments: production and staging rows for one repository, each with the commit it last put live (SEAM-HOST-2, JavaScript only)",
    statements: [
      `ALTER TABLE hosted_app ADD COLUMN environment TEXT NOT NULL DEFAULT 'production'`,
      `ALTER TABLE hosted_app ADD COLUMN sha TEXT NOT NULL DEFAULT ''`,
      `DROP INDEX hosted_app_repository`,
      `CREATE UNIQUE INDEX hosted_app_repository ON hosted_app (system_id, repository, environment)`,
    ],
  },
];

// Apply the migrations that this database has not had, in order. Returns the numbers applied.
export function migrate(storage, now, migrations = MIGRATIONS) {
  storage.run("CREATE TABLE IF NOT EXISTS migration (number INTEGER PRIMARY KEY, about TEXT NOT NULL, applied INTEGER NOT NULL)");
  const had = new Set(storage.all("SELECT number FROM migration").map((row) => Number(row.number)));
  const applied = [];
  let last = 0;
  for (const migration of migrations) {
    if (migration.number <= last) throw new Error("the migrations are not numbered in order");
    last = migration.number;
    if (had.has(migration.number)) continue;
    storage.transaction(() => {
      for (const statement of migration.statements) storage.run(statement);
      storage.run("INSERT INTO migration (number, about, applied) VALUES (?, ?, ?)", migration.number, migration.about, now);
    });
    applied.push(migration.number);
  }
  const newest = Math.max(0, ...had);
  if (newest > last) throw new Error(`the database has migration ${newest}, which this code does not know: it is older than the database`);
  return applied;
}
