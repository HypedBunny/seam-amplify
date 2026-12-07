# Spec Delta

## ADDED Requirements

### Requirement: Seam runs on AWS Amplify
The control plane SHALL run as a Node.js server on AWS Amplify Gen 3, with its data in the Postgres database of the Amplify backend. No part of Seam SHALL run on Cloudflare.

#### Scenario: A page is asked for
- **WHEN** a person opens any page of Seam at its Amplify URL
- **THEN** the answer is the same as the answer of the control plane's `handle` for that request

### Requirement: One request at a time
The control plane SHALL let only one request do its local work (reading and writing its data) at a time, across all server instances. While a request waits for an outbound call, another request MAY run, as on the Durable Object. A request that waits longer than 10 seconds for its turn SHALL get the status 503 with Seam's own words.

#### Scenario: Two requests at the same time
- **WHEN** two requests arrive at two server instances at the same time
- **THEN** the second one does no local work until the first one has written its response or waits for an outbound call

#### Scenario: A long scheduled run
- **WHEN** the scheduled steps wait for their outbound calls
- **THEN** a visitor's page is answered in that time

### Requirement: The scheduled steps start from outside
The steps that the Durable Object's alarm ran SHALL run when `POST /internal/tick` is called with the right secret. A call with no secret or a wrong secret SHALL get the status 403 and run nothing.

#### Scenario: The schedule calls the route
- **WHEN** the schedule calls `POST /internal/tick` with the right secret
- **THEN** each step runs once, and a step that fails does not stop the steps after it

#### Scenario: A stranger calls the route
- **WHEN** a request without the secret calls `POST /internal/tick`
- **THEN** the answer is 403 and no step runs

### Requirement: A public demo
A visitor with no sign-in SHALL be able to open `GET /demo` and read the pages of one demo system. No request SHALL change the demo system, call a model or call the Git host.

#### Scenario: A judge opens the demo
- **WHEN** a visitor who is not signed in opens `/demo`
- **THEN** the visitor sees the demo system's findings in plain words
- **AND** every action says "Sign in with GitHub to do this"

#### Scenario: A write to the demo
- **WHEN** any request tries to change the demo system
- **THEN** the request is refused and nothing is written
