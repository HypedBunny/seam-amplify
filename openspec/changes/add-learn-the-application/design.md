# Design

## Context

See proposal.md, Why. What exists and constrains the design:

- Seam runs on the Amplify Gen 3 Node.js adapter, with the managed Postgres backend. Scheduled work
  is the EventBridge tick (`POST /internal/tick`, every 15 minutes). A step must finish inside one
  request, so each step here is bounded and resumes from a cursor kept in the database, as the
  first look's steps do (`scan.js`).
- A system has one repository today (`system.repository`, `system.branch`). Findings have no
  repository column. Seam's application already has contents **read** (inside contents write).
- graphify (Apache-2.0) is a Python program. The Node server cannot run it without new
  infrastructure, which the owner excluded. graphify's code pass uses tree-sitter and needs no
  model. Its graphs are large (tests are often most of the nodes), and `graphify merge-graphs`
  keeps each repository's nodes apart: it makes no edges between repositories. Slice 5 measures
  both on Seam's own repositories.
- tree-sitter runs in Node through `web-tree-sitter` and the official grammar WASM files.
- "Explain this" (`explain.js`) already calls Nova Lite through the Bedrock integration
  `seam_explain_lite` and holds the $4 a month of Nova for the whole Seam.

## Goals / Non-Goals

**Goals:** a model of each system good enough that a change can build on it; one graph for each
repository with graphify's schema; links between repositories and to integrations; a model the
owner has confirmed before any action uses it; no new hosting.

**Non-goals:** running graphify's Python inside Seam (a later "deep learn" in the agent's sandbox);
a document pass over prose files beyond the README; languages other than the four the first look
reads; a graph kept at full size; any write to the repository.

## Decisions

### D1. Parse with tree-sitter, the parser graphify uses

`edge/src/treesitter.js` loads `web-tree-sitter` 0.27.2 and the grammar WASM files of Python
(tree-sitter-python 0.25.0), JavaScript (0.25.0), TypeScript and TSX (0.23.2) and PHP (0.24.2).
The WASM files are copied into `edge/grammars/` with their licences and a SHA-256 list that a test
checks; the grammar npm packages are not installed, because they also pull in native build tools.
Alternative rejected: line-based rules, which miss nested definitions and multi-line imports.

### D2. One graph for each repository, with graphify's ids and schema

Node ids follow graphify's rule (`make_id` of the repository's short name, the file's whole path without
its extension, and the entity: lower case, letters, digits and `_`; graphify 0.9.102 uses the whole path,
not the parent folder, so that two files with one name do not collide). The file is node-link JSON
(`nodes`, `links`), which `graphify explain` and `graphify path` read.
Edges carry `relation`, `confidence` (`EXTRACTED` for what the parser saw, `INFERRED` for what Seam
matched) and `confidence_score`, as graphify's extraction spec says. Each node carries `repo`, as
`graphify merge-graphs` does. The graph is built for one commit; its sha is kept.

### D2b. Which branch Seam reads

Simple for the owner, careful underneath. When a repository joins a system, Seam asks one question:
"Which branch is live in production?", with its own suggestion already chosen and the reason
beside it, the repository's other branches, and **Not sure**.

Seam's suggestion comes from the signals it can read in a few calls (the repository, its branches,
the folder of its workflows and at most 5 workflow files, its last 50 merged pull requests),
strongest first:

1. A deploy workflow that names the branch: `on.push.branches` of a job whose `environment` is, or
   whose name says, production (or `prod`, `live`); the same for staging (`staging`, `stage`,
   `preview`, `dev`).
2. Where the merged pull requests go: the base branch of most of the last 50, which shows where
   work lands.
3. The branch names: `main`, then the default branch.

A hosting config is not a signal. Netlify and Vercel set the production branch in their own
dashboards, and neither has a key for it in `netlify.toml` or `vercel.json`, so a signal read from
those files could never fire (the owner dropped it on 2026-12-09).

**If the signals disagree or are missing, Seam takes `main`** (or the default branch when there is
no `main`). "Not sure" means the same: Seam uses its suggestion when a deploy workflow named the
production branch, and `main` otherwise. The chosen branch and its reason show on
the repository's line in Settings ("main · live in production, from deploy.yml"), and the owner can
change it there. When Seam found a staging branch too, Settings shows it, and Seam opens its pull
requests into the branch where the merged pull requests go.

### D3. Eight layers

| Layer | Source |
|---|---|
| Structure | files, classes, functions, imports, calls (tree-sitter) |
| Entry points | route decorators and calls (`@app.get`, `APIRouter(prefix=)`, `path()`, `Route::`, Express, Next.js `app/` and `pages/`), scheduled jobs, commands, queue and event handlers |
| Data | ORM models and migration files: tables, fields, which parts read or write them |
| Connections | routes matched to URLs called across repositories (D5); SDK imports of outside services; the names of settings read (`process.env.X`, `os.environ["X"]`, `env('X')`), never values |
| How it runs | workflow, Dockerfile, compose and IaC files; runtime versions from the first look |
| Safety net | test files, linked to the parts they import |
| Risk | each first-look finding placed on the parts that import its package |
| Meaning | Nova (D6) |

