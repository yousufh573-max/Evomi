# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Customers (primary):** non-technical buyers of residential proxy traffic, such as marketers, social-media account managers and small resellers. They come to buy a few GB, copy working proxy lines into another tool, and come back when the traffic runs low. Many pay with Binance Pay in USDT, and some read Bengali more easily than English. They need plain words, a clear next step, and lines that work when pasted.
- **Operators (secondary):** the small team running opproxy. They provision accounts after purchase, add or remove traffic, review payments, settle uncertain provider writes, and manage coupons, recharge codes, maintenance and settings. They work in the admin console several times a day and need dense, trustworthy lists with safe, explicit actions.

## Product Purpose

opproxy sells residential proxy traffic by the gigabyte and turns it into ready-to-paste proxy lines. Success for a customer: pay, see the traffic arrive, and copy lines that work in minutes, without contacting support. Success for an operator: every payment and traffic change is accounted for, and nothing uncertain is decided silently.

## Positioning

- Pay per GB (1–100 GB per order), no subscription.
- Binance Pay checkout in USDT with an exact amount that settles automatically, for buyers without cards; recharge codes as an alternative.
- Local support through Telegram, with Bengali guidance where a mistake would cost money (the exact-amount notice).
- Ready in minutes: lines are generated as soon as traffic is credited, with country, region and city targeting, rotating or sticky sessions, and new IPs on demand.

## Operating Context

- Customers arrive from the public site (home, pricing), sign up, buy traffic, then live on the proxy page: choose a location and session type, copy or download lines, and test one with the shown curl command. They check usage and payment history occasionally.
- Customers paste lines into third-party tools (browsers, automation tools, scripts) in either `host:port:user:pass` or `user:pass@host:port` format.
- Operators use the console on a desktop through the day, plus a phone for quick checks. Payments are polled automatically; some need a manual decision with a written note.

## Capabilities and Constraints

- Residential proxies only. HTTP and SOCKS5 always; HTTPS only when the deployment configures it.
- The browser never sees the upstream provider's name, hosts or keys; all copy and metadata stay provider-neutral and whitelabel (`frontend/src/lib/brand.ts`).
- Prices are computed by the server; the public calculator mirrors the server's tiers.
- Locations: a country, optionally narrowed to one state or to cities, plus an optional internet provider (which also works with a state); or anywhere. Continents are not offered. ASN targeting stays hidden.
- New proxy settings start rotating over SOCKS5, one line when switched to sticky, for the whole default country.
- There is no gateway, error or pool statistics source, so none are shown.
- Turnstile protects sign-in, sign-up, checkout and code redemption (currently bypassed by default).
- The admin console's URL is configurable per deployment.
- Undecided: whether the upstream pool supports pool modes or expert filters; real support and pricing copy are provisional.

## Brand Commitments

- Name: opproxy (overridable per deployment), with the three-bar mark.
- Colors are deployment-configurable; defaults are forest `#19754e` / `#115e3e`, mint `#70e4b8` / `#cdf6e4`, and dark `#0e3626`.
- Montserrat for interface text; Source Code Pro for data and proxy lines.
- Voice: terse, plain, specific; no hype. Explain what happens next instead of selling.
- The product must not resemble Supproxy, the product it was originally cloned from, in layout, components, page order or copy.

## Evidence on Hand

- No testimonials, customer counts, logos, benchmarks or uptime figures exist. Do not invent any.
- Real material: the pricing tiers (1–100 GB, $1.49 → $1.19 per GB), the supported protocols, targeting options and line formats, and an example proxy line built from the configured host, always labelled as an example.

## Product Principles

1. Copy-ready first: the shortest path from payment to a working pasted line wins.
2. Plain words over proxy jargon; every control says what it changes.
3. Money and traffic are never ambiguous: show amounts exactly, and say what happens next.
4. Operators decide uncertain outcomes explicitly, with a note; the interface never guesses for them.
5. Whitelabel and provider-neutral everywhere a customer can look.

## Accessibility & Inclusion

- WCAG 2.2 AA contrast and keyboard access everywhere; axe must report no violations.
- Every input has a visible label or tooltip hint linked with `aria-describedby`; dialogs trap focus and restore it.
- Layouts work at 390 px wide; touch targets at least 44 px on mobile and 40 px in dense desktop UI.
- Respect `prefers-reduced-motion`. Bengali text is marked `lang="bn"`.
