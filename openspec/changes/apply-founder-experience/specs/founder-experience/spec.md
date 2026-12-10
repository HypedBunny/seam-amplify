# Spec Delta

## Purpose

How Seam speaks to a founder who is not technical: one sentence first, one question at a time, one progress line, plain words, and everything in one place.

## ADDED Requirements

### Requirement: Seam speaks first, in one sentence
The home of a system SHALL lead with one sentence that says the state: "N things are waiting for your yes." when a pull request is ready, "Nothing needs you. Seam is working on N things." when Seam makes something, and "All good. Nothing needs you." when nothing is open. One line under it SHALL say when Seam looked and when it looks next, and the owner SHALL have "Look again". The home SHALL NOT say the same fact again in another sentence.

#### Scenario: A change is ready
- **WHEN** a pull request of Seam is ready and an owner opens the home
- **THEN** the first line says "1 thing is waiting for your yes."
- **AND** the line under it says when Seam checked and when it checks again

#### Scenario: Seam makes a change
- **WHEN** a fix or a change runs and nothing else is ready
- **THEN** the first line says "Nothing needs you. Seam is working on 1 thing."

#### Scenario: Seam can fix problems that matter
- **WHEN** nothing is ready or running and Seam can fix a High or Critical problem
- **THEN** the first line says "Nothing is waiting for your yes. Seam can fix N things." and not "All good"

### Requirement: Seam asks, and the person answers where they are
A fix that is ready, a group of fixes, a recommended change and a change that the person asked for SHALL be a question card under "Seam asks you", with "Yes, put it live", "Not now" and "What exactly changes?". "Yes, put it live" SHALL merge the pull request and return to the card with a toast. A reviewer SHALL see the question and how far it is, with no button.

#### Scenario: Yes, put it live
- **WHEN** an owner or an admin presses "Yes, put it live" on a ready fix
- **THEN** Seam merges the pull request only if the host shows it ready
- **AND** the page returns to that card with a toast that says what happened, and the item is under "Done"

#### Scenario: A reviewer
- **WHEN** a reviewer opens the home
- **THEN** each question shows how far it is and has no button

#### Scenario: Not now
- **WHEN** an owner or an admin presses "Not now"
- **THEN** the card leaves "Seam asks you" until Seam's next daily look and shows under "Seam suggests" with "Ready when you are. Seam asks again tomorrow." and "Look at it now"

#### Scenario: The old screen of approval
- **WHEN** a person opens the address of the old screen of approval
- **THEN** Seam leads to the card on the home

### Requirement: One progress line, the same four steps
Every item SHALL show how far it is with the same four steps: Found, Seam is fixing, Ready for you, Live. An item that Seam makes SHALL say "Step 1 of 2: making the change" or "Step 2 of 2: checking that it is safe".

#### Scenario: A fix that Seam makes
- **WHEN** a fix runs
- **THEN** its card is under "Seam is working on" with the second step marked, its sub-step in words, and "Nothing for you to do."

### Requirement: Plain words on the face, the technical part on request
A card SHALL show one quiet label of urgency: Urgent for Critical, Soon for High, and No rush for Moderate and Low. A card SHALL NOT show a version number, an advisory id, a package name that is not the product's own name, or a pull request on its face. These SHALL be in "What exactly changes?", under "For your developer", with the link to the pull request.

#### Scenario: A package problem
- **WHEN** a package has two known problems and one is Critical
- **THEN** the card is titled "2 urgent security gaps" with "In 1 building block your system uses."
- **AND** the versions, the files and the advisory ids are in the detail

#### Scenario: End of support
- **WHEN** a product line no longer gets security fixes
- **THEN** the card is titled "<Name> is out of support" with the name of the product and no version

### Requirement: Seam suggests what it can do
Under "Seam suggests", each problem that Seam can fix SHALL have "Let Seam do it", worst first. A fix that needs no AI SHALL start at once. A recommended change SHALL open the step of consent on the card: the vetted text, the consent with its tick box, and "Yes, start". A problem that Seam cannot fix SHALL say so in one line. A thing that did not work SHALL say "Not done: <reason>" with "Try again". The low problems SHALL be folded as "Seam is watching N more".

