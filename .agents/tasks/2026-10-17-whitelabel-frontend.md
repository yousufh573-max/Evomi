# 2026-10-17 — Provider-neutral whitelabel frontend

## Goal

Make the browser application deployable under another reseller brand without code edits and remove all Evomi/provider identity from customer-visible surfaces.

## Plan

- [x] Inventory hardcoded brand, provider, support, proxy host, metadata, and visual identity values.
- [x] Create a typed, server-safe public brand configuration with opproxy defaults.
- [x] Feed shared branding, metadata, support links, proxy examples, and CSS theme variables from that configuration.
- [x] Remove remaining customer-visible Evomi/provider wording and stale branded assets.
- [x] Document configuration, verify representative routes, review twice, and commit.

## Boundary

Evomi remains an internal backend provider implementation and may remain in server-only source, tests, vendor documentation, and developer-facing architecture notes. It must not appear in the browser experience.
