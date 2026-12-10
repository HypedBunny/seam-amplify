# Spec Delta

## Purpose

How a later connection joins an existing system, and when Seam reuses the graph file that a repository holds.

## ADDED Requirements

### Requirement: A later connection asks where the repositories belong
With Learn on, when a connection brings repositories that are in no system of the owner, and a system of the owner has room for all of them, Seam SHALL make nothing at once and SHALL ask where the repositories belong. The choices SHALL be the systems that have room, and "A new system". Until the owner answers, the repositories SHALL be in no system.

#### Scenario: A system of the same host owner
- **WHEN** a second connection brings a repository and one system holds a repository of the same host owner
- **THEN** the step shows, that system is chosen, and the answer adds the repository to it through the same code as "Add another repository"

#### Scenario: No room
- **WHEN** no system of the owner has room for all the new repositories
- **THEN** Seam makes a system at once, as before

#### Scenario: Learn off
- **WHEN** Learn is off
- **THEN** a connection makes a system at once, as before, and the step does not exist

### Requirement: Only the owner of a system adds to it
A system SHALL be a choice only when its owner is the person who connects, it came in through Seam's application, Seam still reads it, and it was made of the same installation. A system SHALL hold at most five repositories.

#### Scenario: A system that is not the person's
- **WHEN** a person answers with the number of a system that they only review
- **THEN** Seam refuses, and adds nothing

### Requirement: Seam reuses its own graph file only when it is true
When Seam reads a repository for the first time, it SHALL read `.seam/graph.json` from the branch that Seam reads, with no write. Seam SHALL use the file as the graph only when the file has the keys and the version that Seam writes, is within the size cap, and names this repository. Every id in it SHALL be one that Seam writes, and no text in it SHALL hold a control character.

#### Scenario: A file that is not true
- **WHEN** the file is broken or too big, has extra or missing keys, or names another repository
- **THEN** Seam ignores it and builds the graph from the code

### Requirement: The file must be current
Seam SHALL use the file only when it is of the branch's head commit, or of an earlier commit when the host lists only files under `.seam/` between the two. The earlier commit SHALL be named by its own full name. Seam SHALL then not read the code, and SHALL say once in the history that it knew the repository from before.

#### Scenario: A true file
- **WHEN** a repository joins a system and holds a valid file at the head commit
- **THEN** Seam stores the file as the graph, reads no archive, and writes the history line once

#### Scenario: Code changed since the file
- **WHEN** the head commit has a change of code that the file does not hold
- **THEN** Seam ignores the file and builds the graph from the code

### Requirement: The file decides nothing about people
The file SHALL never decide which system, owner or person a repository belongs to, SHALL never confirm a model, and SHALL never skip the owner's confirm.

#### Scenario: A reused graph
- **WHEN** Seam stored a graph from the file
- **THEN** the model is not confirmed until the owner confirms it
