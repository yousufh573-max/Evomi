# Task Plan

## Goal

Initialize a secure, runnable reseller panel project using the current Evomi reseller API documentation.

## Phases

### Phase 1: Inspect workspace and official documentation
Status: complete

- Inventory the existing workspace.
- Identify authentication, reseller endpoints, proxy products, and response formats.
- Record findings without storing the live reseller key.

### Phase 2: Choose architecture and scaffold the project
Status: complete

- Select a minimal stack suitable for the documented API.
- Initialize version control and project configuration.
- Add secret-safe environment configuration.

### Phase 3: Implement the first usable panel
Status: complete

- Implement the backend integration and normalized error handling.
- Implement the reseller dashboard UI and core flows supported by the API.

### Phase 4: Verify and document
Status: complete

- Run focused automated checks.
- Review the completed diff twice.
- Finish setup, API, and operating documentation.

## Errors Encountered

| Error | Attempt | Resolution |
|---|---:|---|
| PowerShell 7 executable was denied by the environment | 1 | Use `cmd.exe` or Windows PowerShell 5.1 explicitly. |
| Initial `git status` reported no repository | 1 | Expected for a new project; initialize Git during Phase 2. |
| Node's strip-only TypeScript mode rejected parameter properties | 1 | Replaced parameter properties with standard class fields. |
| Default Node test isolation could not spawn a child process in the managed environment | 1 | Run this small suite in-process with `--test-isolation=none`. |
| No Chrome or Edge executable is installed for screenshot-based UI review | 1 | Verified served assets, semantic markup, keyboard states, and CSS breakpoints; record the visual QA limitation. |
| Windows `cmd.exe` split quoted commit subjects into path arguments | 2 | Use a shell-safe subject without spaces in this environment. |
| `apply_patch` rejected two operations targeting one file | 2 | Use one update block per file, or delete then add in separate calls. |
| Port 3001 was already occupied when starting the QA server | 1 | Served the production build on port 3101 instead. |
| Chrome CLI narrow screenshot cropped a wider CSS viewport | 1 | Use device metrics emulation or another engine for responsive QA. |
| The first live `proxy_settings_v2` smoke check exceeded the generic 1 MiB response cap | 1 | Keep 1 MiB for ordinary endpoints and use a tested 10 MiB cap only for proxy settings. |
| Ripgrep rejected a negative look-ahead because its default engine has no look-around | 1 | Re-ran the search with a simpler expression. |
| Frontend verification initially lacked the TypeScript package in `node_modules` | 1 | Restored the committed npm dependency tree before type checking and building. |
| Next.js could not spawn its TypeScript worker inside the managed sandbox | 1 | Re-ran the same production build with the approved build command outside the worker restriction. |
| Chromium's one-shot screenshot mode hung in background services | 2 | Used the installed browser's local DevTools protocol to capture and measure the rendered pages deterministically. |
| A proposed local-build convenience would have allowed a missing production Turnstile key | 1 | Rejected the weakening and preserved the source frontend's strict production security gate. |
| Dependency reconciliation could not reach uncached npm packages in the sandbox | 1 | Re-run the scoped frontend install with approved registry access. |
| Type checking read stale `.next` route declarations from the replaced frontend | 1 | Remove the verified generated `frontend/.next` directory and regenerate types from the cloned route tree. |
| `cmd.exe` left a non-empty nested Turbopack cache while cleaning `.next` | 1 | Use native PowerShell `Remove-Item` against the explicit verified `.next` path. |
| The cloned production build requires a real Cloudflare Turnstile site key | 1 | Preserve the security gate; verify through type checking, tests, and the development renderer until deployment credentials are supplied. |
| Next development worker spawn was denied in the sandbox | 1 | Re-run the same scoped dev command with approved worker access. |
| Port 3001 was already occupied during clone QA | 1 | Run the temporary development renderer on port 3101. |
| The first final build could not fetch Google Fonts through sandbox networking | 1 | Re-ran the scoped build with approved network access. |
| The visual-QA script targeted Puppeteer's former `lib/esm` entrypoint | 1 | Updated it to the installed package's current `lib/puppeteer` entrypoint and reran successfully. |
| The first whitelabel type check found a retired Telegram-specific support export | 1 | Routed the storefront quote action through the generic configured support URL. |
| PowerShell was denied while removing the stale branded social image | 2 | Verified the exact repository path and used a scoped `cmd.exe` delete; the file remains recoverable through Git. |
| The first alternate-brand homepage render reported a React hydration mismatch | 1 | Collapsed the configurable SVG title into one deterministic text node; the repeated four-route browser pass had zero runtime errors. |
| The production build worker was denied by the managed sandbox | 1 | Re-ran the same scoped frontend build with approved worker access. |
| Node 24's strip-only TypeScript mode rejected a new parameter property in `HttpError` | 1 | Replaced it with explicit class fields. |

