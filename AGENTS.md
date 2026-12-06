# AGENTS.md

## Project

An internal reseller panel for managing Evomi proxy products through the official reseller API. The application must keep the reseller key on the server and expose only purpose-built application endpoints to the browser.

## Stack

- Node.js 22.19+ (production 22.19.0), Express 5 application server, native fetch Evomi client
- PostgreSQL with Prisma 6 for users, sessions, provider accounts, actions, and operator settings
- TypeScript run through Node's type stripping in development and tests; production runs `backend/dist/` compiled by `pnpm build:backend`
- Next.js 16, React 19, and TypeScript frontend
- CSS Modules with `--op-*` design tokens (`frontend/src/styles/tokens.css`), lucide-react icons; no Tailwind
- Node built-in test runner; pnpm for backend and frontend dependencies
- Separate API and frontend development processes

## Structure

```text
backend/src/  Express API: config, http, auth, customer, admin, provider (Evomi), platform, scripts
backend/prisma/ Fresh PostgreSQL schema and initial migration
frontend/     Next.js app: src/app routes, src/features (site, app, admin), src/ui kit, src/shell frames, src/lib clients and rules
backend/test/ Backend tests (offline by default; test/db/ needs a disposable PostgreSQL schema)
docs/         Maintained vendor API notes
```

## Conventions

- Keep all Evomi authentication server-side.
- Use TypeScript for application code.
- Validate external API responses at the backend boundary.
- Return normalized errors from application endpoints.
- Send every Evomi call through the client's scheduler (`provider/evomi-scheduler.ts`): one request at a time, writes first, a shared cooldown on 429. Settle uncertain writes only through `provider/reconciliation.ts`: sub-user creates may be resolved automatically by exact username; balance writes only gather evidence and wait for an operator.
- Map provider failures only through `backend/src/provider/errors.ts`: browser-visible codes are `PROVIDER_*`, customers never see configuration detail, and responses carry `retryable`. Undo a write's journal only when `providerRejectedBeforeProcessing` holds; every other provider failure stays locked for review.
- Keep shared UI components typed and focused on one job.
- Bind the admin server to loopback by default.
- Use confirmed product-specific balance endpoints from the API reference.
- Provision provider accounts only on an explicit administrator action after purchase, or while crediting a recharge code the customer has already claimed.
- Encrypt residential proxy keys at rest and never include them in ordinary account responses.
- Require a durable idempotency key for authenticated residential balance writes; uncertain outcomes stay locked for review.
- Log route patterns and request IDs, never query strings, request bodies, cookies, API keys, or proxy credentials.
- Keep the frontend provider-neutral: never expose Evomi names, hosts, identifiers, or support directions in browser-visible copy or metadata.
- Read public brand text, support destinations, proxy examples, and theme colors from `frontend/src/lib/brand.ts`; do not hardcode deployment branding in components.
- Build the backend through `createApp(deps)`; route, auth, throttle, Turnstile, and provider modules take `AppDeps` instead of importing the database, Evomi client, config, or clock. Only `backend/src/index.ts` wires the real singletons.
- Read configuration only through `backend/src/config.ts` (`loadConfig(env)`); it has no import side effects, and entry points call `loadLocalEnv()` explicitly. Gate every provider write with `EVOMI_WRITES_ENABLED`, checked before anything is journaled.
- Keep default tests offline: the backend suite preloads `backend/test/setup.ts`; database tests run only through `pnpm test:db` (or `test:db:url`) against a disposable `TEST_DATABASE_URL`. See `docs/testing.md`.

## Environment

`backend/.env.example` is the trackable backend key list. Use an injected environment or an ignored `backend/.env` for real values; injected values win. Never store a real key in the example.

