---
name: پنل عملیات | کارگاه پرینت سه‌بعدی
description: Calibrated dual-theme Persian RTL operations studio panel (Mineral Alabaster / Deep Warm Graphite)
colors:
  canvas-light: "#f3f2ee"
  rail-light: "#eae8e2"
  surface-light: "#ffffff"
  edge-light: "#e2dfd7"
  ink-light: "#181816"
  ink-secondary-light: "#4b4a45"
  ink-muted-light: "#66655f"
  accent-light: "#1e4ed8"
  canvas-dark: "#0e0e0d"
  rail-dark: "#141412"
  surface-dark: "#1b1b18"
  elevated-dark: "#242420"
  ink-dark: "#f2f1ec"
  ink-secondary-dark: "#b8b6ae"
  ink-muted-dark: "#94928a"
  accent-dark: "#6b9bff"
  accent-ink-dark: "#0e1528"
typography:
  heading:
    fontFamily: "Vazirmatn, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0em"
  kpi:
    fontFamily: "Vazirmatn, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0em"
  body:
    fontFamily: "Vazirmatn, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.65
    letterSpacing: "0em"
  label:
    fontFamily: "Vazirmatn, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.4
    letterSpacing: "0em"
rounded:
  md: "8px"
  lg: "12px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
components:
  button-primary:
    backgroundColor: "{colors.ink-light}"
    textColor: "#faf9f6"
    rounded: "{rounded.md}"
    height: "40px"
  button-tonal:
    backgroundColor: "rgba(30, 78, 216, 0.08)"
    textColor: "{colors.accent-light}"
    rounded: "{rounded.md}"
    height: "32px"
  card-surface:
    backgroundColor: "{colors.surface-light}"
    textColor: "{colors.ink-light}"
    rounded: "{rounded.lg}"
    padding: "20px"
---

# Design System: Precision Studio Instrument

## Overview

**Creative North Star: "Precision Studio Instrument"**

This design system shapes the internal Persian RTL operations panel for a 3-person agency serving a 3D printing workshop. Every surface reads like a calibrated physical drafting tool: recessed mineral-alabaster canvas in Light mode, warm lifted graphite in Dark mode, architectural monochrome primary actions, quiet `tonal` inline row buttons, and restrained CAD Blueprint Cobalt accents reserved strictly for orientation, focus, and live progress.

