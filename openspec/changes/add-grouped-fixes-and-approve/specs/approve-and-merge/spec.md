# Spec Delta

## Purpose

How an owner or an admin merges a pull request that Seam opened, from Seam.

## ADDED Requirements

### Requirement: Seam merges only when an owner or an admin presses Approve and merge
Seam SHALL merge a pull request only when an owner or an admin of the system presses "Approve and merge" in Seam, and only a pull request that Seam opened. Seam SHALL use its application's token of that one repository with the least permissions.

#### Scenario: A reviewer
- **WHEN** a reviewer sends the merge form
- **THEN** Seam refuses, and the host receives no merge call

### Requirement: The merge is checked before it is made
Seam SHALL decide from the host's pull request alone (`GET /repos/{o}/{r}/pulls/{n}`), with no check and no status read. Seam SHALL merge only when the pull request is open, its head is still Seam's own branch (under `seam/`) at the commit Seam recorded, it targets the branch Seam chose, it is not a draft, `mergeable` is true and `mergeable_state` is `clean`. The merge call SHALL carry the recorded commit as `sha`.

#### Scenario: A commit was added
- **WHEN** a person pushes a commit to Seam's branch after Seam opened the pull request
- **THEN** Seam refuses to merge, says the branch changed, and the host receives no merge call

#### Scenario: A branch that is not Seam's
- **WHEN** the job's pull request has a head branch that is not under `seam/`
- **THEN** Seam refuses to merge

#### Scenario: The host does not show the pull request ready
- **WHEN** `mergeable_state` is `unstable`, `blocked`, `dirty`, `behind`, `unknown` or `has_hooks`, or the pull request is a draft, or `mergeable` is null or false
- **THEN** Seam refuses to merge and says why in plain words, and the host receives no merge call

#### Scenario: No new permission
- **WHEN** the application is installed with its six permissions
- **THEN** Approve and merge works, because Seam reads no check and no status

### Requirement: Seam records who approved and when
After a merge, Seam SHALL record in the system's history who approved it, the pull request and the time.

#### Scenario: A merge
- **WHEN** an owner approves and the merge succeeds
- **THEN** the history has a line with the owner's account and the pull request's number

### Requirement: The promise
Every page, the privacy policy, the terms, "How Seam works" and the pull request text SHALL say "Seam merges only when an owner or admin presses Approve and merge, and only if GitHub shows the pull request ready to merge." in place of "Seam never merges" and "never writes to a main branch".

#### Scenario: The pages
- **WHEN** a person reads the terms and a pull request of Seam
- **THEN** none says that Seam never merges, and each says when Seam merges
