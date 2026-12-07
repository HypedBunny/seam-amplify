# Proposal

## Why

The owner enters Seam in the AWS "Amplify Your Ideas" hackathon (projects due 2027-01-15). An entry
must be a web app deployed on AWS Amplify, on its free (Basic) plan, live at a public URL that anyone
can reach during judging. The owner decided on 2026-12-07 that the whole of Seam moves to the new
AWS Amplify (Gen 3), and that Seam leaves Cloudflare completely: the Worker, the Durable Object and
the Access front.

Today a judge cannot use Seam: the Access front, the list of allowed accounts and the install of
Seam's application all stand in front of it.

## What Changes

- **Hosting.** The control plane (`edge/`, unchanged in what it answers) runs as a Node.js server on
  Amplify Gen 3, through Amplify's Node.js adapter (`@aws-amplifygen3/adapter-nodejs`). A small
  server in `hosting/amplify/` turns each HTTP request into a `Request`, calls `handle`, and writes
  the `Response`. `amplify.jsonc` at the top of the repository declares the app and its backend.
- **Storage.** The data moves from the Durable Object's SQLite to the Postgres database of the
  Amplify backend. A new adapter `edge/src/storage-pg.js` gives the same synchronous interface as
  `storage.js` (`all`, `one`, `run`, `transaction`), so no caller changes. The schema becomes SQL
  files in `migrations/`, which Amplify applies at each deploy.
- **One request at a time.** The Durable Object ran Seam's requests one at a time between their
  awaits. On Amplify, several server instances can run at once. Each request takes one lock for the
  whole app in Postgres, and lets it go during each outbound call, so the old guarantee holds.
- **Scheduled steps.** Amplify Gen 3 has no cron. The steps of the old alarm (the scans due, a late
  job, a change's next step, a deletion at the AI provider, the tidy of sign-ins) run when an
  Amazon EventBridge schedule calls a new protected route.
- **Sign-in.** Seam's own sign-in with the Git host stays. The Access front goes. The repository
  application's sign-in and webhook addresses change to the Amplify URL.
- **A public demo.** A visitor with no sign-in can open one demo system, made from recorded results,
  and read its pages. Nothing in the demo writes, and no model is called. Every button that would
  act says to sign in.
- **Cloudflare goes.** `hosting/front/`, `durable.js`, the deploy tool `wrangler` and the workflow
  `deploy-control.yml` are deleted after the Amplify Seam passes `TESTING.md`. The Worker is deleted
  only with the owner's word.

## Capabilities

### New Capabilities
- `hosting`: where Seam runs, how a request reaches the control plane, how the data is kept, how the
  scheduled steps start, and the public demo.

### Modified Capabilities
- none. The pages and the answers of the control plane stay as they are, except the new demo.

## Impact

- **A run-time dependency is added, which the rules forbid without the owner's approval:** `pg` (the
  Postgres client) and `@aws-amplifygen3/db-js` (Amplify's login to its Postgres relay). Node has no
  Postgres client of its own. Both are pinned exactly.
- **A new storage adapter and a new schema format.** The 7 migrations of `storage.js` become one
  Postgres baseline in `migrations/`. The SQLite adapter stays for the tests and for the comparison
  with Django.
- **The live data on Cloudflare is not moved** (test systems only). The Amplify Seam starts empty.
  Tell the owner before the Worker is deleted.
- **Owner steps:** the AWS sign-in for the owner's chosen account (region eu-west-1); the latest AWS CLI; the new addresses in
  the repository application's settings; the secrets with `aws amplifygen3 var set --secret`.
- **The runner** does not change, except the control plane's address in each customer's setup.
