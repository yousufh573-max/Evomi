# PLAN.md

## Active

- [x] feat(telegram): Supproxy-style 📊 Overview / ⏳ Pending keyboard on the long-polling bot — done 2026-11-02
- [x] feat(backend): Phase 6 — customer gateway endpoints, three review rounds, searchable sorted country list — done 2026-10-19
- [x] feat(backend): Phase 5 — admin operations — done 2026-10-18
- [x] feat(backend): Phase 4 — Binance Pay — done 2026-10-18
- [x] feat(backend): Phase 3 — coupons and CDK codes — done 2026-10-18
- [x] feat(backend): Phase 2 — transactions and fulfilment, admin transactions, sign-in activity — done 2026-10-18
- [x] feat(backend): Phase 1 — Evomi provider layer: scheduler, journal kinds, reconciliation worker — done 2026-10-18
- [x] refactor(backend): Phase 0 — foundation, config, write gate, maintenance enforcement, legacy retirement — done 2026-10-18
- [x] fix(auth): make admin email and bcrypt-hash setup reliable and separate login from overview loading — done 2026-10-17
- [x] chore(backend): add a complete safe environment template and verified setup path — done 2026-10-17
- [x] fix(backend): make the residential API safe, frontend compatible, and readable to operate — done 2026-10-17
- [x] feat(frontend): make the customer experience provider-neutral and whitelabel configurable — done 2026-10-17
- [x] style(frontend): restore the previous opproxy mark and establish a distinct forest identity — done 2026-10-17
- [x] chore(frontend): temporarily disable Turnstile behind an explicit switch — done 2026-10-17
- [x] feat(frontend): clone the Supproxy frontend shell into opproxy — done 2026-10-16
- [x] fix(frontend): soften palette and reduce visual glare — done 2026-10-16
- [x] fix(frontend): reduce interface verbosity and strengthen color contrast — done 2026-10-16
- [x] style(frontend): strengthen opproxy hierarchy and authenticated workspace design — done 2026-10-16
- [x] feat(platform): harden the Evomi boundary and rename the product to opproxy — done 2026-10-16
- [x] style(frontend): simplify public, customer, and operator UI using reference hierarchy — done 2026-09-22
- [x] style(frontend): remove verbose support promotion from customer sidebar — done 2026-09-22
- [x] feat(frontend): refresh typography, proxy copy, evproxy branding, and borderless styling — done 2026-09-22
- [x] docs(api): map the Evomi reseller API and authentication — done 2026-09-18
- [x] chore(project): initialize the repository and application stack — done 2026-09-18
- [x] feat(panel): build the first usable reseller dashboard — done 2026-09-18
- [x] docs(project): complete setup and operating documentation — done 2026-09-18
- [x] docs(parity): map Supproxy features to Evomi capabilities — done 2026-09-18
- [x] docs(parity): create ordered feature-parity implementation plan — done 2026-09-18
- [x] chore(frontend): establish Next.js workspace and original design system — done 2026-09-18
- [x] feat(frontend): build public and authentication surfaces — done 2026-09-18
- [x] feat(frontend): build customer dashboard and proxy generator — done 2026-09-18
- [x] feat(frontend): build top-up and transaction surfaces — done 2026-09-18
- [x] feat(frontend): build operator fixtures and operational views — done 2026-09-18
- [x] test(frontend): verify responsive source, types, production build, and rendered routes — done 2026-09-18

## Backlog

Launch readiness (next):
- [x] test(platform): run `test:db` against PostgreSQL (`opproxy_test` schema) — 13/13 pass — done 2026-10-19
- [ ] test(provider): read-only `evomi:check --samples --usage`, then the controlled 1 GB credit test (needs the reseller key and a test sub-user)
- [x] test(platform): end-to-end browser flows, accessibility, and security review — done 2026-10-19
- [ ] chore(deploy): deployment configuration, production environment, Turnstile on, writes on (needs a deployment target)

Later:
- [ ] feat(products): datacenter, mobile, ISP, and other products beyond residential (read-only until product-specific validation, per the 2026-10-16 decision)

## Blocked

None.
