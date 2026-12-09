# Tasks

Five slices. Each one ends green (`make check`), updates `STATUS.md` and `TESTING.md`, and is pushed
on its own. Every new check has a break test. Nothing is built before the owner approves this
proposal and the dependency of D1.

## 1. Slice 1: a system of up to five repositories

- [x] 1.1 Migration 10 in `edge/src/storage.js` and `migrations/` (made with `local migration create`, filled from `storage-pg-schema.js 10`): `system_repository`, `repo_graph`, `system_model`, `finding.repository_id`, grants and row level security; a test applies 1 to 10 on an empty database and on a copy at 9, and shows the first repository copied into `system_repository`
- [x] 1.2 Settings: "Repositories in this system", "Add another repository" (from the repositories the application sees that are in no other system), "Remove" (never the last one); at most 5; the owner only; tests, and break tests for the limit and for a repository in two systems
- [x] 1.2b Which branch (D2b): read the three signals (a deploy workflow, where merged pull requests go, the branch names; the hosting-config signal was dropped in slice 2) in a few calls; the question with Seam's suggestion and reason, the other branches and "Not sure"; `main` (or the default branch) when in doubt; the branch and its reason on the repository's line in Settings, where the owner can change it; the staging branch shown when found; tests for each signal, for signals that disagree, for "Not sure" and for a repository with no `main`
- [x] 1.3 The first look and the daily look read each repository of the system; a finding keeps its `repository_id`; the page names the repository of each entry when a system has more than one; the comparison tests stay equal for a system of one repository
- [x] 1.4 The three JavaScript-only route lists gain the new routes; `TESTING.md` section "15. A system of several repositories"

## 2. Slice 2: a graph for each repository

- [x] 2.1 `edge/grammars/`: the five WASM files, their licences and `SHA256SUMS`; a test checks the sums; `package.json` gains `web-tree-sitter` exactly 0.27.2
- [x] 2.2 `edge/src/treesitter.js`: load once, parse a file by its extension, never throw on a bad file (count it)
- [x] 2.3 The made-up host serves a tarball of a made-up repository (a small API and a small web app, with tests, migrations, a workflow and settings names)
- [x] 2.4 `learn.js` steps `fetch` and `parse` with the limits of D8; tests for each limit and for a resumed step
- [x] 2.5 The eight layers of D3 (Meaning comes in slice 3), with graphify's ids and schema (D2); tests on the made-up repository for each layer
- [x] 2.6 `condense` (D4): deterministic parts, at most 12, tests counted not drawn, the 512 KB cap; tests

## 3. Slice 3: links, Nova and the model page

- [x] 3.1 `link` (D5): the four kinds of contract (routes and calls, an API description and its generated client, a shared database, a shared package), outside services, settings names; exact matches only; a client calling a gone route becomes a question; tests for each kind, and a break test that a value of a setting is never kept
- [x] 3.2 The `seam_learn` values in `PLANE_ENV` and `settings.js`; with them missing, Learn is off
- [x] 3.3 `ask` (D6): the prompt from the condensed graphs, the call through the server's `converse`, the validator, the reserve and the true cost (D10); tests with a made-up Converse answer, including an answer with an unknown source, a sentence without a source, text that tries to give instructions, and bad JSON
- [x] 3.4 The model page and its map (server-drawn SVG, classes in `seam.css`, no inline style or script), "Yes, this is my system", the correction box, the states of D7, the stage line; the owner only; tests
- [x] 3.5 The demo's two-repository bakery and its confirmed model (D12); a test that a client with no cookie reads it
- [x] 3.6 `/privacy`: "the names and paths of the system's files, never its code", and Nova 2 Lite named for Learn; test
- [x] 3.7 `TESTING.md` section "16. Learn the application"

## 4. Slice 4: updates, and the actions use the confirmed model

- [x] 4.0a Updates after a merged pull request that Seam opened (D7): the tick finds the merge, re-parses the changed files, updates the graph; tests with the made-up host, and a break test that a pull request not opened by Seam never updates by itself
- [x] 4.0b The daily look's head check and compare; "Your code changed outside Seam" and Sync, for the owner only; Sync refused while an update runs; tests
- [x] 4.0c An update that changes the shape of the system shows its changes to check; more than half the files changed rebuilds the repository's graph; tests

- [x] 4.1 "Ask for a change": `seam-model.json` in the session (D11), only when the model is confirmed; a test with the made-up agents
- [x] 4.2 "Fix this": the "Used by" lines in the pull request; tests
- [x] 4.3 "Explain this": the purpose and the part in the prompt; tests
- [x] 4.4 A break test for each: an unconfirmed model is never passed on

- [x] 4.5 The graph in each repository (D11b): the first pull request after the owner confirms the model, the graph carried in Fix this and Ask for a change pull requests, "Save graph to repository" after Sync; nothing pushed to the owner's branch; tests, and a break test that a push to the default branch is refused

## 5. Slice 5: the parity check, preview and production

- [x] 5.1 On the owner's machine: run graphify and Seam's parse on Seam's own repositories; Seam's definitions and imports equal graphify's for every file, or each difference is written down with its cause; the counts go in `STATUS.md` (no names)
- [ ] 5.2 With the owner's yes: `integration connect bedrock --name seam_learn --arn <Nova 2 Lite EU profile> --prefix LEARN --env preview`; deploy preview with `SEAM_LEARN=1`; run `TESTING.md` 15 and 16
- [ ] 5.3 With the owner's yes: the same on production; check the demo and the privacy page
