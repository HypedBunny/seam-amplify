# Tasks

## 1. Facts and addresses

- [x] 1.1 `runner/githost/repositories.py`: the addresses of a pull request, its merge, the token shape `MERGE` (no check or status permission); the promise sentences; export through `runner/githost/edge.py`; tests in `runner/githost/tests`
- [x] 1.2 `edge/tests/madeuphost.mjs`: a pull request that can be read and merged, with the host's own `mergeable` and `mergeable_state`, and the head commit of a pull request

## 2. Grouped fixes

- [x] 2.1 `edge/src/fixes.js`: `recommend()` (D1) and the claim of a group (D2); break tests: a group with a new major version, a package that needs a person, another file, a forged id
- [x] 2.2 `edge/src/jobs.js`: the job carries `packages`; the pin's lines, the pull request's title and text, `begin`, `end`, and the end check for every package; record `head` and `base`
- [x] 2.3 `runner/githost/fixjob/fix.py`: move several packages in one run, same checks for each; tests in `runner/githost/tests/test_fixjob.py`
- [x] 2.4 The page: "Recommended fixes" (`edge/src/pages-fixes.js`) and the route for the press

## 3. Approve and merge

- [x] 3.1 `edge/src/merge.js`: the guards of D3 and the history entry
- [x] 3.2 The route and the button
- [x] 3.3 Break tests: each `mergeable_state` that is not clean, a draft, an extra commit pushed, a reviewer, a branch that is not Seam's, another base branch, a pull request that is closed, a double press
- [x] 3.4 The promise in the pages, `/privacy`, `/terms`, "How Seam works", the pull request text; tests in `edge/tests/legal.test.js`

## 4. The admin role

- [x] 4.1 `ROLE_NAMES`, the rules, the change in Settings, the history entry
- [x] 4.2 Tests: an admin may approve and merge, a reviewer may not, only the owner changes the role

## 5. Close

- [x] 5.1 `STATUS.md` and `TESTING.md`; every check of the list passes; `openspec validate --all --strict`
