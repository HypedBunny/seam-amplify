# Spec Delta

## ADDED Requirements

### Requirement: The system's page leads with a verdict
The page of a system of the application SHALL lead, after a look, with the number of critical problems set large (or the number of problems when none is critical), the counts as a heading, and when Seam looked and looks next.

#### Scenario: A system with critical problems
- **WHEN** the owner opens a looked system with 68 problems, 8 of them critical, in 5 parts
- **THEN** the first thing under the system's name is the number 8 with the word "critical"
- **AND** the heading says "68 problems, 8 of them critical, in 5 parts"

#### Scenario: A calm system
- **WHEN** the last look found 3 problems and none is critical
- **THEN** the large number is 3 with the word "problems"

### Requirement: Each entry ends in one action column
Each entry of the list SHALL be one row of its rank, what it is, how bad, and the move it needs, with its action and the action's result in a column of their own. The rule that a person reviews and merges and that Seam never merges, and the rule of who can read an issue, SHALL be in view before the first "Fix this" and before "File every critical problem as an issue".

#### Scenario: A package with a fix
- **WHEN** the owner opens a system where pyyaml 5.1 has a fix
- **THEN** the entry's action column holds "Fix this" and a quiet "Open an issue" for its worst problem
- **AND** after the fix opens, the column shows "Fix opened" and the link to the pull request

### Requirement: Ask for a change is a page of its own
"Ask for a change" SHALL be a page of the system (`/systems/<id>/change`) in the system's navigation. The consent sentence SHALL sit beside its tick box and what one change costs at most and what was spent SHALL sit at the button. The system's changes SHALL be listed with the date each was asked, newest first. A press SHALL answer on that page, and that page SHALL reload itself while a change runs.

#### Scenario: An old result does not read as new
- **WHEN** the owner opens the change page of a system whose last change ended a day ago without a pull request
- **THEN** that change shows with the day and time it was asked, "No pull request", the reason, and its cost
- **AND** the system's page says "Your last change, asked <the day and time>: no pull request."

#### Scenario: A press without the tick
- **WHEN** the owner presses "Ask for a change" without the tick
- **THEN** the answer goes to the change page, which says that Seam sent nothing

### Requirement: Who may open the change page
The change page SHALL open for the owner and the reviewer of the system, as the system's page does, and for nobody else. Only the owner SHALL see the form and press it.

#### Scenario: A reviewer reads the changes
- **WHEN** a reviewer opens the change page
- **THEN** the reviewer sees the dated list of changes and "Only the owner of this system can ask for a change.", with no form
- **AND** a press by the reviewer is refused and starts nothing

#### Scenario: The invited person and a stranger
- **WHEN** a person invited to the set-up, or a person with no place in the system, opens the change page
- **THEN** Seam refuses it, as it refuses the system's page
