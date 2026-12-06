# Evomi reseller API notes

Reviewed against the official documentation on 2026-10-18, and again in full on 2026-10-19. The reseller reference lives at **https://proxy-docs.evomi.com**. Its home page links only some pages; the full set (from the site's page manifest) is `/quickstart`, `/authentication`, `/errors`, `/connection`, `/reseller`, `/subusers`, `/residential`, `/mobile`, `/datacenter-shared`, `/datacenter-unmetered`, `/ipv6-datacenter`, `/isp-proxies`, `/browser`, `/ip-auth`, and six `/reseller-guide*` pages. No page marks anything deprecated, legacy, or beta, and there is no OpenAPI file. Customer connection guides live at https://docs.evomi.com/proxy-instructions/. Concrete endpoint reference pages and cURL samples take precedence over the simplified paths in the integration guide.

## Transport and authentication

- Base URL: `https://reseller.evomi.com`
- Header: `X-API-KEY: <reseller key>`
- Response envelope: `{ status, message, timestamp (ms), data }`
- Write endpoints answer HTTP `201` in the samples; reads answer `200` (the `view_single` sample also shows `201`).
- Errors are documented only as 2xx/4xx/5xx categories. Rate limits are deliberately unpublished; HTTP `429` carries `Retry-After`.
- There are no idempotency keys, webhooks, or delete/update endpoints for sub-users. IP allowlisting exists only for the datacenter products (below).

