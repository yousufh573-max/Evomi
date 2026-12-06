---
version: 1
slug: "frontend-src-app-app"
primary_target: "frontend/src/app/app"
related_targets: []
---

## Scope
Customer app: `/app` (Proxies), `/app/usage`, `/app/billing`, `/app/history`. Visitor mode: Operate. Code-led (no image generation).

## Audience and job
Non-technical buyers. Job: see traffic left, pick a location and session type, copy working lines, buy more traffic, check a payment. Frequent, short visits; phones as well as laptops.

## Constraints
Every behavior and API call from the clone inventory stays. Plain wording, no proxy jargon without a hint. Provider-neutral. Must not resemble Supproxy (its customer area used a top navbar, stacked white cards and a separate "Proxy Details" credential card grid).

## Direction contract
THESIS: The proxy line is the product, so the page is built around one live line you can read part by part; it refuses the category's stack of credential cards and settings cards above a textarea.
OWN-WORLD: Dark forest rail (#0e3626) with mint selection; bright neutral work area (#f6f7f5) with flat white panels separated by hairlines, never shadowed cards inside cards; Montserrat for UI, Source Code Pro only for lines, hosts, keys and amounts; state colours only where they mean something.
STORY: The visitor sees how much traffic is left, understands what each part of a line does, changes a setting and watches the line change, then copies or downloads lines, or buys more in two steps.
FIRST VIEWPORT: Left rail: mark, Proxies / Usage / Billing / History, traffic-left meter with exact GB and a Buy traffic button, account at the bottom. Main: one-line page header with Copy all and Get new IPs on the right; below it, the line anatomy strip at full width (host · port · login · password with location and session segments labelled); under it a two-column work area: settings form left (location, session, protocol, format, quantity), the line list right in mono with Copy and Download.
FORM: Pinned by the user ("Developer console": dark left sidebar, dense tables, monospace proxy lines, compact controls); position 1 of 1. seed: none (direction pinned by the user, who chose “Developer console”: a dark left sidebar, dense tables, monospace proxy lines, compact controls; no roll was run)
SIGNATURE: Line anatomy: segments of the first line are labelled; the segment a setting just changed flashes mint for 600 ms (static cue: the label stays bold until the next change).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
