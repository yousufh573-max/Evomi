# Temporarily disable Turnstile

## Goal

Temporarily bypass Cloudflare Turnstile across every frontend flow without deleting the existing integration.

## Acceptance

- The Cloudflare script and widget do not load while the bypass is active.
- Login, registration, admin login, top-up, and CDK flows receive a stable temporary token.
- Production builds do not require a Turnstile key while disabled.
- Setting `NEXT_PUBLIC_TURNSTILE_DISABLED=false` restores the existing secure behavior and production key validation.
- Documentation makes the temporary bypass and restoration path explicit.
