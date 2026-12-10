# Spec Delta

## Purpose

How a card that Seam cannot fix itself recommends a change, how the recommendation is vetted, and how the life cycle of a change stays on the security check.

## ADDED Requirements

### Requirement: A card that Seam cannot fix itself recommends a change
The card SHALL show "Seam recommends:" with one sentence, and one primary button "Prepare this change". "Open an issue instead" SHALL be behind Details, except when this Seam makes no changes. The card SHALL NOT show a lock file or an advisory id.

#### Scenario: A page view
- **WHEN** a person opens the security check
- **THEN** the cards show the recommendation and Seam makes no model call

### Requirement: The recommendation is vetted before it is shown
The press of "Prepare this change" SHALL build a draft of at most 600 characters and ask Amazon Nova Lite once to keep or revise it. A revised text SHALL pass the free screen and the Nova check of requests before it is shown. If any step fails or refuses, the draft SHALL be used. The vetted text SHALL be kept for the finding, so a second press makes no model call.

#### Scenario: The review refuses
- **WHEN** the revised text fails the Nova check
- **THEN** the page shows the draft

### Requirement: Ask for a change opens with the vetted text
The page SHALL hold the text in an editable box, the full consent wording with its checkbox, and one button. The id of the finding SHALL be checked again on the server, and an id that is not a card of a person in this system SHALL start nothing.

#### Scenario: A forged id
- **WHEN** a form names a finding that is not a card of a person in this system
- **THEN** Seam starts no change and makes no model call

### Requirement: The life cycle stays on the card
A change that starts from a card SHALL show on that card: running (with the start time), ready (a link to the pull request and "Approve and merge"), merged (the date and the link), or not done (the reason and "Try again"). A fix card SHALL show the link to its pull request when it is ready and when it is merged. The home SHALL count a ready change of a card once.

#### Scenario: A ready change
- **WHEN** a change from a card has a pull request
- **THEN** the card links to it and the count of things that need the founder is not raised
