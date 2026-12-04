# Progress

## 2026-10-18 — Backend rebuild, Phase 5 (admin operations)

- Schema (additive migrations `20261018040000_notification_outbox` and `20261018050000_session_token_version`, applied after both reviews; no drift): `NotificationOutbox`, `Session.tokenVersion`.
- Customer password reset by an administrator: ends every session of the customer, including one from a sign-in already in progress; administrator passwords cannot be reset from the console.
- Proxy key reset:
  - journaled like a credit under the customer's write lock; a repeated click never resets twice;
  - an uncertain reset settles automatically from the provider's current key once it cannot still be in flight; the operator can check at any time after that, or close it as not applied;
  - the new key is shown once (again only for the newest reset within 5 minutes), every showing is audited, and balance refreshes pick up a key that changed later.
- Proxy keys are now encrypted under their own HKDF purpose key; older keys are re-encrypted by housekeeping without overwriting a newer key.
- Telegram alerts through an outbox: credits applied, transactions and provider writes needing review, Binance payments needing review; masked emails; retries with back-off; nothing is queued until a bot is configured.
- CSV exports of transactions and users: admin-only, audited, bounded, formula-safe, no credentials.
- Two independent reviews: 16 findings. Fixed:
  - an old reset's id could re-read the live key without an audit record;
  - a reset the worker could not check stayed locked for up to a day with no operator override, and lost its old-key fingerprint when sent to review;
  - a sign-in racing a password reset could keep the old password working;
  - duplicate review alerts; a Telegram rate limit counted as a failure; silent Telegram failures;
  - one corrupt legacy key stalled the key upgrade; admin and export queries loaded stored keys;
  - negative numbers exported as text; the console kept stale state after a failed reset; downloads revoked too early.
- Verification: 264 backend, 16 frontend, and 13 PostgreSQL tests pass; type checks and lint are clean; 46 deliberate regressions were tried, and the two that survived are covered by a second guard (session versions, the unique request key). No Evomi write and no Telegram call were made.

## 2026-10-18 — Backend rebuild, Phase 4 (Binance Pay)

- Schema (additive migration `20261018030000_binance_pay`, applied after both reviews; no drift): `BinanceSettings`, `BinancePayment`, `PaymentProofImage`.
- Checkout:
  - one open order per customer, a unique exact USDT amount, 15-minute window, coupons reserved and priced on the server;
  - refused before Turnstile when credits are switched off, and when Binance Pay is disabled or recharges are paused.
- Verification worker (every 5 s):
  - checks 5 and 25 seconds after "I paid", reading Binance Pay history with a signed read-only request per order window;
  - an exact, unused match settles the order, consumes the coupon, and credits through fulfilment (never provisions);
  - a miss asks for proof (transaction ID or screenshot), which goes to operator review;
  - every unpaid order gets one final check before it closes; outages postpone instead of expiring (up to 30 minutes); a paid order whose credit was interrupted is resumed.
