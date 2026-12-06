# Task: Clone Supproxy frontend into opproxy

Status: complete

## Goal

Use the local Supproxy frontend as the concrete opproxy frontend while retaining the server-side Evomi security boundary and opproxy runtime conventions.

## Plan

- [x] Mirror application source and public assets.
- [x] Adapt branding, provider examples, ports, metadata, and dependencies.
- [x] Audit browser code for provider secrets or direct vendor calls.
- [x] Run focused tests, type checking, production build, and browser QA (build credential-gated).
- [x] Complete two skeptical reviews and commit.

## Verification

- `npm run check`: passed.
- `npm --prefix frontend test`: 4/4 passed.
- `npm audit --omit=dev`: zero vulnerabilities.
- Production build: stopped by the intentionally preserved requirement for a real Turnstile production site key.
- Development browser QA: homepage, pricing, 390 px sign-in, and administrator console rendered without runtime exceptions or horizontal overflow.

## Constraints

- Do not copy `.env`, `.next`, `node_modules`, or nested project instruction files.
- Do not touch the target's pre-existing untracked pnpm files.
- Do not claim unsupported Evomi-backed workflows are live.
- Never put the Evomi reseller key or direct reseller API calls in browser code.