| Variable | Purpose | Required |
|---|---|---|
| `EVOMI_RESELLER_KEY` | Authenticates server requests to the Evomi reseller API | Yes |
| `EVOMI_WRITES_ENABLED` | Master switch for every Evomi write; exactly `true` or `false`, default `false` | No |
| `TRUST_PROXY_HOPS` | Reverse proxies in front of the API, for the real client IP; default `0`; startup warns when a loopback bind keeps it at `0` (login throttles would be per email for everyone) | Production behind a proxy |
| `EVOMI_API_BASE_URL` | Overrides the Evomi API origin | No |
| `DATABASE_URL` | PostgreSQL connection for the Express backend | Yes |
| `PROXY_KEY_ENCRYPTION_KEY` | 64 hex characters for AES-256-GCM encryption; HKDF purpose keys derived from it protect recharge codes and Binance credentials | Yes |
| `PROXY_HOST` | Customer-facing residential gateway hostname returned with credentials; while unset, the provider's own gateway is used temporarily and a startup warning is logged | Before launch |
| `PROXY_HTTPS_HOST` | Optional HTTPS gateway hostname (port 1001) on your own domain behind a TLS relay; provider hostnames are refused; blank offers HTTP and SOCKS5 only | No |
| `EVOMI_BALANCE_UNIT_CONFIRMED` | Enables authenticated residential credits after controlled MB conversion verification; needs `EVOMI_WRITES_ENABLED=true` | No |
| `ADMIN_BOOTSTRAP_EMAIL` / `ADMIN_BOOTSTRAP_PASSWORD_HASH` | One-time administrator email and bcrypt hash; generate with `pnpm admin:hash` | Conditional |
| `ADMIN_RESET_EMAIL` / `ADMIN_RESET_PASSWORD_HASH` | Server-side administrator password reset (`pnpm admin:reset-password`); ends that administrator's sessions | Only when used |
| `TURNSTILE_SECRET_KEY` | Server-side Cloudflare challenge verification | Production |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | Operator alerts through a Telegram bot; set both or neither; `TELEGRAM_CHAT_ID` (or `TELEGRAM_CHAT_IDS`) may list up to 10 comma-separated chats, each queued and retried separately; those chats can also tap Overview or send `/overview`, and use the 📊 Overview / ⏳ Pending keyboard or `/pending` | No |
| `TURNSTILE_ALLOWED_HOSTNAMES` | Accepted Turnstile token hostnames; defaults to `FRONTEND_ORIGIN` hostname | No |
| `TURNSTILE_DISABLED` | Local-only challenge bypass | No |
| `LOG_REQUESTS` | Include successful HTTP requests in backend logs | No |
| `NODE_ENV` | Controls production-only cookie and Turnstile enforcement | Production |
| `FRONTEND_ORIGIN` | Browser origin allowed by backend CORS | No |
| `HOST` | Server bind address | No |
| `PORT` | Server listen port | No |
| `NEXT_PUBLIC_API_URL` | Browser-facing application API base | No |
| `NEXT_PUBLIC_SITE_URL` | Canonical public site origin | No |
| `NEXT_PUBLIC_BRAND_NAME` | Customer-facing product name | No |
| `NEXT_PUBLIC_BRAND_DESCRIPTOR` | Short customer-facing product descriptor | No |
| `NEXT_PUBLIC_BRAND_PRIMARY` | Six-digit hex primary color | No |
| `NEXT_PUBLIC_BRAND_PRIMARY_HOVER` | Six-digit hex primary hover color | No |
| `NEXT_PUBLIC_BRAND_ACCENT` | Six-digit hex accent and middle-mark color | No |
| `NEXT_PUBLIC_BRAND_MARK_LIGHT` | Six-digit hex light-mark color | No |
| `NEXT_PUBLIC_BRAND_DARK` | Six-digit hex navigation color | No |
| `NEXT_PUBLIC_SUPPORT_URL` | Customer support URL | No |
| `NEXT_PUBLIC_SUPPORT_LABEL` | Customer support link label | No |
| `NEXT_PUBLIC_ANNOUNCEMENT_URL` | Public service-update URL | No |
| `NEXT_PUBLIC_ANNOUNCEMENT_LABEL` | Public service-update link label | No |
| `NEXT_PUBLIC_PROXY_HOST` | Customer-facing proxy hostname | No |
| `NEXT_PUBLIC_PROXY_PORT` | Customer-facing proxy port | No |
| `NEXT_PUBLIC_PROXY_HTTPS_ENABLED` | `true` only when the backend has `PROXY_HTTPS_HOST`; public pages then mention HTTPS | No |
| `NEXT_PUBLIC_TURNSTILE_DISABLED` | Temporary frontend Turnstile bypass; set `false` to restore verification | No |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Cloudflare Turnstile site key; required in production when verification is enabled | Conditional |
| `NEXT_PUBLIC_CLARITY_PROJECT_ID` | Enables Microsoft Clarity when explicitly configured | No |
| `NEXT_PUBLIC_ADMIN_PATH` | Operator console path, one lowercase segment (default `/ops`); served through `src/proxy.ts` from the internal `/operator` route, which answers 404 directly | Production |

