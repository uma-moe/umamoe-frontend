---
name: uma.moe
description: Dense, dark-first Umamusume database, simulator, and live companion workspace.
colors:
  accent-primary: "#64b5f6"
  accent-secondary: "#81c784"
  accent-warning: "#ffb74d"
  accent-error: "#e57373"
  accent-purple: "#ce93d8"
  accent-pink: "#f06292"
  button-primary-text: "#07121d"
  canvas: "#0a0a0a"
  surface-secondary: "#121212"
  surface-control: "#141414"
  surface-card: "#161616"
  surface-overlay: "#1a1a1a"
  surface-panel: "#1e1e1e"
  surface-raised: "#2a2a2a"
  text-primary: "#ffffff"
  text-secondary: "rgb(255 255 255 / 0.7)"
  text-muted: "rgb(255 255 255 / 0.5)"
  text-disabled: "rgb(255 255 255 / 0.3)"
  border-subtle: "rgb(255 255 255 / 0.06)"
  border-primary: "rgb(255 255 255 / 0.12)"
  border-secondary: "rgb(255 255 255 / 0.2)"
  border-strong: "rgb(255 255 255 / 0.3)"
typography:
  display:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(2rem, 5vw, 3rem)"
    fontWeight: 700
    lineHeight: 1.15
  headline:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 700
    lineHeight: 1
  caption:
    fontFamily: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.3
  mono:
    fontFamily: "'SFMono-Regular', Consolas, 'Liberation Mono', monospace"
    fontSize: "0.8125rem"
    fontWeight: 500
    lineHeight: 1.25
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
  pill: "999px"
spacing:
  space-1: "0.25rem"
  space-2: "0.5rem"
  space-3: "0.75rem"
  space-4: "1rem"
  space-5: "1.25rem"
  space-6: "1.5rem"
  space-8: "2rem"
components:
  button-primary:
    backgroundColor: "{colors.accent-primary}"
    textColor: "{colors.button-primary-text}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 1rem"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.surface-control}"
    textColor: "{colors.text-primary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 1rem"
    height: "44px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 1rem"
    height: "44px"
  input-field:
    backgroundColor: "{colors.surface-control}"
    textColor: "{colors.text-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 10px"
    height: "38px"
  filter-chip:
    backgroundColor: "{colors.surface-control}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "0 0.75rem"
    height: "36px"
  card-surface:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.lg}"
    padding: "1rem"
  badge-neutral:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "2px 9px"
    height: "24px"
---

# Design System: uma.moe

## Overview

**Creative North Star: "The Race Telemetry Workbench"**

uma.moe is a dense analysis tool for Umamusume players. Every screen, from a 320px phone to a 1080p desktop, stays slim with no vertical space that carries nothing and no line break that splits a value, a label, or a group of controls.

Never, ever use coloured-border cards. No card, tile, legend entry, or reading carries a coloured edge, stripe, or tinted border to mark its series, style, or status. A series shows its colour through its own swatch, the tinted checkbox, a dot, or the line itself. Never put a coloured border on anything rounded. No rounded card, group, chip, tag, tile, portrait, or button gets a coloured outline, ring, underline, or inset-shadow edge, whether it marks a team, a series, a style, or a selection. Colour lives in a dot, a swatch, or a fill, and borders on rounded shapes stay the neutral border tokens.

Never asymmetric, never padded out. Layouts are balanced so paired controls, columns, and groups mirror each other in size and spacing, and a control set never trails off with one odd item on its own row or side. Leave no empty space that carries nothing and no padding beyond what the content needs to read because dense and even beats airy.

**Key Characteristics:**
- Dark-first monochrome charcoal surfaces with crisp hairlines and light-theme parity in `src/styles/tokens.css`.
- High data density with single-line tabular numbers, compact toolbars, and matched control heights.
- Strict reuse of the shared Svelte component library under `src/components` (previewed at `/ui`).
- Colour reserved for interactive focus, semantic status, and canonical game attributes (stats, ranks, aptitudes, grades, sparks) inside fills, dots, and tinted checkboxes rather than borders.

## Colors

A dark monochrome surface ladder paired with a clear sky-blue primary action accent and calm semantic status colours, defined canonically in `src/styles/tokens.css` (with full `:root[data-theme='light']` counterparts).

