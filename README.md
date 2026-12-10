# Seam

**Your software, looked after.**

Seam is the core platform for a business's software. It starts with what every system needs first:
it finds out how old and how safe the system is, fixes what it can, and keeps the business
compliant. Then it learns the application, builds its new features, and looks after its pipelines,
environments and infrastructure.

- **Live:** https://seam.amplify.app
- **Demo (no sign-in):** https://seam.amplify.app/demo
- **Try it with your own GitHub account:** https://seam.amplify.app/try
- **Hackathon:** AWS "Amplify Your Ideas", category **#commercial-potential**

## What Seam does

| Stage | What it means | Status |
|---|---|---|
| Check | Seam reads a system's lock files and the pages of a static site. It finds known security problems and versions that no longer get security fixes, and explains each one in plain words. | Live now |
| Fix and change | Seam groups the fixes that fit together. When a fix is ready, Seam asks "Can it put the fix live?". An owner or an admin presses "Yes, put it live", and Seam does it only if GitHub shows the change ready. "Ask Seam" turns a request in plain words into a change. Each person can ask for 2 changes a month. | Live now |
| Learn the application | Seam reads each repository and draws one picture of the system: what it does, the tools it depends on, and how the parts fit together. Nova names the parts. The owner says if the picture is right. A system holds up to five repositories. | Being built (a switch, `SEAM_LEARN`) |
| Look after it | Seam keeps the pipelines, environments and infrastructure current, and does the upgrades. | Coming next |

Seam never gets a password. It asks GitHub who you are, and it sees only the repositories that you
choose to show it.

The screens are made for people who are not technical. Seam speaks first, in one sentence: "1 thing is
waiting for your yes.", "Seam is working on 1 thing.", or "All good." What needs a person is a
question with a yes, and the person answers in place. One line shows how far each thing is: Found,
Seam is fixing, Ready for you, Live. The technical detail is behind "What exactly changes?", under
"For your developer".

There are three places: Home (what Seam asks, makes, suggests and has done, with the box "Ask Seam"),
Your system (what you run and the tools it depends on) and Settings (the people, the limits and cost,
and the full log). A short tour of five steps shows the way. Seam puts a change live only when you say
yes, and only if GitHub shows it ready.

## How Seam runs on AWS Amplify Gen 3

Seam is a server-rendered web app. All of it runs on Amplify Gen 3, on the free (Basic) plan, in
Europe (Ireland).