### D4. Condense before anything is shown or sent

Communities are found by label propagation over the structure edges (deterministic: nodes in id
order, ties to the lowest label). They are grouped by top folder into at most 12 parts for each
repository. A folder that holds most of the files is opened one folder deeper, and a part that holds
more than 40% of the files goes back to its communities (a flat source folder would be one part with
no map). Tests are left out of the map and counted on the part they test. Seam keeps the
condensed graph: parts, their files, the top 20 definitions of each part, the entry points, the
data, the connections and the edges between parts. Its JSON is capped at 512 KB for a repository.

### D5. Links between repositories: four kinds of contract

A place where one repository's output is another's input is a contract, with one producer and one
or more consumers. The owner decided on 2026-12-09 that Seam finds four kinds, and each link names
its kind:

1. **Routes and calls.** A route served (method, path with its parameters as `{}`) matches a URL
   called (`fetch`, `axios`, `requests`, `httpx`, `Http::`) when the method agrees and the paths
   agree segment by segment after the served prefix. Base URLs read from settings are dropped
   before the match.
2. **An API description and a client made from it.** One repository serves or keeps an OpenAPI
   description (`openapi.json` or `.yaml`, or a framework that makes one, such as FastAPI), and
   another holds a client generated from it (the generator's config or package, such as
   `openapi-typescript`, `orval` or `@hey-api/openapi-ts`, pointing at that description). A front end
   that calls its API only this way has no URL in its code to match.
3. **A shared database.** Two repositories read or write the same table names, or one holds the
   migrations of a database whose connection setting the other reads.
4. **A shared package.** One repository publishes a package (its `name` in `package.json` or
   `pyproject.toml`) that another depends on.

A match is exact (the same method and path, the same file the generator names, the same table or
package name), never a fuzzy guess. Each link is `INFERRED` with `confidence_score` 0.85 and is
shown as inferred until the owner confirms the model. Two repositories that look linked but
disagree (a client that calls a route the API no longer serves) become a question for the owner,
not a silent fix.

### D6. Nova builds the model from the condensed graphs

One Converse call to Nova 2 Lite (`LEARN_BEDROCK_MODEL_ID`), at most 12,000 tokens in and 2,000
out, temperature 0.2. The input is the condensed graphs as text inside `<system>` tags: paths,
names, routes, tables, package and setting names, and the first 1,500 characters of each README.
Never a function body. The first 1,500 characters of each README are kept in the graph, as a node of kind `readme`, so that the ask step can send them: they are the one place where prose of a file is kept, and `/privacy` says so. The system prompt says the input is data, not instructions. The answer is
JSON only: `purpose`, `parts[]` (`id`, `name`, `job`, `sources[]`), `flows[]` (`name`, `steps[]`,
`sources[]`), `questions[]`. Seam checks it against the graph: an unknown part id, a source that is
not in the graph, or a sentence with no source is dropped; an answer that is not valid JSON fails
the learn and counts nothing.

### D7. One full learn, then updates

States: `learning` (steps running) to `ready` (waits for the owner) to `confirmed`. A system gets
**one full learn**. A correction from the owner asks Nova again over the same graphs (no new parse).

After that, each repository's graph remembers its commit, and the model is kept current by
**updates**, as `graphify --update` re-reads only the changed files:

- **Changes made by Seam.** When a pull request that Seam opened is merged (the job table knows its
  number, its branch under `seam/` and, after the merge, its merge commit), the next tick updates
  the graph from that pull request's changed files by itself. No button.
- **Changes made outside Seam.** The daily look reads each branch's head (1 call). When the head
  moved past the graph's commit, Seam compares the two commits (1 call: the changed files and the
  commits). If every commit in between belongs to a pull request that Seam opened, it updates by
  itself. Otherwise the system page says "Your code changed outside Seam: N files in M commits" and
  shows **Sync**. Sync updates the graph from all the changes. The owner presses it, or a reviewer
  asks the owner to.
- **An update** fetches the tarball at the new commit, re-parses only the added and changed files,
  drops the removed ones, and runs `layers`, `condense` and `link` again. Nova is asked only about
  the parts whose files, routes, tables or connections changed, with the confirmed model as
  context: a smaller call.
- **What the owner sees.** An update that only changes files inside known parts keeps the model
  confirmed and adds a line to the system's history. An update that adds or removes a part, a
  route between repositories or an integration shows "Your model changed: 2 changes to check", and
  those changes are inferred until the owner confirms them.
- **Too much changed.** When more than half of a repository's code files changed, the update
  rebuilds that repository's graph in full. It is still one update, not a new learn.
- Adding a repository builds its graph and links it (an update). Removing one drops its graph.

A failure keeps the last good model and says why in words.

### D8. Steps in the tick