## Do Not

- Do not commit live credentials or copy them into browser code.
- Do not log authorization headers or the reseller key.
- Do not call the Evomi reseller API directly from the browser.

## Decisions

- 2026-09-18: Use a backend boundary for Evomi access so the reseller key never reaches the client.
- 2026-09-18: Use Node 24 built-ins and native TypeScript execution to keep the Evomi adapter dependency-free.
- 2026-09-18: Follow concrete `/v2/reseller/sub_users/...` reference endpoints because the integration guide's shortened paths do not match its working examples.
- 2026-09-18: Support balance writes for residential, premium datacenter, and mobile in the first release; defer credential reset and newer product writes.
- 2026-09-18: Use a separate Next.js frontend on port 3001 and keep the API on port 3000.
- 2026-09-18: Build frontend workflows against typed fixtures until authenticated application APIs exist; every fixture surface must remain visibly identified as preview data.
- 2026-09-18: Use an original design system rather than copying the reference product's presentation.
- 2026-09-22: Use Montserrat for frontend interface text and name the supported proxy products directly in public marketing copy.
- 2026-09-22: Name the frontend brand evproxy and use borderless surfaces while preserving visible keyboard focus.
- 2026-09-22: Keep customer sidebar copy concise and omit promotional support blocks.
- 2026-09-22: Keep the evproxy UI light and task focused, using the reference product only for hierarchy and workflow ideas. Show preview labels on fixture screens and avoid simulated live status claims.
- 2026-10-16: Prefer warm neutral surfaces and moderated WCAG AA contrast over pure-white and near-black extremes.
- 2026-10-16: Rename the product from evproxy to opproxy; Evomi identifiers and provider terminology remain unchanged.
- 2026-10-16: Launch with residential writes only. Premium datacenter, mobile, ISP, and Browser remain read-only or unsupported until later product-specific validation.
- 2026-10-16: Disable unauthenticated Evomi writes by default and permit diagnostic writes only through `EVOMI_ENABLE_LOCAL_WRITES=true` on a loopback bind address.
- 2026-10-16: Use the current `/v2/reseller/proxy_settings_v2` route and cache its validated residential settings for 15 minutes.
- 2026-10-16: Keep interface copy terse and use opaque WCAG AA-oriented foreground colors; reserve green for actions, selection, and product emphasis.
- 2026-10-16: Replace the original fixture frontend with the local Supproxy frontend code and assets, rebranded for opproxy/Evomi; retain its production Turnstile gate and keep analytics opt-in.
- 2026-10-16: Temporarily bypass frontend Turnstile by default through `NEXT_PUBLIC_TURNSTILE_DISABLED`; setting it to `false` restores the widget, Cloudflare script, and production site-key gate.
- 2026-10-17: Differentiate the cloned frontend with opproxy's pre-clone angled-bar mark and a forest, mint, and warm-neutral visual identity.
- 2026-10-17: Make the browser application whitelabel and provider-neutral through build-time public configuration; keep Evomi terminology inside the server adapter and internal technical documentation only.
- 2026-10-17: Use Express and PostgreSQL for the authenticated backend while retaining the native diagnostic adapter tests. Registration creates a local user only; administrator provisioning follows a purchase.
- 2026-10-17: Store proxy keys encrypted, verify Turnstile in production, and block residential credits until the MB conversion is confirmed. Journal each credit by idempotency key and lock uncertain outcomes for manual review.
- 2026-10-17: Maintain a placeholder-only `backend/.env.example`; ignore local `.env*` files and keep externally managed environment values authoritative.
- 2026-10-17: Bootstrap the first administrator from an email and validated bcrypt hash, never a plaintext environment password. Keep login success separate from later admin-data loading.
- 2026-10-18: Adopt Supproxy's testing ideas on the native runner: injected fakes, one-winner concurrency tests, idempotency field checks, injected-fetch Turnstile tests, source contracts, and assembled-app HTTP tests. Keep a separate opt-in PostgreSQL tier.
- 2026-10-18: Rebuild the backend to Supproxy's feature level on Evomi, in phases (see `docs/backend-rebuild-plan.md`). Retire the legacy diagnostic server and `EVOMI_ENABLE_LOCAL_WRITES`; put every Evomi write behind `EVOMI_WRITES_ENABLED` (default off). Keep database sessions, Prisma 6, and native TypeScript: no JWT, Prisma 7, tsx, or dotenv.
- 2026-10-18: Phase 1 provider layer: serialise Evomi calls with a scheduler, journal write kinds, and reconcile uncertain writes with read-only checks. Never decide a balance write automatically, because Evomi has no addition history and usage moves the balance.
- 2026-10-18: Phase 2: every paid source credits through `billing/fulfilment.ts`. A transaction is claimed by a conditional status change, each attempt has its own key `tx:<id>:<attempt>`, and only certain non-delivery marks it FAILED (retryable). Settling a provider write settles its transaction in the same database transaction. Sign-in activity stores a keyed email fingerprint, never the address, and is kept 90 days.
- 2026-10-18: Phase 3: recharge codes are stored as AES-256-GCM ciphertext plus an HMAC lookup, both under HKDF purpose keys derived from `PROXY_KEY_ENCRYPTION_KEY`. Redemption claims a code and creates a `CDK` transaction atomically, credits through fulfilment, and refuses before claiming when nothing could be credited. A credit journals only while its transaction is still in the same attempt. Coupons lock their row to count uses; prices are always computed server-side.
- 2026-10-18: Phase 4: Binance Pay orders get an exact USDT amount unique among open orders and quarantined 15 minutes after close. Only an exact match (USDT, our Pay ID, the order's window, a transaction not used by another order) settles automatically; otherwise the customer sends proof and an operator decides. Confirming needs a Binance transaction ID. Orders are checked once more before they close, outages postpone rather than expire, and customers cannot cancel after saying they paid. Binance keys must be read-only (checked via apiRestrictions) and are stored encrypted; proof screenshots live in PostgreSQL. Automatic Binance credits never provision.
- 2026-10-18: Phase 6: usage history comes from `view_txs` and is read as MB until `pnpm evomi:check --usage` confirms the unit; stats are derived from balance and usage because the provider has no gateway, error, or pool statistics, so those browser surfaces were removed. Proxy lines validate every targeting value against the cached settings and refuse a country with a region or a continent with any narrower location. HTTPS needs its own `PROXY_HTTPS_HOST` on our domain (a TLS relay), because the provider's certificate covers only its own hosts and the browser must never see them; an ISP must serve every selected country.
- 2026-10-19: Live check: proxy lines use the provider's ids as region, city, and continent codes and send ASNs with their `AS` prefix, as the gateway expects; derived names are only a fallback for typed input.
- 2026-10-19: After a full review of Evomi's reseller docs (nothing is deprecated; mobile, premium/unlimited/IPv6 datacenter, ISP, browser, and IP allowlisting are documented), opproxy stays residential-only. The dashboard gets every proxy line from `/api/user/gateway/proxy-list`; sticky sessions derive from a per-browser seed so they survive reloads, and "Get new IPs" replaces it via `rotate-ip`. ISP and ASN pickers stay hidden (`ADVANCED_TARGETING`) until a live check confirms the reseller pool honours them. Operators can remove traffic (`BALANCE_REMOVE`, never above the live balance, never tied to a payment) and settle uncertain writes in the Provider review view. The storefront sells 1–100 GB per order at the server's list price and links to checkout; HTTPS is advertised only with `NEXT_PUBLIC_PROXY_HTTPS_ENABLED=true`.
- 2026-10-20: Recharge codes read `OP{GB}-` plus 28 random characters in groups of four (140 bits, no 0/1/I/O), e.g. `OP25-7KQ2-…`; one code holds 1–100 GB. The lookup hash covers the amount, redemption credits the stored batch amount, and old `CDK-…` codes still redeem.
- 2026-10-20: List price is $1.49/GB for 1 GB, falling linearly to $1.19/GB at 100 GB (and to $1.00/GB at 1,000 GB for larger internal amounts), in `backend/src/billing/pricing.ts` mirrored by `frontend/src/lib/trafficPricing.ts`; a coupon's floor must be below the list rate at its largest order (at most $1.18/GB for a range up to 100 GB), and the console form shows that limit.
- 2026-10-20: Rebuilt the whole frontend as an original developer-console design (PRODUCT.md, `.impeccable/surfaces/`) so it no longer resembles the Supproxy clone: customer app under `/app` (Proxies with line anatomy and settings saved per browser, Usage, Buy traffic with inline Binance steps, Payments), the operator console at `NEXT_PUBLIC_ADMIN_PATH` with a docked inspector, and a new public site (`/`, `/pricing`, `/sign-in`, `/sign-up`). Old addresses redirect. Shared rules live in tested modules (`lib/proxyConfig.ts`, `lib/locationOptions.ts`, `lib/payment.ts`, `lib/adminRules.ts`); the browser client is cookie-only (`lib/http.ts`).
- 2026-10-20: Locations follow Evomi's reseller proxy guide (country, region, city, ISP, session, lifetime). The Proxies page asks for a country, then the whole country, one state, or cities, plus an optional internet provider; continent and anywhere stay available. Evomi's region list has no country, so `provider/region-countries.ts` tags each listed region from GeoNames subdivisions (CC BY 4.0, `provider/subdivisions.ts`) plus hand-checked names; it never adds a region, a shared name keeps every country and says so, and a line still sends the region alone. ISP targeting is on (`ISP_TARGETING`); ASN stays hidden.
- 2026-10-20: The Proxies page drops the area switch: under a country, an optional state (whole country by default) narrows the lines and is sent alone; chosen cities and internet providers stay visible but switched off while a state is set and apply again when it is cleared. Session options read Rotating and Sticky, and new settings start rotating over SOCKS5 with one sticky line. Settings are stored as version 8; older saved states, cities and providers migrate without reviving filters the customer could not see.
- 2026-10-19: Production runs Node 22.19.0: backend on port 4011, frontend on port 3011 (`node dist/index.js` and `next start -p 3011`). The backend compiles to `backend/dist/` with `tsc` (`rewriteRelativeImportExtensions`) so production never relies on type stripping; tests use `--experimental-test-isolation`, which both Node 22 and 24 accept.
- 2026-10-21: Operator details (customer and payment) open in a centred modal instead of docking beside the list; the Overview leads with four figure cards. Telegram alerts read as cards (headline, then `Label: value` lines) with the customer's full name and email, the method, change, masked code or Binance reference, transaction ID and a local time, built by `alertCard` in `platform/notifications.ts`.
- 2026-10-21: The Proxies page offers Country or Anywhere; continents are no longer offered and a saved continent falls back to its country. Evomi's ISP page documents providers combined with a region (`region-TX_isp-att`) and a city, so a chosen state now sends its providers too; cities still wait while a state is set (that pair is undocumented), with an inline action to return to the whole country. Saved settings are version 9; version 8 providers shown switched off beside a state, and filters hidden behind a saved continent, are dropped rather than revived.
- 2026-10-21: Brightened the default palette within the same forest-and-mint identity (forest `#0e3626`, brand `#19754e`/`#115e3e`, mint `#70e4b8`/`#cdf6e4`, cleaner neutrals); raised forest and translucent controls on dark mix toward mint instead of white so dark surfaces stay green. Every text pairing still clears WCAG AA.
- 2026-10-21: Every Telegram alert carries an Overview button; it and `/overview` reply with the console Overview's figures plus what awaits review (`admin/overview.ts`, shared with `/api/admin/overview`). The bot long-polls `getUpdates` (`platform/telegram-bot.ts`), so the API keeps its loopback bind with no webhook; only chats in `TELEGRAM_CHAT_ID` are answered, presses made while the server was down are skipped, and only one process may poll a token.
- 2026-11-02: As in the Supproxy bot, chats (not channels) get a persistent 📊 Overview / ⏳ Pending keyboard with their replies, including the reply to an alert's Overview button. Pending (and `/pending`) lists the transactions in review, the Overview's transaction figure (a Binance order held for an operator is among them), newest five as separate alert-style cards after a count; settling them stays in the web admin. Channels cannot show a reply keyboard, so they keep the inline Overview button.
- 2026-10-21: The production server has 2 vCPUs and 2 GB RAM, and `next build` was killed for memory (exit 137). `pnpm build` runs `tsc --noEmit` before `next build`, which skips its own overlapping check (`typescript.ignoreBuildErrors`), and the build uses one worker with no Turbopack source maps or build cache; the peak fell from about 1.36 GB to 0.84 GB on 2 CPUs.
- 2026-10-21: On phones the customer app keeps its sections in a bottom tab bar (`ConsoleShell` `tabs`) with the balance in the top bar; the account button opens a drawer with only the balance and sign-out. The operator console keeps its drawer menu.
- 2026-10-21: A customer's first recharge-code redemption creates their proxy account. Nothing reaches the provider before the code is claimed; fulfilment then provisions (`provisionIfNeeded`) and credits, so only the claimer can cause an account, resubmitting a claimed code only shows its progress, and a code is refused unused while an earlier account setup is still settling. Setup failures leave a code's credit FAILED/`ACCOUNT_PROVISIONING` (it was certainly not sent, even when the create is uncertain; an operator-run credit with an uncertain setup goes to review instead, so it is alerted and listed), so the CDK worker retries it once reconciliation links the account by username, skipping it (no attempt used) while the setup is still open; the worker only touches transactions of a claimed code. Automatic paths pass the categories they retry (`retries`), and fulfilment alerts operators when such a credit fails in a way that will not be retried (`MAX_AUTOMATIC_ATTEMPTS`, shared); an operator's own attempt alerts only on review. `provisionAccount` audits a new account in the transaction that stores it, and "Proxies ready" means the account is newer than the claim, whichever path created it. Each method's automatic retry categories live in `AUTOMATIC_RETRIES` (`billing/retry-policy.ts`), read by the workers, the alert rule and the stuck-transaction check; a transaction stalled while the customer has no provider account is FAILED/`ACCOUNT_PROVISIONING` (no credit can have been sent), and a setup handed to an operator refuses new codes with `ACCOUNT_SETUP_REVIEW`. Binance automatic credits still never provision.
- 2026-10-21: Pre-launch security pass. React 19.2.9 (CVE-2026-23870); only the HttpOnly cookie authenticates (no bearer); logins are counted before the password check and take the same time for unknown emails; cookies are Secure on any https site and startup warns about non-production or zero-hop proxy settings. An operator's Binance confirmation is checked against Binance history (exact USDT amount to our Pay ID, late payments allowed) and otherwise needs an audited written reason; a customer's cancel looks for the payment first. The unused raw usage endpoint is gone, the read before a balance write runs at write priority, provider and Binance fetches refuse redirects, error statuses are classified before the body, legacy ciphertext gets the strict parser, proof screenshots are deleted 90 days after their order closes, and analytics load and record unmasked only on an allowlist of public pages. Billing is split by job: `fulfilment.ts` credits, `retry-policy.ts` decides automatic retries, `failures.ts` classifies and explains stopped credits, `transaction-alert.ts` builds the operator card, and recharge codes are `cdk-admin.ts` (operator management) plus `cdk-redemption.ts` (redeeming and its worker), composed by `cdks.ts`.
- 2026-10-18: Phase 5: proxy key resets are journaled KEY_RESET writes under the customer's write lock and settle automatically from the provider's current key (a fingerprint of the old key says whether the reset landed); the new key is shown once, re-shown only for the newest reset within 5 minutes, and every showing is audited. Proxy keys are v2 ciphertext under an HKDF purpose key; v1 keys are re-encrypted by housekeeping. Sessions carry the user's tokenVersion, so a password reset ends sessions even from a sign-in already in progress. Operator alerts go through a NotificationOutbox to Telegram only when configured.
- 2026-12-06: List price is a flat $1.00/GB at every order size (`LIST_RATE_CENTS` in `backend/src/billing/pricing.ts`, mirrored by `frontend/src/lib/trafficPricing.ts`); this replaces the sliding $1.49–$1.19 scale. A coupon's floor must stay below $1.00/GB.
- 2026-12-06: Customers change their own web password at `POST /api/auth/password` with the current one (login throttle shared, every session ends, this browser gets a new one, audited `USER_PASSWORD_CHANGED`); administrators still change theirs only on the server. "Forgot password?" sends people to support, which resets it from the console. The sidebar shows a profile card instead of the balance, and Usage and Payments live as cards on the Proxies page instead of in the navigation.
- 2026-12-06: The Telegram Overview reads as six emoji lines (📊 Opproxy Overview, 👥 Users, 💰 Provider balance, ⏳ Pending top-ups, ✅ Completed top-ups, 📦 Completed traffic); pending counts transactions awaiting payment plus those in review.

## API Reference

| Application endpoint | Method | Vendor operation |
|---|---|---|
| `/api/health` | `GET` | Local configuration check |
| `/api/proxy/countries`, `/api/proxy/cities`, `/api/proxy/regions`, `/api/proxy/continents`, `/api/proxy/isps`, `/api/proxy/asns` | `GET` | Residential targeting lists from the cached `GET /v2/reseller/proxy_settings_v2`; only codes a proxy line accepts; regions carry their `countries` and take an optional `country`; the raw settings are never served |
| `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, `/api/auth/logout-all` | `POST`/`GET` | Local cookie sessions; production login/register verify Turnstile |
| `/api/user/dashboard`, `/api/user/balance`, `/api/user/proxy-credentials`, `/api/user/transactions` | `GET` | Authenticated residential customer views; parallel balance refreshes share one provider read |
| `/api/user/gateway/usage-history?range=24h\|7d\|30d` | `GET` | Residential usage (`GET /v2/reseller/sub_users/view_txs`) with stats derived from the stored balance; cached 60 seconds per customer |
| `/api/user/gateway/proxy-list`, `/api/user/gateway/rotate-ip` | `GET`/`POST` | Locally generated connection lines (country, region, city, continent, ISP, ASN; HTTP, HTTPS, SOCKS5; sticky up to 1440 minutes, repeatable from an optional `seed`) and a new session identifier; the dashboard builds every line through these |
| `/api/admin/users/:id/provision` | `POST` | Explicit sub-user creation (`PUT /v2/reseller/sub_users/create`); needs `EVOMI_WRITES_ENABLED` |
| `/api/admin/users/:id/traffic/add`, `/api/admin/users/:id/traffic/remove` | `POST` | Journaled residential credit or removal (`give_rp_balance` / `take_rp_balance`, MB); a removal never exceeds the live balance; needs both write switches |
| `/api/admin/provider-actions` (+ `/:id/resolve`) | `GET`/`POST` | Recent write outcomes with the customer's email, optionally filtered by `status`; the console's Provider review settles uncertain balance writes |
| `/api/admin/coupons`, `/api/admin/coupons/:id`, `/api/admin/coupons/:id/usages` | `GET`/`POST`/`PATCH` | Local coupon management; terms freeze after first use |
| `/api/admin/cdk-batches`, `/api/admin/cdks` (+ reveal, export, disable, resolve) | `GET`/`POST` | Local recharge codes; reveal and export are audited |
| `/api/user/cdks/redeem`, `/api/user/cdks/redemptions/:transactionId` | `POST`/`GET` | Code redemption through fulfilment (`give_rp_balance`); Turnstile action `cdk_redeem` |
| `/api/user/topups/binance/quote` | `POST` | Server-side coupon price preview; no provider call |
| `/api/user/topups/binance`, `/api/user/topups/binance/active`, `/api/user/topups/:id/{payment,paid,cancel,proof/transaction,proof/screenshot}` | `POST`/`GET` | Binance Pay checkout with a unique USDT amount; credits through fulfilment (`give_rp_balance`); Turnstile action `topup_request` |
| `/api/admin/settings/binance`, `/api/admin/binance-payments/:id/{recheck,confirm,reject,fulfill,proof}` | `GET`/`PUT`/`POST` | Binance settings (read-only key enforced) and payment review; Binance calls are signed read-only GETs |
| `/api/admin/users/:id/password/reset` | `POST` | Customer web password reset; ends the customer's sessions; never for administrators |
| `/api/admin/users/:id/credentials/password/reset` (+ `/:actionId/reconcile`) | `POST` | Journaled proxy key reset (`POST /v2/reseller/sub_users/reset_rp_auth_key`); needs `EVOMI_WRITES_ENABLED`; the new key is shown once and audited |
| `/api/admin/exports/transactions.csv`, `/api/admin/exports/users.csv` | `GET` | Audited CSV exports without credentials; formula-safe |
| `/api/ready` | `GET` | PostgreSQL availability check |

## Data Models

Core external entities are `ResellerAccount`, `Customer`, `ProductAccount`, `ProxySettings`, `UsageData`, and `EvomiEnvelope<T>` in `backend/src/provider/evomi-types.ts`. Browser responses are built by the mappers in `backend/src/http/mappers.ts` and omit every `proxy_key`.

The Prisma schema also defines `User`, `Session`, `ProviderAccount`, `ProvisionAttempt`, `ProviderAction`, `ProviderWriteLock`, `Transaction`, `AuditLog`, `PlatformSettings`, and `AuthThrottle`. `ProviderAccount.proxyKey` contains authenticated AES-256-GCM ciphertext. `ProviderAction` (kinds `BALANCE_ADD`, `BALANCE_REMOVE`, `KEY_RESET`) and `ProvisionAttempt` carry reconciliation state: `nextCheckAt` (null means waiting for an operator), `checkAttempts`, and `evidence`.

## Component API

Interactive controls live in `frontend/src/ui/` (one job each: Button, Field/Hint, Picker, Segmented, Dialog/Confirm, Table, Pagination, Feedback, CopyButton, HumanCheck, Toaster) and page frames in `frontend/src/shell/` (ConsoleShell, SiteFrame, RouteProgress, MaintenanceWatch). Screens live in `frontend/src/features/{site,app,admin}/`, thin route files in `frontend/src/app/`, API clients and tested rules in `frontend/src/lib/`, and design tokens in `frontend/src/styles/tokens.css` (described in `DESIGN.md`). Keep provider calls and secrets out of client components; browser requests must use the shared application API clients.
