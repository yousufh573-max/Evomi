# 2026-09-18 — Customer frontend foundation

## Goal

Build the first production-shaped customer frontend for the Evomi platform with an original design and Supproxy-level workflow coverage.

## Findings

- The current `frontend/` is a static operator dashboard and will be replaced by the planned Next.js customer application.
- The current backend remains useful as a read-only/provider diagnostic service during this phase.
- Production authentication, commerce, and customer APIs do not exist yet, so the frontend needs a typed fixture adapter with an obvious replacement boundary.

## Plan

- [x] Scaffold the Next.js workspace.
- [x] Define design tokens and shared components.
- [x] Build public and authentication routes.
- [x] Build dashboard, proxy generator, top-up, and transactions.
- [x] Build operator login, overview, customers, transactions, CDKs, settings, and logs.
- [x] Add error, not-found, maintenance, and legal states.
- [x] Run type, build, route, accessibility-source, and responsive-source checks.

## Result

All planned screens are statically rendered in the optimized build. Typed fixtures provide an explicit replacement seam for future APIs, and both customer and operator shells label their preview state. Screenshot-based visual QA remains pending because the workspace has no Chrome or Edge runtime.

## Decisions

- Use `Relay` as a temporary product name until final branding is supplied.
- Use residential, premium datacenter, and mobile as the visible launch catalog; keep commercial actions in demo state until backend commerce exists.
- Do not reuse Supproxy styling or layout.
