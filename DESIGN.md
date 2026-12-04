---
name: opproxy
description: A forest-and-mint developer console for buying residential proxy traffic and copying working lines.
colors:
  brand: "#19754e"
  brand-strong: "#115e3e"
  mint: "#70e4b8"
  mint-pale: "#cdf6e4"
  forest: "#0e3626"
  rail-raise: "#1a4b38"
  line-well: "#0b2a1e"
  rail-ink: "#e7f4ee"
  rail-ink-2: "#add1c1"
  line-ink: "#f1f9f5"
  rail-amber: "#f2c768"
  rail-amber-ink: "#3d2a00"
  rail-bad: "#ffb4a8"
  ground: "#f5f8f4"
  panel: "#ffffff"
  sunken: "#ebf1ec"
  line: "#dde4de"
  line-strong: "#c2ccc4"
  ink: "#13201a"
  ink-2: "#33423b"
  ink-3: "#56655d"
  ink-4: "#627069"
  ok: "#1c6a4e"
  ok-tint: "#e2f2e9"
  warn: "#8a5800"
  warn-tint: "#fbefd4"
  bad: "#b3261e"
  bad-strong: "#8f1d17"
  bad-tint: "#fdeae7"
  info: "#20577c"
  info-tint: "#e5eff6"
  overlay: "rgb(12 24 19 / 0.48)"
typography:
  display:
    fontFamily: "Montserrat, system-ui, sans-serif"
    fontSize: "clamp(2.25rem, 1.4rem + 3.6vw, 4.25rem)"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Montserrat, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Montserrat, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  title-sm:
    fontFamily: "Montserrat, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.5
    letterSpacing: "-0.01em"
  body-lead:
    fontFamily: "Montserrat, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.5
  body:
    fontFamily: "Montserrat, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Montserrat, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.4
  caption:
    fontFamily: "Montserrat, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.45
  mono-line:
    fontFamily: "Source Code Pro, ui-monospace, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.7
    fontFeature: "tnum"
  mono-figure:
    fontFamily: "Source Code Pro, ui-monospace, monospace"
    fontSize: "1.75rem"
    fontWeight: 700
    lineHeight: 1.1
    fontFeature: "tnum"
rounded:
  part: "6px"
  control: "8px"
  panel: "12px"
  large: "16px"
  pill: "999px"
spacing:
  s-1: "4px"
  s-2: "8px"
  s-3: "12px"
  s-4: "16px"
  s-5: "20px"
  s-6: "24px"
  s-8: "32px"
  s-10: "40px"
  s-14: "56px"
  s-20: "80px"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.panel}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "40px"
  button-primary-hover:
    backgroundColor: "{colors.brand-strong}"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.sunken}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    height: "40px"
  button-danger:
    backgroundColor: "{colors.bad}"
    textColor: "{colors.panel}"
    rounded: "{rounded.control}"
    height: "40px"
  button-danger-hover:
    backgroundColor: "{colors.bad-strong}"
  button-mint:
    backgroundColor: "{colors.mint}"
    textColor: "{colors.forest}"
    rounded: "{rounded.control}"
    height: "40px"
  button-mint-hover:
    backgroundColor: "{colors.mint-pale}"
  button-sm:
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "32px"
  field:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "40px"
  segmented:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink-3}"
    typography: "{typography.label}"
    rounded: "11px"
    padding: "3px"
  segmented-selected:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "34px"
  segmented-on-dark-selected:
    backgroundColor: "{colors.mint}"
    textColor: "{colors.forest}"
  pill-ok:
    backgroundColor: "{colors.ok-tint}"
    textColor: "{colors.ok}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "0 8px 0 6px"
    height: "22px"
  pill-warn:
    backgroundColor: "{colors.warn-tint}"
    textColor: "{colors.warn}"
    rounded: "{rounded.pill}"
    height: "22px"
  pill-bad:
    backgroundColor: "{colors.bad-tint}"
    textColor: "{colors.bad}"
    rounded: "{rounded.pill}"
    height: "22px"
  panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.panel}"
    padding: "16px"
  rail:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.rail-ink-2}"
    width: "232px"
  rail-link-active:
    backgroundColor: "rgb(127 201 173 / 0.18)"
    textColor: "{colors.panel}"
    rounded: "{rounded.control}"
    height: "40px"
  table-header:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink-3}"
    typography: "{typography.caption}"
    height: "34px"
  line-anatomy:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.line-ink}"
    typography: "{typography.mono-line}"
    rounded: "{rounded.control}"
    padding: "12px"
  order-strip:
    backgroundColor: "{colors.rail-raise}"
    textColor: "{colors.rail-ink}"
    rounded: "{rounded.large}"
    padding: "20px 24px"
  inspector:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.large}"
    width: "760px"
  dialog:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink-2}"
    width: "560px"
  toast:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.rail-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.panel}"
    padding: "12px 12px 12px 16px"
