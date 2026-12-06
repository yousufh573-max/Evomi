# opproxy backend

This package contains the Express API and PostgreSQL schema. The reseller key stays on the server; browsers call application routes under `/api`.

## Scripts

Run these inside `backend/`; the project root has the same tasks as `pnpm <task>` (for example `pnpm migrate`, `pnpm start:backend`).

| Command | Purpose |
|---|---|
| `pnpm dev` | Run from source with automatic restart |
| `pnpm build` | Clear `dist/`, generate the Prisma client, and compile to `dist/` |
| `pnpm start` | Serve the compiled `dist/index.js` (port from `PORT`; 4011 in production) |
| `pnpm generate` | Generate the Prisma client |
| `pnpm migrate` | Apply database migrations to `DATABASE_URL` |
| `pnpm admin:hash` | Create a bcrypt hash for the first administrator |
| `pnpm admin:bootstrap` | Create the first administrator from `ADMIN_BOOTSTRAP_*` (needs `pnpm build`) |
| `pnpm test` | Offline unit, HTTP, and contract tests |
| `pnpm test:coverage` | The same tests with a per-file coverage report |
| `pnpm test:db` | PostgreSQL tests in the `opproxy_test` schema of `DATABASE_URL`'s database |
| `pnpm test:db:url` | PostgreSQL tests against a disposable `TEST_DATABASE_URL` |
| `pnpm typecheck` | Type-check the sources and tests |
| `pnpm evomi:check` | Read-only live provider check |
| `pnpm clean` | Delete `dist/` |

## Local setup

1. Copy `backend/.env.example` to `backend/.env` for local development, or supply the same keys through your environment manager. Set `DATABASE_URL`, `EVOMI_RESELLER_KEY`, and `PROXY_KEY_ENCRYPTION_KEY`; replace all placeholders. The encryption key is 32 random bytes written as 64 hexadecimal characters. Injected values take precedence over the optional local file. Never commit a populated `.env`.
2. Install dependencies with `pnpm install` (or `pnpm install:all` from the project root).
3. Generate the Prisma client with `pnpm generate`.
4. Apply the migrations with `pnpm migrate` to a fresh PostgreSQL database. This command changes the configured database; verify `DATABASE_URL` points at the intended database first.
5. Start with `pnpm dev`.

Run `pnpm admin:hash` in an interactive terminal to enter a password without echoing it; it prints a bcrypt hash (cost 12). Set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD_HASH` in your backend environment, then run `pnpm build` and `pnpm admin:bootstrap` once. The script stores the supplied hash and refuses to run after an administrator exists or to promote an existing customer account. Remove both bootstrap values from the environment afterward. Existing administrator accounts continue to use their stored bcrypt hashes; the bootstrap setting is not read during login.

Generate a key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep a secure backup of this key: losing or changing it makes stored proxy credentials unreadable. Do not put it in `.env.example` or frontend variables.

Set `PROXY_HOST` to the customer-facing residential gateway hostname before showing credentials, and use the same value for `NEXT_PUBLIC_PROXY_HOST` in the frontend. Residential crediting remains paused until a controlled vendor test confirms the MB conversion; then set `EVOMI_BALANCE_UNIT_CONFIRMED=true`. In production, `TURNSTILE_SECRET_KEY` is required and auth challenges are verified server-side against the `FRONTEND_ORIGIN` hostname, or `TURNSTILE_ALLOWED_HOSTNAMES` when configured. Local development skips Turnstile unless `TURNSTILE_DISABLED=false`.

Successful requests are quiet by default. Set `LOG_REQUESTS=true` for one-line request logs. Error logs include a request ID, method, route pattern, status and error kind, without URL queries, headers, bodies or provider credentials. The admin log view keeps only the most recent 500 warning/error events in memory.

Customer registration creates a local account. An administrator provisions the residential provider account explicitly after purchase. Admin traffic writes require an idempotency key and are locked for manual review if the provider outcome is uncertain. Every Evomi write is refused while `EVOMI_WRITES_ENABLED` is not `true`; `pnpm evomi:check` is a read-only live check.

If provisioning is uncertain, inspect the customer in Evomi before calling `POST /api/admin/users/:id/provision/resolve` with `{ "resolution": "LINK_CREATED" | "CONFIRM_NOT_CREATED", "adminNotes": "..." }`. Linking checks the provider username, email, credentials and balance. Confirming absence checks Evomi's full customer list before allowing a retry. If a traffic write is uncertain, inspect the vendor transaction history before calling `POST /api/admin/provider-actions/:id/resolve` with `{ "outcome": "APPLIED" | "NOT_APPLIED", "adminNotes": "..." }`. The API fetches the current vendor balance, records the operator's conclusion and audit note, then releases the write lock. A current balance alone cannot prove whether a write happened because customers may have used traffic in the meantime; the operator must determine the outcome independently. Both endpoints require an authenticated admin session and the `X-Opproxy-Request: 1` CSRF header.

Commerce (Binance Pay, coupons, and recharge codes) is implemented and credits through `billing/fulfilment.ts`. Operators can also remove traffic (`POST /api/admin/users/:id/traffic/remove`, journaled like a credit, never more than the live balance). Provider telemetry that Evomi does not offer (gateway, error, and pool statistics) is not built.