## Follow-up: Supproxy feature-parity rebuild

### Phase 5: Inspect and map the reference product
Status: complete

- Inventory customer, admin, public, operational, and security features.
- Distinguish active behavior from stale package/order documentation.
- Map DataImpulse-specific functions to Evomi equivalents or explicit omissions.

### Phase 6: Produce the implementation plan
Status: complete

- Define the target architecture and data model.
- Order work by dependency and business risk.
- Add acceptance gates for each delivery phase.
- Preserve feature parity while requiring an original design system.

### Phase 7: Execute the parity rebuild
Status: in_progress

- Follow `docs/supproxy-feature-parity-plan.md` phase by phase after implementation begins.

#### Frontend foundation
Status: complete

- Establish the production frontend workspace and original design system.
- Build public, authentication, customer dashboard, proxy generator, top-up, and transaction surfaces.
- Use typed fixtures behind an API seam until the corresponding backend contracts exist.
- Verify type safety, production build, accessibility basics, and responsive behavior.

Completed with public, customer, and operator route coverage. Type checks, the optimized build, backend checks, and rendered route smoke tests pass. Desktop and mobile screenshot review is available through local Chrome and Playwright.

### Phase 8: Clean UI pass using Supproxy as a reference
Status: complete

- Inspect the reference's information hierarchy, spacing, and navigation read-only.
- Identify the current evproxy screens with the most visual noise and weak hierarchy.
- Simplify the shared design system and key public, customer, and operator surfaces without copying the reference's CSS or branded presentation.
- Verify types, production build, and representative rendered routes; review the diff twice.

Completed with an optimized 19-path build and a fresh production browser pass across 17 user-facing routes at 390 px. All returned 200 with no document-level horizontal overflow. Reviewed final homepage and proxy studio screenshots.

### Phase 9: Secure Evomi integration foundation
Status: complete

- Validate Evomi envelopes and endpoint payloads at the backend boundary.
- Add sanitized residential proxy settings with caching.
- Disable unauthenticated provider writes by default and limit enabled writes to loopback.
- Add deterministic integration coverage and an opt-in read-only live smoke command.
- Rename the application brand from evproxy to opproxy.
- Update project decisions, API notes, environment documentation, and operating instructions.

Completed with runtime validation, endpoint-specific response limits, a 15-minute coalescing residential settings cache, sanitized customer DTOs, loopback-only diagnostic writes, normalized errors, 16 passing backend tests, a successful live read-only contract check, a clean Next.js 16.4.2 production build, and the opproxy rename.

### Phase 10: Strengthen the opproxy visual hierarchy
Status: complete

- Use Supproxy's hierarchy and workflow patterns as reference without copying its branded presentation.
- Show a clearly labeled proxy output example earlier on the public page.
- Give customer and operator areas stronger navigation, readable density, and consistent task emphasis.
- Verify the production build, representative routes, responsive behavior, and the final diff twice.

Completed with an original deep-forest public and workspace system, a clearly labeled sample connection preview, launch-versus-planned product states, typed shared navigation icons, a 19-route production build, and rendered desktop/mobile checks with no horizontal overflow.

### Phase 11: Reduce copy and enforce stronger contrast
Status: complete

- Remove redundant labels and supporting copy from public, customer, and operator views.
- Consolidate the interface around neutral surfaces, near-black text, white text, and one green accent.
- Raise muted text and navigation contrast to WCAG AA-oriented values.
- Verify representative desktop/mobile renders, type safety, and the final diff twice.

Completed with redundant context labels removed across public, customer, and operator routes; a white/near-black/green palette; measured core contrast ratios from 6.80:1 to 18.33:1; a clean 19-route build; and responsive renders without horizontal overflow.

### Phase 12: Soften visual intensity while preserving clarity
Status: complete

