# Proposal

## Why

Seam checks a system and fixes packages, but it does not understand the system. "Fix this" cannot
say what a package change touches, and the agent of "Ask for a change" starts each job blind. The
owner's decision of 2026-12-08: understanding the system is a required stage of the setup flow,
between the first look and "Fix and change". Seam builds a graph of each repository with graphify's
method, Amazon Nova builds the system's model from those graphs, the owner confirms it, and the
agent of "Ask for a change" (and "Fix this" and "Explain this") uses it. No corner is cut: the
knowledge must be good enough for a change to build on.

## What Changes

- **A system holds one to five repositories**, as an application often does. The owner adds or
  removes a repository in Settings. The first look and the daily look read every repository of the
  system, and each finding names its repository.
- **A graph for each repository.** After the first look, the tick downloads the repository at one
  commit and parses every code file with tree-sitter, the parser graphify uses, in JavaScript,
  TypeScript, Python and PHP. Seam records eight layers: structure, entry points, data,
  connections, how it runs, safety net, risk and meaning. The graph uses graphify's node ids and
  edge schema, so graphify's own `explain` and `path` commands read it.
- **Links between repositories and to integrations: four kinds of contract.** Routes served and
  URLs called, an API description and a client generated from it, a shared database, and a shared
  package. Exact matches only, shown as inferred until the owner confirms. Seam also names the
  outside services and databases that each part uses (from SDK imports and the names of settings,
  never their values).
- **The graph also lives in each repository** as `.seam/graph.json`, in graphify's format, added
  only through pull requests (bundled into Seam's own pull requests where it can).
- **Amazon Nova builds the system model** from the condensed graphs: what the system is for, the
  name and job of each part, and the main flows. Every sentence names its sources; a sentence
  without a source is dropped. Nova 2 Lite, through a second Amplify Bedrock integration.
- **"Is this your system?"**: a new page shows the model, a server-drawn map of the parts across the
  repositories, and the questions Nova was unsure of. The owner confirms it, or writes a
  correction and Seam learns again.
- **Only a confirmed model is used**: "Ask for a change" gives it to the agent as a data file in
  its session; "Fix this" says in the pull request which parts use the package; "Explain this"
  gives Nova the system's purpose and the finding's part.
- **One full learn, then the model stays current.** A system gets one full learn. After that Seam
  updates the graphs and the model from what changed, the way `graphify --update` re-reads only the
  changed files:
  - when a pull request that Seam opened ("Fix this", "Ask for a change") is merged, Seam updates
    the model by itself;
  - when the code changed outside Seam, the system page says so and shows **Sync**, which updates
    the model from those changes.
  An update re-parses only the changed files and asks Nova only about the parts they touch. All of
  it counts against the same $4 a month of Nova as "Explain this", with a reserve held while a call
  runs.
- **The demo** shows a ready, confirmed model of the made-up bakery (two repositories), so a judge
  sees the stage without connecting anything.
- **Privacy:** the policy changes from "never the system's code" to "the names and paths of the
  system's files, never its code". Seam keeps the condensed graphs and the model, never code.
- **A new runtime dependency:** `web-tree-sitter` 0.27.2 (MIT) and the official grammar WASM files
  (MIT), kept in the repository with their licences and checksums. Needs the owner's approval.
- **BREAKING (database):** migration 10 adds the tables of repositories, graphs and models, and a
  repository column on findings. The live Seam cannot go back to a version before it.
- Behind a feature switch, `SEAM_LEARN`: with it off, every page is as before.

## Capabilities

### New Capabilities
- `system-model`: the graph of each repository, the links, the model Nova builds, the owner's
  confirmation, the limits, and how the three actions use the confirmed model.

### Modified Capabilities
- `repository-connection`: a system holds up to five repositories; the owner adds and removes them.

## Impact

- `edge/src/`: new `learn.js` (fetch, parse, layers, condense, link, ask, confirm), new
  `treesitter.js` (loading the grammars), `storage.js` (migration 10), `scan.js` (a look over each
  repository), `views.js`, `pages-app.js` and `routes.js` (the model page, Settings' repositories),
  `jobs.js` (the model file in the agent's session; the "used by" lines of a fix), `explain.js`
  (the purpose in the prompt), `pages-legal.js`, `demo-data.js`, `settings.js`.
- `edge/grammars/`: the grammar WASM files, their licences and a checksum list, held by a test.
- `hosting/amplify/serve.js`: `PLANE_ENV` gains `SEAM_LEARN`, `LEARN_BEDROCK_REGION` and
  `LEARN_BEDROCK_MODEL_ID`.
- Outside the repository, with the owner's yes: `aws amplifygen3 integration connect bedrock
  --name seam_learn --arn <Nova 2 Lite EU profile> --prefix LEARN`, on preview, then production.
- Tests: a made-up tarball in the made-up host; a made-up Converse answer; a parity check against
  graphify's own graph of Seam's own repositories, run by hand on the owner's machine.
