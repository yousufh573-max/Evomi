# Backend rebuild plan

Status: approved. Phases 0–6 complete (2026-10-18); launch checks remain (see Open questions).

## Goal

Rebuild the opproxy backend to Supproxy's feature level (payments, coupons, CDK codes, admin operations), on Evomi instead of DataImpulse. Keep the reseller key server-side and never spend money without an explicit, gated action.

## Decisions already made

- Provider: **Evomi** only. Supproxy's DataImpulse calls are translated to Evomi equivalents, not copied.
- Scope: core cleanup and tests, provider layer, transactions and fulfillment, coupons and CDK codes, Binance Pay, admin operations.
- Keep the current stack (AGENTS.md):
  - Node 24 with native TypeScript (no build step);
  - Express 5, Prisma 6 and PostgreSQL;
  - revocable database sessions in HttpOnly cookies, not JWT;
  - native `fetch`, the built-in test runner, pnpm.
- Supproxy's Prisma 7, `tsx`, `jsonwebtoken` and `dotenv` are **not** adopted. Each would replace something opproxy already does at least as well.

## Dependencies

There are no new runtime dependencies. Everything Supproxy needs a library for is already covered:

| Supproxy uses | opproxy equivalent |
|---|---|
| `jsonwebtoken` | Database sessions (stronger: revocable) |
| `express-rate-limit` | Reuse the database throttle in `auth-throttle.ts`, generalised |
| `dotenv` | `env.ts` |
| `tsx`, `tsc` build | Node 24 type stripping |
| `pg` and `@prisma/adapter-pg` | Not needed on Prisma 6 |
| Proof image upload | `express.raw` with a type and size limit; no multer, same as Supproxy |

Phase 0 still runs a clean `pnpm install`, `prisma generate` and dependency audit for both packages, and pins exact versions.

## How Supproxy's provider operations map to Evomi

Evomi base: `https://reseller.evomi.com/v2/reseller`. Header: `X-API-KEY`. Responses use the envelope `{data, message, status, timestamp}`.

| Operation | DataImpulse (Supproxy) | Evomi | Notes |
|---|---|---|---|
| Create sub-user | `POST sub-user/create` (label) | `PUT sub_users/create {username, email}` | We pick the username, so an uncertain create is checked exactly by looking that username up. |
| Get sub-user and balance | `sub-user/get`, `balance/get` (bytes) | `GET sub_users/view_single?username=` | Balance in **MB** |
| List sub-users | paged `sub-user/list` | `GET sub_users/view_all` | |
| Add traffic | `balance/add` (GB) | `POST sub_users/give_rp_balance {username, balance}` (**MB**) | Unit and rounding need one controlled live test |
| Remove traffic | negative add | `POST sub_users/take_rp_balance` | Admin-only, gated |
| Reset proxy password | `reset-password` | `POST sub_users/reset_rp_auth_key {username}` | Then read the new key back with `view_single` |
| Addition history (proof a write landed) | `balance/addition-history` | **not available** | Uncertain credits go to evidence-based manual review |
| Usage history | gateway `stats_with_history` | `GET sub_users/view_txs?username&duration&granularity` | The unit of the totals needs a live check |
| Gateway stats | gateway `/api/stats` | **not available** | Derive from balance and usage |
| Error stats, pool stats | gateway APIs | **not available** | Remove from the frontend, or show an honest "not available" |
| Rotate IP | gateway `rotate_ip` | Local: new `session-<id>` in the password | Already implemented |
| Countries, cities, regions, ISPs, ASNs | `common/locations/*` | `GET proxy_settings_v2` (cached 15 min) | Regions take the place of "states"; there are no ZIP codes |
| Reseller balance | `user/balance` | `GET my_info` → `products.residential.balance` | Checked before each credit |

Additional Evomi facts to apply:
- An HTTPS gateway at `rp.evomi-proxy.com:1001`.
- Session types `hardsession` and `lockedsession`.
- Sticky `lifetime` in minutes, up to 1440.
- `region`, `isp`, `asn` and `continent` targeting.
- Country and region cannot be combined.
- There are no webhooks, delete endpoints or idempotency keys.

