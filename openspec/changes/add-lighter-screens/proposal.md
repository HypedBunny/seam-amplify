# Proposal

## Why

The owner's direction of 2026-12-09: outcomes first, little copy, detail behind "Details", and Seam does the thinking.
The mockups in `seam-lowcopy` show seven screens. This change puts them on the live pages.

## What Changes

- **The home of a system** says how many things need the person, as one card for each thing: a fix that is ready to
  approve ("Approve and merge"), a fix to prepare ("Prepare fix"), or a problem that Seam cannot fix alone ("Needs a person").
  The lower problems are only watched, behind "Seam is watching N more". Versions, files, advisories and what Seam checked
  are behind "Details".
- **A new screen, "Approve and merge"**, at `/systems/<id>/jobs/<job>/approve` (owner or admin). It says what changes in a
  few lines and holds the one button. The press returns to this screen, so that a refusal is read where it was made.
- **Ask for a change** has one line of intro, the hint in the box, "1 of 2 this month" beside the button, and the list
  "Your changes". The consent stays in full. Who pays, the limits and how it is made are behind "Details".
- **Learn** leads with the purpose, the map and the one decision. The confirmed model says "Confirmed by you on 9 Dec".
- **Your systems** is one row for each system: a status word, one line and "Open".
- **The landing page** says "Your software, looked after.", shows the home as a sign panel with made-up data, three stops,
  the box for a change, one line of the four stages, and the film lower down.
- **The words** are problem, part, fix, change and pull request.
- **Removed from the pages**: "keeps none of your code" (the AI provider holds the code for 7 days), "free" and "read-only"
  on the landing page (a merge is a write), and the long lists of cost on the home.

## Not Changed

- The merge promise: Seam merges only when an owner or admin presses Approve and merge, and only if the host shows the
  pull request ready to merge. No new permission.
- The terms and privacy line at the connect button, and the full consent of Ask for a change.
