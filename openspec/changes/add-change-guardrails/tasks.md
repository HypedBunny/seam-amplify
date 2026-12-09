# Tasks

## 1. The guards

- [x] 1.1 `edge/src/guard.js`: the free screen, the check by Nova (strict JSON, fails closed), the check of a result's files
- [x] 1.2 `edge/src/views.js` (`askChange`): screen, then check, then claim, then start
- [x] 1.3 `edge/src/jobs.js`: `checkResult` calls `badFile`; `asked()` shows the request in an issue and a pull request
- [x] 1.4 `runner/model/change_agent.md`: one more rule, inside the 3,000-byte pin; `runner/model/edge.mjs` rebuilt
- [x] 1.5 `edge/src/pages-legal.js`: one sentence on the privacy page

## 2. Tests

- [x] 2.1 `edge/tests/guard.test.js`: each refusal path, the fail-closed paths, each pattern of the result, the issue and the pull request, and a break test for each guard
- [x] 2.2 The tests of changes give the made-up Nova (`madeupagents.mjs`); the request that held a mark now tests `taskText` directly