### Primary
- **Track Sky** (`--accent-primary`): Primary buttons, links, active tab and segment fills, focus outlines, and Speed stat identity. Uses deep ink (`--button-primary-text`) on filled primary actions for high contrast.

### Secondary
- **Turf Sage** (`--accent-secondary` / `--accent-success`): Positive deltas, owned or verified states, Wit stat identity, and secondary brand accent.

### Tertiary
- **Amber Warning** (`--accent-warning`): Caution banners, stale roster notices, Power stat identity, and lineage highlights.
- **Crimson Error** (`--accent-error`): Validation failures, destructive actions, and Stamina/danger indicators.
- **Guts Violet** (`--accent-purple`) and **Pink Spark** (`--accent-pink`): Game-domain semantics for Guts, aptitude/pink sparks, and grandparent lineage.

### Neutral
- **Obsidian Canvas** (`--bg-primary` / `--color-canvas`): Page backdrop.
- **Charcoal Chrome** (`--bg-secondary`, `--factor-field-bg`, `--component-bg`): Navigation bars, recessed inputs/controls, and flat card surfaces.
- **Elevated Slate** (`--surface-overlay`, `--bg-tertiary`, `--bg-quaternary`): Popovers, dialogs, dropdown panels, and hover fills.
- **Pure Ink and Alpha Tiers** (`--text-primary`, `--text-secondary`, `--text-muted`, `--text-disabled`): Four-step white text hierarchy on dark surfaces, flipping to deep slate (`#111827` down to `#64748b`) in light mode.
- **Neutral Hairlines** (`--border-subtle`, `--border-primary`, `--border-secondary`, `--border-strong`): Translucent white strokes separating cards, tables, and controls without introducing hue noise.

### Named Rules
**The Neutral Rounded Border Rule.** Borders on rounded shapes stay on the neutral border tokens. Communicate series, status, or team identity through a tinted fill, a dot, or a tinted checkbox, never a coloured outline or side stripe.

**The Game Semantics Rule.** Stat, aptitude, rank, grade, and spark colours (`--stat-*`, `--rank-*`, `--aptitude-*`, `--grade-*`, `--distance-*`) live in `src/styles/tokens.css` and are reused consistently across tables, charts, simulator outputs, and companion panels.

## Typography

**Display Font:** Inter (with `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`)
**Body Font:** Inter (with `-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`)
**Label/Mono Font:** SFMono-Regular (with `Consolas, 'Liberation Mono', monospace`)

**Character:** Utilitarian geometric sans tuned for compact labels and high-contrast scanning, paired with crisp monospace numerals for IDs, timings, and code-like outputs.

### Hierarchy
- **Display** (700, `clamp(2rem, 5vw, 3rem)`, 1.15): Hero headings on landing or home surfaces only.
- **Headline** (700, `1.5rem`, 1.2): Page titles inside `.page-header h1`.
- **Title** (600, `1rem`, 1.2): Section and card headings, always balanced and on one line with adjacent toolbar controls.
- **Body** (400, `0.875rem` desktop / `0.875rem` mobile with `1rem` base, 1.5): Readable prose and descriptions, capped around 70ch in headers.
- **Label** (700, `0.8125rem`, 1.0): Buttons, tabs, segmented switches, filter chips, and compact table cells.
- **Caption** (600, `0.6875rem`, 1.3): Badges, table metadata, chart ticks, and dense companion overlays.
- **Mono** (500, `0.8125rem`, 1.25): Trainer IDs, SQL/UQL queries, timings, and share codes.

### Named Rules
**The Single-Line Metric Rule.** Numbers, names, and control labels never wrap onto a second line. Apply `white-space: nowrap`, `font-variant-numeric: tabular-nums`, and ellipsis truncation in narrow columns instead of widening tables or wrapping labels.

## Layout

Shell breakpoints are guarded in tests (`src/styles/tokens.css`): mobile below 768px (6px gutter), compact desktop from 768px (24px gutter, 64px rail), and expanded desktop from 1800px (32px gutter, 240px rail). Page widths use normal (`1080px` content), wide (`1760px` content), and xl (`2184px` content).

