# Proposal

## Approval

The owner rejected the pages of make-pages-intuitive on 2026-12-02 and ordered a redesign; he sees its screenshots before the merge.

## Why

The owner opened the live Seam and wrote that the pages are not intuitive and that "everything is
clumped together and on top of each other". The system's page stacked two jobs in one long column
(see what is wrong and fix it; ask for a change), with walls of small grey text between every
control, a form with no design, and entries that were stacks of equal sentences. The first row of
Your systems was out of line with its column heads.

## What Changes

- **The system's page is a worklist.** A verdict band leads: the number of critical problems (or
  of problems, when none is critical) set large, the counts, and when Seam looked. Then "What to
  do, most urgent first": each entry is one row of its rank, what it is (the package and its
  version, how bad, "Move to" the version), and a column of its own for the one action and its
  result ("Fix this", a quiet "Open an issue" for its worst problem, "Fix opened" with the pull
  request, "Making the fix", "Needs a person"). The two rules (a person reviews and merges, Seam
  never merges; who can read an issue) are one line each, above the list.
- **"Ask for a change" is a page of its own** (`GET /systems/<id>/change`, in the system's
  navigation beside Home). It opens for the owner and the reviewer, as Home does; a press is the
  owner's only. The request box is the main thing; the consent beside its tick
  box, the cost and the one primary button sit together; this system's changes are a dated list,
  newest first. A press answers on that page; while a change runs, that page reloads itself. The
  system's page keeps one line that leads there, dated after a change.
- **Your systems**, with the application kept: one table of aligned columns (System, Health, Last
  look, Needs); the help paragraph and the promise are folds at the foot.
- Riding along: the privacy policy's first sentence starts with a capital letter without the
  operator's name; `TESTING.md` 7.1 and a known limit.

The old way in is unchanged: every change sits behind `system.via`, `c.ready` or the application's
pages, which the comparison with Django does not reach. `seam.css` gains classes and changes no rule
that an old-way page uses.

## Supersedes

Two requirements of `make-pages-intuitive` (not archived) change here: the counts of the system's
page are the verdict's heading, not a link in the status line; and "Ask for a change" is a page of
its own, not a section of the system's page. When `make-pages-intuitive` is archived, those two
requirements give way to this change's.

## Impact

`edge/src/pages-app.js`, `pages.js`, `views.js` (the change page's GET, the list of changes),
`control/static/seam.css` (new classes only), `edge/src/static.js`, the tests of the pages and of
the changes, `TESTING.md`. No job, guard, cap, migration or dependency changes.
