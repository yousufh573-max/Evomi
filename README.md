# opproxy — Evomi Reseller Panel

opproxy is a whitelabel customer and operator frontend backed by a private Evomi reseller integration. The browser experience is provider-neutral; the backend provides the validated, secret-safe vendor boundary.

## Prerequisites

- Node.js 22.19 or newer (production runs 22.19.0)
- PostgreSQL and an Evomi reseller key

## Quick start

1. Copy [`backend/.env.example`](backend/.env.example) to an ignored `backend/.env`, or supply those keys through your environment manager. Replace the database, reseller-key, and encryption-key placeholders; externally injected values take precedence. Copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env` for the public API URL, brand, and Turnstile settings.
2. From the project root: `pnpm install:all`, `pnpm build:backend`, then `pnpm migrate` against a fresh database.
3. Run `pnpm admin:hash` in an interactive terminal, set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD_HASH` with the chosen email and printed hash, then run `pnpm admin:bootstrap` once. Remove the bootstrap values afterward.
4. Start `pnpm dev:backend` and `pnpm dev:frontend` in separate terminals.
5. Open `http://localhost:3002`.

The API defaults to `http://localhost:3000`. The panel sells residential proxy traffic only. Customers buy 1–100 GB per order with Binance Pay or a recharge code, then generate proxy lines (country, city, region, or continent; rotating or sticky with new IPs on demand) that the server builds and validates. Operators provision accounts, add or remove traffic, settle uncertain provider writes, and manage payments, coupons, and recharge codes. Evomi offers no gateway, error, or pool statistics, so none are shown.

## Routes

| Area | Routes |
|---|---|
| Public | `/`, `/pricing`, `/privacy-policy`, `/terms-of-service`, `/maintenance` |
| Authentication | `/sign-in`, `/sign-up` |
| Customer | `/app` (proxies), `/app/usage`, `/app/billing`, `/app/history` |
| Operator | `NEXT_PUBLIC_ADMIN_PATH` (default `/ops`) and its views: `/top-ups`, `/users`, `/provider-review`, `/coupons`, `/cdks`, `/settings`, `/logs`. The internal `/operator` route answers 404. |

Old addresses (`/dashboard…`, `/proxies`, `/auth/login`, `/auth/register`) redirect permanently to the new ones.

## Environment variables

