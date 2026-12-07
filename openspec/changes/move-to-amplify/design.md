# Design

Every Amplify fact below comes from the aws-amplify skill of the AWS Agent Toolkit (`aws agent-toolkit
add-skill --skill-name aws-amplify`, v3, installed 2026-12-07). The reference file is named in
brackets.

## 1. Where the code runs

Amplify Gen 3 runs a Node.js HTTP server through `@aws-amplifygen3/adapter-nodejs`. The server must
listen on `process.env.HOST` and `process.env.PORT` when its entry module loads.
`deploy.build` is `npx @aws-amplifygen3/adapter-nodejs build --entrypoint hosting/amplify/server.js`,
and `deploy.output_directory` is `.amplify` [getting-started.md, Framework Adapters].

`hosting/amplify/server.js` does only this:
1. Read the request into a `Request` (method, URL, headers, body).
2. Give the client's address and the scheme to `handle` from the CDN's headers, as
   `hosting/front/` did from Cloudflare's. The spike read them on a real deploy: the address is
   `cloudfront-viewer-address` (`<ip>:<port>`, set by CloudFront), the scheme is
   `x-forwarded-proto`. The server drops every `cloudfront-*` and `x-forwarded-*` header before
   `handle`, as the front dropped Cloudflare's.
3. Call `handle(request, context)` with the Postgres storage, the settings from the environment, the
   clock, `crypto.getRandomValues`, `fetch` and a module-level `memory`.
4. Write the `Response` back.

Limits [troubleshooting-runtime.md]: a request runs at most 60 seconds (then `502`); a request body
over 6 MB gets `400`; the first request after a quiet spell is slower. Seam's longest request is a
sign-in (two calls to the Git host), far below 60 seconds.

The spike's facts (2026-12-07, eu-west-1, app `seam-spike`): Node v24.22.3; Amplify injects
`AMPLIFY_DATABASE_HOST`, `_PORT`, `_NAME` and `AMPLIFY_BACKEND_BRANCH_ARN`; the first statement after
start took 322 ms (the relay login), then about 2 ms a statement; a warm request from Cape Town took
0.4 to 0.9 s to its first byte, plus 0.8 s of TLS on a new connection.

## 2. The data

The backend's Postgres is declared in `amplify.jsonc` (`backend` block). Server code connects with
`createDatabaseConnector()` from `@aws-amplifygen3/db-js` and a `pg.Pool` from `await db.pgConfig()`.
It logs in as `amplify_admin` through the branch's Postgres relay with an AWS Sign-In token. There is
no `DATABASE_URL` [backend-database-orm.md].

### 2.1 The same synchronous interface

`storage.js` is synchronous by design, and 194 calls in 12 files use it. Postgres clients are
asynchronous. `edge/src/storage-pg.js` keeps the interface synchronous:

- A worker thread holds the `pg` client. The main thread posts each statement and waits with
  `Atomics.wait` on a `SharedArrayBuffer` until the worker writes the answer.
- `?` placeholders become `$1`, `$2`, ... (every statement is a constant of `edge/src`, so no `?`
  is inside a string literal; a test checks this for every statement).
- `BIGINT` (times in milliseconds) is read back as a JavaScript number (`pg.types.setTypeParser(20, Number)`);
  a value past `Number.MAX_SAFE_INTEGER` throws.
- `transaction(fn)` sends `BEGIN`, runs `fn` synchronously, then `COMMIT`, or `ROLLBACK` when `fn`
  throws, as the two adapters do now.

ponytail: each storage call blocks the request's thread for one round trip to the relay. That is a
few milliseconds a call, and a page makes at most a few dozen calls. Upgrade path: make `storage`
asynchronous, one file at a time.

- The worker starts when the module loads, and the server listens only after the worker is online
  (`await ready`). A first query sent before that blocks the main thread before the worker runs, and
  never returns (seen in the spike).
- When the worker dies (at load or later), the next query throws the worker's own error at once,
  not after a timeout.
- When the relay closes the session, the statement in flight fails once (`57P01`), and the next
  statement opens a new session with a new token (spike: pid 172, then 173, first try).

### 2.2 One request at a time

The Durable Object ran one request at a time between its awaits: while a request waited for an
outbound call, another request could run. On Amplify, several instances can run, and **one instance
takes several requests at the same time** (spike: a second request went to the same process while the
first held the lock). Those requests share the instance's one database connection, and a Postgres
session lock does not stop the same connection from taking it again. So the lock has two layers:

