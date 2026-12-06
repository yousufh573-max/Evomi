# 2026-10-17 — Backend stabilization and logs

## Goal

Make the first residential backend safe to run and easier to operate, including readable startup and request errors.

## Findings

- `node --watch` follows imported pnpm dependency files and restarts on changes under `node_modules`.
- `app.ts` returns shapes different from `frontend/src/lib/types.ts` for auth/me, dashboard, balance, credentials, countries, transactions, and admin views.
- Balance and credentials reads call `ensureAccount`, creating a vendor sub-user before any purchase.
- Traffic writes have no replay protection or outcome journal, while the vendor API has no documented idempotency key.
- The error middleware does not log failures. Startup does not check database readiness or explain configuration failures.
- The official connection guide puts country, city, session and lifetime selectors in the proxy password, with residential ports 1000/1002. The dashboard generator was updated to use that contract and hide unsupported filters.
- The vendor usage endpoint provides per-product total bandwidth and dated samples, but does not document request/error counts or live pool statistics.

## Plan

- [x] Consolidate environment loading and startup diagnostics.
- [x] Replace the dense route file with validated, contract-aligned residential and admin handlers.
- [x] Add a write journal/idempotency boundary and migration.
- [x] Add focused regression tests, review the final diff, and verify types/startup behavior.

## Verification and limits

- 16 adapter tests and 7 production-backend tests pass; backend/frontend TypeScript checks and Prisma validation pass.
- Initial SQL migration was compared with Prisma's generated schema. No database was provisioned in this workspace, so migration execution and real provider writes were not exercised.
- Ambiguous provider actions now have audited operator recovery endpoints. The operator must verify the outcome against vendor transaction history; current balance alone is insufficient evidence.