| Variable | Purpose | Required | Default |
|---|---|---:|---|
| `EVOMI_RESELLER_KEY` | Server-side Evomi API credential | Yes | — |
| `EVOMI_WRITES_ENABLED` | Master switch for every Evomi write (provisioning, credits, key resets) | No | `false` |
| `TRUST_PROXY_HOPS` | Reverse proxies in front of the API | Behind a proxy | `0` |
| `EVOMI_API_BASE_URL` | Vendor API origin | No | `https://reseller.evomi.com` |
| `DATABASE_URL` | PostgreSQL connection string | Yes | — |
| `PROXY_KEY_ENCRYPTION_KEY` | 64 hex characters for provider key encryption at rest | Yes | — |
| `PROXY_HOST` | Customer-facing residential gateway hostname; while unset, lines use the provider's own gateway (temporary, logged at startup) | Before launch | provider gateway |
| `EVOMI_BALANCE_UNIT_CONFIRMED` | Enables authenticated residential credits after MB conversion is verified | No | `false` |
| `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD_HASH` | One-time administrator email and bcrypt hash | For bootstrap only | — |
| `TURNSTILE_SECRET_KEY` | Server-side challenge verification | Production | — |
| `TURNSTILE_ALLOWED_HOSTNAMES` | Comma-separated accepted challenge hostnames | No | Frontend origin hostname |
| `TURNSTILE_DISABLED` | Local auth challenge bypass | No | `true` outside production |
| `LOG_REQUESTS` | Log successful requests as one-line records | No | `false` |
| `NODE_ENV` | Enable production cookie and Turnstile enforcement | Production | development when unset |
| `FRONTEND_ORIGIN` | Browser origin allowed by API CORS | No | `http://localhost:3001` |
| `HOST` | API bind address; avoid `localhost`, which can mean IPv6 `::1` only | No | `127.0.0.1` |
| `PORT` | API port | No | `3000` |
| `NEXT_PUBLIC_API_URL` | Purpose-built application API base | No | `http://localhost:3000/api` |
| `NEXT_PUBLIC_SITE_URL` | Canonical frontend origin | No | `http://localhost:3001` |
| `NEXT_PUBLIC_BRAND_NAME` | Customer-facing product name | No | `opproxy` |
| `NEXT_PUBLIC_BRAND_DESCRIPTOR` | Short product descriptor | No | `Residential proxy platform` |
| `NEXT_PUBLIC_BRAND_PRIMARY` | Primary action color (`#rrggbb`) | No | `#245d49` |
| `NEXT_PUBLIC_BRAND_PRIMARY_HOVER` | Primary hover color (`#rrggbb`) | No | `#1d4d3d` |
| `NEXT_PUBLIC_BRAND_ACCENT` | Accent and middle-mark color (`#rrggbb`) | No | `#7fc9ad` |
| `NEXT_PUBLIC_BRAND_MARK_LIGHT` | Light-mark color (`#rrggbb`) | No | `#cee5d4` |
| `NEXT_PUBLIC_BRAND_DARK` | Navigation color (`#rrggbb`) | No | `#18362d` |
| `NEXT_PUBLIC_SUPPORT_URL` | Customer support destination | No | opproxy Telegram |
| `NEXT_PUBLIC_SUPPORT_LABEL` | Support link text | No | `Contact support` |
| `NEXT_PUBLIC_ANNOUNCEMENT_URL` | Service-update destination | No | support URL |
| `NEXT_PUBLIC_ANNOUNCEMENT_LABEL` | Service-update link text | No | `Service updates` |
| `NEXT_PUBLIC_PROXY_HOST` | Residential connection hostname shown to customers | No | `proxy.example.com` |
| `NEXT_PUBLIC_PROXY_PORT` | Residential connection port shown to customers | No | `1000` |
| `NEXT_PUBLIC_TURNSTILE_DISABLED` | Temporary Turnstile bypass; set `false` to restore verification | No | `true` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile site key | When enabled in production | — |
| `NEXT_PUBLIC_CLARITY_PROJECT_ID` | Enables Microsoft Clarity analytics | No | disabled |
| `NEXT_PUBLIC_ADMIN_PATH` | Where the operator console lives: one lowercase segment such as `/back-office-7f3k`; reserved paths fall back to the default | Production (set a private value) | `/ops` |

Local `.env*` files are ignored by Git; `.env.example` files are intentionally trackable templates. External environment values take precedence over the optional local `backend/.env`. The reseller key stays in the backend and is sent to Evomi only in the `X-API-KEY` header. Provider proxy keys are encrypted in PostgreSQL and exposed only through authenticated credential requests.

Whitelabel values are embedded by Next.js at build time. Set them before `pnpm build:frontend`, then rebuild for each branded deployment. Provider names and reseller credentials are intentionally absent from the browser configuration.

## Scripts

Run every command from the project root.

| Command | Purpose |
|---|---|
| `pnpm install:all` | Install backend and frontend dependencies from the lockfiles |
| `pnpm dev:backend` | Run the backend from source with automatic restart (port 3000) |
| `pnpm dev:frontend` | Run the frontend in development mode (port 3002) |
| `pnpm build` | Build the backend and the frontend |
| `pnpm build:backend` | Generate the Prisma client and compile the backend to `backend/dist/` |
| `pnpm build:frontend` | Create the optimized frontend build |
| `pnpm migrate` | Apply database migrations |
| `pnpm start:backend` | Serve the compiled backend (port from `PORT`; 4011 in production) |
| `pnpm start:frontend` | Serve the frontend build on port 3011 |
| `pnpm admin:hash` | Interactively create a bcrypt hash for administrator bootstrap |
| `pnpm admin:bootstrap` | Create the first administrator from `ADMIN_BOOTSTRAP_*` (needs `build:backend`) |
| `pnpm test` | Backend and frontend tests (no database or network) |
| `pnpm test:backend` | Backend unit, HTTP, and source-contract tests against in-memory fakes |
| `pnpm test:frontend` | Frontend `*.test.mts` unit tests |
| `pnpm test:db` | PostgreSQL integration tests in the `opproxy_test` schema of `backend/.env`'s database |
| `pnpm test:db:url` | The same tests against a disposable database named by `TEST_DATABASE_URL` |
| `pnpm check` | Type-check backend (with tests) and frontend, and lint the frontend |
| `pnpm evomi:check` | Read-only live check of the reseller account and residential targeting data; reports the write switches. `--samples` prints targeting values, `--usage <username>` prints one sub-user's usage |

