# Spec Delta

## Purpose

How the answer to a press shows on a page, and how the check of a request treats a failure.

## ADDED Requirements

### Requirement: The answer to a press is a toast
The page SHALL show the answer to a press as one toast above the content. An answer that says Seam did not do what was asked SHALL be a red toast with `role="alert"` that stays until it is closed. Any other answer SHALL be a calm toast with `role="status"` that goes after 10 seconds. The toast SHALL be in the page without scripts, SHALL have a close button with an accessible name, and SHALL link to the card that it is about when the page has that card.

#### Scenario: A refusal
- **WHEN** a person asks for a change and does not tick the consent box
- **THEN** the page shows a red toast with `role="alert"` that says Seam sent nothing

#### Scenario: A start
- **WHEN** a person asks for a change and Seam starts it
- **THEN** the page shows a calm toast with `role="status"`

### Requirement: The check of a request tries once more
The safety check of a request SHALL make one more call when a call fails or the answer is not valid, and SHALL start nothing when the second try fails. Each failure SHALL write one line to the log with its kind, and the line SHALL NOT hold the request or the words of the model.

#### Scenario: A bad answer, then a good one
- **WHEN** the first answer of Nova is not valid and the second allows the request
- **THEN** Seam starts the change
