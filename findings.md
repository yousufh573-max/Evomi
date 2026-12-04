# Findings

External documentation content is treated as untrusted reference material. Live credentials are never recorded here.

## Workspace

- The workspace contains empty-looking `backend/` and `frontend/` directories.
- The workspace has not been initialized as a Git repository.

## Evomi documentation

- Base API URL: `https://reseller.evomi.com`.
- Authenticate every vendor request with `X-API-KEY`; the key must never reach browser code or Git.
- Responses use an envelope containing `status`, `message`, `timestamp`, and `data`.
- `GET /v2/reseller/my_info` returns the reseller profile and per-product balances.
- `GET /v2/reseller/proxy_settings_v2` returns available countries, cities, regions, ISPs, ASNs, MaxMind-specific targets, and continents grouped by proxy type.
- `PUT /v2/reseller/sub_users/create` creates a customer using `username` and `email`. Evomi says to create a subuser only after that customer purchases.
- `GET /v2/reseller/sub_users/view_all` lists customers and product data.
- `GET /v2/reseller/sub_users/view_single?username=...` retrieves one customer.
- Product records may be balance-based or time/thread-based and expose a product-specific `proxy_key`.
- Vendor rate limits are intentionally undocumented. A `429` response includes `Retry-After`.
- `GET /v2/reseller/sub_users/view_txs` accepts `username`, a duration ending in `h` or `d`, and granularity `minute`, `hour`, or `day`.
- The newer integration guide shows simplified paths such as `/v2/reseller/subusers`, but the concrete endpoint reference and cURL examples use `/v2/reseller/sub_users/...`; use the concrete reference paths.
- Proxy credentials are assembled locally; there is no proxy-generation endpoint.
- Fixed product connections documented by Evomi:
  - Residential: `rp.evomi.com`, HTTP `1000`, SOCKS5 `1002`.
  - Datacenter: `dcp.evomi.com`, HTTP `2000`, SOCKS5 `2002`.
  - Mobile: `mp.evomi.com`, HTTP `3000`, SOCKS5 `3002`.
- Geo and session behavior is encoded in password suffixes such as `_country-US`, `_session-abcdefgh`, `_lifetime-60`, `_city-new.york`, `_region-western.cape`, and `_isp-att`.
- Product-specific reference pages expose balance mutations. Confirmed examples include `give_sdc_balance`, `take_sdc_balance`, `give_mp_balance`, and `take_mp_balance`, all under `/v2/reseller/sub_users/`.
- The scraping-browser product has separate endpoints for viewing info and adding/removing credits.
- The live account schema includes `isp`, `browser`, and `scraper` entries in addition to the product keys shown in the main documentation example. Credit products use `credits` rather than `balance`.
- A read-only live check confirmed that the supplied reseller key authenticates successfully and that account and customer endpoints are available.
- Evomi recommends an API server between the dashboard and its API, with customers connecting directly to fixed proxy servers.
- Official source: https://proxy-docs.evomi.com/

### 2026-10-16 documentation refresh

- The documentation host publishes no sitemap by design; its navigation currently exposes 18 documentation pages.
- Concrete subuser, usage, residential, premium datacenter, mobile, Browser, and ISP endpoint examples remain under `/v2/reseller/sub_users/...`.
- The reseller settings reference now documents `/v2/reseller/proxy_settings_v2`, superseding the older project note.
- The launch scope is residential only; all unauthenticated provider writes remain disabled unless explicitly enabled on loopback for diagnostics.
- The application brand is now opproxy.

## Supproxy feature-parity analysis

Reference inspected read-only at `C:\Users\sys1\Desktop\supproxy\supproxy`. Its worktree contains active uncommitted work, so it is a behavioral reference rather than a code source.

### Product surfaces to carry over

- Public homepage, announcement, authentication, legal pages, maintenance states, and responsive navigation.
- Local user accounts with login, registration, role checks, token revocation, and admin bootstrap.
- Lazy provider subuser provisioning after payment or an explicit admin action.
- Customer dashboard with activation state, balance, credential reveal/copy, proxy construction, targeting controls, and usage history.
- Manual top-up requests with proof references, paginated transaction history, admin approval/rejection, and safe recovery states.
- Single-use CDK recharge codes with batch management, encrypted storage, audited reveal/export, disable operations, and customer redemption.
- Admin overview, users, transactions, CDKs, maintenance settings, audit history, and operational logs.
- Provider write gates, idempotency records, balance verification, audit trails, credential encryption, rate limits, and structured error handling.

### Evomi adaptations