- Replace pure-white and near-black extremes with warm neutral surfaces and softened forest tones.
- Reduce accent saturation, heavy shadows, and oversized hero emphasis without adding copy.
- Preserve WCAG AA-oriented text contrast and visible keyboard focus.
- Verify the production build, representative desktop/mobile renders, and the final diff twice.

Completed with warm neutral surfaces, softened forest panels, restrained sage accents, lighter shadows, a smaller public headline, core contrast ratios from 5.46:1 to 15.62:1, a clean 19-route build, and responsive renders without horizontal overflow.

### Phase 13: Clone the Supproxy frontend into opproxy
Status: complete

- Mirror the reference frontend source and public assets without copying generated output, dependencies, secrets, or repository-specific agent files.
- Preserve opproxy's frontend port and safe server-side Evomi boundary.
- Replace Supproxy/DataImpulse branding and connection examples with opproxy/Evomi equivalents.
- Reconcile dependencies and configuration, then verify types, tests, production build, and representative renders.
- Review the final diff twice and commit only the scoped migration.

Completed with a full source/assets mirror, opproxy/Evomi branding, the original responsive purple design system, shared API clients, strict production Turnstile validation, opt-in analytics, four passing frontend tests, clean type checking, and desktop/mobile browser QA without runtime exceptions or horizontal overflow. The production build remains intentionally credential-gated until a real Turnstile site key is configured.

### Phase 14: Temporarily disable Turnstile
Status: complete

- Add one explicit public configuration switch that defaults to disabled temporarily.
- Skip the Cloudflare script, widget rendering, and production site-key gate while the switch is active.
- Preserve the existing integration so setting the switch to `false` restores the production-key requirement.
- Verify all shared Turnstile consumers, frontend tests, type safety, and the production build; review the final diff twice.

Completed with a shared temporary token, no Cloudflare script or challenge markup at runtime, an explicit re-enable switch, and a clean optimized production build.

### Phase 15: Differentiate the cloned frontend
Status: complete

- Restore the pre-clone three-bar opproxy mark across the shared brand component and app icon.
- Replace the source project's purple identity with opproxy's earlier forest, mint, and warm-neutral palette.
- Preserve the cloned workflows and layout while giving public, customer, and operator surfaces a distinct identity.
- Verify contrast-sensitive tokens, types, lint, production output, and representative rendered routes.

Completed with the pre-clone three-bar mark, forest/mint/warm-neutral tokens, a green product illustration scale, clean checks/tests/lint/build, and desktop/mobile browser validation without runtime errors or horizontal overflow.

### Phase 16: Provider-neutral whitelabel frontend
Status: complete

- Centralize public brand name, short descriptor, support URL/label, proxy host, and theme colors in a typed frontend configuration layer.
- Remove Evomi and provider-specific naming from every customer-facing route, metadata surface, example, and public asset while retaining the private backend adapter.
- Make the shared mark and runtime CSS variables configurable without exposing provider credentials or internals.
- Document the whitelabel environment contract and provider-neutral frontend convention.
- Verify source coverage, types, lint, tests, production output, and representative public/auth/customer/operator renders; review the diff twice.

Completed with a validated build-time brand configuration, configurable shared colors and mark, provider-neutral public and operator copy, generic support and gateway examples, removal of the stale provider-branded social asset, clean checks/tests/lint/build, and an alternate-brand browser pass across public, authentication, legal, and administrator routes with no runtime errors or overflow.

### Phase 17: Production backend foundation
Status: in_progress

- Add the Express 5 and PostgreSQL/Prisma runtime boundary selected for the parity rebuild.
- Add cookie sessions, password hashing, CSRF protection, role checks, and normalized errors.
- Add explicit post-purchase residential account provisioning, balance reads/writes, credentials, proxy settings, and operator read/write routes.
- Keep provider credentials server-side and preserve the native adapter test server until the production dependency install is verified.
- Stage Binance Pay, coupons, CDKs, and unsupported provider telemetry behind later phases instead of simulating them.

### Phase 18: Backend stabilization and logs
Status: complete

- Limit development watch to source files and give startup/configuration failures concise messages.
- Align authentication, account, and admin response contracts with the browser client.
- Remove unintended provisioning and make residential crediting replay safe.
- Add safe request/error logging and focused tests for the changed routes.

