# Tasks

Several pull requests, in this order. Each task leaves `make check` green. A test fails first, then
the code makes it pass.

## 0. The spike (one throwaway preview, then deleted)

- [x] 0.1 With the owner's AWS sign-in: `aws sts get-caller-identity` shows the owner's chosen account (not the client account); `aws amplifygen3 app list --region eu-west-1` checks the credentials and the region.
- [x] 0.2 (done 2026-12-07 except the tick's time, measured in 2.2; findings in `design.md` 1 and 2) Deploy one Node.js server that writes and reads one Postgres row through `@aws-amplifygen3/db-js`, with a `pg` client in a worker thread behind `Atomics.wait`. Record: the Node version, the forwarded headers, the time of one statement, the first request after a quiet spell, two instances under one advisory lock, the lock's life when an instance stops in the middle of a request, the client's reconnect after the relay closes its session or the token expires, and the time of a full tick against the 60-second limit.
- [ ] 0.3 After one day: `aws amplifygen3 app get` shows BCU-hours this month. Set the schedule from it.

## 1. The storage

- [x] 1.1 `edge/src/storage-pg.js`: the synchronous interface on Postgres (placeholders, `BIGINT`, transactions). The request lock moves to 2.1, beside the server that takes it.
- [x] 1.2 `migrations/`: the Postgres baseline, made with `aws amplifygen3 local migration create`; row level security on, no policy.
- [x] 1.0 The rules follow the move: `migrations/` and `hosting/amplify/` are listed in the vendor-name rule; the stack line of `openspec/config.yaml` names Amplify and Postgres.
- [x] 1.3 (the whole Node suite runs on Postgres with `SEAM_TEST_POSTGRES=1`: 227 of 227) Tests: every statement of `edge/src` is valid on Postgres (run against `aws amplifygen3 local run`, behind a flag); the two schemas have the same tables and columns; break tests for the lock and the placeholder rewrite.

## 2. The server

- [x] 2.1 `hosting/amplify/serve.js`, `server.mjs` and `amplify.jsonc`: the request to `handle` and back, the client's address and scheme from the forwarded headers, and the request lock (the process's async lock, then the Postgres advisory lock; both let go around `fetch`).
- [x] 2.2 `POST /internal/tick` in `hosting/amplify/serve.js`: the steps of the old alarm, the secret header (at least 32 characters, compared in constant time), break tests with no secret, a wrong one and a GET. A request also runs the jobs' due steps (not the scans), as the alarm stepped a change. The tick's time on the cloud is measured at the first deploy.
- [x] 2.3 (run for `preview`, 2026-12-07; it sends a User-Agent, which Amplify's managed firewall requires) `hosting/amplify/schedule.sh`: the EventBridge rule, connection and API destination.

## 3. The public demo

- [x] 3.1 `GET /demo` (with `SEAM_DEMO=1`): the visitor is signed in as one shared demo person, the owner of one demo system, and may only read the pages of `DEMO_PAGES`; every other page and every press says so. The data is Seam's own output of a real connect and look against the made-up host (`edge/tests/make-demo.mjs` makes `edge/src/demo-data.js`), seeded on first use by the same code on both databases. Every demo page says the data is made up.
- [x] 3.2 (`edge/tests/demo.test.js`, 6, on both databases) Tests: a visitor reads the demo; every write to the demo system is refused; no outbound call; the demo pages hold no form that acts.

## 4. The move

- [ ] 4.1 The secrets with `aws amplifygen3 var set --secret`; the new addresses in the repository application.
- [ ] 4.2 Deploy to `preview`; run `TESTING.md` on it. Production only with the owner's yes.
- [ ] 4.3 With the owner's word: delete `hosting/front/`, `durable.js`, `wrangler`, `deploy-control.yml`, and the Worker.

## 5. The record of the work

- [ ] 5.1 `README.md`, `TESTING.md` (the Amplify URL, the demo), `STATUS.md`.