- **One gutter on phones.** The page frame owns the only side gutter, sections do not add a second one, and cards use 8px inner padding below 768px.
- **Controls on the title row.** A section's controls sit on its title row. When they do not fit, secondary options collapse into a menu button beside the primary control instead of wrapping onto another row.
- **One row per control group.** Segmented controls, filters, and tab groups stay on one row from a 320px phone and the iPhone SE (375px) up by giving options short labels for phones, scrolling the group as a last resort with its cut-off side faded, or turning it into a select. Two related toggles share one row.
- **One line per table row.** Tables never stack rows into label and value cards. On phones a wide table scrolls sideways under a pinned identity column, such as a rank with a portrait, a skill chip, or a compact composition, that takes well under half of the visible width. Headings and cell values stay on one line, and a long name in a pinned column truncates with an ellipsis rather than widening the column or wrapping. A table that only just overflows fits instead with short headings for phones and equal columns rather than a scroll of a few pixels.
- **Readable detail panels.** A row's expanded detail fits the visible width, its controls sit above its tables, and those tables pin short row labels beside their values like any other table.
- **Charts take the space.** Charts fill their card in both directions, and a plot keeps only the margins its labels need. On very small screens, axis and track labels give way so the plot gets the width.
- **One toolbar per chart.** A chart's controls share its card's toolbar row with view switches first, then the zoom level and reset, then Expand at the right edge (icon-only in a narrow card). A touch phone pinches to zoom, so the zoom steps give way there and the gesture hint becomes the zoom buttons' tooltip rather than lengthening the row.
- **The legend is the toggle.** A chart's series toggles are its legend, a grid of tinted checkboxes split over two even rows on a phone (three and three, two and two) whose descriptions read out each series at the inspected point with no separate row of chips.
- **Tabs show where you are.** Tab groups that jump to page sections mark the section in view as active.
- **One control height per row.** Controls side by side share the control height of 32px on phones and the `--control-height` token (`38px`, or `28px` inside `.companion-shell`) elsewhere. An Expand or menu button is never taller or shorter than the switch beside it.
- **Controls look the same size.** In a toolbar, an icon button is a square of the control height, filled or outlined, and an outlined control's border is visible enough that its box reads as large as a filled one.
- **Settings popovers are even grids.** A popover of settings lays its fields out in equal columns with equal gaps, every field the same width, with no lone field or stray padding.

## Elevation & Depth

Dark mode is flat by default and separates hierarchy through subtle charcoal surface steps (`#0a0a0a` canvas, `#161616` cards, `#141414` recessed controls, `#1e1e1e` popovers) paired with neutral hairlines. Shadows are reserved for floating overlays (dropdowns, dialogs) and subtle hover lift on interactive cards, while light mode adds a soft resting card shadow (`--card-surface-shadow`) to lift white cards off the `#f3f5f8` canvas.

### Shadow Vocabulary
- **Card Hover** (`0 4px 12px rgb(0 0 0 / 0.2)`): Subtle lift on interactive card hover (`--card-surface-hover-shadow`).
- **Dropdown** (`0 8px 24px rgb(0 0 0 / 0.5)`): Popovers, autocomplete panels, and menus (`--shadow-dropdown`).
- **Dialog** (`0 20px 60px rgb(0 0 0 / 0.7)`): Modal `<dialog>` overlays (`--dialog-shadow`).
- **Focus Ring** (`0 0 0 2px rgb(var(--accent-primary-rgb) / 0.22)`): Paired with `2px solid var(--color-accent)` on `:focus-visible`.

### Named Rules
**The Flat-By-Default Rule.** Resting dark cards carry `--card-surface-shadow: none`. Reserve shadows for overlays, dropdowns, dialogs, and light-theme card separation.

## Shapes

Controlled, functional geometry across six radius steps (`--radius-xs` 4px, `--radius-sm` 6px, `--radius-md` 8px, `--radius-lg` 12px, `--radius-xl` 16px, `--radius-pill` 999px). Inputs, buttons, and segmented controls use 8px (`--radius-md`), cards and containers use 12px (`--radius-lg`), and badges and filter chips use full pills (`--radius-pill`). Every rounded shape keeps neutral border tokens.

## Components

Build from the UI library. Controls come from `src/components` (browse them at `/ui`): `Button`, `IconButton`, `ToggleButton`, `SegmentedControl`, `Checkbox`, `FilterChip`, `SelectField`, `TextField`, `Tabs`, `Badge`, `Banner`, `EmptyState`, `Dialog`, `Menu`, `ChartFrame`, `PlotZoomControls`, `DataTable`, and the rest. Never hand-draw a control the library already has, and instead size a library component for its feature with scoped `:global()` rules or extend the component itself.

