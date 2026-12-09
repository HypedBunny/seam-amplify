# Spec Delta

## Purpose

Who is an admin of a system and what an admin may do.

## ADDED Requirements

### Requirement: The owner makes a reviewer an admin, and back
In a system's Settings, the owner SHALL be able to make a reviewer an admin and an admin a reviewer. No other person and no other role SHALL change by this press.

#### Scenario: A reviewer becomes an admin
- **WHEN** the owner presses "Make admin" beside a reviewer
- **THEN** the person is an admin and the history says who changed it

#### Scenario: An admin tries to make an admin
- **WHEN** an admin sends the form
- **THEN** Seam refuses

### Requirement: An admin may approve fixes and merge
An admin SHALL be able to approve recommended fixes and press "Approve and merge". A reviewer SHALL only read.

#### Scenario: A reviewer presses
- **WHEN** a reviewer sends the approval form or the merge form
- **THEN** Seam refuses and starts nothing
