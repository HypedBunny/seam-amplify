# Spec Delta

## ADDED Requirements

### Requirement: Hosting is the system's own "Look after it"
Each system SHALL have a "Look after it" page with one row for each of its repositories, where its owner and its admins put a repository live, deploy it again, pause it and resume it. The page SHALL show the label Beta. While it is a beta, the server SHALL answer "not found" to every person but the operator.

#### Scenario: An owner who is not the operator
- **WHEN** the owner of a system, who is not the operator, opens or posts to `/systems/<id>/look-after`
- **THEN** Seam answers 404 and changes nothing

#### Scenario: The operator and another person's system
- **WHEN** the operator opens or posts to the page of a system that the operator is not in
- **THEN** Seam answers 404 and changes nothing

### Requirement: Seam hosts only what it can build
Seam SHALL host a system only when its files show how to build it, and SHALL say why when it cannot.

#### Scenario: A framework that needs an adapter in its code
- **WHEN** the system is a Nuxt, Astro or SvelteKit app
- **THEN** Seam marks it "Not ready for hosting yet" and says that the adapter must be added first

### Requirement: Usage is recorded against the owner
Seam SHALL record each hosted app's usage and estimated cost for each month against the owner of the system, and SHALL charge nothing.

#### Scenario: The hourly metering
- **WHEN** an hour has passed since an app's last metering
- **THEN** Seam writes the month's requests, data out, compute, memory, build time, database hours and estimated cost to the owner's row

### Requirement: Limits pause an app
Seam SHALL pause a hosted app at $5 a month for the app, at $10 a month for all hosted apps, or when the AWS account reaches 80% of any free allowance.

#### Scenario: An app reaches its limit
- **WHEN** an app's estimated cost reaches $5 this month
- **THEN** Seam deploys a paused page in its place and deploys nothing more until the operator presses Resume
