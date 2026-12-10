# Spec Delta

## ADDED Requirements

### Requirement: Only the operator reaches hosting
The hosting page and its actions SHALL answer only the operator of this Seam, checked on the server, and the page SHALL show the label Beta.

#### Scenario: A person who is not the operator
- **WHEN** a signed-in person who is not the operator opens or posts to `/operator/hosting`
- **THEN** Seam answers 403 and changes nothing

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