---

# Design System: opproxy

## Overview

**Creative North Star: "The Annotated Line"**

The proxy line is the product, so the system is built to make one line legible part by part. Every surface shares one shell: a dark forest rail (or header) holds identity and navigation, and a bright warm-neutral work area holds flat white panels separated by hairlines. The line itself always appears on forest, set in Source Code Pro, with each part labelled underneath. The customer app, the operator console and the public site are three densities of the same developer console, not three brands.

Density is high and calm. Interface text is 14px Montserrat, tables run 34px headers and tight rows with tabular numerals, controls are 40px tall (32px small, with an invisible 40px hit area). Colour carries meaning, not decoration: green is for actions, selection and emphasis; amber means something waits for a person; red means destructive or failed. Mint is the only accent on dark surfaces. Depth comes from tone and hairlines; only things that float get a shadow.

The palette is whitelabel. Five brand values (brand, brand-strong, mint, mint-pale, forest) are deployment-configurable through `NEXT_PUBLIC_BRAND_*`, validated as six-digit hex in `frontend/src/lib/brand.ts` and injected over the `--op-*` defaults by the root layout. Every token below records the shipped default. The system must not resemble Supproxy, the product it was cloned from: no top-navbar customer area, stacked credential cards, gradient sidebar, gradient hero banners or slide-over user aside.

**Key Characteristics:**
- One shared shell: 232px forest rail plus a warm-neutral work area; on public pages, a forest header that the first band continues.
- Flat white panels with 1px hairlines, never nested, never shadowed at rest.
- Monospace only for data: lines, hosts, keys, codes, amounts.
- State colour is always text on its own tint, with an icon and a label.
- Brand colours are five runtime variables; components never hardcode them.
- Motion is short (120ms / 180ms) on one ease-out curve, with a single 600ms mint flash reserved for "this part just changed".

## Colors

A forest-and-mint palette over warm, slightly green neutrals, with four state pairs that each read as text on their own tint.

### Primary
- **Forest Signal Green** (brand): primary buttons, links, focus rings, selected checkboxes, chart bars, active presets. White text on it clears 5.6:1.
- **Deep Forest Press** (brand-strong): hover and pressed state of primary actions only.

### Secondary
- **Soft Mint** (mint): the only accent on dark surfaces: the active rail icon, the on-dark selected segment, the on-dark Buy button, the example line's part labels, the changed-part flash, row hover and selection tints (mixed 10% / 18% / 22% into white).
- **Pale Mint** (mint-pale): text selection, the lightest bar of the mark, hover of the mint button.

### Tertiary
- **Dark Forest** (forest): the rail, the public header and first band, the closing band, the line anatomy well, tooltips and toasts. Deployment-configurable as the "dark" brand colour.
- **Raised Forest** (rail-raise): forest mixed 88% with mint, so it lifts toward the accent instead of greying; the order strip and the rail's traffic-left meter sit on it.
- **Line Well** (line-well): forest mixed with 22% black; the public example line's well, one step deeper than the band it sits in.
- **Rail Ink / Rail Ink Muted** (rail-ink, rail-ink-2): primary and secondary text on forest (rail-ink-2 clears 6.0:1 even on rail-raise).
- **Line Ink** (line-ink): the value text of every line part on forest (12:1).
- **Rail Amber** (rail-amber on rail-amber-ink): the review-count badge in the rail and the low-traffic figure in the meter; the dark-surface form of "waiting".

### Neutral
- **Warm Ground** (ground): the work-area background, table header fill, dialog footer, light input wells.
- **Panel White** (panel): panels, inputs, dialogs, the inspector.
- **Sunken Sage** (sunken): segmented-control track, quiet-button hover, bill summaries, disabled inputs, skeletons.
- **Hairline / Strong Hairline** (line, line-strong): panel and row dividers / input and secondary-button borders.
- **Ink ramp** (ink, ink-2, ink-3, ink-4): headings and values / body text / secondary text and table headers / placeholders and meta. ink-4 is the lightest text allowed and still clears 4.8:1 on ground.
- **States** (ok, warn, bad, info, each with a tint): pills, banners and inline status. bad-strong is the danger-button hover.

