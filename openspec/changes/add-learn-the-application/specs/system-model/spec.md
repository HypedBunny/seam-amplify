# Spec Delta

## ADDED Requirements

### Requirement: Seam builds a graph of each repository after the first look
When the first look of a system ends, and Learn is switched on, Seam SHALL build one graph for each repository of the system, at one commit, with tree-sitter, and SHALL keep only its condensed form, never code.

#### Scenario: A system of two repositories
- **WHEN** the first look of a system with two repositories ends
- **THEN** Seam builds one graph for each repository, each with its commit
- **AND** each graph uses graphify's node ids and edge schema, and each node names its repository
- **AND** Seam keeps no code, no function body and no tarball; the one text of a file that it keeps is the first 1,500 characters of each repository's README

#### Scenario: A file that does not parse
- **WHEN** a code file has a syntax error
- **THEN** Seam counts it, goes on with the next file, and the page says how many files did not parse

### Requirement: The graph records what a change needs to know
Each graph SHALL record the structure, the entry points, the data, the connections, how the system runs, its tests and its risks, and each fact SHALL name the files it came from.

#### Scenario: Entry points and data
- **WHEN** a repository serves `POST /api/orders/` and has an orders table in its migrations
- **THEN** the graph holds the route with its method and the file that serves it
- **AND** the table, its fields, and the parts that read or write it

#### Scenario: Settings are named, never read
- **WHEN** code reads a setting such as `STRIPE_KEY`
- **THEN** the graph holds the name of the setting and the part that reads it
- **AND** never its value

### Requirement: Seam links the repositories of a system through four kinds of contract
Seam SHALL link repositories where one's output is another's input: a route served and a URL called, an API description and a client generated from it, a shared database, and a shared package. Each link SHALL name its kind, SHALL come from an exact match, and SHALL be marked inferred until the owner confirms the model.

#### Scenario: A shop calls an API
- **WHEN** the shop's checkout calls `POST /api/orders/` and the API serves that route
- **THEN** the system graph holds a link of the kind "route" from the checkout to the orders route, marked inferred

#### Scenario: A front end uses a generated client
- **WHEN** one repository has an OpenAPI description and another has a client generated from that description, and no URL is written in its code
- **THEN** the system graph holds a link of the kind "API description" between the two

#### Scenario: A client calls a route that is gone
- **WHEN** a repository calls a route that the other repository no longer serves
- **THEN** the model page asks the owner about it, and Seam changes neither repository's graph

### Requirement: Each repository holds its own graph, through pull requests only
Seam SHALL offer each repository's condensed graph as `.seam/graph.json` in graphify's format, and SHALL add or change it only through a pull request.

#### Scenario: After the owner confirms the model
- **WHEN** the owner confirms the model of a system after its full learn
- **THEN** Seam opens one pull request for each repository that adds `.seam/graph.json`, and pushes nothing to the branch the owner merges into

#### Scenario: With a fix
- **WHEN** Seam opens a "Fix this" pull request in a repository that has `.seam/graph.json`
- **THEN** the same pull request carries the updated graph

### Requirement: Seam asks which branch is live, and takes main when in doubt
When a repository joins a system, Seam SHALL ask which branch is live in production, SHALL offer its own suggestion with the reason, and SHALL take `main` (or the default branch when there is no `main`) when the owner is not sure and no deploy workflow names the production branch.

#### Scenario: A deploy workflow names the production branch
- **WHEN** the repository's workflow deploys `release` to an environment named production
- **THEN** Seam suggests `release`, with the reason "live in production, from" and the workflow's file name

#### Scenario: The owner is not sure
- **WHEN** the owner presses "Not sure" and nothing in the repository names the production branch
- **THEN** Seam reads `main`, and Settings says so and lets the owner change it

#### Scenario: No main branch
- **WHEN** the repository has no `main` branch and nothing names the production branch
- **THEN** Seam reads the repository's default branch

### Requirement: Nova builds the model, and every claim has a source
Seam SHALL ask Amazon Nova once for a learn, with the condensed graphs and never code, and SHALL keep only the parts of its answer whose sources are in the graph.

#### Scenario: A sentence without a source
- **WHEN** Nova's answer has a flow whose sources are empty or not in the graph
- **THEN** Seam drops that flow and keeps the rest

#### Scenario: An answer that is not the expected JSON
- **WHEN** Nova's answer is not valid JSON of the expected shape
- **THEN** the learn fails, nothing is counted, and the page says so in words

### Requirement: The owner confirms the model
Seam SHALL show the model to the owner of the system, and SHALL use a model in no action until the owner confirms it.

#### Scenario: The owner confirms
- **WHEN** the owner presses "Yes, this is my system"
- **THEN** the model is confirmed, with the time and the owner
- **AND** "Ask for a change", "Fix this" and "Explain this" use it from then on

#### Scenario: The owner corrects
- **WHEN** the owner saves a correction
- **THEN** Seam asks Nova again over the same graphs with the correction in the prompt, with no new parse, and the call counts against the monthly limit of Nova

#### Scenario: A reviewer
- **WHEN** a reviewer of the system opens the model page
- **THEN** they can read the model, and see no button to confirm or correct it

### Requirement: One full learn, then the model stays current
Seam SHALL make one full learn of a system, and SHALL then update the graphs and the model from what changed, re-reading only the changed files. Each call to Nova SHALL count against the same monthly limit as "Explain this".

#### Scenario: A pull request that Seam opened is merged
- **WHEN** a pull request that Seam opened for "Fix this" or "Ask for a change" is merged
- **THEN** at the next tick Seam updates the graph from that pull request's changed files, without a button
- **AND** the system's history says that the model was updated

#### Scenario: The code changed outside Seam
- **WHEN** the daily look finds that a branch has commits that do not belong to a pull request that Seam opened
- **THEN** the system page says "Your code changed outside Seam" with the number of files and commits, and shows Sync
- **AND** nothing is updated until the owner presses Sync

#### Scenario: Sync
- **WHEN** the owner presses Sync
- **THEN** Seam re-parses only the added and changed files, drops the removed ones, and asks Nova only about the parts they touch

#### Scenario: An update changes the shape of the system
- **WHEN** an update adds or removes a part, a link between repositories or an integration
- **THEN** the page shows those changes for the owner to check, marked inferred until the owner confirms them

#### Scenario: A second full learn
- **WHEN** a system already had its full learn
- **THEN** Seam offers no new full learn, only Sync and the correction box

#### Scenario: The monthly limit of Nova is used up
- **WHEN** an update or a correction would pass the monthly limit of Nova
- **THEN** Seam does not call Nova, keeps the graph updated without new names, and says when it can ask again

### Requirement: The demo shows a confirmed model
With the demo on, the demo system SHALL have two repositories and a confirmed model that a visitor can read without signing in.

#### Scenario: A visitor reads the demo's model
- **WHEN** a visitor opens the demo and then the model page
- **THEN** they see the purpose, the map of the parts across both repositories, and "Confirmed"
- **AND** nothing calls a model
