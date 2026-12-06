---
version: 1
slug: "frontend-src-app-operator"
primary_target: "frontend/src/app/operator"
related_targets: []
---

## Scope
Operator console at the configurable admin path (internal route `/operator`): Overview, Top-ups, Users (+ user detail), Provider review, Coupons, CDKs, Settings, Logs. Visitor mode: Operate. Code-led.

## Audience and job
Operators, several times a day, mostly desktop with quick phone checks. Job: spot what needs a decision, inspect a customer or payment, act safely with a note, confirm the result.

## Constraints
Every feature, rule, note limit, confirm step and endpoint from the inventory stays. Errors show where the action happened (inside an open dialog). Every success gives feedback. Must not resemble Supproxy's console (its gradient sidebar with plain text links and a full-width Log out button, a large gradient hero banner on every view, stat-box rows, and the slide-over user aside).

## Direction contract
THESIS: A review queue, not a dashboard: every view leads with what needs a decision and shows exact amounts and states in dense rows; it refuses the stat-box row over a table.
OWN-WORLD: Same rail and work area as the customer app (shared shell), denser: 36 px rows, sticky table headers, tabular numerals, status pills with icon plus label; mint marks the active row and nav; amber for needs-review, red only for destructive actions and failures.
STORY: The operator sees the count waiting for review in the rail, opens a row, reads the evidence in a side panel, records a decision with a note, sees the row settle.
FIRST VIEWPORT: Left rail: mark, views with review counts, operator name, sign out. Main: view title with filters and Refresh in one toolbar row; a "Needs attention" queue (top-ups and provider writes) as a dense table; selecting a row opens a docked detail panel on the right (full-screen sheet on phones).
FORM: Pinned by the user ("Developer console"); position 1 of 1. seed: none (direction pinned by the user, who chose “Developer console”: a dark left sidebar, dense tables, monospace proxy lines, compact controls; no roll was run)
SIGNATURE: Docked inspector: the detail panel docks beside the table instead of covering it, keeping the queue visible while deciding; focus moves into it and returns to the row.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
