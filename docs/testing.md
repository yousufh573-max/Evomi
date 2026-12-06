# Testing

All suites use Node's built-in test runner with native TypeScript stripping. No suite needs a database, a reseller key, or internet access except the opt-in tiers at the end.

## Tiers

| Tier | Location | Runs with | Needs |
|---|---|---|---|
| Unit and HTTP | `backend/test/*.test.ts` | `pnpm test:backend` | Nothing |
| Frontend unit | `frontend/src/**/*.test.mts` | `pnpm test:frontend` | Nothing |
| PostgreSQL integration | `backend/test/db/*.test.ts` | `pnpm test:db` (or `pnpm test:db:url` with `TEST_DATABASE_URL`) | The `opproxy_test` schema of the database in `backend/.env` |
| Live read-only check | `backend/src/scripts/evomi-check.ts` | `pnpm evomi:check` (`--samples` for targeting values, `--usage <username>` for one sub-user's usage) | Real reseller key |

`pnpm test` at the root runs the first two tiers.

## Isolation

`backend/test/setup.ts` is preloaded with `node --import` before every backend test. It:

- sets `NODE_ENV=test`, which makes `loadLocalEnv()` in `config.ts` skip `backend/.env`;
- points `DATABASE_URL` at an unroutable address and blanks the reseller key;
- replaces `fetch` with a guard that rejects any non-loopback request.

Backend tests build the application with `createApp(deps)` (`backend/src/app.ts`) and inject:

- `test/helpers/fake-db.ts`: an in-memory Prisma subset with real `P2002` and `P2025` errors, interleaving between calls, and rollback of failed `$transaction` blocks;
- `fakeEvomi()` in `test/helpers/fakes.ts`, which records provider calls;
- a controllable clock and an injected `fetch` for Turnstile.

## Conventions

- Money paths are covered in `provider-service.test.ts`: idempotency, write locks, uncertain outcomes, the MB-unit gate, and one-winner concurrency. Any change there needs a matching test.
- Each write route asserts its CSRF, authentication, and role rejections, and that validation fails before any provider call.
- `contracts.test.ts` reads source text. It covers:
  - write ordering in `addResidentialTraffic`;
  - provider-neutral frontend source;
  - logging only through the logger;
  - migrations that never drop data;
  - a placeholder-only `.env.example`;
  - frontend endpoints, each of which must exist or appear in `deferredEndpoints`.

  When an intentional refactor breaks one of these, update the contract and keep its reason.
- Frontend tests import only extension-qualified pure modules. `api.ts` uses extensionless imports and is not loadable by the native runner.

## Running the PostgreSQL tier

```sh
# A throwaway database whose name contains "test"; it is truncated between tests.
TEST_DATABASE_URL=postgresql://USER:PASSWORD@127.0.0.1:5432/opproxy_test pnpm test:db:url
```

The setup refuses to run when the URL is missing, does not name a test database, or matches the `DATABASE_URL` in `.env`. The tier applies migrations and checks:

- that the migrated schema matches `schema.prisma`;
- unique constraints, under real concurrency;
- the concurrent login-throttle count;
- the cascade and `SetNull` relations;
- `bootstrap-admin.ts`, run as a subprocess.

## Residential MB-conversion checklist

Residential credits stay disabled until this controlled check is recorded. Use a dedicated test sub-user, never a customer.

1. Provision a test customer through the admin console and note its provider username.
2. Record the provider balance from `GET /v2/reseller/sub_users/view_single` (balance A).
3. With `EVOMI_BALANCE_UNIT_CONFIRMED=true` on a non-production deployment, credit exactly 1 GB once through the admin console with a fresh idempotency key.
4. Record the balance returned by the write and a fresh `view_single` read (balance B).
5. Confirm that B − A equals 1000, matching `amountGb * 1000` in `backend/src/provider/service.ts`. If it equals 1024 or anything else, stop and fix the conversion first.
6. Confirm that the provider's transaction history shows a single credit, and that `/api/admin/provider-actions` shows one `APPLIED` action with the lock released.
7. Record the date, balances, and operator in `progress.md`. Only then enable `EVOMI_BALANCE_UNIT_CONFIRMED=true` in production.
