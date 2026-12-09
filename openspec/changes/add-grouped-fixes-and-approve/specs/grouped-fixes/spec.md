# Spec Delta

## Purpose

How Seam recommends fixes, groups the compatible ones, and opens one pull request for a group.

## ADDED Requirements

### Requirement: Seam recommends fixes and never opens one by itself
A system's page SHALL have a "Recommended fixes" area that says how many fixes Seam recommends. Seam SHALL open a pull request for a recommendation only after an owner or an admin approves it with one press.

#### Scenario: Nothing starts by itself
- **WHEN** a look finds fixable packages and nobody presses
- **THEN** the page lists the recommended fixes and Seam opens no pull request

### Requirement: Compatible packages form one group
All packages of one lock file whose target is not a new major version SHALL form one group. A package with a new major version SHALL stand alone. A package that needs a person SHALL not be recommended. Exact pins of one `requirements.txt` whose target is not a new major version MAY form one group.

#### Scenario: Two packages of one lock file
- **WHEN** `package-lock.json` has two vulnerable packages with minor targets and one with a new major version
- **THEN** the area shows one group of two packages and one recommendation for the third, alone

#### Scenario: A hand-made form with a major move
- **WHEN** a person sends a form that names a group that holds a package with a new major version
- **THEN** Seam finds no such recommendation, says the recommendation changed, and starts no job

### Requirement: One pull request moves every package of a group
For an approved group, Seam SHALL open ONE pull request that moves every package of the group, and that touches only the lock file and its one manifest (or only `requirements.txt`). If any package cannot be moved, Seam SHALL open no pull request and SHALL say which one.

#### Scenario: A group of a lock file
- **WHEN** an owner approves a group of two packages of `package-lock.json`
- **THEN** one pull request holds both targets and changes only `package-lock.json` and `package.json`

#### Scenario: A job that touches another file
- **WHEN** the branch of the job changes a file other than the lock file and its manifest
- **THEN** Seam opens no pull request and deletes the branch

### Requirement: One job at a time for a system
Seam SHALL run one fix job at a time for a system, also for a group.

#### Scenario: Pressed twice
- **WHEN** two presses come for the same group, or for two groups of one system
- **THEN** the second says that Seam is on it already, and one job runs