See [docs/testing.md](docs/testing.md) for the test tiers and the residential MB-conversion checklist.

## Structure

```text
backend/src/             Express API: config, http, auth, customer, admin, provider (Evomi), platform, scripts
backend/test/            Backend tests (offline; test/db needs PostgreSQL)
frontend/src/app/        Next.js routes: (site), (auth), app (customer), operator (console, via proxy.ts)
frontend/src/features/   Screens: site (public), app (customer), admin (operator console)
frontend/src/ui/         UI kit: buttons, fields, picker, dialogs, tables, feedback, human check
frontend/src/shell/      Console and site frames, route progress, maintenance watch
frontend/src/lib/        API clients, session, tested rules (proxy settings, payments, admin), brand, pricing
frontend/src/styles/     Design tokens
docs/                    Vendor notes and the feature-parity plan
```

## Production

The server runs Node.js 22.19.0. The backend is compiled to plain JavaScript in `backend/dist/` (ignored by Git), so production never depends on Node's TypeScript support; `dev:backend`, the tests, `admin:hash`, and `evomi:check` still run the TypeScript sources directly.

1. Set the backend environment (`backend/.env.example`) with `NODE_ENV=production` and `PORT=4011`, plus the frontend build values (`frontend/.env.example`) with `NEXT_PUBLIC_API_URL` pointing at the public URL that forwards to port 4011.
2. `pnpm install:all`.
3. `pnpm build`, then `pnpm migrate`.
4. Once, for the first administrator: `pnpm admin:bootstrap`.
5. `pnpm start:backend` (port 4011) and `pnpm start:frontend` (port 3011), or `pnpm start` inside `backend/` and `frontend/`, each under a process manager behind your reverse proxy. Set the backend's `FRONTEND_ORIGIN` to the public site origin.

Rebuild after every pull, and rerun `pnpm migrate` whenever a release adds a migration.

## Backend safety boundary

The backend validates Evomi envelopes and endpoint payloads, enforces a 1 MiB response limit for ordinary endpoints and a 10 MiB limit for Evomi's larger proxy-settings payload, preserves rate-limit metadata, and never returns the reseller key or customer `proxy_key` values from ordinary customer endpoints. Residential targeting metadata comes from `/v2/reseller/proxy_settings_v2` and is cached in memory for 15 minutes.

Every Evomi write is refused unless `EVOMI_WRITES_ENABLED=true`, and nothing is journaled while it is off. The API creates provider accounts only through an administrator action after purchase. Residential balance writes also need `EVOMI_BALANCE_UNIT_CONFIRMED=true`; each request uses an idempotency key and leaves uncertain outcomes locked for review. No live-write smoke test is provided.

The support address and displayed rates are provisional, and residential credits stay paused until the controlled MB-conversion test sets `EVOMI_BALANCE_UNIT_CONFIRMED=true`. Public pages mention HTTPS proxies only when `NEXT_PUBLIC_PROXY_HTTPS_ENABLED=true` (with the backend's `PROXY_HTTPS_HOST`). Production authentication requires server-side Turnstile verification; set `NEXT_PUBLIC_TURNSTILE_DISABLED=false`, a real site key, and `TURNSTILE_SECRET_KEY`. Clarity stays disabled unless its project ID is explicitly configured.

## Vendor references

- [Evomi API documentation](https://proxy-docs.evomi.com/)
- [Authentication](https://proxy-docs.evomi.com/authentication)
- [Reseller endpoints](https://proxy-docs.evomi.com/reseller)
- [Subuser endpoints](https://proxy-docs.evomi.com/subusers)
- [Reseller integration guide](https://proxy-docs.evomi.com/reseller-guide-integration)

The ordered rebuild plan is in [`docs/supproxy-feature-parity-plan.md`](docs/supproxy-feature-parity-plan.md).