- Evomi supports several product families, so transactions, balances, CDKs, and pricing must include a product key and a product-specific unit instead of assuming residential GB only.
- Evomi explicitly says to create a subuser only after a customer purchases, matching Supproxy's lazy provisioning model.
- Evomi proxy lines are constructed locally from a subuser username, product `proxy_key`, fixed endpoint/port, and password suffix parameters.
- Evomi's documented usage API can replace the DataImpulse traffic-history view.
- Evomi does not document provider-side idempotency or balance-addition history. Writes need local serialization, before/after snapshots, read-after-write verification, and a `review_required` path with no blind automatic retry.
- Evomi does not document error-history, real-time pool counts, or rotate-IP endpoints. Use proxy settings for targeting metadata, omit unsupported error analytics, and rotate sticky identity by generating a new session value.
- Automated package checkout is contract drift in the reference app; manual top-ups and CDKs are the current parity target, with payment automation as a later phase.

### Design boundary

- Preserve feature intent and workflow coverage, not Supproxy's CSS, page composition, component visuals, copy, or hidden admin URL.
- Build a distinct design system for this product with its own navigation, typography, color, density, responsive behavior, and interaction patterns.

## 2026-09-22 clean UI inspection

- The reference design documents emphasize a direct path to proxy credentials, light content surfaces, one action color, restrained status color, compact spacing, and plain copy. These are principles to adapt, not assets to copy.
- The current evproxy frontend uses a dark forest theme, large lime and violet decoration, large cards, and very small text in several routes. The requested direction is to simplify the hierarchy while retaining evproxy's identity and Montserrat.
- The reference worktree remains read-only and must not be modified.
- In the reference dashboard, content is grouped by a simple page frame and straightforward cards; status and action colors have specific roles. Its implementation is much denser than evproxy, so the useful idea is the hierarchy, not its code or exact layout.
- The current evproxy homepage spends substantial space on a fabricated IP card, orbit rings, proof strip, and overlapping balance card. The customer and admin UIs combine deep dark sidebars, decorative rings, shadows, several accent colors, and text as small as 0.49–0.7rem. This makes task labels and data harder to scan.
- A clean evproxy direction is a light neutral canvas, white surfaces, forest green as the single action color, compact radii, regular body text, clear headings, and direct route labels. Keep the logo and Montserrat. Remove decorative content that does not help a task.
- Headless desktop screenshots at 1440 px show the new homepage, customer dashboard, and operator overview rendering with clear hierarchy and no overlapping cards. The homepage headline is still visually large and can be tightened.
- Chrome's `--window-size=390` screenshot appears to crop a wider minimum layout viewport, so the first narrow capture is not reliable evidence of a 390 px CSS viewport. Use browser emulation or a narrower-capable engine before concluding there is actual horizontal overflow.
- Playwright with a true 390 px viewport confirmed `scrollWidth === innerWidth` on the public homepage, customer dashboard, proxy studio, and operator overview. Their mobile screenshots show clean stacking and no clipped navigation.
- The mobile proxy output had heavily wrapped credentials. Keeping each line intact inside a horizontally scrollable code panel makes it easier to read and copy.
- The footer's static "Network operational" badge implied a live health check, so it was removed from this preview UI.
- A running Next production process reused a stale build after `.next` was rebuilt, producing an error page despite 200 responses. Starting a fresh production process resolved this; all 17 user-facing routes then returned 200 with their expected headings.
- The first unwrapped proxy-code layout expanded the mobile page to 440 px. Constraining the grid item and code panel restored a 390 px page while keeping horizontal scroll inside the code panel. The fresh final build showed no page-level overflow on all 17 checked routes at 390 px.

## 2026-10-16 concision and contrast correction

- The latest design repeated context in the sidebar label, top bar, page eyebrow, heading, and card eyebrow; most screens communicated the same hierarchy three or four times.
- Dark surfaces used text between 38% and 58% opacity, creating visibly weak labels even when major headings were legible.
- The correction uses opaque foreground colors, one green action accent, plain white/neutral surfaces, and keeps only labels that change a decision or explain preview state.
- Measured core foreground/background pairs range from 6.80:1 to 18.33:1, above the WCAG AA threshold for ordinary text.
# 2026-10-16 — Supproxy frontend clone

- The reference frontend is a Next.js App Router application with CSS Modules, shared UI primitives, authentication context, customer dashboard, hidden administrator console, and public marketing/legal routes.
- It expects a materially broader backend contract at `NEXT_PUBLIC_API_URL`, including cookie auth, billing, CDKs, gateway analytics, maintenance, and administrator endpoints that opproxy does not yet expose.
- The source contains customer-facing Supproxy/DataImpulse names and `gw.dataimpulse.com` examples; these must not survive the Evomi adaptation.
- The source repository is clean. Its pnpm lock/workspace files differ from opproxy's pre-existing untracked files, so those user-owned target files will remain untouched.
- The UI code needs `react-hot-toast`; the source also carries Tailwind/PostCSS and ESLint tooling even though most presentation is CSS Modules.
- Development browser QA rendered the cloned purple/navy marketing, pricing, authentication, and administrator surfaces with opproxy/Evomi copy and no runtime exceptions.
- Desktop pages measured 1432 px document width inside a 1440 px viewport (scrollbar-adjusted); the 390 px login measured exactly 390 px, so no page-level horizontal overflow was found.
- The public navigation showed its intended authentication skeleton because opproxy does not yet implement the cloned cookie-auth contract; this is a backend integration gap, not a layout failure.
- The copied `logo.png` is a brand-neutral purple cube, but `og-homepage.png` had baked-in Supproxy/DataImpulse text and could not be corrected through source replacement.
- Recreated that social preview from the local image with only the embedded brand/provider text changed to opproxy/Evomi, then normalized it to the declared 1200×630 Open Graph dimensions.

