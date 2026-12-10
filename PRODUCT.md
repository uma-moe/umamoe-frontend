# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Umamusume: Pretty Derby players across Global and JP servers who use uma.moe to find inheritance parents and support friends, manage veteran rosters and breeding lineages, simulate Champions Meeting and Team Trials builds, inspect race replays and meta data, track release timelines and carats, and run a live career cockpit paired with the desktop companion.

## Product Purpose

Provide a fast, dense, mobile-first web workspace that replaces ad-hoc spreadsheets and fragmented lookup sites with live trainer search, deterministic race simulation, competitive telemetry, career planning, and real-time in-run career assistance. Success means players can answer a build, parent, spark, race, or turn decision in seconds on either a 320px phone or a 1080p desktop without fighting wasted whitespace or slow page loads.

## Positioning

Combines live trainer, veteran, and support-card indexing with a local-grade deterministic race simulator, 3D racecourse viewer, competitive CM and Team Trials analytics, and a live desktop companion bridge in one unified Svelte web app with no app install required for web tools.

## Operating Context

Used on phones during casual play and on desktop monitors side by side with the game window (including narrow companion docks and career-slot overlays). Supports both dark mode (default) and light mode, local browser storage for offline calculators, and verified trainer account sync for veterans, bookmarks, career plans, race schedules, and live companion telemetry.

## Capabilities and Constraints

- Svelte 5 + Vite TypeScript SPA with strict base-shell performance budgets (`<= 100 KiB` compressed JS, `<= 35 KiB` compressed CSS) verified by `npm run check:budgets` and static SEO/AI-discovery verification via `npm run check:seo`.
- Dual-build browser compatibility (see `BROWSER_SUPPORT.md`): modern build targets Chromium 109 (Windows 7), Firefox 115 ESR, Safari 16.4, and iOS 16.4+, with a legacy compatibility build down to Chrome 64, Edge 79, Firefox 68, Safari 12.1, and iOS 12.2. Critical flows must stay usable when newer CSS features (`:has()`, container queries, older Safari flex `gap`) are absent.
- Core domains: Database and friend search, Veterans and lineage planner, CM Data, Team Trials, Race Analysis and replays, Race Simulator, HP Calculator, Build Optimizer, Team Compare, Skill Explorer, Master Data SQL explorer, Gacha Simulator, 3D Racecourse Viewer, Timeline and Carat Planner, Clubs, Rankings, Activity, Research, and Companion (Career Helper, Planner, Setup, Runs, Sync).
- Copy style: plain, literal, functional game terminology with zero marketing fluff, no em dashes, no middots, and no prose semicolons (see `AGENTS.md`).

## Brand Commitments

- Name: `uma.moe` (lowercase wordmark).
- Dark-first, high-density analytical tool aesthetic with crisp tabular data, zero AI-slop decoration, and consistent game-domain color semantics for stats, aptitudes, ranks, grades, and spark types.
- Shared UI library under `src/components` (previewed at `/ui`) is mandatory for controls, dialogs, tables, charts, and chips.

## Evidence on Hand

- Route and feature catalog: `contracts/features.json` and `src/routes/route-manifest.ts`.
- Design rules and CSS token contract: `DESIGN.md`, `src/styles/tokens.css`, `src/styles/global.css`, and `src/components/`.
- Browser support and startup fallback contract: `BROWSER_SUPPORT.md` and `index.html`.
- Local development stack and demo dataset scripts: `LOCAL_STACK.md`, `scripts/local-stack.mjs`, and `scripts/demo-data.ts`.
- Game portraits, support card art, and icons served from the configured asset origin (`src/lib/game-assets/art-links.ts`). Never fabricate stats, user quotes, testimonials, or unverified game rates.

## Product Principles

- Density with clarity: show real numbers, portraits, and actionable controls on one clean grid without empty padding or wrapping labels.
- One control vocabulary: reuse `src/components` primitives everywhere so every tool, modal, and companion pane behaves identically.
- Speed and reach: stay within base-shell JS/CSS budgets and keep core tools usable from 320px phones and Windows 7 browsers up to wide desktop monitors.
- Grounded copy: communicate state, odds, and actions directly in player terminology without decorative chrome or backend leakage.

## Accessibility & Inclusion

- Semantic landmarks, keyboard navigation across tabs, segmented controls, dialogs, and menus, visible `:focus-visible` rings, `.sr-only` labels for icon-only controls, and full `prefers-reduced-motion: reduce` support.