Coloured toggles are tinted checkboxes. A toggle for a coloured category, such as a running style or a timeline event type, is the library `Checkbox` with `--color-accent` set to that colour.

### Buttons
Compact, legible actions with matched row heights (`Button.svelte`, `IconButton.svelte`).
- **Shape:** Medium rounded corners (8px, `--radius-md`), 1px border, bold `0.8125rem` label, 44px touch target default (`36px` `sm`, `32px`/`28px` on phones).
- **Primary:** Solid Track Sky fill (`--color-accent`) with deep ink text (`--button-primary-text`) and 16px horizontal padding (`--space-4`).
- **Secondary / Ghost / Danger:** Secondary uses recessed `--factor-field-bg` with `--factor-field-border`. Ghost stays transparent with a neutral hairline (`--factor-field-border`) so every action still reads as a button. Danger uses `--color-danger-soft` fill with `--color-danger` text.
- **Hover / Focus:** 150ms fast transition (`--duration-fast`), primary lightens via `color-mix`, secondary/ghost raise border to `--border-secondary`, focus shows `--focus-ring`.

### Segmented Control
Single-row compact radio switch (`SegmentedControl.svelte`).
- **Style:** Recessed `--factor-field-bg` track with 1px `--color-border`, 8px radius, 3px padding, and 2px internal gap.
- **State:** Active option switches to translucent accent fill (`rgb(var(--accent-primary-rgb) / 0.12)`) and accent text (`--color-accent`).

### Chips & Badges
Compact pills for filters and state readouts (`FilterChip.svelte`, `Badge.svelte`).
- **FilterChip:** Full pill (`--radius-pill`), 36px height, recessed `--factor-field-bg` with `--color-border`, shifting to `--color-accent-soft` fill and `--color-accent` text when selected, with optional split remove button.
- **Badge:** Compact 24px pill (`2px 9px` padding, `0.6875rem`, weight 750) across five tonal fills (`neutral`, `accent`, `success`, `warning`, `danger`) with zero border.

### Cards / Containers
Flat, crisp data frames (`.surface`, `--card-surface-*`).
- **Corner Style:** 12px radius (`--radius-lg`).
- **Background:** `--card-surface-bg` (`#161616` dark, `#ffffff` light).
- **Shadow Strategy:** None at rest in dark mode, subtle drop shadow in light mode.
- **Border:** 1px solid `--card-surface-border` (neutral only, never coloured).
- **Internal Padding:** 12px to 16px desktop (`--space-3` to `--space-4`), 8px below 768px.

### Inputs / Fields
Recessed dark controls aligned to `--control-height` (`TextField.svelte`, `SelectField.svelte`).
- **Style:** 38px height (`--control-height`), 8px radius, `--factor-field-bg` fill, 1px `--factor-field-border`, 14px text, optional prefix/suffix icon and custom numeric stepper.
- **Focus / Error:** Focus adds `--focus-ring` and `--factor-field-focus-border`. Invalid fields shift to `--color-danger-soft` fill and `--color-danger` text/border.

### Navigation
Persistent rail and top utility bar (`AppShell.svelte`, `NavigationTree.svelte`, `Tabs.svelte`).
- **Style:** 64px compact rail (240px expanded above 1800px), 60px top utility bar, and scrollable edge-faded single-row `Tabs` (`pills` or `underline`) that mark the active section in view.

## Do's and Don'ts

### Do:
- **Do** remove a control that cannot change anything useful for the data shown.
- **Do** keep explanations behind the info button and avoid adding hints, subtexts, or footnotes under titles.
- **Do** reuse `src/components` primitives and `src/styles/tokens.css` variables on every screen.
- **Do** keep paired controls at one shared height per row and one line per label or metric.

### Don't:
- **Don't** ever use coloured-border cards: no coloured left edge, stripe, or tinted outline on any card, tile, or legend.
- **Don't** put a coloured border, ring, underline, or inset-shadow edge on any rounded shape, and instead colour a dot or a fill.
- **Don't** hand-draw a button, toggle, chip, or checkbox, and always use the library component.
- **Don't** build asymmetric layouts, leave empty space, or add excessive padding.
- **Don't** use text-styled actions because every action is a button.
- **Don't** let a number, name, or control label wrap onto a second line.