## Money safety rules (all phases)

1. **Every Evomi write sits behind a switch.**
   - Switch: `EVOMI_WRITES_ENABLED`, default `false`.
   - Covers: create sub-user, give or take balance, reset key.
   - Balance writes also need `EVOMI_BALANCE_UNIT_CONFIRMED=true`, which is set only after the controlled 1 GB test in `docs/testing.md`.
2. **Every write is journaled before the call.**
   - A unique idempotency key and a per-customer lock are taken first.
   - Each paid transaction or CDK links to at most one provider credit, enforced by a unique `transactionId`.
3. **Outcomes are classified like Supproxy's, translated to Evomi:**
   - Refused before processing (401/403/429/not configured) → released and retryable.
   - Timeout, 5xx or unreadable answer → `UNCERTAIN`, and stays locked.
4. **A reconciliation worker reviews uncertain writes.**
   - Sub-user create and key reset are resolved automatically through `view_single`.
   - Balance credits get an evidence report (balance before, expected, now, usage in the window) and an admin decision. They are never auto-retried.
5. **Provider request scheduler:**
   - one request at a time;
   - minimum spacing between requests;
   - a shared cooldown on 429 using `Retry-After`;
   - a 503 "busy" error after a maximum wait.

   One backend instance for now; a database lease is added if the backend ever runs as more than one instance.
6. **Tests never touch Evomi.** Live checks are read-only and opt-in.

## Phases

Each phase ends with tests, type check, lint, a frontend contract check and docs updated. Each phase is separately approvable.

### Phase 0: foundation and cleanup (S–M) — done
- One config loader (`loadConfig(env)`) that replaces `env.ts` side effects and `production-config.ts`.
- Validate the whole environment at startup.
- Module layout:
  - `src/config`, `src/http` (shared validation, pagination, mappers), `src/auth`, `src/provider/evomi`, `src/billing`, `src/admin`, `src/workers`;
  - split `admin-routes.ts` by domain.
- Remove duplicated pagination, status mapping and sub-user mapping code.
- `trust proxy` setting (correct client IP for the login throttle and Turnstile).
- Normalized `401` body from `requireAuth`.
- Purge expired sessions and throttle rows.
- **Enforce maintenance mode** with middleware. The flags are stored today but nothing reads them.
- Graceful shutdown with a drain timeout and worker stop.
- Retire the legacy diagnostic server (`server.ts`, `smoke.ts`, `EVOMI_ENABLE_LOCAL_WRITES`). Move its useful tests to the new client.
- Clean install, `prisma generate`, dependency audit, version pins.
- Correct `docs/evomi-api.md` from the crawl: MB units, `201` responses, ISP routes, HTTPS port, unverified datacenter routes.

### Phase 1: Evomi provider layer (M) — done
Delivered as planned, with one change: reconciliation state (`nextCheckAt`, `checkAttempts`, `evidence`) lives on `ProviderAction` and `ProvisionAttempt` instead of a separate job table. Each row is claimed with a conditional update, so concurrent runs never check the same row. Phase 2 adds a job table only if payment fulfilment needs one.

- A typed client for every operation in the mapping table, response validation, and the scheduler.
- Generalise the journal (`ProviderAction` + kind: `SUB_USER_CREATE`, `BALANCE_ADD`, `BALANCE_REMOVE`, `KEY_RESET`) and the lock.
- `ProviderReconciliationJob` table plus a worker with leases and backoff (15 min, 1 h, 6 h, 24 h).
- Automatic resolution for uncertain creates and key resets.
- An evidence report for uncertain credits.
- A stale-`PENDING` sweep, for a crash between the journal entry and the call.
- A read-only `pnpm evomi:check` command (replaces the smoke script).