### Named Rules
**The Whitelabel Rule.** Brand, brand-strong, mint, mint-pale and forest are read only through `--op-brand`, `--op-brand-strong`, `--op-mint`, `--op-mint-pale` and `--op-forest`; a component that writes their hex breaks every deployment that recolours.

**The Meaning-Only State Rule.** Amber means "needs a person", red means "destructive or failed", green means "done or go". State colour never decorates, and it always appears as text on its own tint with an icon and a label.

**The Mint-On-Dark Rule.** On forest surfaces mint is the single accent; brand green is not used on dark, and no second accent is introduced.

## Typography

**Display Font:** Montserrat (with system-ui, sans-serif), loaded at 400 / 500 / 600 / 700
**Body Font:** Montserrat
**Label/Mono Font:** Source Code Pro (with ui-monospace, monospace), loaded at 400 / 500 / 700

**Character:** A geometric sans set tight and heavy for headings and plain at 14px for work, paired with a clean monospace that marks anything a customer will copy or an operator will compare.

### Hierarchy
- **Display** (700, clamp(2.25rem → 4.25rem), 1.04, -0.03em): the public first-band headline only, capped at 16ch.
- **Headline** (700, 28px, 1.2, -0.02em): public band and closing titles. Public page titles use clamp(2rem → 3rem) at the same weight and tracking.
- **Title** (700, 22px, 1.25): console page titles, sign-in titles, queue counts.
- **Title Small** (700, 16px): panel titles, inspector titles, empty-state titles; dialog titles step up to 18px.
- **Body Lead** (400, 18px, 1.5): the public offer sentence, capped at 54ch.
- **Body** (400, 14px, 1.5): all console text; ledes capped at 68ch, empty-state text at 52ch.
- **Label** (600, 13px): field labels, segmented options, button text at small size (tables use the same 13px size at 400 for cell text).
- **Caption** (600, 12px): table headers, fact and definition terms, pills, notes and errors under fields.
- **Mono Line** (400, 13px, 1.7, tabular): proxy lines, hosts, keys, codes, curl commands.
- **Mono Figure** (700, 28px, 1.1, tabular): prices and totals in the order strip; 22px for payment amounts and the order stepper.

### Named Rules
**The Mono Means Data Rule.** Source Code Pro is used only for values a person copies or compares: lines, hosts, ports, keys, codes, prices and amounts. Labels, headings and prose stay in Montserrat.

**The Tabular Figure Rule.** Every table, balance, count, price and timer uses tabular numerals so columns and live-updating values never jitter.

**The Sentence Case Rule.** No uppercase labels and no positive letter-spacing on prose; headings tighten (-0.01em to -0.03em) as they grow.

## Layout

Two frames share one grammar. The console is a grid of a 232px sticky rail and a fluid work area; pages inside it are a single column (max 1320px, padded 24px / 32px / 56px) with a one-row header: title and lede on the left, actions on the right. The public site is a 1200px centred column (`min(1200px, 100% - 32px)`) under a sticky 64px forest header, with full-width bands padded 56px.

Space runs on a 4px scale (4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 56 / 80). Page sections are 20px apart, form fields 20px (customer) or 12px (operator), field label to control 6px, panel bodies 16px.

Signature arrangements:
- **Customer Proxies:** the line anatomy runs full width; below it a two-column work area with settings at 320–400px on the left and lines on the right; it stacks under 1100px.
- **Operator console:** a row of four figure cards on the Overview, then single-column lists; selecting a row opens its details in a 760px modal centred over the page (full screen under 561px).
- **Public home:** headline, then the order strip (amount 1.4fr, price 1fr, Buy auto) spanning the column, then the example line at full width.

Breakpoints: 1100px (Proxies work area stacks), 1000px (billing stacks), 960px (rail becomes a 56px forest bar with a drawer; order strip stacks), 760px (public nav folds into a sheet), 720px (tables become labelled rows; page padding drops to 16px), 560px (dialogs become bottom sheets; toasts span the width).

### Named Rules
**The No-Nested-Panel Rule.** A panel is a flat white region with a hairline and is never placed inside another panel; inner grouping uses a hairline-topped section, a sunken well or spacing.

**The Phone-Width Rule.** Everything works at 390px: dense tables collapse into rows of label (112px) and value, two-column pairs become one column, and footers of dialogs stretch their buttons.

