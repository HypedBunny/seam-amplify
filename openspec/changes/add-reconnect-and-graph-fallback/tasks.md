# Tasks

## 1. A later connection joins a system

- [x] 1.1 `edge/src/views.js`: the way back keeps the new repositories in the session when a system has room; `connectedWhere` shows the step and answers it; `makeSystems` is the one code that makes a system
- [x] 1.2 `edge/src/repos.js`: `roomFor` (the choices) and `join` for a system that is not the request's
- [x] 1.3 `edge/src/pages-repos.js`, `edge/src/routes.js`: the page and the address

## 2. The file as the fallback

- [x] 2.1 `edge/src/graph.js`: `readGraph`, the strict reader of the file
- [x] 2.2 `edge/src/learn.js`: `ownGraph` and `reuse` in the first read of a repository; `finish` is the end that both ways share

## 3. Tests

- [x] 3.1 `edge/tests/reconnect.test.js`: the step, the choices, the limit of five, a person who is not the owner, Learn off
- [x] 3.2 `edge/tests/reconnect.test.js`: a file that is true is reused with no archive and one note; each file that is not true is ignored
