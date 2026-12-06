# 2026-10-17 — Backend environment setup

## Goal

Make the backend first-run configuration discoverable and safe without changing the user's externally managed credentials.

## Findings

- The backend has an optional local `.env` loader, while externally injected values take precedence.
- `backend/.env.example` was missing. Root and frontend examples are deleted in the current worktree and are outside this backend-only task.
- The backend requires PostgreSQL, the reseller key, and a 64-hex-character proxy-key encryption key. Customer credentials also need `PROXY_HOST`.
- A copied blank optional Turnstile hostname value previously disabled the origin fallback.

## Completed

- Added a placeholder-only backend template covering every backend environment key.
- Ignored local `.env*` variants while keeping examples trackable.
- Updated setup documentation and fixed the blank optional Turnstile hostname fallback.
- Verified Prisma schema, backend types, seven backend tests, Git ignore behavior, and whitespace.

## Deployment gates

- No real credentials were read or copied into the template.
- No database migration, admin bootstrap, or live Evomi write was run; those require the operator's intended database and credentials.
