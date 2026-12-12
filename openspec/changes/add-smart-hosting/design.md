# Design: smart hosting (SEAM-HOST-2)

## D1 One check, from the files

`hostingPlan(files)` stays the one place that decides. Order: the repository's own `amplify.jsonc`; a `package.json`
at the top (Next.js, an adapter framework, a Node server, a bundled site); the one website package below the top (at
most three folders down; a workspace member builds from the top with `npm run build --workspace=<dir>`, any other
folder with `cd <dir> && ...`); a built site (`index.html` at the top, in the folder that `wrangler.jsonc`
`pages_build_output_dir` or `netlify.toml` `publish` names, or in public/, dist/, build/, site/, www/, docs/).
Learn's graph is not an input: the deploy downloads the branch head anyway, and Learn's facts can be older.

The plan has `folder` and `spa`. `spa` is true when the package uses a client router (React Router, TanStack Router,
Vue Router, wouter). Amplify has no API field for the fallback page; it reads `spa_fallback` from `amplify.jsonc`. So
Seam adds an `amplify.jsonc` to the upload only, when the repository has none (`uploadFiles`). Amplify builds on Node 24
whatever `.nvmrc` says, so a Node version is never a setting: a build that fails on it is a code change (D2).

## D2 A code change goes through "Ask for a change"

When the plan needs code (an adapter), the row says so in one sentence and offers "Prepare this change". The press opens
Ask Seam with a prepared request, as `recommend.js` does for a card. The agent's pull request is on a `seam/` branch.
"Yes, put it live" merges it (merge.js, unchanged). Then the row's next "Deploy again" picks up the merged code. The
request counts as one of the owner's changes, with the usual money caps.

## D3 Not supported

The plan's `why` is one plain sentence. Known cases: a PHP, Python, Ruby or Java app ("Amplify runs JavaScript
websites"), a container-only app (a Dockerfile and no website), nothing found.

## D4 Two ways in, and the questions

`hosted_app.place`: `seam` (Seam hosts it on Amplify) or `elsewhere`. An `elsewhere` row has no Amplify app. It keeps
`answers` (JSON): where it runs (Amazon Web Services, Cloudflare, Vercel, Netlify, its own server, other, I don't know),
the web address, and who puts changes live (a developer, an agency, me, I don't know). Seam pre-selects a guess from the
files (`wrangler.jsonc` means Cloudflare, `vercel.json` means Vercel, `netlify.toml` means Netlify, a CDK or Terraform
folder means AWS). Several website packages: the row asks "Which part is the website people visit?" with the folders and
"I don't know" (Seam then takes the first in path order) and keeps the answer in `answers.folder`.

## D5 Professional support

A button on every row. Seam keeps the request (table `support_request`) and tells the operator through the channel AJ
picks. Recommended: an issue in Seam's private jobs repository, through Seam's own GitHub App (it already files issues);
GitHub then e-mails the operator and sends a phone notification. A request that could not be sent stays in the table,
and the next tick sends it again.

## D6 The dashboard and custom domains

The row of a live app shows its status, its link, this month's visits and estimated cost, and "Add your own domain".
The press calls `CreateDomainAssociation` (production, `DnsManagementType: MANUAL`) and keeps the domain and its
records on the row (`domain`, `domain_step`, `domain_records`). The tick reads `GetDomainAssociation` until it is active,
and the row says "Working" or why not. The records show as "At the company where you bought <domain>, add these
records" with type, name and value, each with a copy button. The role `seam-control-production` already allows
`amplifygen3:*` on `seam-hosted-*` apps. Removing a domain is not in this release.

## D7 Schema (migration 14)

`hosted_app`: `place`, `answers`, `domain`, `domain_step`, `domain_records` (each TEXT, default ''). New table
`support_request` (id, system_id, person_id, repository, said, sent, issue_number, made). Additive only. The way back
is the previous release: the new columns and the table are not read.

## D8 The dashboard and the environments (AJ, 12 Dec 2026, after the first production test)

AJ: "dashboard view with relevant information for a non tech person, like what Amplify has provisioned", and "auto
deploy for merges into main, and develop or staging for staging; they should have separate links". The page shows one
part at a time: a verdict with "Open your site"; Production and Staging, each with its branch and its own address; four
figures (visits, cost against the limit, the limit, where it runs); one card for each thing Seam set up (website, app
server, database) and for what the code uses elsewhere (scheduled jobs, AI, other services, from Learn's graph); the
controls and "Details for your developer" last.

Migration 15 gives `hosted_app` an `environment` and the commit it last put live (`sha`); a repository has a production
row and, when its code has a develop, staging or dev branch (or the staging branch Learn found), a staging row in a
custom Amplify environment of the same app. Each tick compares each row's branch head with its `sha` and puts a new
commit live. This is also how a merged "Prepare this change" goes live. Usage is metered on the production row, for the
whole app; a limit pauses both environments. A staging row for an app with a database waits for a later release.