## Elevation & Depth

The system is flat by default and builds depth through tone: forest rail against warm ground, white panels against ground, sunken wells inside panels, all separated by 1px hairlines. One shadow, `--op-float`, is reserved for things that float over the page: dialogs, popovers, tooltips, toasts, the sign-in card and the details modal. Dialogs and drawers dim the page with a forest-tinted overlay rather than black.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 1px 2px rgb(19 32 26 / 0.08), 0 10px 28px -6px rgb(19 32 26 / 0.22)`): every floating layer.
- **Thumb** (`box-shadow: 0 1px 2px rgb(19 32 26 / 0.12)`): the selected option of a light segmented control, so it reads as lifted from its track.
- **Focus Halo** (`box-shadow: 0 0 0 3px color-mix(in srgb, var(--op-brand) 22%, transparent)`): text fields, pickers and the lines box on focus, paired with a brand border.
- **Inset Hairline** (`box-shadow: inset 0 0 0 1px …`): the order strip and its stepper draw their edge inside rather than with a border.

### Named Rules
**The Float-Only Shadow Rule.** Panels at rest use hairlines, never shadows; a shadow means the element is above the page.

## Shapes

Corners are gently rounded and nest by rule: a control is 8px, the panel that holds it is 12px (control + 4, since controls sit with at least 4px of padding), and the inner parts of a control or line are 6px. The order strip and sign-in cards, the largest freestanding surfaces, are 16px. Pills, presets and badges are fully round. Segmented tracks are 11px so their 8px options nest concentrically inside 3px of padding. The brand mark is three rounded bars rotated 32°, coloured mint-pale, mint and brand.

Borders are 1px hairlines everywhere; the only heavier rule is the 2px ink line over each public "how it works" step.

### Named Rules
**The Concentric Corner Rule.** An inner radius is the outer radius minus the padding between them; never put an 8px control inside an 8px container.

## Components

### Buttons
Compact, confident and quiet until pressed.
- **Shape:** gently rounded (8px), 40px tall, 16px side padding, 600 weight; small is 32px with 12px padding and keeps a 40px target through an invisible extension.
- **Primary:** brand fill, white text; hover darkens to brand-strong.
- **Hover / Focus:** colour transitions over 120ms; pressing scales to 0.96; focus is a 2px brand outline offset 2px (mint on dark surfaces). Disabled drops to 55% opacity.
- **Secondary:** white with a strong hairline and ink text; hover fills sunken.
- **Quiet:** transparent with ink-2 text; hover fills sunken.
- **Danger:** bad fill, white text; used only for destructive confirms.
- **Mint / On-dark:** on forest surfaces the primary action is mint with forest text; secondary actions are outlined in rail-ink at 30%.
- **Icon-only:** square at the control height.

### Chips
- **Presets:** round 32px chips with a strong hairline; pressed becomes a brand fill with white text.
- **Segmented control:** a sunken track holding options; the selected option is white with ink text and the thumb shadow. On dark, the track is rail-ink at 10% and the selected option is mint with forest text.

### Status Pills
- **Style:** 22px round pills, 12px 600 text, a 13px icon before the label, colour from one state pair (ok, warn, bad, info, neutral).
- **Banners** use the same pairs at 12px panel radius with an 18px icon, a bold title and an optional action.

### Cards / Containers
- **Corner Style:** 12px.
- **Background:** panel white on warm ground.
- **Shadow Strategy:** none at rest (see Elevation).
- **Border:** 1px hairline; the panel head is a 52px row with a hairline under it.
- **Internal Padding:** 16px; flush panels clip a table to their radius.

### Inputs / Fields
- **Style:** 40px, white, strong hairline, 8px radius, 12px side padding; selects carry an inline chevron. Labels sit above in 13px 600 ink, notes and errors below in 12px.
- **Focus:** border turns brand with the 3px brand halo.
- **Error / Disabled:** invalid borders turn bad and the error text is bad 600; disabled fills sunken with ink-3 text.
- **Hints:** an info icon beside the label opens a forest tooltip (rail-ink text, float shadow) on hover or while the field has focus; inside dialogs it opens below.
- **Picker:** a field-shaped trigger opening a 12px popover with a search row, 34px options and a footer.

### Tables
- **Style:** 13px tabular text, sticky 34px headers on ground in 12px ink-3, hairline rows with 9px vertical padding.
- **States:** rows that open something show a 10% mint hover, an 18% mint focus with brand inset rules top and bottom, and a 22% mint selected state.
- **Phones:** under 720px rows become labelled stacks.

### Navigation
- **Rail:** forest, 232px, sticky full height; brand row, then 40px links with 18px icons in rail-ink-2 at 500. Hover tints rail-ink 8%; the current page takes a mint-18% fill, white 600 text and a mint icon. Review counts sit in rail-amber badges. The foot holds the traffic meter or operator identity above a hairline. Under 960px it becomes a 56px bar with a drawer.
- **Public header:** forest, 64px, mark and name, links in rail-ink-2 turning white; account actions on the right; under 760px links move into a sheet.

### Dialogs and Toasts
- **Dialog:** white, 560px (760px wide), header / scrolling body / ground footer with a hairline; rises 8px over 180ms; becomes a bottom sheet under 560px. Errors from a dialog's action show inside it.
- **Toast:** forest note with rail-ink text, coloured 18px icon (mint for success), bottom right, rising 6px.

### Line Anatomy (signature)
The first proxy line taken apart on the customer Proxies page. A forest well (8px radius, 12px padding) lays the line out as a wrapping row of parts: each part is a mono value in line ink over a small label in rail-ink-2 (Host, Port, Login, Password, Country, City, Session, Minutes), with the joiners (`:`, `_`, `@`) dimmed between them. When a setting changes a part, that part flashes mint (45% fading to clear over 600ms) and its label stays mint and bold until the next change, so the cue survives reduced motion. Under it, connection details sit in a four-column definition grid (two on phones); the full list sits in a mono box on ground with 1.7 line height.

### Example Line (signature, public)
The same anatomy on the home page, in a deeper line well (12px radius, 16px padding) labelled "Example line" and built from the configured host. Its part labels are mint; on-dark segmented controls below it switch the location and session parts, and new parts arrive with a 500ms mint tint (disabled under reduced motion).

### Order Strip (signature, public)
One horizontal band on raised forest (16px radius, 20px / 24px padding, inset hairline): a GB stepper (48px mono 22px input with a unit suffix) over a mint range, then price per GB and total in mono figures, then a 52px mint Buy button that carries the amount to sign-up. A light variant on white with a brand range and primary button serves the pricing page. It stacks under 960px and the Buy button goes full width under 560px.

### Details Modal (operator)
Selecting a customer or payment opens its details in a modal centred over the page: white, 16px radius, float shadow over the forest overlay, 760px wide and at most 88% of the viewport tall, with its own scrolling body and a header holding the title, an optional Back link (customer to payment and back) and Close. Escape or a click on the dimmed page closes it unless an action is running. Focus moves to its title on open and returns to the row on close. Under 561px it fills the screen. Toasts are raised into the top layer so they stay visible above it.

### Overview Figures (operator)
Four flat white cards (hairline, 12px radius, 16px padding) lead the Overview: Customers, Traffic sold, Reseller balance and Awaiting payment. Each holds a 12px label, one 28px mono tabular value and a 13px line of context; four across, two under 1001px, one under 381px.

## Do's and Don'ts

### Do:
- **Do** read brand colours only through the five `--op-*` brand variables so `NEXT_PUBLIC_BRAND_*` can recolour the product.
- **Do** put every proxy line, host, key, code and amount in Source Code Pro with tabular numerals.
- **Do** show state as an icon plus a label on its own tint (ok, warn, bad, info).
- **Do** nest corners by rule: 6px parts inside 8px controls inside 12px panels.
- **Do** keep controls 40px tall in dense UI and give 32px controls an invisible 40px target.
- **Do** separate panels and rows with 1px hairlines, and keep shadows for dialogs, popovers, tooltips, toasts and the inspector.
- **Do** keep a changed state visible without motion (the bold mint label), and respect reduced motion.
- **Do** open details in the centred details modal, and return focus to the row that opened it.

### Don't:
- **Don't** nest a panel inside a panel or give a resting panel a shadow.
- **Don't** use brand green on forest surfaces; mint is the only accent there.
- **Don't** use amber or red for emphasis; amber is "waiting for a person", red is "destructive or failed".
- **Don't** use decorative gradients, glass or glow; the only gradients in the build are the skeleton shimmer and chart gridlines.
- **Don't** set labels in uppercase or with positive letter-spacing.
- **Don't** expose provider names, hosts or identifiers in any visible copy, example or metadata.
- **Don't** rebuild Supproxy's patterns: a top-navbar customer area, stacked credential cards, a gradient sidebar or hero banner, or a slide-over user aside.
