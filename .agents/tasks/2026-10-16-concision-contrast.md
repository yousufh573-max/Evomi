# Concision and contrast correction

Status: complete

## Goal

Make opproxy quieter, faster to scan, and reliably high contrast without changing application behavior.

## Plan

- [x] Remove duplicated labels and reduce public copy.
- [x] Tighten customer and operator dashboard language.
- [x] Replace weak translucent colors with a small AA-oriented palette.
- [x] Render representative desktop and mobile routes.
- [x] Run focused checks and two skeptical reviews.

## Result

- Removed redundant sidebar, top-bar, page, and panel context labels.
- Reduced the homepage to one setup sentence, one proxy sample, compact product cards, and three short workflow steps.
- Core color pairs measure between 6.80:1 and 18.33:1.
- `npm run check` and the 19-route production build passed.
- Desktop and 390 px browser captures showed no page-level overflow.

## Constraints

- Keep fixture surfaces visibly marked as preview data.
- Preserve the residential-only launch message.
- Preserve keyboard focus and responsive behavior.
