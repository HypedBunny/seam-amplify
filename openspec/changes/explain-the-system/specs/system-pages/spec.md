# Spec Delta

## Purpose

How "Your system" explains the system, how the tour stands out, and how the home reports merges.

## ADDED Requirements

### Requirement: Your system explains what the founder has
Your system SHALL show, in this order, "What it is for", "What it does" (at most 5 flows, the rest behind Details), "What it is made of", "What it connects to" and "How the parts connect". The sources of each statement SHALL be behind Details.

#### Scenario: The demo
- **WHEN** a visitor opens `/demo/model`
- **THEN** the five sections appear in that order and Details holds the sources

### Requirement: Outside services come from the maps only
"What it connects to" SHALL list the outside services that a stored map of a repository holds, grouped by kind (payments, databases, e-mail, hosting and cloud, sign-in, files and storage, analytics and monitoring, other), each with its name and the parts that use it. It SHALL NOT list a service that no map holds.

#### Scenario: A stored service that no map holds
- **WHEN** the stored links name a service that no map holds
- **THEN** the page does not show it

### Requirement: The tour stands out
The tour card SHALL have a glow and a border in the accent colour, and its target SHALL have a glow. The glow SHALL pulse only under `prefers-reduced-motion: no-preference`. On a phone the card SHALL dock at the foot and the page SHALL keep room to scroll.

#### Scenario: Reduced motion
- **WHEN** the person asks for reduced motion
- **THEN** the glow stays and does not move

### Requirement: The home reports the last merge
The home SHALL say "Last merge on <date>" for the latest merge of a fix or a change that Seam merged or recorded as merged.

#### Scenario: A change merged after a fix
- **WHEN** a change was merged after the latest fix
- **THEN** the line shows the date of the change

### Requirement: A merge on the host is recorded by the watch
When the daily watch finds that a pull request of Seam was merged on the host, it SHALL record the merge with its time and `outside: true` in the job's detail, so that the page stops offering "Approve and merge".

#### Scenario: Merged on the host
- **WHEN** a person merges a pull request of Seam on the host
- **THEN** the next watch records it and the button is gone
