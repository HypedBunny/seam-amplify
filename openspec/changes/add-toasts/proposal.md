# Proposal

## Approval

The owner asked for this on 2026-12-10, after a request for a change showed an error: "Error messages should be red; rather use a toaster for those."

## Why

A press left its answer as a grey line in the page, in a place that changed from page to page. An error looked like any other note, and a founder could miss it. Some requests also failed when the safety check of Nova gave one answer that was not valid.

## What Changes

- **One toast area for the whole page.** The answer to a press shows as a toast above the content: at the top right on a desktop, at the top and full width on a phone. An error is red and has `role="alert"`. Any other answer is calm and has `role="status"`. The toast links to the card that it is about.
- **The caller chooses the kind.** `tell(session, at, text, kind = "info")` takes the kind, and every call that reports a refusal or a failure passes `"error"`. The page never guesses the kind from the words.
- **The toast works without JavaScript.** It is in the page. The script adds the close button and the 10 seconds of a calm toast. An error stays until it is closed. `prefers-reduced-motion` turns off the slide.
- **A sturdier request check.** When the call fails or the answer is not valid, the check tries once more, and then fails closed as before. Each failure leaves one line in the log with its kind and never the request or the words of the model. The review of a recommended text does the same.

## Impact

- `edge/src/views.js`, `views-fixes.js`, `jobs.js`, `pages.js`, `shell.js`, `pages-app.js`, `pages-fixes.js`, `guard.js`, `recommend.js`, `static.js` (written by `python -m edge.static`)
- `control/static/seam.css`, `control/static/seam.js`
- No migration. No new dependency, no new IAM, no new integration.
