# Proposal

## Why

The page "Your system" lists the parts and shows a map, but it does not say what the founder has, what it does, or which outside services it uses. The tour card is a plain card that blends into the page. The home counts only fixes in "Last fix merged", and a pull request that a person merged on the host still offers "Approve and merge" until the next press.

## What Changes

- **Your system** leads with what the system is for, what it does (at most 5 flows), what it is made of (each repository, each part, one line), what it connects to (outside services grouped by kind, from the maps only) and how the parts connect (confirmed, or Seam's guess). The sources stay behind "Details".
- **The tour** card has a glow and a stronger border in the accent colour, its target has a glow, both pulse only when motion is allowed, and on a phone the card docks at the foot.
- **The home** says "Last merge on <date>" and counts fixes and changes.
- **The daily watch** records a pull request of Seam that a person merged on the host, with its time.

## Not Changed

- The map, "Yes, this is my system", Correct it, Sync, and the legal and cost lines.
- The merge sentence and the consent wording. No migration. No new host call per page view.