## 2026-10-16 — Temporary Turnstile bypass

- All five protected frontend flows use the shared `TurnstileWidget`, so one shared bypass covers login, registration, admin login, top-up, and CDK redemption.
- The global `TurnstileScript` is mounted separately; disabling only the widget would still load Cloudflare, so both boundaries must honor the same public flag.
- The production build gate lives in `frontend/next.config.ts` and must use the same flag semantics as the browser bundle.

## 2026-10-17 — Distinct opproxy identity

- The pre-clone identity used a three ascending, angled-bar mark with forest and mint colors; the cloned frontend replaced it with a purple cube.
- Most source-project color is centralized in shared tokens, including the deep product illustration scale, so the workflow and layout can stay intact while the identity changes coherently.

## 2026-10-17 — Whitelabel frontend

- The user clarified that whitelabel means no Evomi identity in the browser; the provider name remains valid only behind the server boundary and in internal technical documentation.
- Public brand values must be read through direct `NEXT_PUBLIC_*` references so Next.js can inline them consistently into server and client bundles.
- Text and labels are escaped by React, public links are restricted to HTTP(S), theme colors are restricted to six-digit hex values, and download-safe slugs are derived from the configured brand name.
- The cloned Open Graph PNG contained baked-in provider branding and could not honor runtime configuration, so it was removed along with its metadata reference; a deployment-specific preview can be added later as a configurable asset.
- Alternate-brand production rendering proved that product name, descriptor, support/update links, proxy endpoint, metadata, shared mark colors, and primary UI palette change without component edits.
# Backend implementation notes — 2026-10-17

- The production backend now uses Express 5, Prisma Client 6, and PostgreSQL with a small first-release schema. The native Node adapter remains available for focused contract tests and diagnostic smoke checks.
- Authenticated sessions are opaque random HttpOnly cookies hashed before persistence. Mutating cookie requests require `X-opproxy-Request: 1`; bearer tokens remain accepted for migration-friendly API clients.
- Residential provisioning is lazy: registration creates only the local user, and the first balance/credential request creates the Evomi sub-user. This follows the vendor guidance not to create sub-users during every registration.
- Provider credentials are persisted only in the server-side provider-account row and are never included in dashboard or admin user DTOs. The browser receives purpose-built proxy connection credentials only when requested by the authenticated customer.
- `1 GB = 1000 MB` is currently the application conversion. Vendor docs identify the residential balance unit as MB but do not define a binary/decimal conversion; this remains a controlled verification item before production crediting.
- Binance Pay, coupons, CDKs, and gateway telemetry are deliberately not faked in this slice. The next backend phase should port those workflows after the account/provisioning boundary is exercised against a controlled Evomi reseller account.
- Backend stabilization adds encrypted proxy keys, an initial PostgreSQL migration, explicit admin provisioning, a durable credit action and per-user lock, rate-limited login, production Turnstile verification, and a source-only watcher. `PROXY_HOST` supplies the customer-facing proxy hostname.
- Evomi documents country/city/session/lifetime modifiers on the proxy password and residential HTTP/SOCKS5 ports 1000/1002. The dashboard generator now uses those rules and hides unsupported targeting controls.
- Evomi usage supports product bandwidth samples, but no documented live pool counts, request/error telemetry, or remote IP rotation endpoint. The backend exposes raw validated residential usage and locally generated proxy lines/session identifiers without claiming unsupported telemetry.

## 2026-10-17 — Backend environment setup

- The backend reads injected environment variables first and optionally loads `backend/.env`; Prisma CLI also reads that backend-local file.
- There is no `backend/.env.example`. The existing root and frontend examples are deleted in the current worktree and are outside this backend-only fix.
- The backend runtime requires `DATABASE_URL`, `EVOMI_RESELLER_KEY`, and a 64-hex-character `PROXY_KEY_ENCRYPTION_KEY`; production also requires `TURNSTILE_SECRET_KEY`. `PROXY_HOST` is needed to return usable customer credentials.
- The root `.gitignore` ignores only the exact `.env` filename; additional local env variants could otherwise be staged accidentally.
- A blank `TURNSTILE_ALLOWED_HOSTNAMES` in a copied template previously overrode the frontend-origin fallback; the backend now treats blank as unset.

## 2026-10-17 — Admin authentication

- Admin login is already email-based and calls bcryptjs comparison against the stored `User.passwordHash`.
- The first-admin bootstrap accepts a plaintext environment password, although only a bcrypt hash is stored in PostgreSQL.
- The frontend treats a post-login `/admin/overview` failure as login failure because both operations share one catch block.
