# Proposal

## Why

The owner approved two changes on 10 December 2026. A person who connects again today gets a new system for each
new repository, even when a system of theirs could hold it. And a repository that holds Seam's own graph file is
read from its code again, though the file already says what Seam learned.

## What Changes

- **A later connection joins a system (Learn on only).** When a connection brings repositories that are in no
  system of the owner, and the owner has a system of the same installation with room for all of them, Seam makes
  nothing at once. It shows one step, "Where do these repositories belong?", at `/systems/connected/where`. The
  choices are the systems that have room, and "A new system". A system that holds a repository of the same host
  owner is chosen first. One button. The answer adds the repositories through the code of "Add another
  repository", or makes one new system as before.
- **`.seam/graph.json` as the fallback.** When Seam reads a repository for the first time, it reads the file from
  the branch that Seam reads, as data that nobody vouches for. It uses the file only when the file has exactly the
  shape that Seam writes, names this repository, and is of the branch's head commit (or of an earlier commit when
  only files under `.seam/` came between). Then Seam does not read the code, and says once: "Seam knew this
  repository from before, so it started faster." Otherwise Seam ignores the file.

## Not Changed

- The limit of five repositories, the rule for the jobs repository, and the owner's confirm of the model.
- The file never says which system, which owner or which person a repository belongs to.
- Learn off: a connection makes a system at once, as before. No migration, no new table.