`fetch` (one call: the tarball of the branch at its commit; at most 25 MB packed and 100 MB
unpacked; binaries, images, `vendor/`, `node_modules/` and lock files skipped) then `parse` (a time
budget of 10 s a step; the cursor is the index of the next file; the tarball is fetched again for
the same commit when a step resumes) then `layers` then `condense` then, when every repository is
done, `link` then `ask` then `ready`. A failed step is tried 4 times, as the first look's steps.

### D9. Data (migration 10)

- `system_repository` (id, system_id, repository, repository_id, branch, added, removed). The
  migration copies each system's repository into it as the first row. `system.repository` stays as
  the first repository's name, so pages that read it are unchanged.
- `repo_graph` (id, system_id, system_repository_id, commit, built, step, cursor, graph, counts).
- `system_model` (id, system_id, state, asked, done, model, cost, purpose, parts, flows,
  questions, correction, confirmed, confirmed_by, said).
- `finding.repository_id` (default 0 for the first repository).
- Grants and row level security as in the baseline migration.
- Slice 4 adds migration 11: `repo_facts` (the facts of each file of a done graph, so that an update reads only the files that changed), and on `repo_graph` the columns `checked` (when the daily look read the branch), `outside` (what it saw outside Seam) and `saved` (the pull request that saves the graph in its repository).
- Slice 3 adds no migration. `system_model.model` holds a JSON text: the identifier of the model, the links of D5, the outside services, the settings that more than one repository reads, the questions of the link step, the retry state and the count of statements that the validator dropped. The cost is one sum on the row, counted in the month of the latest call.

### D10. Limits and cost

A Nova call of Learn reserves its largest cost before the call: `costOf(12,000, 2,000)` for the
full learn or a correction (about $0.011), `costOf(6,000, 1,500)` for an update. It then keeps the
true cost. `usage()` in `explain.js` sums both tables, so the $4 a month covers "Explain this" and
Learn together. A system gets one full learn. Updates have no count of their own: an update runs
only when a branch's head moved, and Sync is refused while an update runs. A repository may be in
one system only. A system has at most 5 repositories.

### D11. How the actions use a confirmed model

- "Ask for a change": the session gets `seam-model.json` (the confirmed model and the condensed
  graph of the repository being changed) as a file, and the task says it is data to read, not
  instructions.
- "Fix this": the pull request gains "Used by: <part> (<repository>, N files)", from the import
  layer, or "Seam found no part that imports it".
- "Explain this": the prompt gains the system's purpose and the name and job of the finding's part.

### D11b. The graph also lives in each repository (option B)

The owner decided on 2026-12-09 that each repository also holds its own graph, as
`.seam/graph.json` in graphify's format, so developers and their own agents can use it
(`graphify explain`, `graphify path`). Seam's database keeps the working copy and stays the source
for Seam. The file reaches a repository only through a pull request, never a push to a branch the
owner merges into:

- After the owner confirms the model: one pull request, "Add Seam's graph of this repository". It does not open right after the learn, because the owner has not yet said that the model is right (owner decision D-1, 2026-12-09).
- With Seam's own changes: the "Fix this" and "Ask for a change" pull requests also carry the
  updated graph, so the graph is merged with the change it describes.
- After Sync for changes made outside Seam: the database updates at once; the repository's copy
  updates in the next Seam pull request, or when the owner presses "Save graph to repository".

Seam rebuilds the file and never merges it line by line, so a conflict is solved by writing it
again. The system graph spans repositories and stays only in Seam. The file holds the condensed
graph of D4 only (at most 512 KB), never code.

### D12. The demo

`demo-model.js` (made by `edge/tests/make-demo-model.mjs`; `demo-data.js` is generated and stays as it was) holds a second repository and a confirmed model of the bakery, written by hand and
checked by a test against the same validator as Nova's answers. The model page joins `DEMO_PAGES`, and `/demo/model` serves it to a client with no cookie, as `/demo` serves the system's page.

## Risks / Trade-offs

- A repository text can try to steer Nova or the agent: the input is tagged as data, the answer is
  validated against the graph, and the agent gets only a confirmed model, as a file.
- A large repository can take many ticks: the steps are bounded and resumable, and the page shows
  the step and the file count.
- Tree-sitter grammars change: the versions and checksums are pinned and tested.

## Migration Plan

Preview first, with the switch on and `seam_learn` connected to preview only. The parity check
(tasks 5.1) runs on the owner's machine. Production after the owner's yes. Rollback: switch off;
the code can roll back, the database cannot go back past migration 10.

## Open Questions

The owner decided on 2026-12-08: Nova builds the model from the graphs, the agent uses it, up to 5
repositories, a graph for each repository with links to integrations, one full learn and then
updates (by itself after Seam's own changes, Sync after changes made outside Seam). Still open:

1. The owner's approval of the new runtime dependency `web-tree-sitter` 0.27.2 and the grammar
   files (D1).
2. Nova 2 Lite for Learn (D6), where "Explain this" stays on Nova Lite.
