# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Umamusume: Pretty Derby players (primarily Global, with JP data and art fallback where needed) who use uma.moe to find inheritance parents and support friends, manage veteran rosters and breeding lineages, simulate races and optimize builds, inspect Champions Meeting, Team Trials, and race replay analytics, plan timelines and carats, browse club and trainer rankings, and consult the Career Helper during runs.

## Product Purpose

Provide a fast, dense, mobile-first web analysis workspace that turns Umamusume game data and community records into actionable decisions. Success means players can search parents or supports, evaluate skills and builds, compare race telemetry, or weigh a Career Helper turn decision in seconds on anything from a 320px phone to a 1080p desktop without fighting wasted whitespace or slow loads.

## Positioning

Combines live trainer, inheritance, support-card, and club databases with a deterministic race simulator, HP calculator, build optimizer, 3D racecourse viewer, replay analyzer, competitive CM and Team Trials meta breakdowns, timeline and carat planning, Master Data SQL explorer, and live Career Helper guidance in one unified Svelte web app.

## Operating Context

Used on phones during casual play and on desktop monitors for deep build analysis, replay inspection, and side-by-side Career Helper decisions during a run. Supports dark mode (default) and light mode, local browser storage for calculators and rosters, and signed-in linked trainer accounts for profiles, veterans, and bookmarks.

## Capabilities and Constraints

- Svelte 5 + Vite TypeScript SPA with strict base-shell performance budgets (`<= 100 KiB` compressed JS, `<= 35 KiB` compressed CSS) enforced by `npm run check:budgets` and static SEO/AI-discovery verification via `npm run check:seo`.
- Dual-build browser compatibility (see `BROWSER_SUPPORT.md`): modern build targets Chromium 109 (Windows 7), Firefox 115 ESR, Safari 16.4, and iOS 16.4+, with a legacy compatibility build down to Chrome 64, Edge 79, Firefox 68, Safari 12.1, and iOS 12.2. Critical flows stay usable when newer CSS features (`:has()`, container queries, older Safari flex `gap`) are absent.
- Core domains: Home, Database (inheritance, support-card, and UQL search), Veterans and Lineage Planner, CM Data, Team Trials, Race Analysis and dual-view Race Replay (stage + course map), Simulator (Race Simulator, HP Calculator, Build Optimizer, Team Compare), Skill Explorer, Master Data SQL explorer, Gacha Simulator, 3D Racecourse Viewer, Timeline and Carat Planner, Clubs, Rankings, Activity, Statistics, Research, and Career Helper (in-run training offers, event effects, SP/skill decisions, and pre-race odds).
- Copy rules (see `AGENTS.md`): plain, direct game terminology with zero marketing fluff, no em dashes, no middots, and no prose semicolons, using a plain hyphen (`-`) for empty or missing values.

## Brand Commitments

- Name: `uma.moe` (lowercase wordmark).
- Dark-first, high-density analytical tool aesthetic with crisp tabular data, neutral rounded borders, zero AI-slop decoration, and consistent game-domain color semantics for stats, aptitudes, ranks, grades, distances, and spark types.
- Shared UI library under `src/components` (previewed at `/ui`) is mandatory for controls, dialogs, tables, charts, and chips.

## Evidence on Hand

- Route and feature catalog: `contracts/features.json` and `src/routes/route-manifest.ts`.
- Engineering structure and style conventions: `CONTRIBUTING.md` and `AGENTS.md`.
- Design rules and CSS token contract: `DESIGN.md`, `src/styles/tokens.css`, `src/styles/global.css`, and `src/components/`.
- Browser compatibility and startup error fallback: `BROWSER_SUPPORT.md` and `index.html`.
- Local development stack and demo dataset: `LOCAL_STACK.md`, `scripts/local-stack.mjs`, and `scripts/demo-data.ts`.
- Game portraits, support card art, and icons served from the configured asset origin (`src/lib/game-assets/art-links.ts`). Never fabricate stats, user quotes, testimonials, or unverified game rates.

## Product Principles

- Density with clarity: show real numbers, portraits, charts, and controls on one slim, balanced grid with no empty padding or wrapping labels.
- One control vocabulary: reuse `src/components` primitives everywhere so every database filter, simulator report, chart toolbar, and Career Helper panel behaves consistently.
- Dual-view parity and accuracy: keep replay stage and course-map overlays synchronized from shared state, and ground every recommendation in real game formulas or observed telemetry.
- Speed and reach: stay within base-shell JS/CSS budgets and keep core tools usable from 320px phones and Windows 7 browsers up to expanded desktop monitors.

## Accessibility & Inclusion

- Semantic landmarks, keyboard navigation across tabs, segmented controls, dialogs, tables, and menus, visible `:focus-visible` rings, `.sr-only` labels for icon-only controls, and full `prefers-reduced-motion: reduce` support.
