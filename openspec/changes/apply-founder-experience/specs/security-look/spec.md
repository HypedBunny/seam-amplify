# Spec Delta

## MODIFIED Requirements

### Requirement: The look's state on the system's page
The system's page SHALL say "Seam is looking at this system" with a sentence about the step under way while a look runs, and, when it is over, one line under the first sentence: "Seam checked your software <day> at <time>. It checks again <day>."

#### Scenario: The first look after connecting
- **WHEN** a system has just been connected
- **THEN** its page shows "Looking now" and a sentence such as "Asking GitHub what this system is built from. What Seam finds appears here in a few minutes."
- **AND** within minutes the page shows when Seam checked and when it checks again

### Requirement: The findings in plain words, one entry for a package
The page SHALL show one card for the known problems of a package of a file, titled "N security gaps" (or "N urgent security gaps" when one is Critical) with "In K building blocks your system uses.", and SHALL keep the versions, the files and the advisories in the detail of the card.

#### Scenario: Old packages pinned in lock files
- **WHEN** the repository pins old versions of known packages in `requirements.txt`, `package-lock.json` and `composer.lock`
- **THEN** each package has a card with the number of its security gaps and one plain line of what Seam can do
- **AND** the detail of the card holds each problem with its advisory and the move to a safe version
- **AND** a version line out of support has a card "<product> is out of support"

### Requirement: Look again now
The owner SHALL be able to start a look at once, with "Look again" under the first sentence of Home. A card carries no "New" mark: the worst problem leads, and a problem first seen in the latest look is a card like any other.

#### Scenario: Nothing changed
- **WHEN** the owner presses "Look again" and the repository did not change
- **THEN** the page shows that Seam is looking, then when Seam checked, with a later time

#### Scenario: A package was added
- **WHEN** a vulnerable package is added to `requirements.txt` and the owner presses "Look again"
- **THEN** it has a card among the others, ordered by how urgent it is
