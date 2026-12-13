---
version: 1
slug: "nion-career-setup-careersetupshell-svelte-80877218"
primary_target: "src/pages/companion/career/setup/CareerSetupShell.svelte"
related_targets: ["src/pages/companion/career/CareerPlannerPanel.svelte"]
---

# Surface Brief: Companion Setup

- **Scope:** Companion Setup route (`/companion/setup` and `/companion/planner` alias) inside `uma.moe`.
- **Mode:** Operate (code-led, dock-first `640px` primary, scaling up to `1280px+` desktop).
- **Audience & Job:** Umamusume players managing reusable Support Decks, Skill Lists (with Distance/Style filters sorted by CM Data, matching Career Helper Core/Bonus/Block lists), Parent Spark targets, and Race Schedules, then composing optional Uma-specific loadouts by link (with Detach/Override) and arming them directly for live Career Helper assistance.
- **Constraints:** Works offline/signed-out via local library storage while syncing Uma plans and Race Schedules to backend when signed in, syncing Skill Lists live with Career Helper `spark-presets`, syncing Parent targets live with Career Helper `StoredSparkTargets`, and feeding planned races and stat targets into Career Helper. Uses real `uma.moe` `DataTable` / flat dense tables instead of card-wrapped row lists, neutral rounded borders only, single-line tabular values, zero forced empty boxes, and shared `src/components` primitives.

## Direction contract

THESIS: Loadout Binder replaces the monolithic trainee-locked planner with five independent, reusable setup libraries (Umas, Decks, Skills, Parents, Schedules) using one shared catalog-plus-sheet workbench grammar and authentic uma.moe dense tables instead of card-wrapped rows.

OWN-WORLD: Inherits uma.moe's flat obsidian and charcoal palette (`#0a0a0a`, `#121212`, `#141414`, `#161616`, `#1e1e1e`), 1px neutral hairlines, Track Sky (`#64b5f6`) active fills and buttons, game-domain stat and spark fills, Inter sans with tabular numerals, and `src/components` primitives including `DataTable plain compact`, `Tabs`, `SelectField`, `TextField`, `SegmentedControl`, `SkillChip`, `SparkItem`, and `RaceSchedule`.

STORY: The player opens Setup at 640px dock or desktop width, immediately sees their saved Uma combinations alongside independent Decks, Skills, Parents, and Schedules libraries, builds any standalone piece without needing an Uma or filling every field, links pieces into an Uma with one-click Swap, Edit Source, or Detach, and arms the setup so Career Helper live-tracks those exact Skills, Parents, Schedule races, and optional stat targets.

FIRST VIEWPORT: Top 5-tab bar (`Umas`, `Decks`, `Skills`, `Parents`, `Schedules` with item counts and server toggle) sits over a slim saved-loadout strip on 640px (becoming a 220px left binder catalog on desktop >= 1024px showing usage counts). The main sheet opens with the Uma identity bar and primary `Use in Career` / `Active in Career` action, followed by a flat tabular attachment ledger where unattached slots collapse to a single 42px row (`Link` + `New`) and populated slots render dense single-line previews; in Skills, Distance and Style toggles sit directly above a CM-data-ranked `DataTable` with inline Core/Bonus/Block toggles.

FORM: Loadout Binder, position 6 of 7 grounded candidates (dealt lead), seed:3c38a39ffe80e59d.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
