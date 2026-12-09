# Design

## Context

"Fix this" (change `add-fix-and-change-requests`) makes one pull request for one package. A job
row (`job`) has a free-text `detail`. `appauth.jobToken` makes a token of one repository and the
least permissions. `appauth.mayPush` allows only branches under `seam/`.

## Decisions

### D1. The recommendation is computed, never stored

`fixes.recommend(groups, jobs)` takes the page's package entries (`views.groupFindings`) and
returns recommendations. The press carries only the recommendation's id (a hash of its members)
and the person's own session. The server computes the recommendations again and finds the id. A
forged or stale id finds nothing, so a group with a major move cannot be pressed even by a
hand-made form.

| Entry | Recommendation |
|---|---|
| lock-file package, target not a new major version, no person needed | one group per lock file |
| any package with a new major version | alone |
| a package that needs a person | not recommended; the entry says why |
| `requirements.txt` exact pin, not a new major version | one group per file |

A group of one is the same as "Fix this": it runs as a single job.

### D2. One job, many packages

`job.detail.packages` is the list `{name, from, to, problems, critical}`. A job made by "Fix this"
keeps `name`, `from`, `to` as before, so old rows and old tests read the same. The target of a
group is `group:<file>:<hash of its members>`, so the unique index keeps one job for one group,
and one job at a time for a system stays.

The claim refuses a group of more than one package when any package has a new major version,
needs a person, lacks a target, or belongs to another file or ecosystem. This is the second guard
after D1.

The job's run:

- `requirements.txt`: the Worker edits every pin line and checks each differing line.
- Lock files: `begin` gives the job the list `packages`. The script moves each package in turn
  with scripts and plugins off, and checks each one. If one package fails, the whole job fails
  and pushes nothing. At `end` the Worker checks, itself, that the lock file holds every target,
  that no maker marked a target, and that the comparison touches only the lock file and its
  manifest.

The identity checks and the one-time code are not changed.

### D3. Approve and merge

The press is `POST /systems/<id>/jobs/<job>/merge`, rule "owner or admin". In one synchronous
stretch Seam claims the press (a mark in `detail`, so a double press merges once). After the rule
it asks the host, with a token `merge` (metadata read, contents write, pull requests write: the
same as a fix), for the pull request, and refuses unless all hold:

1. the job is done, has a pull request, and recorded its head commit and base branch when it opened it;
2. the pull request is open, not merged, from the same repository;
3. its head branch is the job's own branch and `mayPush` passes it (under `seam/`);
4. its head commit is the recorded one (nobody added a commit);
5. its base branch is the recorded base;
6. the pull request is not a draft, `mergeable` is true and `mergeable_state` is `clean`. The host
   works that out from its own rules for checks and reviews, so Seam reads no check and no status.
   `unstable`, `blocked`, `dirty`, `behind`, `unknown`, `has_hooks`, a draft and a null `mergeable`
   all refuse, with a plain message (a null means the host is still working it out: try again).

The merge call carries the recorded commit as `sha`, so the host itself refuses (409) if the head
moved between the read and the merge. The merge method is `squash`: one commit for a group.
Seam records "<login> approved and merged pull request #N" in the history, with the time, and the
job's `detail.merged`.

### D4. No new permission

The application keeps its six permissions. Reading the pull request needs pull requests read, and the
merge needs contents write (page D14). Release 1 removed the Checks read and Commit statuses read
permissions that this change first added, so no installation has anything new to accept.

### D5. The admin role

`membership.role` gets the value `admin`. `ROLE_NAMES.admin = "Admin"`. The rules `MEMBERS` and
`SETUP` accept `admin`. A new rule `ADMINS` ("owner or admin") guards the two presses. The owner
changes a reviewer to an admin, and back, in Settings. An invited person, and the owner, never
change by this press. Admin is for systems that came in through the application.

### D6. Where the facts are

The head commit and the base branch come from the host's answer when Seam opens the pull request.
They are kept in `job.detail` (`head`, `base`). A pull request opened before this change has no
`head` and cannot be merged from Seam. The history entry is a row of `event`.

## Risks / Trade-offs

- [The application lacks the two read permissions] -> fail closed, said in words; the operator accepts them.
- [A repository forbids squash merges] -> the host answers 405; Seam says the host did not allow it.
- [The reviewer of a pull request is not a person of Seam] -> unchanged: the host's own review rules apply to the merge call.

## Migration Plan

No database migration. Rollback: revert the commit; rows keep working (extra `detail` keys). The
application's two new read permissions stay on the host until the operator removes them.
