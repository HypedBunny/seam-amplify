# Proposal

## Approval

The owner asked for this on 2026-12-10, after he used the security check: a card that Seam cannot fix sent him to the "Ask for a change" tab, and after he applied a change he could not see what was applied.

## Why

A founder who does not write code does not write a request. A card that said "Ask for a change" left the founder to find the words. After a change was applied, the page refreshed and nothing showed the pull request, so the life cycle of the change was hidden.

## What Changes

- **Every card that Seam cannot fix itself carries a recommendation.** The card says "Seam recommends: <one sentence>" and has one primary button, "Prepare this change". "Open an issue instead" moves behind Details.
- **The recommendation is vetted.** The press of "Prepare this change" (never a page view) builds a draft from the finding, with the names and jobs of the parts that it touches when the owner confirmed the map. One Amazon Nova Lite call reviews the draft (temperature 0, strict JSON). The free screen and the Nova check of guard.js run on a revised text. Any failure keeps the draft. The text is kept in the table of explanations, with a prefix on its model, so a second press costs nothing and no migration is needed. The review counts in the Explain budget.
- **"Ask for a change" opens with the vetted text** in the box, the full consent wording and its checkbox, and one button. A hidden field carries the id of the finding, which the server checks again.
- **The life cycle stays on the card.** A change that starts from a card keeps the finding id in the job's detail. The card shows running, ready (a link to the pull request and "Approve and merge"), merged (date and link) or not done (the reason and "Try again"). Fix cards show their pull request link when ready and merged. The home counts a ready change once.

## Impact

- `edge/src/recommend.js` (new), `explain.js`, `model-use.js`, `fixes.js`, `jobs.js`, `views.js`, `routes.js`, `pages-fixes.js`, `pages-app.js`, `pages-legal.js`
- No migration. No new dependency, no new IAM, no new integration.
