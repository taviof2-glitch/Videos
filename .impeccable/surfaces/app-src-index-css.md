---
version: 2
slug: "app-src-index-css"
primary_target: "app/src/index.css"
related_targets: ["app/src/ui/Layout.tsx","app/src/ui/Fab.tsx","app/src/pages/Home.tsx","app/src/styles/"]
---

# Houselite app shell (all screens)

Scope: every screen of the Houselite PWA (`app/src`), Operate mode. Audience: the owner and his wife on a 360 px phone in the workshop, one hand, mixed light; employees on a shared device; sometimes a tablet (820) or the office computer (1366). Priority tasks: register a sale or an expense; quote, share and turn a quote into a job; follow jobs in the workshop. Constraints: no behavior, data or route changes from the design layer; Spanish (MX), short and plain; offline; identity is fixed (ink, sage and gold from the icon; Figtree). Never copy another app's brand or look.

## Direction contract

THESIS: A calm, careful workshop tool. Light grey ground, white borderless cards, grey-filled controls, one black-and-gold card per screen for the number that matters today. The owner knows where everything is before she notices the look.

OWN-WORLD: Ink text, sage (`--brand`) for links, focus and the primary action, gold only as an accent (the hero card, the assistant, the active tab detail). Green and red are reserved for money in and out and for state. Dark mode is black with gold, not an inverted light theme. Figtree, tabular numerals for every amount. Drawn Lucide icons, never emoji as icons.

STORY: She opens the app, sees today's money in one glance, taps "Registrar venta" with her thumb, and the form feels native: big amount field, no zoom, instant press feedback, nothing ever scrolls sideways.

FORM: Category standard, played straight. Phone first: one column, floating near-solid tab bar with a fade of the ground behind it, «+» in the header next to search (its menu opens downwards; nothing floats over content). From 768 px the same app with more air; from 1024 px the tab bar becomes a left rail (tabs, assistant and up to 8 most-used shortcuts) and content keeps a 760 px reading width (1100 px for boards, side-by-side editors and the menu).

SIGNATURE: none by contract. Craft lives in press feedback, safe areas, tabular figures, AA contrast in both themes and one consistent set of primitives.

## How the stylesheet is organised

1. Tokens: one light `:root` block and one `:root[data-theme='dark']` block at the top. Colors live ONLY there, and so do the scales every rule uses:
   - Type (rem, so large text works): 12, 13, 15, 16, 18, 22, 28, 40 (`--fs-xs` to `--fs-hero`; `--fs-figure` is the fluid one for the hero amount). Weights 400, 600, 700; 800 only for the `h1` and big figures. Inline notes (`small.muted`) are 13, paragraphs 15, form fields a fixed 16 px.
   - Radius: 8, 12, 16, 22, pill (`--r-sm` to `--r-pill`): card 22, control 12.
   - Shadow: `--sh-1` card, `--sh-2` floating or sticky, `--sh-3` sheet and drag, `--sh-ctl` chosen option. Anything else is a ring, not a shadow.
   - Space: 2, 4, 8, 12, 16, 20, 24, 32 (`--sp-half`, `--sp-1` to `--sp-8`); buttons side by side are at least 8 apart.
   - Time: 120 press, 200 color and small moves, 320 entrances. Longer only for one-off decoration.
2. Primitives and screens (historic order).
3. At the very end: shared primitives, wide layout (`min-width: 768px` and `1024px`), then the single reduced-motion block.
Area rules go in `app/src/styles/<área>.css`. The cheat sheet for agents (tokens, primitives with markup, what is forbidden) is `DESIGN.md` in the audit folder; keep both in step.

## The 12 visual rules

1. One `h1` per screen, in a `.page-head`; the browser title is taken from it.
2. One black card (`.hero`) per screen at most, for the main figure. Its secondary figures sit on the card split by hairlines (`--hero-fill-strong`), never in boxes.
3. One `btn primary` per screen; everything else is `ghost`. Every button carries `btn` plus a variant.
4. Money never wraps: `.money` (or `.money-fit` inside `.money-box`), tabular, green `pos` / red `neg`.
5. State is a soft background plus its ink (`badge` / `notice` with `ok`, `warn`, `bad`, `info`), never a bare colored word.
6. The chosen option looks the same everywhere: solid sage with white text (`chip on`), or the raised pill of `seg` / `tabs`.
7. Text is at least 12 px and reaches 4.5:1 in light and dark; `--faint` is for decoration only.
8. Anything tappable is at least 44 px; focus is a 2 px sage ring.
9. Cards have no border, radius 22, one soft shadow; controls are grey-filled with radius 12; pills only for chips and badges. No decorative grey boxes inside a card: rows are split by a hairline and menu icons (52 px) sit straight on the card. Section titles are sentence case, ink and bold, never grey capitals.
10. Empty states use `empty-state` (icon, short title, one line, one action) or `empty-line` inside a card.
11. Foldables use the CSS-drawn chevron on the right; never typed arrows.
12. No lateral overflow at 360 px: tables go inside `.table-scroll`, long words break, grids use `minmax(0, 1fr)`.

## Limits

- No fixed colors (`#hex`, `rgb()`) outside the two token blocks, and no inline `style` for color. The only literal left is `#000` inside CSS masks.
- No numeric `z-index`, no `!important` (only the `[hidden]` rule and the reduced-motion block use it), no `var(--x, fallback)`, no per-component `[data-theme='dark']` patches: fix the token.
- `app/src/styles/estilos.test.ts` (runs with `npm test`) enforces: no fixed colors outside the token blocks, every used token exists, no numeric `z-index`, no text under 12 px, no stray `!important`, and type, weight, radius and gap taken from the scales.
- No second meaning for an existing class; shared variants are unified by sharing one rule, not by mass renaming.
- Bar heights come from `--topbar-h` and `--tabbar-h` (0 on desktop), never hand-written pixels.
- Motion is short (120 to 320 ms), ease-out, transform and opacity only; decorative loops stop after a few turns.
- Measured: 63 primitive states (buttons, chips, badges, notices, tabs, hero, selected cards) reach at least 4.5:1 in both themes.
