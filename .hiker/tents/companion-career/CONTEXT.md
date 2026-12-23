# Companion career state

This intent maps the implicit state machines behind `/companion/career` so
future changes keep the state vocabulary explicit.

## Invariant

The companion session tracks only whether a live career has finished.
`careerSession` is `none` until a `veterans.delta` frame records the live card
as a newly added veteran. That frame clears the whole live career, finish factors
included. The `finished` state blocks late frames of that career, and the first
frame of the next career (turn 0 or 1, or a packet with another run id) or a
clear returns the session to `none`.

Career model presence is inspected separately by `inspectLiveCareerPresence`.
`hasModel` drives `CareerHelperPanel` (turn or packet exists), `hasActivity`
drives `CompanionPage` (turn, non-static packet turn, or finish factors exist)
and `turnNumber` drives the header.

`CareerHelperPanel` renders one primary view: `prep`, `cockpit`, `final_buy` or
`spark_reroll`, selected by `selectCareerView` with precedence factors, final
buy, career and plan. Final buy preference, inspiration prompt, race preview
dismissal and Demo Mode each have their own state in the modules listed below.

## State machines

### `career_session`

| From | To | Trigger |
| --- | --- | --- |
| none | none | run frame or clear with no finished career |
| none | finished | `veterans.delta` adds the live card, including when only phase data or finish factors name the card |
| finished | finished | late frames of the finished card are rejected, factors keep updating |
| finished | none | next career run frame at turn 0 or 1, a packet with another run id, or a clear or stop |

The late-frame guard treats a frame as late when the session is finished, the
frame turn is above 1, and the card id is 0 or the finished career card. A
packet whose `single_mode_chara_id` differs from the finished run is never late.
Idle training delivers a whole career at its last turn, so two runs in a row with
the same trainee can only be told apart that way. Turn and phase frames carry no
run id, so they stay late until the first packet of the new run arrives.
The state is mirrored to standby tabs and `readCareerSessionState` falls back
to `none` for missing or malformed mirrored values.

### `career_view`

`selectCareerView` in `src/pages/companion/career/career-view.ts` resolves the
view. Demo Mode can move directly between any views, including `spark_reroll`
to `final_buy` when the demo page switches from Sparks to Finish and the
factors view clears while the finish demo opens.

| View | Condition |
| --- | --- |
| spark_reroll | `activeFactorsView` is set (live factors or sample sparks demo) |
| final_buy | `isEndBuyOpen` from `selectCareerFinalBuyView` |
| prep | no career model or no SP plan |
| cockpit | otherwise |

### `final_buy`

`transitionCareerFinalBuy` stores the preference plus run observations
(`reachedPreComplete`, observed phase, home packet key). The visible view is
selected from that state and the current conditions.

| From | To | Trigger |
| --- | --- | --- |
| auto | manual | Final Buy button pressed while the screen is closed |
| auto, manual | dismissed | Cockpit button pressed while the screen is open |
| auto, manual | auto | run reset, `training` phase, or a new home packet outside the end phases |
| auto, dismissed | auto | `pre_complete` entered, or `skills_shop` with a cleared dismissal |
| manual | manual | `pre_complete` or `skills_shop` keeps the manual open |
| dismissed | dismissed | `inspiration`, `complete`, or no phase reset keeps the dismissal |
| any | auto | run reset |

`pre_complete` also sets `reachedPreComplete`, which lets a later `skills_shop`
open automatically even before the last turn. It resets only on a new run. The
`open_auto` view requires a live career (not a demo), a career and SP plan, no
factors view, a phase other than `complete`, `auto` preference, and the end
condition (`pre_complete` or `skills_shop` on the last turn or after
`reachedPreComplete`).

The Final Buy button follows the open view and requires the career and SP
plan.

### `inspiration_prompt`

`transitionCareerInspiration` stores a per-turn dismissal set and an optional
selected turn. `selectInspirationPromptView` resolves `hidden`, `current` or
`selected`.

| From | To | Trigger |
| --- | --- | --- |
| hidden | current | career reaches turn 31 or 55 with that turn available and not dismissed |
| any | selected | user selects a history turn from the card or footer |
| current, selected | hidden | user dismisses the shown turn |
| any | hidden | run reset, current turn leaves 31 or 55, or no available turn matches |

A dismissed turn can still be selected from history. `run-reset` clears both
the dismissal set and the selection.

### `race_preview`

`transitionCareerRacePreview` stores either no dismissal or a dismissed
capture id. `selectCareerRacePreviewView` resolves `hidden`, `visible` or
`dismissed` from the panel being enabled and the active capture id. A different
capture shows even while an older capture id is still dismissed. Hiding the
panel and re-enabling it with the same dismissed capture moves `hidden` to
`dismissed`.

Dismissal clears when Demo Mode enables pre-race or launches a demo target.
`classifyCareerRacePreview` also hides a live preview whose turn differs from the
current career turn, so a preview never survives into the next turn.

### `pre_race_simulation`

