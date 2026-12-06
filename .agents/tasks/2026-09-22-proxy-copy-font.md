# 2026-09-22 — Proxy copy and font

## Goal

Use Montserrat across the frontend and replace vague public slogans with direct proxy product copy.

## Findings

- The shared font token was using Aptos/Segoe UI.
- Home, footer, and authentication artwork repeated abstract control-plane messaging.
- Evomi's public product pages describe residential, datacenter, and mobile proxies, plus location targeting, sticky sessions, and HTTP(S)/SOCKS5 support.

## Decisions

- Describe the actual proxy categories and controls.
- Load Montserrat through Google Fonts with a system sans fallback.
- Keep the illustrative rate visibly labeled as preview pricing.

## Follow-up

- Renamed the visible frontend brand to evproxy at the user's request.
- Removed rendered borders globally, while retaining keyboard focus outlines and using a filled background for selected proxy controls.

## Verification

- The optimized build compiled CSS and application code, then stopped at Next.js worker creation with `spawn EPERM` in the managed environment.
- `npm run typecheck` passed.
- Browser screenshots remain unavailable because no browser runtime is installed in this environment.
