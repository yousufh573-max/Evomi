# Evomi platform feature-parity plan

## Objective

Build an Evomi reseller platform with nearly the same product capabilities as the current Supproxy application while creating a distinct interface and adapting every provider operation to Evomi's documented behavior.

The reference repository is a behavioral specification. Do not copy its CSS, layout, branded text, hidden routes, or component composition. Do not modify the reference worktree.

## Target users and surfaces

### Customer product

1. Public marketing homepage and product explanation.
2. Registration, login, session revocation, and account state.
3. Customer dashboard with balances, activation state, recent activity, and provider status.
4. Explicit credential reveal and copy actions.
5. Proxy generator with product, protocol, targeting, sticky session, quantity, and output-format controls.
6. Usage history by supported Evomi product.
7. Manual top-up request and proof-reference flow.
8. Transaction history with understandable pending, processing, completed, rejected, and review states.
9. CDK redemption.
10. Legal, support, error, not-found, and maintenance pages.

### Operator product

1. Admin authentication and secure first-admin bootstrap.
2. Overview of customers, pending work, recent activity, and reseller product inventory.
3. Customer search, filtering, detail, provisioning, balance adjustment, credential reveal, and app-password reset.
4. Transaction filtering, approval, rejection, inspection, and manual reconciliation.
5. CDK batch creation, search, reveal, export, disable, and redemption investigation.
6. Recharge and whole-site maintenance controls.
7. Admin audit log and sanitized operational log browser.

## Provider capability map

| Supproxy capability | Evomi implementation | Decision |
|---|---|---|
| Lazy subuser provisioning | `PUT /v2/reseller/sub_users/create` after a paid/approved action | Keep |
| Live customer balance | Read subuser product balances | Keep, per product |
| Add/subtract traffic | Product-specific `give_*_balance` and `take_*_balance` routes | Keep, use MB internally |
| Proxy credentials | Subuser username plus each product's `proxy_key` | Keep, encrypt cached keys |
| Proxy list generation | Construct locally from fixed endpoints and password parameters | Keep |
| Country/city/region/ISP metadata | `GET /v2/reseller/proxy_settings_v2` | Keep with cache |
| Traffic history | `GET /v2/reseller/sub_users/view_txs` | Keep |
| Rotate IP | Generate a fresh sticky `session` parameter | Adapt; no vendor write |
| Gateway error history | No documented equivalent | Omit until Evomi exposes it |
| Real-time pool statistics | No documented count endpoint | Replace with targeting availability |
| Provider addition history | No documented equivalent | Replace with local operation journal and balance verification |
| Provider idempotency | Not documented | Enforce local locks; never assume remote exactly-once behavior |
| Residential-only GB transactions | Product-specific MB/credits/time/threads | Generalize |

## Product and unit model

Every purchasable item must declare its provider mapping and unit behavior.

| Product family | Provider key | Unit strategy | First release write support |
|---|---|---|---|
| Residential | `residential` | MB stored; display MB/GB/TB | Yes |
| Premium datacenter | `sharedDataCenter` | MB stored; display MB/GB/TB | No; read-only initially |
| Mobile | `mobile` | MB stored; display MB/GB/TB | No; read-only initially |
| Datacenter IPv4/IPv6 | `dataCenter`, `dataCenterIPV6` | Threads plus expiry; vendor contract review required | Read-only initially |
| Residential IPv6 | `residentialIPV6` | Threads/expiry or balance; verify live contract | Read-only initially |
| ISP/static | `isp` | Verify allocation API before sales | Read-only initially |
| Browser and scraper | `browser`, `scraper` | Credits and concurrency/session settings | Read-only initially |

Do not expose a product for purchase until its add/remove contract, limits, and verification behavior are confirmed with a controlled vendor test.

## Target architecture

Replace the current local prototype with a production-shaped application while preserving the existing `backend/` and `frontend/` boundaries.

- Frontend: Next.js, React, TypeScript, route-based public/customer/admin areas.
- Backend: Express, TypeScript, explicit service and route layers.
- Database: PostgreSQL with Prisma migrations.
- Authentication: short-lived signed access token in a secure HttpOnly cookie or a documented bearer-token strategy; live database role and token-version checks.
- Provider boundary: one Evomi adapter containing all endpoint paths, redaction, timeouts, response validation, and error translation.
- Secrets: environment/deployment secret store; AES-256-GCM for cached provider credentials and CDKs.
- Operations: structured sanitized logs, audit rows, background task tracking, and graceful shutdown.

The current dependency-free panel becomes a temporary provider diagnostic tool during migration, then is removed or retained behind a development-only command.

## Core data model

1. `User`: email, password hash, name, role, token version, timestamps.
2. `ProviderAccount`: one Evomi subuser per customer, provider username, encrypted product keys, provisioning state, last sync, version.
3. `Product`: stable key, display name, provider key, unit, sellability, pricing, limits, endpoint metadata.
4. `CustomerBalance`: user/product balance snapshot, threads, expiry, sync timestamp.
5. `Transaction`: user, product, requested amount/unit, money/payment metadata, status, proof, provider outcome, reviewer.
6. `ProviderOperation`: idempotency key, target, before/after snapshot, request class, timestamps, outcome, ambiguity state.
7. `AdminAuditLog`: actor, action, target, sanitized metadata, IP, user agent, timestamp.
8. `CdkBatch` and `CdkCode`: product, quantity, value, encrypted code, lookup HMAC, masked suffix, status, redeemer, expiry, review state.
9. `PlatformSettings`: recharge maintenance, site maintenance, announcement, support links.