All semantic tokens live inside Tailwind v4 (`@theme inline` + CSS custom properties + `@custom-variant dark (&:where(.dark, .dark *));`) in [index.css](file:///d:/Amir/3dprint-panel/src/index.css), eliminating ad-hoc hex values and fragile per-component `dark:` overrides.

**Key Characteristics:**
- Calibrated 4-plane surface separation legible on standard laptop monitors in both themes.
- 90/10 accent restraint: **single primary CTA discipline** — the top bar `+ ثبت سریع` uses an elevated architectural command surface with a cobalt `+` badge so each inner page's own `+ ... جدید` button owns primary visual focus; inline row actions use quiet `tonal` cobalt-tinted styling; CAD Blueprint Cobalt is reserved strictly for active states, links, focus rings, and live progress.
- Bespoke 3D-printing workshop identity: **Sapphire Optical Kinetic member medallions** (nested `<g>` motion, cabochon glass chambers, zero `<feGaussianBlur>`, `useId()` gradient safety), custom nozzle/layer brand mark, build-plate dot grid, and **mechanically synchronized 10-second 5-layer isometric 3D-printer centerpiece** (`--motif-*` CSS variables).
- Native browser chrome theming (`color-scheme`, `<select>`, `<option>`, `<input>`, scrollbars, selection, caret).
- Zero-flash standalone theme persistence (`ui-theme` in `src/services/session.ts`, hydrated synchronously in `src/main.tsx`).
- Strict Persian RTL logical CSS and `tabular-nums` alignment across every figure, currency, hour, count, and Jalali date.

## Colors

### Light Mode (Default — Mineral Alabaster, `color-scheme: light`)
- **Canvas / Rail / Recessed** (`#f3f2ee` / `#eae8e2` / `#eceae3`).
- **Surface / Subtle / Hover** (`#ffffff` / `#f7f6f2` / `#eceae3`).
- **Ink / Secondary / Muted** (`#181816` / `#4b4a45` / `#66655f`; all WCAG AA+).
- **Monochrome CTA** (`#181816` bg, `#faf9f6` ink) · **CAD Cobalt** (`#1e4ed8` fill, `#ffffff` ink = 6.7:1).
- **Printer Motif Tokens**: `--motif-plate` `#ebe8e0`, `--motif-plate-edge` `#cfc9bc`, `--motif-grid` `rgba(24,24,22,0.17)`, `--motif-stroke` `rgba(24,24,22,0.5)`, `--motif-accent` `#1e4ed8`, `--motif-amber` `#d97706`.

### Dark Mode (Deep Warm Graphite, `color-scheme: dark`)
- **Canvas / Rail / Recessed** (`#0e0e0d` / `#141412` / `#131311`).
- **Surface / Hover / Elevated** (`#1b1b18` with `1px` top inner specular rim / `#232320` / `#242420`).
- **Ink / Secondary / Muted** (`#f2f1ec` / `#b8b6ae` / `#94928a`; `muted` ≥ 5.2:1 on `#1b1b18`).
- **Monochrome CTA** (`#f2f1ec` bg, `#121210` ink) · **CAD Cobalt** (`#6b9bff` fill, `#0e1528` ink = 6.6:1).
- **Printer Motif Tokens**: `--motif-plate` `#22221e`, `--motif-plate-edge` `rgba(255,255,255,0.16)`, `--motif-grid` `rgba(255,255,255,0.14)`, `--motif-stroke` `rgba(242,241,236,0.52)`, `--motif-accent` `#6b9bff`, `--motif-amber` `#fbbf24`.

### Named Rules
**The 90/10 Accent Rule.** Primary CTAs stay architectural monochrome (`bg-cta text-cta-ink`). Inline row actions use quiet `tonal` styling.
**The Contrast Pair Rule.** Text on `bg-accent` always uses `text-accent-ink` (white in Light, `#0e1528` in Dark).
**The Unique SVG ID Rule.** Every `<linearGradient>` / `<radialGradient>` / `<clipPath>` inside repeatable SVG emblems uses React `useId()`.

## Typography

Bundled `@fontsource/vazirmatn` (`400`, `500`, `600`, `700`), zero Google Fonts CDN, zero `tracking-*` on Persian text.
- **Heading** (`600`, `16px–18px`, `1.3`) · **KPI Figure** (`600`, `26px`, `1.0`, `tabular-nums`) · **Body** (`400–500`, `14px`, `1.65`) · **Labels / Pills** (`500`, `11px–12px`, `tabular-nums`).

## Layout

- Fixed `256px` (`w-64`) start-edge sidebar rail on `lg+`, sticky translucent header (`bg-glass-header backdrop-blur-md`), shared `PAGE_CONTAINER` (`max-w-7xl px-4 sm:px-6 lg:px-8` anchored to inline-start).
- Mobile (`375px`): 5-slot bottom bar (`bg-glass-bar backdrop-blur-md`), `>=44px` touch targets, top-bar icon theme toggle, and `بیشتر` drawer.

## Elevation & Depth

- Two-layer ambient shadows (`--shadow-card`, `--shadow-card-hover`, `--shadow-elevated`) with `1px` top inner specular rim in Dark mode.
- Beveled keycap icon frames (`--shadow-keycap`).
- Cursor-reactive spotlight (`useSpotlight` + `.spotlight-surface`) gated under `@media (hover: hover) and (pointer: fine)` with zero React re-renders.

## Shapes

- Cards/Modals/Drawers: `rounded-xl` (`12px`). Controls/Inputs/Buttons: `rounded-lg` (`8px`). Segmented inner thumb: `rounded-md` (`6px`). Pills/Meters: `rounded-full`. Hairline `1px` borders only (no `border-s-4`).

## Components

- **Buttons (`buttonClass`)**: `primary` (monochrome page/modal CTAs), `tonal` (quiet cobalt-tinted inline row/card actions illuminating to `bg-cta` on hover), `secondary`, `ghost`, `danger`, `onDark`. The top bar `+ ثبت سریع` uses an elevated glass/surface command button with a cobalt `+` badge (`bg-elevated border-edge-strong`) to preserve single-CTA hierarchy on inner pages.
- **Studio Filter Chips (`ChipToggle`, Calendar `FilterPill`)**: Elevated surface (`bg-elevated border-accent-border shadow-card font-semibold text-ink`) with a crisp `6px` cobalt dot indicator—never loud solid-blue pills—harmonizing with the sliding `SegmentedControl`.
- **Calm Studio Emerald Checkboxes (`TaskCheckbox`, `ChecklistEditor`, `ShootingDayTab`)**: Refined low-glare emerald (`--check-bg`, `--check-border`, `--check-ink`) replacing neon-solid checked boxes, paired with `animate-check-pop`.
- **Unified Calm Kanban Standard (`stageTheme.ts`, `BoardColumns`, `PipelineBoard`, `SiteTicketBoard`)**: Neutral recessed column shells (`bg-rail/60 border-edge`), crisp `2px` top stage accent bar, subtle header-only stage tint, zero floating inter-column arrows, `pt-2.5` top list padding so `-3px` hover lift never clips card #1, and consistent Sapphire medallions + `tonal` advance buttons.
- **Sapphire Optical Kinetic Member Medallions (`UserAvatar.tsx`)**: Luxury cabochon glass medallions (deep jewel chambers in both Light & Dark modes, machined bezel, top glass specular crescent, diagonal hover sheen, cardinal watchmaker ticks at `>=32px`, compact `xs` `20px` size for Wiki footers). Zero `<feGaussianBlur>`; all gradients prefixed with `useId()`. Every animated `<g>` sets `transform-box: fill-box; transform-origin: center` with **nested `<g>` architecture** (outer idle animation, inner hover transform) so zero hover snap-back occurs:
  - `beik`: Sapphire Gyro-Aperture (orb + angled orbital calibration rings; `18s` idle gyro + `5s` pulse at `>=32px`; counter-rotating hover focus).
  - `davari`: Emerald Gyro-Lattice (wireframe isometric cube + suspended faceted crystal core; `5.5s` idle levitation at `>=32px`; hover lattice tilt).
  - `jahangiri`: Champagne Refractive Prism (crystal prism + incoming white ray + refracted golden beam; `6s` idle ray pulse at `>=32px`; hover prism lift).
- **Mechanically Synchronized 5-Layer 3D-Printer Centerpiece (`StudioMotifs.tsx`)**: `viewBox="0 0 280 185"`, theme-aware `--motif-*` CSS variables, 30° heated build plate with coordinate grid and twin vertical Z guide rails. Locked 10-second cycle: 5 stepped layers (`L1..L5` at exact `dy = -7px` offsets) reveal sequentially (`4–72%`) with amber thermal edge sheen cooling to cobalt precision lines, completed-part specular sweep (`74–90%`), soft dissolve (`91–100%`). Parent `<g class="printer-z-gantry">` steps vertically in exact `-7px` increments synchronized with nested child `<g class="printer-x-carriage">` carrying the printhead, nozzle, and molten bead. `.printer-bed-glow` brightens on `.hero-interactive:hover`. Hidden below `md`.
- **Universal App-Wide Card, Row & Quiet-Action Motion**:
  - `.studio-card-hover`: `-3px` lift (`220ms`, `@media (hover: hover)` gated) across Dashboard, Calendar Weekly, Content Kanban, Analytics platforms, Sales Pipeline & B2B Inbox, Site Support, Wednesday 5-min columns, and Knowledge Base.
  - `.studio-row-hover`: `3px` inline-start cobalt rail (`scaleY(0 → 1)`, `200ms`) across Dashboard triage rows, Calendar rows, Arrears/Reorder rows, and Wednesday rows.
  - `.quiet-action`: `opacity: 0.45` at rest on desktop fine pointers, illuminating to `1` on hover/focus-visible (always `1` on touch).
- **RTL-Safe Sliding Segmented Control (`SegmentedControl` in `ui.tsx`)**: Recessed `bg-recessed` track + floating lifted thumb (`seg-thumb`), measured via `getBoundingClientRect()` minus `border-inline-start` width (`ResizeObserver` + `document.fonts.ready`), sliding smoothly (`260ms` spring).
- **Pill Hierarchy (`StatusPill`)**: `variant="ghost"` for category tags, `variant="tonal"` for workflow stages, `isPulsing` crimson dot (`1.9s`) for overdue deadlines; muted slate-cobalt `شرکتی` track badge (`SalesPills.tsx`).
- **Progress Meters (`MeterBar`, `PlatformShareBar`)**: `10px` layered graduated track (`.meter-track-layered`, brightened dark track `#262622`) with `700ms` fill reveal (`.meter-fill-reveal`), `4.5s` shimmer sweep (`.meter-shimmer-sweep`) on published/completed segments, and crisp 45° diagonal 3D-infill hatch (`.meter-infill-hatch`) on in-progress segments.
- **Theme Toggle & Toast Countdown**: Unambiguous Sun ↔ Moon segmented toggle (`ThemeToggle.tsx` `rail` / `drawer` variants) + rotating `icon` variant (`320ms` `.theme-icon-swap`); GPU `scaleX(1 → 0)` auto-dismiss bar (`.toast-countdown-bar`) paused on hover/focus.
- **Global Slim Scrollbars & Crisp Input Borders (`index.css`, `ui.tsx`)**: `--scroll-thumb` / `--scroll-thumb-hover` (`6px` translucent rounded scrollbars via both `scrollbar-width: thin`, `::-webkit-scrollbar*`, and `::-webkit-scrollbar-button { display: none; }` to remove Windows arrows), `--input-border` / `--input-border-hover` calibrated in both `:root` and `.dark`, and clean `resize-none` on `TEXTAREA`.
- **Full-Bleed Slicer + Wireframe Login Stage (`LoginView.tsx`)**: Single unified full-viewport stage (`min-h-dvh relative overflow-hidden`) — Layer 1 concentric G-Code/Slicer topographic SVG contours + 3 stacked opacity-crossfaded member aura layers (`duration-500`); Layer 2 large rotating (`45s`) parametric twisted wireframe torus + vertical optical laser scan line (`.login-scan-line`, `.login-sculpture-spin`); Layer 3 centered frosted console (`backdrop-blur-xl`, pre-selected `بیک‌محمدلو`, brand lockup above card, Lock + Eye password toggle, `.login-cta-sheen` CTA with RTL `ArrowLeft`, borderless demo hint below card, centered footer version, `document.title = 'ورود | پنل عملیات'`).
- **Parametric Turbine 3D-Printer Hero (`StudioMotifs.tsx`)**: Closed gantry frame with top crossbeam + 5 rotated/faceted isometric turbine gear layers (`L1..L5`, `dy = -7px`), auto bed-leveling scan pulse (`.printer-bed-scan`), and 5-step layer progress dots etched along the bed rim.
- **Equal-Width RTL Segmented Control & Sculpted Badges (`ui.tsx`, `DashboardPage.tsx`, `UserAvatar.tsx`)**: `SegmentedControl` uses equal-width CSS Grid (`auto-cols-fr grid-flow-col`) so RTL labels never suffer `translateX` drift; `TabList` uses `focus-visible:ring-2` (keyboard only); Jahangiri's medallion uses a razor-sharp faceted champagne-gold crystal matching Daavari's cube line weight; Dashboard task rows use `28×28px` tinted glass `rounded-lg` category micro-badges.
- **Interactive Scroll-Animated Growth Charts (`ChannelGrowthTrend.tsx`)**: Full-width `h-12` pure-SVG charts (`useId()` area gradient, guarding `<2` points and flat series), one-time `IntersectionObserver` (`threshold: 0.2`) triggering `pathLength="100"` draw-in (`stroke-dashoffset: 100 → 0`, `120ms` stagger), plus RTL-safe hover crosshair (`getBoundingClientRect().left`) snapping to the nearest week and displaying exact date, count, and delta live.
- **Private Monitor Unified Color Map & Radar Grid (`StealthPmMonitor.tsx`)**: Identical non-colliding colors across Workload bar & Delay Radar (`محتوا` Cobalt, `فروش` Emerald, `سایت` Amber, `کار عمومی` Neutral Stone; `ظرفیت آزاد` quiet ghost pill), locked desktop grid (`minmax(0,1fr)_88px_132px_196px`) with `ps-3` breathing room.
- **Dashboard Team Pulse & Honest Quota (`DashboardPage.tsx`)**: Compact 3-row «نبض امروز تیم» card computed strictly from the already role-filtered `feed`; Reels quota meter softens `0`-published hatched fill and marks `هدف: ۴` explicitly.
- **Motion Choreography**: Explicit **longhand** animation properties (never shorthand overriding `animation-delay`), zero `transition-all`, hover lifts and RTL chevron glides (`-4px` inline-end) gated under `@media (hover: hover)`, full `prefers-reduced-motion: reduce` support:
  - Route/tab switch (`animate-view-in`): `420ms`, `20px` Y glide + fade (`key={tab}` on all 4 tabbed pages).
  - Card & row stagger (`animate-card-in`): `480ms`, `20px` Y + `0.975 → 1` scale, explicit inline `50ms–65ms` step stagger (synced KPI numeric settle `.kpi-figure-in` `380ms` at `+120ms`).
  - Modal (`animate-modal-in`): `300ms`, `translateY(16px) scale(0.92) → 1`; Popover `240ms`; Drawer/Sheet `340ms`; Toast `300ms`.

## Do's and Don'ts

### Do:
- **Do** use semantic classes (`bg-canvas`, `bg-rail`, `bg-surface`, `bg-elevated`, `bg-recessed`, `text-ink`, `text-ink-secondary`, `text-ink-muted`, `border-edge`, `bg-accent`, `text-accent-ink`) everywhere.
- **Do** use CSS logical properties only and `tabular-nums` on every KPI, currency, hour, count, and Jalali date.
- **Do** scope every repeatable SVG gradient/clipPath ID with React `useId()`.
- **Do** keep `localStorage` strictly inside `src/services/db.ts` and `src/services/session.ts` (including `ui-theme`).

### Don't:
- **Don't** use purple/indigo/violet gradients, decorative aurora glows, or glassmorphism spam on cards.
- **Don't** use thick colored side-stripe borders (`border-s-4`), `rounded-3xl`, `font-extrabold`/`font-black`, or `tracking-*` on Persian text.
- **Don't** use `transition-all`, shorthand `animation:` on staggered elements, or hardcoded static SVG `<defs>` IDs.
- **Don't** expose role names, `مدیر پروژه`, or any visible/bundle hint of the hidden PM monitor.