- Each instance has one dedicated `pg.Client` in its worker thread (not a pool).
- At the start of each request, the server first takes the instance's own async lock (a queue that
  never blocks the thread), then `pg_advisory_lock(<Seam's constant>)` (`lock_timeout` of 10 seconds,
  then `503` with Seam's own words). Only the holder of the async lock ever waits on Postgres, so a
  wait never stops the request that holds the lock.
- `context.fetch` is the only way out of the control plane. The server's `fetch` lets both locks go
  before each outbound call and takes them again after the call, as the Durable Object let another
  request run during an await. The tick's outbound calls therefore do not block other requests.
- Both locks go when the response is written, also on an error.

ponytail: one global lock, held during local work only. The ceiling is one request's local work at
a time, which is far above the hackathon's traffic. Upgrade path: one lock per system.

The spike measures what the lock does when an instance stops in the middle of a request (a session
lock lives until its connection closes), and whether the worker's client reconnects after the relay
closes a session (at most one hour) or its token expires.

### 2.3 The schema

- `migrations/<14-digit time>_seam_baseline.sql` holds the 7 migrations of `storage.js` in Postgres
  form: `INTEGER PRIMARY KEY AUTOINCREMENT` becomes `BIGINT GENERATED BY DEFAULT AS IDENTITY
  PRIMARY KEY`; the times become `BIGINT`; `INSERT OR IGNORE` becomes `ON CONFLICT DO NOTHING`.
- The file is made with `aws amplifygen3 local migration create`, and the next change is a new file;
  an applied file is never edited [backend-migrations-create.md].
- Tables are in `public`. Each table's migration enables row level security and adds no policy and
  no grant to the Data API's roles, so the Data API answers nothing from them. Only the server
  reads them, as `amplify_admin`, which row level security does not filter
  [backend-auth-grants-rls.md, backend-database-orm.md].
- The Durable Object's `migrate` step does not run on Postgres: Amplify applies `migrations/` at
  each deploy. A test holds the SQLite schema and the Postgres schema to the same tables and columns.

## 3. The scheduled steps

Amplify Gen 3 has no cron or scheduled trigger: "Run scheduled work from outside the app, calling
one of its routes" [troubleshooting-runtime.md, backend-available.md "Not available"].

- A new route `POST /internal/tick` (in `hosting/amplify/serve.js`) runs `ALARM_STEPS` of `durable.js`
  once. Any request also runs the jobs' due steps (a late lock job, a change's next step, a deletion
  at the AI provider), not the scans: the Durable Object's alarm was set to the earliest due time, and
  a change's page reloads once a minute while its job runs, so its steps go on at that pace. It needs the header `Seam-Tick: <secret>`, compared in constant time. The secret is an
  Amplify secret (`aws amplifygen3 var set SEAM_TICK_SECRET --secret`) [core-var.md].
- An Amazon EventBridge rule on a schedule sends the request through an EventBridge API destination,
  whose connection holds the same secret. It needs no Amplify integration, so the app's environment
  keeps the `scoped` role mode (a `custom` integration needs `full` mode, which is `PowerUserAccess`
  [integration-custom.md]).
- `hosting/amplify/schedule.sh` makes the rule, the connection and the API destination with the AWS
  CLI. It is run once by the owner.

The schedule starts every 15 minutes. The free plan gives 100 backend capacity unit hours (BCU-hours)
a month. The database does not pause by itself when idle [backend-environments.md]. The spike
measures BCU-hours this month with `aws amplifygen3 app get` after one day, and sets the schedule from
that number.

## 4. The public demo

- `GET /demo` (only with `SEAM_DEMO=1`) signs the visitor in as one shared demo person (host id `demo`,
  which no account of the Git host can have: accounts are numbers) and sends them to the demo system,
  whose owner the demo person is, so the real buttons show.
- `roles.js` lets the demo person read only the pages of `DEMO_PAGES` by GET, and sign out. Every
  other page and every press answers `DEMO_WORDS` ("Sign in with GitHub to do this ..."), so nothing
  is written, the Git host is never asked and no model is called. The public pages (sign-in among
  them) stay open to the visitor.
- The data is Seam's own output: `edge/tests/make-demo.mjs` runs a real connect and look against the
  made-up host and advisory service (real advisories) and writes `edge/src/demo-data.js`. `ensureDemo`
  seeds it on first use with the same code on both databases, moves its dates forward once a day old,
  and sets its look's next time past any other, so no alarm step starts on it.
- Every page of the demo person says the data is made up.

## 5. Secrets and settings

The Worker's secrets become Amplify secrets, set with `aws amplifygen3 var set <NAME> --secret`
[core-var.md]. `SEAM_ACCESS_TEAM` and `SEAM_ACCESS_AUD` go with the Access front. A new
`SEAM_TICK_SECRET` is added. No secret is in `amplify.jsonc`.

## 6. Deploy and rollback

- The first deploy is `aws amplifygen3 deploy` to `preview` [deployment-deploy.md]. A production
  deploy waits for the owner's yes.
- Then the repository connects with `aws amplifygen3 app edit --git . --git-branch main`
  [core-git.md].
- Rollback while Cloudflare is still live: the Worker keeps running until the owner deletes it. After
  that, a rollback is `aws amplifygen3` rollback of the web build [deployment-rollback.md]. A web
  rollback does not roll back the database, so every migration only adds.

## 7. What this design does not do

- No move of the live data from the Durable Object.
- No change to the runner, except its control plane address.
- No Amplify Auth: Seam's own sign-in with the Git host stays (owner's decision of 2026-12-07).
