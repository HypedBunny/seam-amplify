# Spec Delta

## Purpose

How Seam's pages lead with what needs a person and keep the detail behind "Details".

## ADDED Requirements

### Requirement: The home says what needs the person
A system's home SHALL lead with how many things need the person, and show one card for each: a fix to approve, a fix to prepare, or a problem that Seam cannot fix alone. A card SHALL carry one action. Versions, files, advisories and what Seam checked SHALL sit behind "Details".

#### Scenario: A fix is ready
- **WHEN** Seam opened a pull request for a fix and an owner opens the home
- **THEN** its card has "Approve and merge", which opens the screen where it is decided, and merges nothing by itself

#### Scenario: A reviewer
- **WHEN** a reviewer opens the home
- **THEN** a card has no button, and says that an owner or an admin acts

### Requirement: The decision is on a screen of its own
Seam SHALL merge only from the screen "Approve and merge" of a pull request that Seam opened, for an owner or an admin. The screen SHALL say, in the words of every page, that Seam merges only when an owner or admin presses Approve and merge, and only if the host shows the pull request ready to merge.

#### Scenario: A reviewer opens the screen
- **WHEN** a reviewer opens the address of the screen
- **THEN** Seam refuses

### Requirement: The consent of a change is in full
The box of Ask for a change SHALL show beside its tick box the whole consent: that the code and the request go to the AI provider, which keeps them until Seam deletes them, 7 days after the job ends.

#### Scenario: The page of a change
- **WHEN** the owner opens Ask for a change
- **THEN** the consent is the whole sentence, and the cost and the limits are behind "Details"

### Requirement: The connect step keeps the terms line
The connect step SHALL say "By connecting, you agree to Seam's terms of use and its privacy policy." beside the button that connects.

#### Scenario: Add a system
- **WHEN** a person opens Add a system
- **THEN** the line and the links to the terms and the policy are on the page
