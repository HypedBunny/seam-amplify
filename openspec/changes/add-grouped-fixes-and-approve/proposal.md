# Proposal

## Why

The owner's decisions of 2026-12-09. A system with many known problems gives its owner many
pull requests to read. Seam can group the safe moves into one. And a founder who is not
technical cannot always merge on the Git host, so an owner or an admin must be able to
approve and merge in Seam, with checks that make that safe.

## What Changes

- **Recommended, grouped fixes.** A system's page has a "Recommended fixes" area. Seam recommends
  fixes and groups the compatible ones. It never opens one by itself.
  - All packages of one lock file (`package-lock.json` or `composer.lock`) whose target is not a
    new major version form one group.
  - A package with a new major version, or a package that needs a person, stands alone.
  - Exact pins of one `requirements.txt` may also form a group (the Worker edits the lines).
  - An owner or an admin approves a group with one press. Seam opens ONE pull request that moves
    every package of the group. "Fix this" on one package stays.
- **Approve and merge.** On a pull request that Seam opened (a fix, a grouped fix, or a requested
  change), an owner or an admin presses "Approve and merge". Seam merges with its application's
  token only when every one of these holds: the press came from an owner or an admin; the pull
  request is open; its head is still a branch of Seam (`seam/...`) at the commit Seam recorded;
  the host shows it ready to merge (`mergeable` is true and `mergeable_state` is `clean`); and it
  targets the branch Seam chose. Seam records who approved, and when, in
  the system's history.
- **The promise changes** everywhere, from "Seam never merges" to "Seam merges only when an owner
  or admin presses Approve and merge, and only if GitHub shows the pull request ready to merge".
- **The admin role.** The owner of a system can make a reviewer an admin, and back. Admins may
  approve recommended fixes and approve and merge. Reviewers only read.
- **No new permission.** Seam decides from the pull request alone, so the application keeps its six permissions.
- No new dependency. No database migration: `membership.role` is free text, and the facts that
  the merge needs (head commit, base branch, who approved) live in the job's `detail`.

## Capabilities

### New Capabilities
- `grouped-fixes`: the "Recommended fixes" area, its groups, and the one pull request of a group.
- `approve-and-merge`: the press, the guards, the history entry, the promise.
- `admin-role`: who is an admin and what an admin may do.

The change `add-fix-and-change-requests` is not archived yet, so its `fix-pull-request` spec is
not yet a base spec. This change adds its own capabilities and does not modify that one. When both
are archived, the line "Seam SHALL never merge a pull request" of `fix-pull-request` is replaced
by the requirement "Seam merges only when an owner or an admin presses Approve and merge".

## Impact

`edge/src/jobs.js`, `edge/src/fixes.js` (new), `edge/src/merge.js` (new), `edge/src/pages-fixes.js`
(new), `edge/src/roles.js`, `edge/src/model.js`, `edge/src/views.js`, `edge/src/routes.js`,
`runner/githost/repositories.py` and its export, `runner/githost/fixjob/fix.py`, the legal and
landing pages, and tests. The operator copies `fix.py` to the jobs repository, and accepts the two
new read permissions on the host for the application.

Two other pending changes (`make-pages-intuitive`, `redesign-founder-pages`) repeat the sentence "Seam never merges" in
their page specs. The words of the pages are now the ones of this change; those two specs are history until they are archived.
