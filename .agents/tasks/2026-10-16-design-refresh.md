# Design hierarchy refresh

Status: complete

## Objective

Improve opproxy's public, customer, and operator presentation using Supproxy only as a hierarchy and workflow reference.

## Scope

- Public landing hierarchy and sample proxy output
- Shared customer and operator navigation shells
- Customer overview and operator overview emphasis
- Responsive and keyboard-focus preservation

## Constraints

- Keep opproxy's original green identity and copy.
- Do not imply fixture data is live.
- Keep the residential-only launch position accurate.
- Do not expose provider calls or credentials in client components.

## Verification

- `npm run check` passed.
- The optimized production build generated all 19 routes.
- Homepage, customer overview, and operator overview were reviewed at desktop size.
- Homepage and customer overview were reviewed at 390 px with no document overflow.
- Two skeptical diff reviews passed after extracting shared typed navigation icons, correcting the mobile menu border, and fixing the sample Evomi routing-suffix position.
