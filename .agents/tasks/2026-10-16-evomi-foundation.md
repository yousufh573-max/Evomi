# 2026-10-16 — Secure Evomi integration foundation

## Goal

Implement the approved provider-foundation phase, keep all live writes disabled by default, launch with residential only, and rename the application to opproxy.

## Findings

- The live reseller reference uses `GET /v2/reseller/proxy_settings_v2`; the existing notes used the obsolete path without `_v2`.
- Current HTTP customer responses can expose product `proxy_key` values and current write routes have no application authentication.
- The frontend is intentionally fixture-based and remains disconnected in this phase.
- Existing untracked `frontend/pnpm-lock.yaml` and `frontend/pnpm-workspace.yaml` belong to the user and must remain untouched.

## Plan

- [x] Harden configuration and Evomi response validation.
- [x] Add sanitized DTOs, proxy-settings caching, and guarded writes.
- [x] Expand automated tests and add a read-only smoke command.
- [x] Rename evproxy to opproxy and update maintained documentation.
- [x] Run focused verification and two clean review passes.

## Decisions

- Residential is the only launch-write product.
- Local writes require an explicit flag and a loopback bind address.
- Live verification is read-only; no controlled balance mutation is part of this phase.
- Ordinary upstream responses are limited to 1 MiB; the documented settings payload has a separate tested 10 MiB cap because the live response is larger than 1 MiB.
- Next.js was updated from 16.2.6 to 16.4.2 after npm reported critical and high direct-dependency advisories; the resulting audit reports zero vulnerabilities.

## Verification

- `npm test`: 16 passed.
- `npm run check`: backend syntax and frontend TypeScript passed.
- `npm run build:frontend`: all 19 static pages built on Next.js 16.4.2.
- `npm run smoke:evomi`: `my_info` and `proxy_settings_v2` validated read-only; 217 residential countries were reported.
- Two skeptical diff reviews passed after tightening account-field filtering, URL decoding, error redaction, and the settings response cap.
