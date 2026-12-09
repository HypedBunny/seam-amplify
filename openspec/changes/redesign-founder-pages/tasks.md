# Tasks

One pull request. Each screen is rendered in a browser (headless Chromium on the stand) at 1366 by
768 and at 360 by 800, and looked at, before it counts as done.

## 1. The pages

- [x] 1.1 `pages-app.js`: the verdict band; the worklist with the action column; the change page and its dated list; the one line on the system's page. `views.js`: the change page's GET; the list of changes; the system's page reloads for a look or a fix, the change page for a change. `pages.js`: the navigation link; Your systems as one table with the application kept.
- [x] 1.2 `control/static/seam.css`: new classes only (the old way keeps its rules); `edge/src/static.js` written again.

## 2. The tests

- [x] 2.1 `edge/tests/pages.test.js`: the verdict (crowded and calm), the rules before the first buttons, the action column, the change page (the consent at the tick box, the cost at the button, one primary, the answer of a press, the dated list newest first), the reload of a running change; the access checks on the change page too.
- [x] 2.2 `edge/tests/change.test.js` and `custody.test.js` read the change page.

## 3. The record

- [x] 3.1 `TESTING.md`: the steps whose pages or words moved (4, 5, 11, 12, 13, 14).
- [x] 3.2 `STATUS.md`; the shots of every state at both sizes in the orchestrator's package; the owner sees them before the merge.
- [x] 3.3 All `edge/tests/*.test.js` and `hosting/front` tests, the tree scan, the vendor-name rule, the prompt-size pins, `openspec validate --all --strict`, and the old way compared (32 answers) green on the machine; push once; a draft pull request.