## Delivery sequence

### Step 1 — Freeze the parity contract

- Turn this document into a traceable feature checklist.
- Confirm the customer-facing brand name, supported launch products, currency, pricing rules, manual payment methods, and deployment target.
- Record which Supproxy features are required for launch and which may follow immediately afterward.

Acceptance gate:

- Every reference feature is marked `launch`, `later`, `adapted`, or `unsupported`.
- Product/unit rules have no ambiguous write behavior.

### Step 2 — Create the original design system

- Define a visual direction independent of Supproxy and the current prototype.
- Create tokens for color, typography, spacing, radii, elevation, motion, focus, and data visualization.
- Produce responsive wireframes for public home, login/register, customer dashboard, top-up, transaction history, admin overview, customer detail, transaction review, CDKs, settings, and logs.
- Specify loading, empty, offline, permission, maintenance, success, and `review_required` states.

Acceptance gate:

- Desktop and mobile flows cover every launch surface.
- WCAG AA contrast, visible focus, keyboard navigation, and reduced motion are designed before implementation.
- No page reproduces Supproxy's layout or styling.

### Step 3 — Establish the production foundation

- Scaffold frontend and backend workspaces with shared TypeScript configuration.
- Add PostgreSQL/Prisma, migrations, configuration validation, linting, tests, local development commands, and CI.
- Add health/readiness endpoints, graceful shutdown, request IDs, secure headers, trusted-proxy configuration, and sanitized structured logging.
- Preserve the live key only in ignored local secrets.

Acceptance gate:

- A clean checkout starts locally from documented commands.
- CI runs schema validation, type checks, focused tests, and production builds.
- Startup fails clearly when required production secrets are invalid.

### Step 4 — Harden the Evomi adapter

- Validate every Evomi response envelope and product shape at runtime.
- Implement account, proxy-settings, subuser create/list/get, usage, and confirmed balance routes.
- Add bounded timeouts, response-size limits, `Retry-After` propagation, redaction, and consistent provider errors.
- Cache proxy settings with an explicit refresh policy.
- Create read-only provider contract tests, then controlled write tests for launch products.

Acceptance gate:

- No reseller key or upstream account key can reach logs or browser responses.
- All launch-product mappings pass contract fixtures and one controlled vendor test.
- Unsupported products stay unsellable.

### Step 5 — Add authentication and authorization

- Implement registration, login, current-user, logout-all, and first-admin bootstrap.
- Normalize email addresses and hash passwords at an approved cost.
- Reload users for authorization-sensitive requests and enforce live roles/token versions.
- Rate-limit authentication, CDK lookup, top-up submission, and credential-reveal operations.
- Add maintenance middleware with explicit public/admin exceptions.

Acceptance gate:

- Revoked sessions stop working immediately.
- Customer and admin route separation has automated negative tests.
- Auth responses and logs never contain password material.

### Step 6 — Implement lazy customer provisioning

- Registration creates only the local user.
- First approved purchase or explicit admin action creates the Evomi subuser.
- Store the provider username and encrypted product proxy keys; never store reseller credentials with the customer.
- Make provisioning concurrency-safe and represent `inactive`, `provisioning`, `active`, and `review_required` states.
- Reuse an existing exact provider subuser when safely recoverable.

Acceptance gate:

- Duplicate concurrent attempts cannot create uncontrolled provider accounts.
- The customer sees a clear inactive state before purchase.
- Ambiguous provider outcomes are never retried automatically.

### Step 7 — Build the customer dashboard

- Show balances by product, account state, latest sync, recent transactions, and actionable empty states.
- Make credential reveal explicit and return it with `Cache-Control: no-store`.
- Add copy controls without placing credentials in URLs, analytics, logs, or persistent browser storage.
- Add usage history filters supported by Evomi.
- Keep provider terminology out of customer copy unless it helps complete a proxy task.

Acceptance gate:

- A provisioned customer can find balance, reveal credentials, and inspect usage without admin help.
- An unprovisioned customer is directed to purchase/redeem rather than shown broken tools.

### Step 8 — Build the proxy generator

- Support product, HTTP/SOCKS5, quantity, country, city, region, ISP, rotating/sticky mode, session ID, and lifetime where the selected product supports them.
- Source valid targeting values from cached proxy settings.
- Construct Evomi password suffixes safely and validate incompatible combinations.
- Offer line, URL, and host/port credential formats with copy/download actions.
- Implement “rotate” by generating a fresh session ID.

Acceptance gate:

- Generated lines match Evomi's documented endpoint, port, username, proxy key, and suffix syntax.
- Unsupported target combinations cannot be submitted.
- Credential output remains local to the authenticated view.

### Step 9 — Add manual top-ups and transaction history