#### Scenario: A recommended change
- **WHEN** the owner presses "Let Seam do it" on a problem that needs a change
- **THEN** the card opens the step of consent with the text, the whole consent sentence, a tick box that is required, and "Yes, start"

### Requirement: Asking for a change is a box on the home
The home SHALL have one box, "Ask Seam", for the owner. The consent sentence with its required tick box and the count of the month SHALL sit under the box. With scripts they SHALL show when the box has focus or words. Without scripts they SHALL always show. A press that Seam refuses SHALL keep the words in the box. The address of the old page of Ask for a change SHALL lead to the box, and with a finding to that card's own step.

#### Scenario: A refused press
- **WHEN** the owner presses "Ask Seam" and does not tick the consent
- **THEN** a red toast says that Seam sent nothing and the words stay in the box

### Requirement: Done and the full log
The home SHALL list the latest merged fixes and changes under "Done", newest first, each with its date, and "See everything" SHALL lead to the full log.

#### Scenario: A merged fix
- **WHEN** an owner says yes to a ready fix
- **THEN** it shows under "Done" with the date

### Requirement: One bar of three places
A system's pages SHALL have one light bar with the brand, three places (Home, Your system, Settings), the name of the system with a switcher to the other systems and to "All systems", and the account menu. The bar SHALL wrap on a phone, and SHALL keep the link that skips to the main content, visible focus and AA contrast in light and dark.

#### Scenario: A system's page
- **WHEN** a person opens a page of a system
- **THEN** the bar shows Home, Your system and Settings, and the current place is marked
- **AND** the stages Check, Fix and change, Learn the application and Look after it are not in the navigation

### Requirement: The promise, in two forms
The screens of the founder SHALL say "Seam puts a change live only when you say yes, and only if GitHub shows it ready." The terms, the privacy policy, the pull request text and the permission sentences SHALL say "Seam merges a pull request only when an owner or admin presses Yes, put it live, and only if GitHub shows the pull request ready to merge." Seam SHALL NOT say "free", "read-only", that it keeps none of the code, or that it never merges.

#### Scenario: The terms
- **WHEN** a person reads the terms
- **THEN** they hold the precise sentence with the name "Yes, put it live"

### Requirement: Your system says what you run
Your system SHALL lead with "This is what you run." and the purpose in at most two sentences.

#### Scenario: A confirmed system
- **WHEN** a person opens Your system
- **THEN** the first line says "This is what you run." and the purpose follows in at most two sentences

### Requirement: Your system shows the tools it depends on
Under "The tools your system depends on" Your system SHALL show one card for each outside service that the maps of the system show, and for none that they do not show. A card SHALL show its kind as a quiet label, its name, one line of what it does for the business, and its state: "Fine", or "N suggestion(s) on Home" with a link to Home when an open item is about the building block of that tool. An unknown service SHALL show its name and "Seam found it in the code."

#### Scenario: A tool with a suggestion
- **WHEN** an open item on Home is about the building block of a tool that the maps show
- **THEN** its card says "1 suggestion on Home" and links to Home
- **AND** a tool with no open item says "Fine"

#### Scenario: A service that the maps do not show
- **WHEN** a service is stored but is in no map
- **THEN** no card shows it

#### Scenario: No code that Seam reads
- **WHEN** Seam has read no code of the system yet
- **THEN** the page keeps its plain message and shows no tool and no fold

### Requirement: Your system asks if the picture is right
A picture that waits SHALL be a question card, "Is this picture right?", with "Yes, this is my system" and "Correct it". A confirmed picture SHALL be one quiet row, "You confirmed it on <date>. Seam keeps it up to date.", with "Correct it", and "Sync" only when the code changed outside Seam. Everything else SHALL be folded under "How it fits together" in at most three folds.