Completed with source-only watching, concise startup/request/error logs, contract-aligned residential routes, encrypted credentials, replay-safe provider write journaling and operator reconciliation, focused tests, Prisma validation, and backend/frontend type checks. Live migration and provider write verification remain deployment gates.

### Phase 19: Backend environment and first-run setup
Status: complete

- Inventory backend environment variables and current loading behavior without reading secret values.
- Add a safe backend `.env.example`, keep local env files ignored, and align the setup documentation.
- Verify template coverage, Prisma schema, and setup commands without connecting to a live provider or changing the user's database.

Completed with a backend-only example, broader secret-file ignore rules, documented commands, and non-destructive schema/type/test checks. Migration and administrator bootstrap remain operator-run steps because their database target is externally managed.

### Phase 20: Admin email and bcrypt authentication
Status: complete

- Trace admin sign-in, first-admin setup, and the frontend session transition.
- Accept an explicitly supplied bcrypt hash for admin bootstrap and keep email-based login.
- Ensure an overview-data failure does not masquerade as a credential failure.
- Add focused tests and update environment/setup documentation without accessing live credentials.

Completed with a hidden-input bcrypt generator, hash-only first-admin bootstrap, create-only account semantics, and a frontend login transition that no longer treats overview failures as bad credentials. Eight backend tests and both TypeScript checks pass; no live database account was changed.

### Phase 21: Test suite from Supproxy patterns
Status: complete (PostgreSQL tier unrun; Puppeteer smoke deferred)

- Make the backend injectable through `createApp(deps)` without behavior changes.
- Add offline unit, HTTP, and source-contract tests for every route and money path; extend frontend pure-module tests.
- Add an opt-in PostgreSQL tier and document the tiers and the MB-conversion checklist in `docs/testing.md`.

Completed with 105 backend, 16 legacy, and 16 frontend tests passing, a clean test type check, coverage targets met, and eight mutation checks caught. The PostgreSQL tier needs a disposable database to run.

### Phase 22: Backend rebuild, foundation (plan Phase 0)
Status: complete

- Plan the Evomi-based rebuild from Supproxy (`docs/backend-rebuild-plan.md`).
- Clean install and audit; restructure the backend; one config loader; enforce maintenance; gate every provider write; retire the legacy server.

Completed with clean audits, a side-effect-free config, `EVOMI_WRITES_ENABLED`, maintenance enforcement, proxy trust, housekeeping, bounded shutdown, and 132 passing backend tests verified by six mutation checks. Next: plan Phase 1 (Evomi provider layer).

### Phase 23: Backend rebuild, Evomi provider layer (plan Phase 1)
Status: complete

- Serialise Evomi calls with a scheduler; add the key-reset call.
- Generalise the write journal and reconcile uncertain writes with read-only checks.
- Apply the additive migration after review; restart the backend.

Completed with the scheduler, journal kinds, the reconciliation worker, an applied migration with no drift, and 149 passing tests verified by eight mutation checks. Next: Phase 2 (transactions and fulfilment).

### Phase 24: Backend rebuild, transactions and fulfilment (plan Phase 2)
Status: complete

Completed with one fulfilment path, admin transaction and activity routes, the real-PostgreSQL tier in a test schema, two reviews with all material findings fixed, an applied additive migration, and 175 passing tests. Next: Phase 3 (coupons and CDK codes).

### Phase 25: Backend rebuild, coupons and recharge codes (plan Phase 3)
Status: complete

Completed with coupons, encrypted recharge codes, redemption through fulfilment with crash recovery, two reviews with all material findings fixed, an applied additive migration, and 210 passing tests. Next: Phase 4 (Binance Pay).

### Phase 26: Backend rebuild, Binance Pay (plan Phase 4)
Status: complete

Completed with Binance Pay checkout, a read-only verification worker with final checks, proof review, encrypted read-only settings, two reviews with all material findings fixed, an applied additive migration, and 239 passing tests. Next: Phase 5 (admin operations).

### Phase 27: Backend rebuild, admin operations (plan Phase 5)
Status: complete

Completed with customer password resets, journaled proxy key resets with automatic settlement, purpose-key encryption for proxy keys, a Telegram alert outbox, CSV exports, two reviews with all material findings fixed, two applied additive migrations, and 264 passing tests. Next: Phase 6 (customer gateway endpoints).