## Account and customers

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/v2/reseller/my_info` | Reseller identity, `apikey` (strip it before use), and product balances: `residential`, `sharedDataCenter`, `mobile`, `dataCenter`, `dataCenterIPV6`, `residentialIPV6` |
| `GET` | `/v2/reseller/proxy_settings_v2` | Targeting values grouped by product (`residential`, `sharedDataCenter`, `mobile`): `countries`, `cities`, `regions`, `isp`, `asn`, `maxmindIsp`, `maxmindAsn`, `continents` |
| `PUT` | `/v2/reseller/sub_users/create` | Create a sub-user. Body `{ username, email }`, both required. Returns per-product `proxy_key` values. Create only after purchase. |
| `GET` | `/v2/reseller/sub_users/view_all` | List all sub-users |
| `GET` | `/v2/reseller/sub_users/view_single?username=...` | One sub-user with per-product balance and `proxy_key` |
| `GET` | `/v2/reseller/sub_users/view_txs?username=...&duration=24h&granularity=hour` | Usage history; all three parameters required. `data.products[] = { name, totalBandwidth, stats{label: usage} }` (unit not documented). |

Durations are a number followed by `h` or `d`. Granularity is `minute`, `hour`, or `day`. `maxmindIsp`/`maxmindAsn` values target only with `geosource-maxmind`.

## Metered proxy balances

POST endpoints with body `{ "username": "...", "balance": <number> }`. The reference states **megabytes**; the integration guide says GB and is treated as illustrative. Each returns the full sub-user object.

| Product | Add | Remove | Reset proxy key |
|---|---|---|---|
| Residential | `/v2/reseller/sub_users/give_rp_balance` | `/v2/reseller/sub_users/take_rp_balance` | `/v2/reseller/sub_users/reset_rp_auth_key` (body `{ username }`) |
| Mobile (billed per GB, tracked in MB) | `/v2/reseller/sub_users/give_mp_balance` | `/v2/reseller/sub_users/take_mp_balance` | `/v2/reseller/sub_users/reset_mp_auth_key` |

| Premium ("shared") datacenter, key `sharedDataCenter` | `/v2/reseller/sub_users/give_sdc_balance` | `/v2/reseller/sub_users/take_sdc_balance` | `/v2/reseller/sub_users/reset_sdc_auth_key` |

## Other products (documented 2026-10-19; not offered by opproxy)

| Product | Routes | Billing |
|---|---|---|
| Unlimited datacenter (`dataCenter`) | `POST add_dcp_time` `{ username, hours, threads }`, `remove_dcp_time` `{ username }` (ends the subscription), `reset_dcp_auth_key` | Per day and per thread |
| IPv6 datacenter (`dataCenterIPV6`) | `POST add_dc6_time` `{ username, hours, balance (MB), threads }`, `remove_dc6_time`, `reset_dc6_auth_key` | Per day, per thread, and per GB |
| Scraping browser | `GET sub_users/browser/view_info?username=`, `POST browser/add_credits` `{ username, credits, concurrency, max_session_length (ms) }`, `POST browser/remove_credits` | Credits (unit undocumented) |
| IP allowlist (DCP and DC6 only) | `GET/POST/DELETE sub_users/ip_authentication` `{ username, ip, product: dc6 or dcp }`; at most 3 public IPs | — |
| Residential IPv6 (`residentialIPV6`) | Appears in balances only; no routes or page | — |

There is no reseller route for the Scraper API. White-labelling is by CNAME to `rp`/`dcp`/`mp.evomi.com` or a paid dedicated load balancer ordered through support.

opproxy sells residential only (decision 2026-10-19). Every write is refused unless `EVOMI_WRITES_ENABLED=true`, and balance writes also need `EVOMI_BALANCE_UNIT_CONFIRMED=true` after the controlled test in `docs/testing.md`.

## ISP (static residential) products

Not used by opproxy yet.

| Method | Path | Notes |
|---|---|---|
| `GET` | `/v2/reseller/sub_users/isp/stock?username=` | Available stock |
| `GET` | `/v2/reseller/sub_users/isp/active_packages?username=` | Packages with ISO 8601 `expiryDate` |
| `POST` | `/v2/reseller/sub_users/isp/create_order` | `{ username, months, country, city, isp, numberOfIPs (min 3), sharedType: dedicated or shared, isVirgin?, highConcurrency? }` |
| `POST` | `/v2/reseller/sub_users/isp/renew_package` | `{ username, packageId }` |
| `POST` | `/v2/reseller/sub_users/isp/end_subscription` | `{ packageId }`; refunds 50% of the remaining cost as reseller credit |

## Proxy construction

Evomi has no proxy-generation API. Construct proxy strings as `username:proxy_key@host:port`, with parameters appended to the proxy key and joined by `_`.

| Product | Host | HTTP | HTTPS | SOCKS5 |
|---|---|---:|---:|---:|
| Residential | `rp.evomi.com` (HTTPS: `rp.evomi-proxy.com`) | `1000` | `1001` | `1002` |
| Datacenter | `dcp.evomi.com` (HTTPS: `dcp.evomi-proxy.com`) | `2000` | `2001` | `2002` |
| Mobile | `mp.evomi.com` (HTTPS: `mp.evomi-proxy.com`) | `3000` | `3001` | `3002` |
| Static residential (ISP) | assigned per account, e.g. `isp-2.evomi.com` | `12345` | — | `12346` |

The HTTPS certificate matches only the `*.evomi-proxy.com` hosts.

Targeting parameters:
- `country-US`
- `city-new.york` (lowercase, dots for spaces)
- `region-western.cape`
- `isp-…`
- `asn-…`
- `continent-` one of `africa`, `asia`, `europe`, `north.america`, `oceania`, `south.america`
- `geosource-…` (default `ipapi`)

Use a country or a region, never both. The customer ISP page (https://docs.evomi.com/proxy-instructions/residential-proxies/expert-settings/isp/, read 2026-10-21) combines a provider with any geographic parameter: `country-US_isp-comcast`, `region-TX_isp-att`, `city-houston_isp-spectrum`. No page documents a region combined with a city.

The reseller proxy guide (https://proxy-docs.evomi.com/reseller-guide-proxy-generation, read 2026-10-20) documents `country`, `city`, `region`, `isp`, `session` and `lifetime` for resold accounts, so ISP targeting is offered; `asn` is not in that guide and stays hidden. Regions in `proxy_settings_v2` carry only `id` and `name`; the backend tags each with its country by matching GeoNames first-level subdivisions (`backend/src/provider/region-countries.ts`). On 2026-10-20, 1,816 of 1,817 live regions matched; 44 names belong to several countries (e.g. Punjab: IN, PK), and the gateway code is the same for all of them.

Sessions:
- `session-<id>`: sticky, may change IP for stability.
- `hardsession-<id>`
- `lockedsession-<id>`: fails if the IP goes offline.
- Ids are 6 to 10 alphanumeric characters.
- `lifetime-N` is in minutes: default 30, maximum 1440, and higher values return `412`.

Example: `proxy_key_country-US_session-sgn34f3e_lifetime-10`.

Rotating an IP is not a reseller operation. Use a new `session-<id>` in the password. The customer Public API `rotate_session` needs the customer's own key. The dashboard's "Get new IPs" replaces the seed its sticky session ids are derived from.

Every request on residential, datacenter, and mobile is billed at least 512 bytes. Expert residential settings (`isp-`, `asn-`, `zip-`, latency, fraud score, device, and others) are documented for the customer "Core" residential tier only; which tier a reseller's `residential` pool is remains undocumented, so the panel hides ISP and ASN targeting until a live check shows the gateway honours them.

## Operation mapping (DataImpulse in Supproxy → Evomi)

| Operation | Evomi | Notes |
|---|---|---|
| Create sub-user | `PUT sub_users/create` | We choose the username, so an uncertain create is verified exactly with `view_single` |
| Get sub-user / balance | `GET sub_users/view_single` | MB |
| Add / remove traffic | `give_rp_balance` / `take_rp_balance` | MB; no addition history exists to prove an uncertain write |
| Reset proxy password | `reset_rp_auth_key`, then `view_single` | |
| Usage history | `GET sub_users/view_txs` | |
| Gateway stats, error stats, pool stats | not available | |
| Location lists | `GET proxy_settings_v2` | No ZIP codes; regions replace states |

## Open questions for a controlled live test

1. Balance unit and rounding for give/take: MB as 1000 or 1024 KB; fractional, zero, negative, and very large values.
2. Error status and body for insufficient reseller balance, take beyond the sub-user balance, an unknown username, a duplicate create, and a bad email.
3. Behaviour on retry after a timeout, since there is no request id.
4. Whether `reset_rp_auth_key` invalidates the old key immediately.
5. Freshness of `view_single` balances relative to usage.
6. The unit of `view_txs` totals (the customer Public API's identical `/public/usage` states MB, with GB = MB ÷ 1000, which supports the backend's reading), the maximum duration, and limits on minute granularity. The backend reads totals as MB and asks for at most `30d`. Checked 2026-10-19: product names are capitalised (`Residential`, matched case-insensitively) and labels are `YYYY-MM-DD HH:MM`, but both sub-users had zero usage, so the unit is still unconfirmed; re-run `pnpm evomi:check --usage <username>` after real traffic.
7. Resolved 2026-10-19 (live settings and the customer docs): ASNs take their prefix (`asn-AS3320`); ISPs take the settings key (`isp-comcast`); a region's or city's `id` is its gateway code (`north.west` for "North-West", `.capaccio` for " Capaccio"), and continents are keyed by code (`north.america`). Every listed region (1,809), continent (6), ISP (4,113), ASN (3,796), and city with a country (8,390) round-trips through validation. 16,012 cities carry country `N/A`; the docs show `city-…` used alone, but the panel still requires one country with a city, so those are not offered yet. Multi-value syntax is undocumented; the panel uses one value per line.
8. Whether residential balance expires.

## Documentation caveat

The integration guide uses illustrative paths such as `/v2/reseller/subusers/{username}/balance` and speaks of GB. The concrete reference and its working examples use product-specific `/v2/reseller/sub_users/...` paths and MB. This project follows the reference.