#### Scenario: The picture is confirmed
- **WHEN** the owner presses "Yes, this is my system"
- **THEN** the question becomes one quiet row with "Correct it"
- **AND** the row has "Sync" only when Seam saw a change that was made outside Seam

### Requirement: Your systems and the first run use the cards of Home
Your systems SHALL show one card for each system with the verdict of its Home in short ("1 thing is waiting for your yes.", "Seam is working on 1 thing.", "All good.") and "Open", and "Add a system" as the quiet action. The first run SHALL say "Connect your first system." and ask one question in a card, with the terms line at the connect button and the permission list folded under "What Seam can and cannot do". The step "Where do these repositories belong?" SHALL be a card of the same style.

#### Scenario: A system waits for a yes
- **WHEN** a system has a fix that is ready
- **THEN** its card is marked as a question and says "1 thing is waiting for your yes."

#### Scenario: The first run
- **WHEN** a person has no system
- **THEN** the page says "Connect your first system." with one primary button, "By connecting, you agree to Seam's terms of use and its privacy policy" at that button, and the permissions behind one fold

### Requirement: Settings holds the full log and the limits
Settings SHALL be in the style of Home and SHALL hold "The full log" (every line, newest first, with the download) and "Limits and cost" (the changes a month, the money limits, and what a change costs, for an owner of a Seam that makes changes). The page of the log SHALL keep working and show the same lines.

#### Scenario: The log
- **WHEN** an owner opens Settings
- **THEN** it holds The full log with the same lines as the page of the log, newest first

#### Scenario: A reviewer
- **WHEN** a reviewer opens Settings
- **THEN** it has no "Limits and cost" and no button of the owner

### Requirement: Seam says only what the code makes true about what it keeps
Settings SHALL say that Seam keeps what it found and its picture of the system as names and paths, and the first 1,500 characters of each README, and never the source code. No page SHALL say that Seam keeps none of your code.

#### Scenario: What Seam keeps
- **WHEN** an owner opens Settings
- **THEN** it says what Seam keeps in these words and does not say that Seam keeps none of your code

### Requirement: The tour has five steps for the places of Home
The tour SHALL have at most five steps, each of at most two sentences: the verdict; "Seam asks you" and the yes; the Ask box; "Seam suggests" and "Let Seam do it"; Your system. The card SHALL keep its glow and SHALL dock at the bottom on a phone. "How Seam works" SHALL show the same steps on one page with "Start the tour again".

#### Scenario: A system after its first look
- **WHEN** a person opens the home of a system that Seam has looked at
- **THEN** the page holds the five steps of the tour

### Requirement: The demo and the landing page show the same Home
The demo SHALL have a banner and at most three things to try, worded for Home; a signed-in person SHALL keep "Back to your systems". The sample on the landing page SHALL be Home in small (the verdict, one question card with "Yes, put it live", one suggestion), marked "An example with made-up data." The three steps under it SHALL say that Seam checks every day, Seam prepares the fix, and you say yes.

#### Scenario: The landing sample
- **WHEN** a visitor opens the landing page
- **THEN** the sample shows one verdict, one question card and one suggestion, and says that its data is made up

### Requirement: One word for one thing
A founder's screen SHALL say system, tool (an outside service), building block (a package), fix, change and picture. Outside the folds that open on request, no screen SHALL say pull request, merge, model, graph or package; "repository" SHALL show only where a person picks one. No page SHALL say that Seam keeps none of your code, never merges, is read-only, or has "Approve and merge". The terms, the privacy policy and the pull request text SHALL keep their precise words.

#### Scenario: A toast
- **WHEN** a fix is put live
- **THEN** the toast says "Live: change #N on GitHub." and not a pull request

### Requirement: Two suggestions with one title are told apart; a toast does not cover the bar
When two cards under "Seam suggests" have the same title, the name of the building block SHALL follow the title as a quiet label. On a phone the toast SHALL sit at the bottom and above the tour card when both show.

#### Scenario: Two security gaps
- **WHEN** two suggestions are both "1 security gap"
- **THEN** each shows the name of its building block after the title, and the version stays in the detail