| From | To | Trigger |
| --- | --- | --- |
| any | idle | preview missing, hidden, dismissed, stale, disabled or synthetic projected |
| any | scheduled | concrete `analyze` or `entry` field preview with a new job key and no immediate result |
| scheduled | running | debounce timer fires for the scheduled key |
| running | ready | analysis resolves for the running key |
| running | error | analysis rejects for the running key |
| any | ready | cached result or sample result is available immediately |
| any | error | concrete field is missing course metadata |
| running, scheduled, ready, error, idle, projected | settled | preview is `started` or a matching race result arrived |
| scheduled, running | scheduled | preview or simulation inputs change to a new job key |

The state is `preRaceSimulation` (`PreRaceAnalysisState`). `createPreRaceAnalysisJob`
keys a concrete field analysis by the preview fingerprint, course, style, target,
SP budget, Fast Learner, force-scan flag, and live skills and hints. Same-key
reconciles keep the existing state and never restart requests. Synthetic
`projected` previews classify as hidden, so they neither render a card nor run
requests until a real race screen emits an `analyze` or `entry` field. A matching
race result or started race settles the state, stops active requests and keeps
the latest result for the card. The runner effect watches only the active job
key, debounces by 120ms, aborts when the key clears or changes, and is cleaned up
on destroy.

### `career_demo`

`transitionCareerDemo` stores `off` or an active page discriminated by its page
options. `turn` owns `showEvent` and `showPreRace`, `finish` owns no options,
and `sparks` owns `rerollStage`. Switching pages resets the previous page's
options. Launching Demo Mode sets the target page and resets its options.
`exit` and a live career arriving return to `off`. The `sample` query
parameter maps through `careerDemoTargetFromSampleParam`.

## Code anchors

- `src/pages/companion/companion-career-session.ts`: `careerSession` state,
  `transitionCareerSession`, `isLateCareerSessionFrame`,
  `readCareerSessionState` for mirrored state, and `inspectLiveCareerPresence`.
- `src/pages/companion/companion-bridge.svelte.ts`: `careerSession` field,
  `#isLateFrameOfFinishedCareer`, `#handleVeteransAdded`, `#endFinishedCareer`,
  `#applyLiveTurn`, `#receiveLivePacket`, `#clearStaleRacePreview`, `stop`,
  `clearLiveCareer`, `#snapshotMirroredState`, `#applyMirroredState`.
- `src/pages/companion/companion-live-state.ts`: live payload types, including
  `LiveCareerPhaseName`, `LiveCareerPhasePayload` and `LiveCareerFactorsPayload`.
- `src/pages/companion/CompanionPage.svelte`: `liveCareerPresence`,
  `hasLiveCareer`, `careerCockpitActive` and `careerEndView`.
- `src/pages/companion/career/CareerHelperPanel.svelte`: `activeFactorsView`,
  `finalBuy`, `finalBuyView`, `isEndBuyOpen`, `careerView`, `inspiration`,
  `inspirationPrompt`, `racePreview`, `racePreviewView` and `demoState`.
- `src/pages/companion/career/career-final-buy.ts`: `CareerFinalBuyState`,
  `transitionCareerFinalBuy`, `selectCareerFinalBuyView`.
- `src/pages/companion/career/career-view.ts`: `selectCareerView`.
- `src/pages/companion/career/career-inspiration.ts`: `CareerInspirationState`,
  `transitionCareerInspiration`, `selectInspirationPromptView`.
- `src/pages/companion/career/career-race-preview.ts`: `CareerRacePreviewState`,
  `transitionCareerRacePreview`, `selectCareerRacePreviewView`.
- `src/pages/companion/career/pre-race-simulation.ts`: `classifyCareerRacePreview`,
  `createPreRaceAnalysisJob`, `reconcilePreRaceAnalysis`,
  `applyPreRaceAnalysisEvent`, selectors and the `pre_race_simulation_can_transition`
  machine interface.
- `src/components/game/CareerPreRaceCard.svelte`: started placeholder message
  when no automatic analysis is running.
- `src/pages/companion/career/career-demo.ts`: `CareerDemoState`,
  `transitionCareerDemo`, `selectCareerDemoPage`,
  `selectCareerDemoSparkStage`, `careerDemoTargetFromSampleParam`.

Each module has a sibling test file covering its reducer and selectors.

## Running the check

`npm run intent` runs `hiker check .hiker`. `hiker` is a Rust CLI and must be on
PATH, for example installed with `cargo install --path <hiker-repo>/crates/hiker`.

## Expressiveness boundary

- Most declared machines allow every pair of their states and record the state
  vocabulary and trigger rules in prose. `pre_race_simulation` rejects transitions
  into `running` from states other than `scheduled` and has no projected state
  because synthetic projected previews are ignored. Behavior is enforced by the
  module tests.
- Conditions such as turn numbers, card ids, phase names, factor presence and
  the SP plan existing live in the code and tests.
- The external game phase (`career.phase`: `training`, `pre_complete`,
  `skills_shop`, `inspiration`, `complete`) is reported by the capture, so its
  ordering is not declared as our machine. Only the view's reaction to it is.
- Demo Mode page switches reset the previous page's options instead of
  preserving hidden event, pre-race or reroll toggles across pages.
- Layout dialogs in `CompanionPage` (training display and widget editor) are
  outside this intent.
- No relation laws are declared. There is no dependency or mapping invariant
  beyond the machine state sets.