- Operator review: recheck, confirm (needs a Binance transaction ID; works for late payments), reject, retry the credit, and view the screenshot. Generic approve, retry, and correction routes refuse unpaid Binance orders.
- Settings: the API key must be read-only (Binance's permission list is checked), credentials are stored encrypted and never returned; switching off or removing the key is always allowed.
- Two independent reviews: 16 findings. Fixed:
  - customer cancel after "I paid" could lose a payment; a match on a just-closed order is now kept for review;
  - unpaid or proof-expired orders were closed without a last look at Binance;
  - an admin confirm without a transaction ID could credit one payment twice;
  - one old order widened every history check until it hit the result limit;
  - a paid order awaiting an operator trapped the customer in the checkout dialog;
  - confirm reported success when the credit failed; settings could not be switched off with orders open;
  - outages counted as misses; separate rate-limit back-offs; Turnstile spent before the switch check; generic retry accepted Binance orders; Pay ID also matched as `accountId`.
- Deferred: the proof endpoint can confirm that a transaction ID is attached to another order (rate-limited, low); first-time buyers need an operator to provision before delivery (by design).
- Verification: 239 backend, 16 frontend, and 13 PostgreSQL tests pass; type checks and lint are clean; 40 deliberate regressions each failed the suite (one redundant branch was removed instead). No Evomi write and no live Binance call were made.

## 2026-10-18 — Backend rebuild, Phase 3 (coupons and recharge codes)

- Schema (additive migration `20261018020000_coupons_and_cdks`, applied after both reviews; no drift): `Coupon`, `CouponUsage`, `CdkBatch`, `CdkCode`.
- Coupons:
  - admin create, edit, list, and usage history; terms freeze after first use;
  - server-side pricing that mirrors the storefront slider (a test keeps them equal);
  - a rate-limited quote; reserve, consume, and release are ready for Binance Pay.
- Recharge codes:
  - stored encrypted and found by keyed hash; masked in lists; reveal and export audited;
  - redemption claims the code and credits through fulfilment, and refuses before claiming when nothing could be credited;
  - crash recovery resumes queued redemptions and retries ones that failed before reaching the provider.
- Two independent reviews: 16 findings. Fixed:
  - a stalled redemption could only be cancelled (now failed and retried when nothing was sent);
  - a slow credit attempt is fenced, so it cannot send after its transaction was flagged or retried;
  - cancelling settles the write and transaction in one step;
  - codes are refused before lookup while an earlier write is unsettled;
  - used coupons can always be disabled; strict ISO dates within five years;
  - Turnstile actions checked for login and registration; per-address quote limit;
  - console: no dead "Mark added" or "Resolving" controls; widened usage types.
- Deferred: the Binance payment endpoint (Phase 4), moving proxy keys to an HKDF purpose key (Phase 5), and parallel-request precision of the redeem failure limit (128-bit codes and Turnstile make it moot).
- Verification: 210 backend, 16 frontend, and 12 PostgreSQL tests pass; type checks and lint are clean; 30 deliberate regressions each failed the suite. No Evomi write was made.

## 2026-10-18 — Backend rebuild, Phase 2 (transactions and fulfilment)

- Schema (additive migration `20261018010000_transactions_and_auth_activity`, applied after both reviews; no drift):
  - transaction statuses `PROCESSING`, `REVIEW_REQUIRED`, `FAILED`;
  - transaction notes, failure category, approver, balance snapshots, and attempt counter;
  - the provider-write-to-transaction link;
  - the `AuthActivity` table.
- Fulfilment (`billing/fulfilment.ts`), one path for every paid source:
  - a conditional claim, then per-attempt idempotency keys;
  - `FAILED` only when nothing reached the provider, otherwise `REVIEW_REQUIRED`;
  - settling a write settles its transaction.
- Admin routes matching the console contract: transaction list and filters; approve, reject, provider retry, and status correction (which can never contradict the provider); sign-in activity.
- The real-database tier now runs in the `opproxy_test` schema (`pnpm --dir backend run test:db:local`), with schema-qualified truncation and a guard against `public`. 10/10 pass, including real-PostgreSQL concurrency.
- Two independent reviews found 19 issues. All were fixed except two cosmetic labels. Fixes:
  - In-flight writes cannot be settled.
  - A provider success outranks an early not-applied verdict and sends the payment to review.
  - Fulfilment writes are tied to their attempt.
  - An applied write completes a failed payment, and a settlement rolls back if its payment cannot follow.
  - The before-balance is read live.
  - Stuck processing transactions are flagged.
  - Concurrent provisioning is classified as safe.
  - Manual keys cannot use `tx:`.
  - Activity is kept 90 days, lockouts are recorded once per window, and fingerprints use a derived key.
  - Unknown ids return 404, and failed approvals are audited.
  - Console fixes: correction statuses, a retry button, aligned check-status names, and a "Failed" label.
- Verification:
  - 175 backend and 16 frontend tests pass; type checks and lint are clean.
  - 14 deliberate regressions (8 core, 6 review fixes) each failed the suite.
  - No Evomi write was made.

## 2026-10-18 — Backend rebuild, Phase 1 (Evomi provider layer)

- Scheduler: every Evomi call goes through `provider/evomi-scheduler.ts`.
  - One request at a time, at least 250 ms apart, with writes ahead of reads.
  - A 429 pauses all callers for its `Retry-After` (60 s fallback, capped at 15 min).
  - A request waiting over 30 s fails as `EVOMI_QUEUE_BUSY`; it was never sent, so a write journal entry is released for a safe retry.
- Client: added `resetResidentialKey`. `EvomiError` moved to its own module.
- Journal: `ProviderAction` gained `kind` (`BALANCE_ADD`, `BALANCE_REMOVE`, `KEY_RESET`). Both journals gained `nextCheckAt`, `checkAttempts`, and `evidence`. Applied as the additive migration `20261018000000_provider_reconciliation` after review; the live schema has no drift and existing rows are intact.
- Reconciliation worker (`provider/reconciliation.ts`, every minute, reads only):
  - Uncertain creates: linked when the provider has the exact username with a matching email and valid credentials; cleared when absent; sent to operator review on any mismatch.
  - Uncertain credits: never decided automatically; it records before, expected, and current balances for the operator.
  - Crash recovery: PENDING rows older than 15 minutes count as crashes.
  - Settle times: 5 min for creates, 15 min for credits. Failed checks back off 15 min, 1 h, 6 h, then daily.
  - Each row is claimed with a conditional update.
- Admins now see `kind`, `evidence`, and check counts in provider-write review, and `evidence` on provisioning status.
- Test fixes:
  - The in-memory database now treats ordering comparisons with NULL as false, as PostgreSQL does, and knows the new defaults. The old behaviour hid a re-check bug in a test.
  - The Evomi fake now records calls to methods that tests replace.
- Verification: 149 backend tests pass and type checks are clean. Eight deliberate regressions each failed the suite, including a client that bypasses the scheduler, which needed a new test.
- Operations: the backend was stopped for client regeneration and restarted as one instance. The startup check reached Evomi, and writes remain disabled.

## 2026-10-18 — Backend rebuild, Phase 0 (foundation)

- Researched Supproxy's backend, its DataImpulse calls, and the current Evomi reseller docs, then wrote `docs/backend-rebuild-plan.md` (phases 0–6, Evomi only). Approved: all Evomi writes behind a switch, retire the legacy server.
- Dependencies:
  - Clean install of both packages.
  - Fixed one high advisory in each through pnpm overrides: `deepmerge-ts` under the Prisma CLI, `source-map-js` under Next/PostCSS. Both audits are now clean.
  - No new runtime dependencies.
- Restructured `backend/src` into `config`, `http`, `auth`, `customer`, `admin` (split by area), `provider`, `platform`, and `scripts`. Shared pagination, admin-note, and response mappers replace three duplicated copies.
- Replaced `env.ts` and `production-config.ts` with one side-effect-free `config.ts`. Write switches must be exactly `true` or `false`, and confirming balances requires writes enabled.
- Added `EVOMI_WRITES_ENABLED` (default off). Provisioning and credits are refused before anything is journaled; replays of applied credits still answer.
- Startup and operations:
  - Maintenance mode is now enforced: customer area, proxy data, and registration close; sign-in and admin stay open; admin changes apply immediately.
  - Added `TRUST_PROXY_HOPS`, normalized 401 responses, and an hourly purge of expired sessions and throttle rows.
  - Startup retries the database connection up to three times, and shutdown is bounded at 10 seconds.
  - A read-only `pnpm evomi:check` replaces the smoke script.
- Retired the legacy diagnostic server, `smoke.ts`, the root `test/` folder, and `EVOMI_ENABLE_LOCAL_WRITES`. The Evomi client tests moved into the backend suite.
- Corrected `docs/evomi-api.md` from the crawl: MB units, 201 responses, HTTPS port 1001, ISP routes, session types, lifetime limits, and unverified datacenter and browser routes.
- Verification:
  - 132 backend and 16 frontend tests pass; type checks and lint are clean; backend line coverage is 96.5%.
  - Six deliberate regressions (both write gates, maintenance enforcement, cache invalidation, proxy trust, switch parsing) each failed the suite.
  - No Evomi write and no database schema change were made.

## 2026-10-18 — Test suite from Supproxy patterns

- Made the backend injectable: `createApp(deps)` with factory routers, `createProviderService(deps)`, and deps-based auth, throttle, and Turnstile helpers. Behavior is unchanged except one fix: oversized bodies now return 413 `PAYLOAD_TOO_LARGE`, not 500.
- Added an offline test harness: preloaded isolation setup, an in-memory Prisma fake with real P2002/P2025 errors and transaction rollback, a recording Evomi fake, a clock, and an HTTP helper.
- Backend tests grew from 8 to 105. They cover money paths (idempotency, write locks, uncertain outcomes, one-winner concurrency), every route's validation and auth, Turnstile, the throttle, sessions, config, logging redaction, and source contracts. Line coverage is 96–100% on the core modules.
- Eight deliberately introduced regressions (CSRF, write lock, lock release, MB gate, throttle order, admin role, Turnstile hostname, session expiry) each failed the suite.
- Frontend tests grew from 4 to 16. The frontend password minimum is now 8 to match the backend.
- Added a PostgreSQL tier and the MB-conversion checklist in `docs/testing.md`. The PostgreSQL tier is type-checked but not run, because no local PostgreSQL or Docker is available.
- Open: the browser bundle and admin API use an `evomiId` field name, allowlisted in `contracts.test.ts`. The Puppeteer end-to-end smoke is not written.

## 2026-10-17 — Production backend foundation started

- Added a dedicated Express 5 + Prisma/PostgreSQL backend package and initial relational schema for users, sessions, residential provider accounts, transactions, and audit logs.
- Added cookie-session authentication, bcrypt password hashing, CSRF request-header enforcement, role checks, and normalized API errors.
- Added lazy residential provisioning, balance/credentials routes, proxy settings/country reads, admin user overview, and loopback-gated residential balance writes through the existing Evomi adapter.
- Kept the native adapter server and its focused tests intact while the new backend dependency install/migration is staged for verification.
- Aligned configuration with the workspace's external environment management: removed the backend env template, kept external variables authoritative, and added support for a local `backend/.env` fallback from either root or backend working directories.

## 2026-10-17 — Backend stabilization

- Split the production Express routes into auth, customer, admin, and proxy generation modules. Added a concise request/error logger with request IDs and a source-only development watcher.
- Added migration SQL, encrypted proxy keys, admin bootstrap, explicit provisioning, authenticated credit journaling with per-user write locks, and a confirmation gate for the unresolved MB conversion.
- Added customer usage and proxy-list endpoints using confirmed residential provider capabilities; unsupported targeting and telemetry are not simulated.
- Corrected the dashboard's inherited proxy username/port formatting and removed unsupported targeting controls and an unsupported x2 usage claim.
- Backend HTTP/credential/proxy-generation tests pass, legacy Evomi adapter tests pass, Prisma schema validates, and backend/frontend TypeScript checks pass. A live database migration and provider write remain untested because no configured test database and verified MB conversion were available.
- Added audited recovery routes for ambiguous provisioning and residential writes. They check current provider state but require an operator's independent transaction-history review before releasing a write lock; balance alone is not treated as proof.
- Final checks: 16 legacy adapter tests, 7 production-backend tests (including log redaction), backend/frontend TypeScript, Prisma validation, and whitespace check passed. Compared initial SQL with Prisma's generated schema. No live database migration or provider mutation was attempted.

## 2026-10-17 — Backend environment setup

- Added `backend/.env.example` with safe placeholders and comments for every backend key; the existing user-managed environment files were not read or altered.
- Expanded `.gitignore` to cover local `.env*` variants while allowing trackable examples. A blank optional Turnstile hostname setting now falls back to the frontend origin.
- Updated setup instructions with exact key generation, migration, bootstrap, and development steps.
- Prisma validation, backend TypeScript, seven backend tests, Git ignore checks, and whitespace checks passed. Database migration and admin bootstrap were not run against the externally managed database.

## 2026-10-17 — Admin email and bcrypt authentication

- Confirmed API login already normalizes email and compares the submitted password against a stored bcrypt hash.
- Changed one-time administrator bootstrap to accept `ADMIN_BOOTSTRAP_EMAIL` plus a validated `ADMIN_BOOTSTRAP_PASSWORD_HASH`, never a plaintext environment password. It creates a fresh admin only and will not promote an existing customer account.
- Added `pnpm admin:hash`, an interactive hidden-input hash generator, and updated the environment template/setup instructions.
- Decoupled admin session establishment from overview loading; an overview failure now stays a data-loading error, not a sign-in failure. The initial overview no longer requests the unimplemented transactions endpoint.
- A synthetic interactive hash run, eight backend tests, backend/frontend TypeScript checks, and whitespace checks passed. No live database or account was changed.

## 2026-09-18

- Started project initialization.
- Read the agent execution and persistent planning instructions.
- Inspected the workspace root and confirmed Git has not been initialized.
- Created persistent planning files.
- Reviewed the official authentication, error, reseller account, proxy settings, and initial subuser documentation.
- Mapped usage history, proxy construction, fixed proxy endpoints, password parameters, and the integration architecture.
- Identified and documented an inconsistency between the integration guide's illustrative routes and the concrete endpoint reference.
- Selected a dependency-free Node 24 stack with native TypeScript execution and a static JavaScript dashboard.
- Initialized Git, environment handling, server-side API adapter, request validation, security headers, and local-only binding.
- Implemented the responsive account and customer dashboard, customer creation, usage views, and confirmed balance operations.
- Ran the syntax check successfully.
- The first runtime start exposed unsupported TypeScript parameter properties; replaced them with strip-safe class fields.
- Live read-only account and customer requests succeeded; verified API-key redaction and security headers.
- Added focused tests for secret redaction, product endpoint mapping, and rate-limit propagation.
- The default test runner could not spawn its isolated worker in the managed environment; the same suite passes in Node's supported in-process isolation mode.
- Documented setup, deployment boundaries, the local application API, confirmed vendor endpoints, proxy construction, and documentation caveats.
- First skeptical review passed after removing trailing blank-line errors and escaping fallback product metadata.
- No Chrome or Edge executable is installed, so screenshot-based responsive QA was unavailable; verified the rendered HTTP assets and responsive CSS paths in source.
- Final verification passed: 3 focused tests, backend/frontend syntax checks, staged whitespace validation, live health/account/customer reads, security headers, and local validation of a rejected invalid write.
- Second skeptical review found no remaining correctness, credential-handling, or scope issues.
- Two quoted commit invocations were rejected because Windows split their subjects; a shell-safe subject completed the initial commit without changing project content.

## 2026-09-18 — Supproxy feature-parity planning

- Inspected the reference project's product documentation, frontend routes and components, backend contract, provider safety model, database entities, and admin navigation without modifying its dirty worktree.
- Separated portable business capabilities from DataImpulse-only behavior and visual implementation.
- Identified Evomi-specific replacements and documented provider limitations that require different reconciliation behavior.
- Created an ordered feature-parity delivery plan in `docs/supproxy-feature-parity-plan.md`.

## 2026-09-18 — Frontend foundation

- Replaced the static operator document with a Next.js 16, React 19, and TypeScript workspace.
- Created an original Relay design system with responsive public, authentication, customer, and operator shells.
- Built the landing, legal, maintenance, sign-in, registration, customer dashboard, proxy generator, top-up, CDK redemption, and transaction screens.
- Built operator login, overview, customer, transaction, CDK, settings, and operational-log screens.
- Added typed customer and operator fixtures as explicit API replacement seams, with visible preview labels around data and commercial actions.
- Split frontend and API processes across ports 3001 and 3000 and made the API root redirect configurable through `FRONTEND_ORIGIN`.
- Verified zero npm audit findings, frontend type safety, all three backend tests, the root check, and the optimized 18-route build.
- Served the production build and confirmed representative public, customer, operator, legal, and not-found HTTP responses.
- No local browser runtime is installed, so responsive and accessibility review was performed against semantic source and CSS breakpoints rather than screenshots.

## 2026-09-22 — Clean UI pass

- Started a read-only inspection of the Supproxy frontend and the current evproxy UI.
- Preserving the reference project's files and evproxy's original branding while simplifying hierarchy and visual density.
- Inspected the reference design documents and dashboard structure, then compared the evproxy homepage, customer dashboard, shared styles, and admin shell.
- Chose a light, compact evproxy system: one green action color, larger readable text, fewer decorative elements, and direct product-first content.
- Replaced the homepage's overlapping preview widgets and proof strip with a direct hero, product cards, short setup steps, and clearly labeled preview pricing.
- Updated product cards so fixture balances are not presented as live network size.
- Rebuilt the shared customer and operator shells with light navigation, clear active states, readable labels, and fewer inert controls.
- Simplified login and registration pages into one focused form without decorative preview panels or fabricated balance/status examples.
- Reworked proxy studio, top-up, transactions, legal, and maintenance styles for larger readable text and restrained surfaces.
- Removed the fabricated maintenance return time and dark decorative maintenance orbit.
- Production build and TypeScript checks passed. Captured desktop screenshots of homepage, customer dashboard, and operator overview using local Chrome headless.
- The first narrow Chrome CLI screenshot appears cropped because the browser maintains a wider minimum CSS viewport; continuing responsive QA with browser emulation.
- Checked true 390 px mobile screenshots with Playwright for homepage, customer dashboard, proxy studio, and operator overview; all four had no page-level horizontal overflow.
- Kept generated proxy lines intact inside a scrollable output panel, removed an unverified network-status badge, and made the mobile product copy more direct.
- Final production build generated all 19 static paths with TypeScript passing. A fresh server check returned 200 for all 17 user-facing routes.
- Caught and fixed a 50 px mobile overflow in proxy studio caused by an unwrapped code panel. All 17 checked routes now report a 390 px document at a 390 px viewport; final homepage and proxy studio screenshots were reviewed.

## 2026-10-16 — Secure Evomi foundation

- Crawled all 18 pages exposed by the official Evomi documentation navigation.
- Confirmed concrete subuser and residential balance routes and identified the current `proxy_settings_v2` route.
- Selected a residential-only launch, default-disabled local provider writes, and mock plus opt-in live-read verification.
- Started implementation and added the user-requested opproxy brand rename.
- Added endpoint-specific Evomi envelope and payload validators, bounded response reading, stable error codes, and safe network/timeout handling.
- Added the current `proxy_settings_v2` integration with concurrent request coalescing and a 15-minute residential cache.
- Sanitized all ordinary customer responses so product `proxy_key` values cannot reach the application API.
- Disabled local provider writes by default, restricted enabled writes to loopback, and reduced launch mutations to residential only.
- Added a server factory, 16 dependency-free adapter/HTTP tests, and a read-only live smoke command.
- Renamed the customer-facing product and package metadata to opproxy.
- Restored frontend dependencies and updated Next.js from vulnerable 16.2.6 to fixed 16.4.2; npm reported zero vulnerabilities afterward.
- Verification passed: 16 backend tests, combined syntax/type checks, a 19-page production build, and live read-only validation of `my_info` plus `proxy_settings_v2` with 217 residential countries.
- Completed two skeptical reviews. Fixes included stricter account-field filtering, safe malformed-URL handling, upstream error redaction, and a settings-specific 10 MiB cap after the live payload exceeded the ordinary 1 MiB limit.

## 2026-10-16 — Design hierarchy refresh

- Re-read the reference design principles and compared them with opproxy's public, customer, and operator surfaces.
- Chose an original direction: deep forest navigation, mint action accents, an early sample-output preview, and denser task-oriented workspaces.
- Preserving the residential-only launch truth and visible preview labels while removing visual ambiguity from fixture-backed screens.
- Rebuilt the homepage around a direct residential value proposition and a clearly labeled sample proxy output that keeps credentials masked.
- Added launch-versus-planned product states so the public catalog no longer implies every Evomi product is available in the first release.
- Reworked customer and operator shells with deep-forest navigation, typed shared icons, clearer workspace context, and higher-contrast task panels.
- Restored normal control borders while keeping content surfaces borderless and keyboard focus visible; fixed the resulting mobile menu-button browser default during screenshot review.
- Final checks passed: backend syntax plus frontend type checking, a 19-route optimized build, and five rendered desktop/mobile captures with zero horizontal overflow at 390 px.
- Completed two skeptical reviews covering product truthfulness, responsive overflow, control focus, shared component typing, generated files, and workspace cleanliness.
- Corrected the public sample after the second review so Evomi routing suffixes follow the documented proxy-key position rather than the username.

## 2026-10-16 — Concision and contrast correction

- Started a corrective pass after feedback that the refreshed UI remained too verbose and visually low-contrast.
- Targeting redundant eyebrow/context labels, long marketing explanations, translucent dark-surface text, and nonessential accent variation.
- Rendered the revised homepage, customer overview, operator overview, and mobile proxy studio. All stayed within their viewport, and the new white/near-black/green system removed the washed-out dark-surface text.
- The mobile render exposed native browser borders on proxy choices after the earlier global border override was removed; normalized all buttons and added one explicit selected-control border.
- Measured seven core text/background pairs; contrast ranges from 6.80:1 to 18.33:1.
- Removed unavailable-product price details from planned public cards during the skeptical review.
- Final production verification generated all 19 routes. Desktop homepage, customer overview, operator overview, and 390 px proxy studio renders showed no horizontal overflow.
- Completed two clean skeptical reviews after the final correction, covering preview labeling, launch truthfulness, control borders, responsive behavior, and dark-surface foreground colors.

## 2026-10-16 — Softer palette correction

- Started a focused correction after the high-contrast pass proved visually tiring.
- Keeping the concise information architecture while softening whites, dark panels, green accents, shadows, and oversized display type.
- Replaced the stark white/near-black system with warm gray surfaces, soft-white cards, charcoal text, softened forest panels, and muted sage accents.
- Reduced the public headline ceiling, preview shadow, and bright CTA treatment while preserving the existing concise copy.
- Measured core foreground/background pairs from 5.46:1 to 15.62:1, retaining WCAG AA contrast for normal text.
- Rendered the homepage, customer overview, operator overview, and 390 px proxy studio; all fit without document-level horizontal overflow.
- The first skeptical review found two remaining raw-white control accents; moved both onto the shared soft-white/on-dark tokens for consistency.
- The second skeptical review found no remaining legacy pure-white/near-black palette values, contrast regressions, overflow, or copy changes.
- Final verification passed the combined backend/frontend check, optimized 19-route build, whitespace validation, and representative browser review.

## 2026-10-16 — Supproxy frontend clone

- Started a source-to-target frontend migration from the clean local Supproxy project.
- Inventoried the source routes, components, assets, API client, package requirements, and provider-specific copy.
- Preserving the target's pre-existing untracked pnpm files and excluding generated output, dependencies, secrets, and source-project instruction files.
- Mirrored the full source and public trees, replacing the former fixture frontend while keeping the change recoverable through Git.
- Adapted the package/runtime baseline to opproxy, Node 24, API port 3000, and frontend port 3001.
- Preserved the source frontend's strict production Turnstile validation after rejecting a convenience change that would have weakened it.
- Rebranded source identifiers and customer-facing provider examples from Supproxy/DataImpulse to opproxy/Evomi, including the documented residential host and port.
- Confirmed the source names no longer remain in the migrated frontend and no direct Evomi reseller API URL or credential reference was introduced.
- The first dependency install was blocked by the sandbox's cache-only registry mode; requesting scoped registry access for the required frontend packages.
- Installed the cloned frontend dependency set and updated the tracked npm lock; the production dependency audit reports zero vulnerabilities.
- All four migrated request-freshness tests pass. The first type check found only stale generated route declarations from the pre-clone `.next` tree.
- Removed the stale route declarations and completed a clean frontend type check; a locked, generated Turbopack cache directory remains ignored and does not enter TypeScript.
- Production dependency audit is clean. Five development-only advisories originate in `eslint-config-next`; npm's suggested force fix would downgrade Next to 14 and was rejected.
- The production build correctly stopped at the preserved Turnstile security gate because no real deployment site key is configured; continuing visual verification in development mode.
- Rendered the cloned homepage, pricing page, mobile sign-in, and administrator console in Chromium. All used the Supproxy visual system with opproxy/Evomi copy, stayed within the viewport, and emitted no runtime exceptions.
- Inspected both copied raster assets. The neutral cube logo was retained; the stale branded social preview was edited through the image-generation workflow and saved at its declared 1200×630 size with opproxy/Evomi text.
- The first skeptical review caught a hardcoded Microsoft Clarity project ID from the source project; replaced it with a validated, optional public environment variable so cross-project telemetry is disabled by default.
- Updated root and frontend environment documentation, route inventory, component conventions, and deployment caveats for the cloned frontend contract.
- The second skeptical review found no Supproxy/DataImpulse remnants, direct Evomi reseller calls, embedded reseller credentials, stale telemetry IDs, whitespace errors, or untracked QA artifacts.
- Final focused verification passes: backend syntax plus frontend types, four frontend tests, production dependency audit, and four representative browser renders. Production build validation is blocked only by the preserved real-Turnstile-key requirement.

## 2026-10-16 — Temporary Turnstile bypass

- Started a scoped change to disable Turnstile temporarily without removing its existing integration.
- Confirmed the shared widget covers five protected flows and identified the separate script loader and production build gate.
- Added the temporary default bypass, stable shared token, script omission, and conditional production key gate.
- Verified the optimized production build and three rendered routes; no Cloudflare challenge script or widget markup loaded.

## 2026-10-17 — Distinct opproxy identity

- Started restoring the previous opproxy mark and replacing the cloned purple palette with the earlier forest/mint character.
- Restored the three angled-bar mark in every shared brand placement and the app icon.
- Reworked the shared design tokens from purple to forest, mint, and warm neutrals while retaining the cloned information architecture.
- Desktop homepage/admin and mobile login renders returned 200 with no page errors or horizontal overflow.
- The first skeptical review confirmed every Turnstile consumer still routes through the shared bypass and the re-enabled production gate rejects a missing site key.
- The second skeptical review inspected the final desktop/mobile renders and source diff; the restored mark is consistent, the palette is distinct, and temporary QA artifacts are absent.

## 2026-10-17 — Whitelabel frontend

- Started a provider-neutral whitelabel pass with opproxy retained only as the default deployment preset.
- Confirmed the boundary: Evomi may remain in the private backend adapter and internal docs, but not in browser-visible copy, metadata, examples, or assets.
- Added one validated public brand configuration for product identity, support and announcement destinations, proxy examples, filenames, metadata, and shared theme colors.
- Replaced provider-specific customer and operator wording with neutral language and removed the stale branded Open Graph raster rather than shipping an unconfigurable identity.
- Built the production frontend with an alternate Atlas Proxy identity, blue palette, generic support destinations, and a custom gateway; all 16 routes compiled.
- Browser QA across homepage, mobile sign-in, privacy, and administrator access returned 200, showed only the alternate brand, loaded no Turnstile script, stayed within each viewport, and emitted no runtime errors after fixing an SVG title hydration edge case.
- First skeptical review found no provider name or provider hostname in frontend source or public assets and confirmed public URLs and colors are validated before interpolation.
- Second skeptical review confirmed no credentials or provider configuration crossed the backend boundary, build-time semantics are documented, and the generated-file drift plus temporary QA scripts were removed.

## 2026-10-18 — Phase 6: customer gateway endpoints

- Added `GET /api/user/gateway/usage-history` (24h, 7d, 30d) with balance-derived stats and a 60-second per-customer cache, and a dashboard usage card.
- Proxy lines now support region, continent, ISP, and ASN targeting validated against the cached settings, hard and locked sessions, sticky lifetimes up to 1440 minutes, and HTTPS on port 1001 through an optional `PROXY_HTTPS_HOST`.
- Added `/api/proxy/regions`, `/api/proxy/continents`, and `/api/proxy/isps`; the dashboard generator accepts 1440-minute sessions and offers HTTPS when configured.
- Deleted the unmounted gateway-tools panel and the browser clients for error stats, pool stats, states, and ZIP codes; the endpoint contract test has no deferred entries left.
- `pnpm evomi:check` gained read-only `--samples` and `--usage <username>` to confirm ISP/ASN formats and the usage unit.
- Two reviews (correctness, test coverage) led to these fixes: provider hostnames are refused for `PROXY_HTTPS_HOST`; an ISP must serve every selected country; continents are checked against the provider's list; one place pattern for cities and regions; no `_` in ISP values; the usage cache holds provider data only, so a credit shows at once; the usage card clears when the range changes.
- Added tests for the new list routes, maintenance gating, usage-cache isolation and failures, route-level targeting round trips, HTTPS config and credentials, a read-only contract for `evomi:check`, and frontend/backend limit parity. Disabling the ISP-country and continent checks makes the suite fail.
- Verified: backend 277 tests, backend and test type checks, frontend lint, type check, 16 tests, and production build.
- Review round 2: list endpoints now offer only place codes a proxy line accepts (composed Unicode, combining marks allowed, names with commas or brackets dropped) and list same-named places once; the dashboard requires a whole-minute sticky lifetime. Added tests for continent with region, round-robin of every targeting list, `AS`-prefixed provider ASNs, the ISP list filter, the residential product lookup, and the exact cache expiry; each was confirmed by a mutation that now fails. Backend 278 tests pass.

## 2026-10-19 — Country search and sorting

- Location lists (countries, cities, regions, continents, ISPs) are sorted by name on the server, ignoring case and accents, so every screen gets the same order.
- The dashboard country picker is now searchable: type to narrow by name or exact code, Enter picks the first match, Escape closes and returns focus.
- Verified: backend 279 tests, frontend lint, type check, tests, and production build.

## 2026-10-19 — Launch readiness: real database, end-to-end, accessibility, security

- `test:db:local` (PostgreSQL tier, `opproxy_test` schema): 13 of 13 pass, including concurrent credits, redemptions, approvals, coupons, and checkouts.
- End-to-end run: backend on a throwaway `opproxy_e2e` schema against a local stand-in for the provider API (no real provider calls, no keys from `.env`), frontend from a copy. Passed: public pages; registration; operator sign-in; provisioning; idempotent credits (same key credits once); code creation and redemption (a repeat by the same customer replays and credits once); dashboard balance, usage card, HTTPS lines, sorted and searchable country picker, country-targeted lines; transactions; every console view; no horizontal scroll at 390px.
- Accessibility (axe, WCAG 2.1 AA) on every public, customer (desktop and mobile), and console page: fixed header ghost-button contrast (desktop and mobile menu), an unlabelled proxy-list textarea, a support link whose name did not start with its text, unlabelled log filters, and a low-contrast settings label; hid the browser's duplicate search clear button. Final audit: no violations.
- Whitelabel: the admin sub-user field `evomiId` is now `providerId`, so the production JavaScript no longer contains the provider name; the contract test no longer needs an exception and also checks the mapper.
- Security probes against the running API all pass: HttpOnly SameSite=Strict cookie, CSP and other headers, no framework header, CSRF header required, CORS refuses foreign origins, customers refused on operator routes, anonymous callers refused, customers cannot read each other's records, oversized and malformed bodies refused, prototype keys refused, errors without stacks, login throttling. The backend log held no passwords, keys, tokens, emails, proxy keys, codes, or query strings.

## 2026-10-19 — Live read-only provider check

- `evomi:check --samples`: account reachable; 225 countries, 24,547 cities, 1,803 regions, 3,884 ASNs; writes disabled, balance unit unconfirmed.
- Fixed two proxy-line bugs the live data exposed: ASNs were sent without their `AS` prefix (`asn-3320` instead of `asn-AS3320`), and region/city/continent codes were derived from names, which differs from the provider id for names like "North-West" (`north.west`). Codes are now the provider ids.
- Every listed region, continent, ISP, ASN, and city with a country round-trips through validation against the live lists. 16,012 cities have no country and are not offered yet.
- Usage unit still open: both sub-users had zero usage. One sub-user holds 1024 MB, which suggests 1 GB may be 1024 MB at the provider; the controlled 1 GB test decides this before credits are enabled.

## 2026-10-19 — Code review fixes (provider codes)

- Lists offer only codes a request returns unchanged (pattern holds and normalizing is a no-op).
- Typed names are accepted again and translated to the provider's code (`North-West` → `north.west`); an exact code wins over another place's name.
- Same-named places show their code to tell them apart (e.g. `Punjab (punjab.pk)`).
- The dashboard restores selections saved under older name-derived codes (`frontend/src/lib/locationCodes.ts`, tested) and sends city codes unchanged.
- ASNs have one form everywhere (`AS3320`), through `asnCode`, including `/api/proxy/asns`.
- Each fix was confirmed by a mutation that fails the suite. Live read-only round trip: all 1,811 regions, 6 continents, 4,100 ISPs, 3,792 ASNs, and 8,426 cities with a country are offered and accepted. Backend 280 tests, frontend 18 tests.

## 2026-10-19 — Second code review fixes (provider codes)

- Only provider ids a proxy line can carry are selectable, by code or by typed name; unsafe ids (`_`, `:`, capitals) can no longer reach a password.
- A typed name shared by several places is refused with "choose it by code" instead of picking one; the dashboard does the same for saved names.
- Lists keep the provider's name and add a `label` only for shared names, so saved names still match.
- Place lookups are built only for the kinds of place a request selects, and resolved values are de-duplicated.
- `/api/proxy/asns` offers only valid ASNs, once each, in numeric order.
- The dashboard resolves a saved city as soon as its country's list loads, so lines shown on load use current codes; the needless wrapper is gone, and a contract test keeps browser and server name normalizing identical.
- Each fix was confirmed by a mutation that fails the suite. Live read-only round trip: all regions (by code and by name), continents, ISPs, ASNs, and cities with a country accepted. Backend 283 tests, frontend 18.

## 2026-10-19 — Third code review fixes (provider codes)

- Removed the on-load city restore (it could race the user's edits, show another country's cities, and silently clear selections). Saved cities are normalized when settings load; exact codes are checked again when the city menu loads.
- Places stay as typed until resolved: a value equal to a code selects it, anything else is a name, and a shared name is refused even when it equals one place's code. Lines can only be built from resolved codes.
- The browser mirrors the server's resolution and normalization (composed accents, collapsed spaces), with tests.
- One ASN has one code (`AS7922` for `AS07922`); the ASN set is built only when an ASN is selected.
- Place and ASN lookups are cached per cached settings list (about 50x faster per request in a live timing), and the ambiguity marker is a symbol, not an empty string.
- Each fix was confirmed by a mutation that fails the suite; live read-only round trip still accepts every listed option. Backend 286 tests, frontend 19.

## 2026-10-19 — Final location-targeting review (whole area, not a diff)

- One full review of the place-code area found 10 issues; all fixed in one batch, then a pre-commit review of that batch found one more (a corrected saved city was never persisted), fixed before committing.
- Fixed a regression from the previous round: the browser matched codes case-sensitively, so the default `us` fell back to the first country by name. Codes now also match ignoring case (after the name check), and the default is `US`.
- A saved city is checked against the live list once countries load; it only changes the draft (Save turns on, with a message), only if the user has not changed that country or city, and never fills the city menu.
- A city list that arrives after the country changed is ignored; rotating mode emits one line per selected value (server and browser); the storefront hides a zero count; `/api/proxy/countries` offers only two-letter codes; shared-name labels group names as the server resolves them.
- Removed the unauthenticated `/api/proxy-settings` route (it served about 1.5 MB of raw provider settings); concurrent usage-history requests share one provider call.
- Each fix was confirmed by a mutation that fails the suite (one test was changed so a regression fails instead of hanging). Backend 289 tests, frontend 20.

## 2026-10-19 — Provider balance on the admin overview

- The overview always returned `resellerBalance: null`, so the console showed "Unavailable". It now reads the residential reseller balance (MB, shown in GB) from the provider, cached for a minute with concurrent views sharing one call; a provider failure shows "Unavailable" without failing the overview. The unused `raw` field is gone, so no raw provider data reaches the browser.

## 2026-10-19 — Placeholder audit and loading skeletons

- Audited fixed values in API responses against what the UI shows. Fixed: the dashboard always said "Showing cached traffic balance." (`cached: true` was hard-coded); it now refreshes a stale balance like `/user/balance` and flags `cached` only when the figure may be out of date (a write is settling or the provider could not be read), and a provider outage no longer breaks the dashboard. The admin user detail showed two "N/A" cards (threads and sticky range, which residential accounts do not have); they are replaced by "Balance synced". Provider writes that need attention now say why (unconfirmed, or not applied) instead of an always-empty message. Removed dead fields (`credentials` on the dashboard, `elapsed` on rotate). Location `count: 0` stays: the provider reports no counts and the UI hides it.
- Loading states: admin overview, top-ups, and users show skeletons until their data has loaded at least once (not only while a request is marked loading), so no zeros or "Unavailable" flash first; a failed load shows the error instead of a stuck skeleton. The dashboard shows skeletons for the login and password, the proxy list, the curl example, and the country picker while each loads, and says "Not created yet" instead of "credentials pending".
- Verified in a browser with every API response delayed 3 seconds: no placeholder text while loading, real values after. Backend 291 tests, frontend 20.

## 2026-10-19 — Field rules and tooltips

- Inventoried every server rule on what people type and matched each to its form field. All limits now live in `frontend/src/lib/inputRules.ts`; a contract test fails if any drifts from the server (confirmed by changing a server limit and a hand-written field limit).
- Each field shows its rule in a tooltip (`components/ui/FieldHint.tsx`) on hovering the icon or while the field has focus, read by screen readers as the field's description, without taking over the label. Fields carry the same limits as HTML constraints, and button-driven actions check them before any request.
- Fixed mismatches found on the way: the manual traffic note had no limits (the reported "An admin note of 1 to 1000 characters is required."); the manual traffic form offered subtraction the server does not allow (now add-only, 1–100 GB); note fields capped at 500 where the server allows 1000; the recharge-code resolution note allowed fewer than the 10 characters required; the GB-per-code field had no upper limit.
- Browser check: the empty note is stopped before any request, a negative amount is invalid, tooltips appear on focus without clipping, no accessibility violations. Backend 293 tests, frontend 23.