### Phase 2: transactions and fulfillment (M) — done
- Transaction lifecycle (`waiting_payment` → `processing` → `completed` / `review_required` / `rejected` / `cancelled` / `failed`) with balance snapshots.
- A fulfillment service and worker. Every paid source (admin grant, Binance, CDK) goes through one function, `fulfil(transactionId)`.
- Admin transaction routes the frontend already calls: list, approve, reject, provider retry, status correction.
- Audit log viewer and auth activity log (register and login outcomes).

### Phase 3: coupons and CDK codes (M–L) — done
- **Coupons:**
  - quote, reserve, consume and release;
  - per-user and total limits;
  - minimum rate;
  - a date window.
- **CDKs:**
  - encrypted codes with a lookup hash;
  - format `OP{GB}-` and seven groups of four characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (140 random bits), e.g. `OP25-7KQ2-M9XD-…`; 1–100 GB per code. Entry ignores case, spaces, and dashes; the lookup hashes the whole normalized code, so a wrong amount finds nothing, and the credit always uses the batch amount. Lists show `OP25-••••-…-M9XD`; search takes a full code or its last one to four characters. Earlier `CDK-` codes (32 hex digits) still redeem;
  - batches, export, reveal, disable, resolve;
  - redemption through `fulfil`;
  - stale-redemption quarantine;
  - a per-user redeem throttle.

### Phase 4: Binance Pay (L) — done
- Unique USDT amounts per payment, so payments can be matched.
- A quote that uses the coupon.
- A verification worker that reads Binance Pay history (read-only API key).
- Proof fallback (transaction ID or screenshot; screenshots are stored in PostgreSQL, not Telegram).
- Admin recheck, confirm, reject and fulfill.
- 15-minute payment lifetime.
- Settings with encrypted API credentials.
- Needs your Binance Pay read-only API key when we get there.

### Phase 5: admin operations (M) — done
- Customer web password reset.
- Proxy key reset through the journal, with automatic reconciliation.
- Telegram admin notifications through an outbox: pending top-ups, review needed, credits applied.
- CSV exports.
- Needs a Telegram bot token and chat ID when we get there.

### Phase 6: customer gateway endpoints (S) — done
Delivered with these choices: stats are part of `GET /user/gateway/usage-history` rather than a separate endpoint; the unmounted gateway-tools panel (error and pool stats) was deleted; HTTPS needs its own `PROXY_HTTPS_HOST` on our domain behind a TLS relay, because the provider's certificate covers only its own hosts, which customers must never see; provider hostnames are refused at startup. An ISP must serve every selected country. ISP and ASN values are passed exactly as the settings list them, and usage totals are read as MB. Both still need `pnpm evomi:check --samples --usage <username>` against the live account.

- Usage history from `view_txs`.
- Stats derived from balance and usage.
- Region, ISP, ASN and continent targeting in proxy lists, with formats confirmed by a read-only check.
- HTTPS port.
- Longer sticky lifetimes.
- Remove the error-stats and pool-stats UI (no Evomi equivalent) or label it "not available".

## Testing approach

- **Default suite:** in-memory fakes, offline, as today.
- **Real-Postgres tier (`pnpm test:db`):** becomes required for commerce work. Concurrency, unique constraints and leases can't be trusted to the fake. It needs a disposable test database.
- **Mutation checks:** for money paths (credit twice, lock release, coupon double use, CDK double redemption).
- **Live Evomi checks:** read-only and run only on request.

## Migrations

- Additive migrations only. The live database already holds 2 users.
- SQL is generated with `prisma migrate diff`, reviewed, and applied with `prisma migrate deploy` only after you approve each one.

## Open questions

1. **Test database.** Can you provide a disposable PostgreSQL database for `test:db`? It could be a local install or a second database on the same server.
2. **Legacy diagnostic server.** Retire it (recommended), or keep it?
3. **Write switch.** Put sub-user creation and key reset behind `EVOMI_WRITES_ENABLED`, like balance writes (recommended)?
4. **The controlled 1 GB unit test.** When are you ready to run it (on a test sub-user)? Until then, credits stay blocked.
5. **Credentials later.** Binance Pay read-only key (Phase 4), Telegram bot (Phase 5).
