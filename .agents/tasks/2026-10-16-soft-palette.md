# Task: Soften opproxy visual intensity

Status: complete

## Goal

Make the concise opproxy interface calmer to look at without weakening readability or changing product truthfulness.

## Scope

- Warm neutral page and card surfaces.
- Softer charcoal and forest tones.
- Muted accent green and lighter shadows.
- Slightly reduced public hero scale.
- Desktop and mobile visual verification.

## Acceptance

- Core normal-size text pairs meet at least WCAG AA contrast.
- Public, customer, and operator surfaces no longer rely on pure-white/near-black extremes.
- Existing concise copy, preview labels, and responsive layout remain intact.
- Type checks and the optimized frontend build pass.

## Verification notes

- `npm run check` passed.
- Next.js generated all 19 routes in the optimized production build.
- Core contrast pairs measure between 5.46:1 and 15.62:1.
- Four representative browser renders show no horizontal overflow.