| Part | What Seam uses |
|---|---|
| Hosting | The Node.js adapter (`@aws-amplifygen3/adapter-nodejs`) runs `hosting/amplify/server.mjs`. See `amplify.jsonc`. |
| Database | The managed Postgres of the Gen 3 backend, through `@aws-amplifygen3/db-js`. The schema is in `migrations/`, with row level security on. |
| Environments | `production` (https://seam.amplify.app) and `preview`. A change goes to `preview` first. |
| Releases | This repository is connected to Amplify. A push to `main` deploys `production`; every other branch and every pull request deploys `preview`. |
| AI | Amazon Bedrock through the Amplify Bedrock integration (`integration connect bedrock --arn`): Amazon Nova Lite writes "Explain this" for a finding, only when the owner presses it. Each person: 14 explanations or $1 a month; the whole Seam: $4 a month. |
| Secrets | The GitHub sign-in, the GitHub App key and the Turnstile key are Amplify secrets (`var set --secret`). None is in the code. |
| Scheduled work | An Amazon EventBridge rule calls `POST /internal/tick` every 15 minutes, because Gen 3 has no cron. See `hosting/amplify/schedule.sh`. |
| Security | The managed firewall (AWS WAF managed rule groups), a content security policy on every page, and HTTPS on every URL. |
| Logs | Access and firewall logs (`logs get --log-type access`, `--log-type firewall`). |
| Media | The promo film is served from the app with long cache headers, so the CDN keeps it at the edge. |

Outside AWS, Seam uses two services:

- **GitHub:** the sign-in, and the repositories that a person connects.
- **Cloudflare Turnstile:** only on the sign-in page, to check that the visitor is a person.
  The check happens on the server (Siteverify) and fails closed.

## Built with the aws-amplify skill

The move to Amplify Gen 3 used the `aws-amplify` skill of the AWS Agent Toolkit in every step:
the choice of adapter, the database connection, migrations, secrets, environments, logs and the
firewall.

- `hackathon/proof/`: the raw output of the skill's install in the AWS Agent Toolkit.
- `openspec/changes/move-to-amplify/`: the design of the move. It names the skill reference behind
  each decision.

## Where Seam came from

Seam is the original work of Alex-Jay Beukes (Sud0ops). Before this entry, Seam ran on a
Cloudflare Worker with a Durable Object for its storage. For this entry, the whole app moved to AWS
Amplify Gen 3. The storage moved from the Durable Object's SQLite to the managed Postgres. The Cloudflare
Access gate in front of Seam is gone: people now sign in only with Seam's own GitHub sign-in. The landing page, the demo, the open sign-in, the progress
bar and the check of libraries loaded from a CDN were built during the hackathon.

Some names in the code still show this history. For example, `edge/src/durable.js` holds the steps
that the Durable Object's alarm used to run. On Amplify, the scheduled tick runs them.

## Repository layout

| Path | What it holds |
|---|---|
| `edge/src/` | The control plane: plain ES modules with no build step. `views.js` holds the pages, `scan.js` the checks, `jobs.js` the changes. |
| `edge/src/static.js` | The stylesheet, script and images, made from `control/static/` by a generator. Do not edit it by hand. |
| `hosting/amplify/` | The Node.js server for Amplify, and the EventBridge schedule. |
| `migrations/` | The Postgres schema, one file for each change. |
| `runner/*/edge.mjs` | The GitHub client and the model client that the control plane uses. |
| `media/` | The promo film and its poster. |
| `edge/tests/`, `hosting/amplify/test/` | The tests. |

## Test it

Use Node.js 22 or later.

1. Run `npm ci`.
2. Run `npm test`.

The tests use a made-up GitHub and a made-up advisory service, so they need no network and no
account. They run against Node's SQLite. To run them against Postgres as well, start the local backend
(`aws amplifygen3 local run`), then set `SEAM_TEST_POSTGRES=1`. `SEAM_TEST_POSTGRES_URL` names the
backend if it is not at `http://localhost:3001`.

## Deploy it

Use the AWS CLI with `aws amplifygen3`, from the top of the repository.

A push deploys by itself (see Releases above). To deploy from your machine instead:

1. Run `aws amplifygen3 deploy -e preview`.
2. Open the URL that the command prints.

The server reads its settings from Amplify variables and secrets, and from nothing else. The list
is `PLANE_ENV` in `hosting/amplify/serve.js`: the GitHub sign-in, the feature switches
(`SEAM_LANDING`, `SEAM_DEMO`, `SEAM_OPEN_SIGN_IN`, `SEAM_CONTACT_OPT_IN`, `SEAM_LEARN`), the three Turnstile
values, `BEDROCK_REGION` and `BEDROCK_MODEL_ID`, which the Bedrock integration sets, and `LEARN_BEDROCK_REGION` and `LEARN_BEDROCK_MODEL_ID`, which the second integration of Learn sets. Set a secret with `aws amplifygen3 var set <NAME> --secret -e preview`, and give the value
on standard input, never as an argument.

## Licence

Copyright (c) 2026 Alex-Jay Beukes (Sud0ops).

Seam is free software under the GNU Affero General Public License, version 3 only
(`AGPL-3.0-only`). The full text is in `LICENSE`. You may use, study, change and share it. If you
run a changed copy of Seam for other people over a network, you must offer them the source code of
your changed version under the same licence.

For a licence on other terms (for example, to run a changed copy without publishing your changes),
contact Sud0ops at https://sud0ops.com.
