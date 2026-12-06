# 2026-09-18 — Supproxy feature-parity plan

## Goal

Create an implementation-ready plan for giving the Evomi platform nearly the same customer, commerce, and operator capabilities as the Supproxy reference while using an original design.

## Findings

- Supproxy is a complete customer reseller platform; the current Evomi app is an operator prototype.
- Portable capabilities include authentication, lazy provisioning, customer proxy tools, manual top-ups, transaction history, CDKs, admin operations, maintenance, audits, logs, and public/legal pages.
- Evomi is multi-product and uses different units, endpoints, targeting syntax, and reconciliation constraints.
- Evomi has no documented remote idempotency, addition-history, gateway error-history, rotate-IP, or real-time pool-count endpoint.
- The Supproxy reference worktree has active uncommitted changes and was inspected read-only.

## Plan

- [x] Inventory reference product surfaces and operational controls.
- [x] Map provider-dependent behavior to Evomi.
- [x] Define target architecture and data model.
- [x] Order implementation steps and acceptance gates.
- [x] Preserve features while setting a strict original-design boundary.

## Decisions

- Plan for a production full-stack application rather than extending the dependency-free prototype into authentication and commerce.
- Generalize all commerce records by product and unit.
- Treat unknown provider write outcomes as manual review states and never retry them blindly.
- Launch sellable products only after contract review and a controlled write test.