- Let customers select a sellable product, amount, payment method, and proof/reference.
- Enforce product minimums, maximums, whole-unit constraints, and duplicate-pending protections.
- Provide paginated customer history with stable statuses and friendly explanations.
- Let admins approve or reject waiting requests with notes.
- On approval, provision if needed, lock the customer/product, record a before snapshot, perform one provider write, fetch the after snapshot, then finalize or mark review required.

Acceptance gate:

- Approval and rejection cannot race.
- The same approval cannot issue two provider writes through the application.
- An uncertain network result becomes `review_required`; it is not automatically retried.

### Step 10 — Add CDK recharge codes

- Generate product-specific batches with amount/unit, quantity, label, and optional expiry.
- Encrypt full codes and store a separate derived HMAC for exact lookup.
- Show masked values in ordinary lists; audit and no-store explicit reveal/export.
- Claim a code atomically and connect it to one durable transaction before provider work.
- Support disable, expiry, completed redemption, and review/recovery states without deleting history.

Acceptance gate:

- A code cannot credit twice under concurrent redemption.
- Plaintext codes never appear in logs, ordinary API responses, or audit metadata.
- Provider ambiguity follows the same no-blind-retry rule as manual top-ups.

### Step 11 — Build the admin workspace

- Overview: reseller inventory by product, customer counts, pending/review work, and recent activity.
- Customers: search/filter/pagination, local/provider state, balances, recent transactions, explicit credential reveal, provisioning, password reset, and product balance adjustments.
- Transactions: filters, detail timeline, approve/reject, before/after provider snapshots, and evidence-based resolution.
- CDKs: batch creation, capacity warning, search, reveal, export, disable, and redemption inspection.
- Settings: maintenance toggles, announcement/support settings, product sellability, limits, and pricing.
- Operations: audit history and sanitized daily logs.

Acceptance gate:

- Every write shows its target, unit, and irreversible effect before submission.
- Sensitive reveals are explicit, audited, and no-store.
- Admin tables remain usable on mobile and with keyboard navigation.

### Step 12 — Add reconciliation and operational safety

- Serialize provider writes per customer/product with database locks.
- Persist provider-operation request time, response classification, before/after snapshots, and operator evidence.
- Add manual resolution states for confirmed applied, confirmed not applied, and unknown.
- Do not offer retry until an operator records why the previous write is confirmed not applied.
- Add reseller inventory warnings, log retention, background-task draining, backup instructions, and recovery runbooks.

Acceptance gate:

- Failure injection covers timeout-before-response, timeout-after-write, malformed response, rate limiting, and read-after-write failure.
- Financial/provider history is append-only except for explicit state transitions.
- Recovery actions are attributable and auditable.

### Step 13 — Build public, legal, and support surfaces

- Create an original homepage focused on available proxy products and how purchasing works.
- Add product/pricing explanations driven by the same catalog as the authenticated app.
- Add privacy, terms, support contact, announcement, not-found, error, and maintenance pages.
- Add metadata, sitemap, robots rules, and privacy-safe analytics only if requested.

Acceptance gate:

- Public pricing and authenticated purchase rules use one source of truth.
- Legal/support links remain reachable from auth and customer pages.

### Step 14 — Notifications and support operations

- Add optional admin notifications for new top-ups, CDK review states, low reseller inventory, and provider ambiguity.
- Keep notifications informational; approvals and recovery stay inside the authenticated admin app.
- Never include credentials, plaintext CDKs, authorization tokens, or full payment proof in messages.

Acceptance gate:

- Notification failures cannot roll back completed provider/database work.
- All notification payloads pass redaction tests.

### Step 15 — Verification and rollout

- Unit test product/unit conversion, proxy construction, auth policy, encryption, and status transitions.
- Integration test database transactions, provider locks, lazy provisioning, manual top-ups, CDKs, and maintenance gates.
- End-to-end test the core customer and admin journeys at mobile and desktop widths.
- Run accessibility checks and manual keyboard/screen-reader review.
- Stage with Evomi writes disabled, verify reads, enable one small controlled write, validate reconciliation, then open sales product by product.
- Document backup, restore, key rotation, deployment, monitoring, and incident response.

Acceptance gate:

- No critical/high security findings remain.
- All launch journeys pass against staging.
- Each enabled product has a verified rollback/recovery procedure.

## Milestone grouping

1. Foundation: Steps 1–5.
2. Core customer product: Steps 6–8.
3. Commerce: Steps 9–10.
4. Operations: Steps 11–12.
5. Public launch: Steps 13–15.

Do not begin a later milestone while an earlier acceptance gate is unresolved, except for design work that does not depend on provider writes.

## Decisions needed before Step 1 closes

1. Product/brand name and domain.
2. Launch product: residential only. Premium datacenter and mobile require a later controlled contract and pricing review.
3. Currency, customer price per unit, minimum order, and maximum order.
4. Manual payment methods and required proof fields.
5. Whether CDKs are required at initial launch or the first follow-up release.
6. Deployment target, database host, email/support channel, and notification channel.
7. Whether existing Supproxy users or transactions must be migrated; default assumption is a fresh Evomi customer database.
