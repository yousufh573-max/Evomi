# 2026-10-17 — Admin email and bcrypt authentication

## Goal

Make the administrator's email/bcrypt setup explicit and ensure successful login is not confused with later admin-data loading errors.

## Findings

- The API already normalizes email and verifies passwords with bcryptjs against `User.passwordHash`.
- The one-time bootstrap currently accepts a plaintext password from `ADMIN_BOOTSTRAP_PASSWORD` and hashes it before database storage.
- The admin form authenticates, then awaits `/admin/overview` inside the same try block. An overview error clears the authenticated session and displays a sign-in error.

## Plan

- [x] Use a validated bcrypt hash as the admin bootstrap input, with clear operator instructions.
- [x] Separate credential success from overview loading in the admin form.
- [x] Verify hash handling, types, and the focused auth path; document any untested live database step.

## Verification and limits

- `pnpm admin:hash` generated a cost-12 hash from a synthetic password in an interactive terminal without echoing the input.
- Eight backend tests, backend/frontend TypeScript checks, and whitespace checks passed.
- No live PostgreSQL administrator account was created or modified. A database-backed login still needs an operator-run bootstrap against the intended database.
