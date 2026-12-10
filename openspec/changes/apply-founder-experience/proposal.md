# Proposal

## Approval

The owner approved the experience on 2026-12-10. He opened a working example (`seam-experience-prototype.html`) and said: "Yes, apply this style wide." His words for the goal: "We are building a technical platform for not technical people, that's easy, low effort and handles the technical elements seamlessly. Founders and non-technical teams need the info but not the nitty gritty." And: "the experience is convenient, understandable, easy to interpret."

## Why

The founder had to work out the state of the software from cards, chips and four places of navigation. The security check, the change box and the history were three pages. An approval was a second screen. The same fact (when Seam looked, when it looks next) was said three times. A card showed versions, advisory ids and pull request numbers that a founder does not need.

## What Changes

The rules behind the example, applied in steps. This change holds the whole scope. The first step is the shell and Home. The second step is the other screens (Your system, Your systems, connect, demo, tour, landing, legal, Settings).

1. **Seam speaks first, in one sentence.** The first line of Home is the verdict: "N things are waiting for your yes.", "Nothing needs you. Seam is working on N things.", or "All good. Nothing needs you." One line under it says when Seam looked and when it looks next, with a quiet "Look again".
2. **Seam asks, the founder answers with one press.** A fix, a group of fixes, a recommended change or a change that the person asked for is a question card: "Yes, put it live", "Not now", and "What exactly changes?". The merge happens in place and the answer is a toast at the card. The screen of approval stays as an address and leads to the card.
3. **One progress line.** The same four steps on every item: Found, Seam is fixing, Ready for you, Live.
4. **Plain words.** Urgency is one quiet label: Urgent, Soon, No rush. A card names no version, no advisory id and no pull request. These are in "For your developer", behind "What exactly changes?".
5. **Everything in one place.** Home holds what Seam asks, what Seam makes, what Seam suggests and what is done. "Ask Seam" is a box on Home with the consent in full under it. The page of Ask for a change leads to the box. The place of Security check and the place of History leave the navigation.
6. **The bar.** One light bar replaces the dark column: the brand, three places (Home, Your system, Settings), the name of the system with the switcher, and the account.
7. **The promise has two forms.** The founder's screens say "Seam puts a change live only when you say yes, and only if GitHub shows it ready." The terms, the privacy policy, the pull request text and the permission sentences say "Seam merges a pull request only when an owner or admin presses Yes, put it live, and only if GitHub shows the pull request ready to merge."

"Not now" keeps a time in the detail of the job (no migration). The card leaves "Seam asks you" until Seam's next daily look, and shows under "Seam suggests".

## Impact

- `edge/src/shell.js`, `shell-data.js`, `pages.js`, `pages-app.js`, `pages-fixes.js`, `words.js` (new), `fixes.js`, `views.js`, `views-fixes.js`, `routes.js` (one route: `later-pull`), `facts.js`, `pages-legal.js`, `pages-landing.js`, `merge.js`
- `control/static/seam.css`, `control/static/seam.js`, `edge/src/static.js` (written by `python -m edge.static`)
- `runner/githost/repositories.py`, `runner/githost/edge.mjs` (written by `python -m runner.githost.edge`)
- No migration. No new dependency, no new IAM, no new integration.
- Every route and its guard stays. The roles stay: a reviewer sees the questions and the progress with no buttons; only an owner or an admin says yes; only the owner asks for a change.
