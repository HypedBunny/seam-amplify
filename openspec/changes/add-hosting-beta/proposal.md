# Proposal: the hosting beta (SEAM-HOST-1)

## Why

AJ, 10 Dec 2026: Seam must also put a system live, not only check, fix and learn it. This is the first part of the
"Look after it" stage. Seam's own AWS role sets up the hosting and deploys production, so the owner needs no AWS
account. Seam records what each hosted app uses against the owner's account, for billing later. It is a beta, and only
the operator sees it.

## Decisions (AJ, 10 Dec 2026, answers to the alignment questions)

1. **Account:** Seam's own AWS account (the competition entry's account), not a new member account.
2. **Scope:** Node web apps (Next.js, a Node.js server such as Express) and static sites, and Amplify's managed
   Postgres for a repository that already has an `amplify.jsonc` with a `backend` block. The address is the app's own
   `*.amplify.app`. Own domains come later.
3. **Metering:** usage and an estimated cost in USD, each month, against the owner. No prices and no charges.
4. **Limits:** $5 an app and $10 for all hosted apps, each month, as estimated. At a limit Seam pauses the app.
5. **Build:** AJ said "do all that is needed, deploy, then test" (same day). That is the approval of this change.

## What changes

- **A new operator page, "Hosting (Beta)"** at `/operator/hosting`, with the label Beta. The server checks the
  operator rule (roles.js) on every method. The account menu shows the link to the operator only.
- **Host it:** Seam downloads the system's branch at its head (Learn's download), checks what it is, makes an Amplify
  Gen 3 app `seam-hosted-<system id>` (once), zips the files as they are, uploads them, and deploys production.
  Amplify installs and builds the code in its own build service. Seam runs none of it.
- **Repository access:** an upload deploy. Amplify's own GitHub connection needs a console page in Seam's AWS account,
  which an owner cannot use, so Seam uses its existing GitHub App to read the code.
- **Deploy again, Pause, Resume.** A pause deploys a one-page "paused" site in the app's place, so no server runs.
  Resume deploys the code again.
- **Metering every hour:** requests, data out, compute, memory and build time from CloudWatch and Amplify, and the
  database hours from Amplify, written to `hosting_usage` (one row for each app and month, with the owner).
- **Guards for the shared account** (see design.md): Seam pauses every hosted app when the account reaches 80% of any
  allowance of the free Basic plan, at most 2 hosted apps at a time, and at most 1 with a database.
- **Roles:** `hosting/amplify/hosting-roles.sh` makes `seam-hosted-apps` (the role of every hosted app, SCOPED) and
  `seam-control-<env>` (Seam's own role, now in FULL mode, with what the SCOPED policy gave it before, plus the hosting
  calls on `seam-hosted-*` apps only).
- **Setting:** `SEAM_HOSTING_ROLE` (the ARN of `seam-hosted-apps`) switches the beta on. Without it nothing runs.
- **Database:** migration 12 adds `hosted_app` and `hosting_usage`.
- **New run-time dependencies:** `@aws-sdk/client-amplifygen3` and `@aws-sdk/client-cloudwatch` 3.1188.0, pinned.

## Not in this change

Own domains, prices and charges, a payment provider, hosting for owners (not the operator), and the "Look after it"
stage on the landing page (it stays "Coming next").
