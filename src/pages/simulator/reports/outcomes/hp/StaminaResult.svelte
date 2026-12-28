<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Icon from '@/components/Icon.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import FilterChip from '@/components/filters/FilterChip.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import {
    DISTANCE_NAMES,
    SURFACE_NAMES,
    TURN_NAMES,
    trackName,
    type RaceCourse
  } from '@/lib/game-data/racing/courses';
  import {
    loadSkillEffects,
    type SkillEffectAlternative
  } from '@/lib/game-data/skills/skill-effects';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import { formatRaceTime } from '@/lib/race/replay/race-display';
  import { percent as fmtPct } from '@/pages/competitive/race-analysis/simulation/win-rates/estimate-format';
  import SimulatorCoursePreview from '../../../courses/SimulatorCoursePreview.svelte';
  import type { CountedDebuff } from '../../../setup/hp/hp-debuffs';
  import type { HpPlan, PlanMarker } from '../../../setup/hp/hp-plan';
  import type { ForcedModes } from '../../../requests/stamina-request';
  import type { StaminaResult } from '../../../simulator-repository';
  import type { SimulatorUma } from '../../../simulator-uma';
  import HpChart from '@/components/charts/hp/HpChart.svelte';
  import type { HpChartView } from '@/components/charts/hp/hp-chart';
  import HpBill from './HpBill.svelte';
  import HpFinishHistogram from './HpFinishHistogram.svelte';
  import HpIncludedTriggers from './HpIncludedTriggers.svelte';
  import { decidingMode, forcedLabel, forcedList, type ForcedMode } from './hp-forced';
  import { hpLedger } from './hp-ledger';
  import { hpPhaseBudget, hpSpread, hpVerdict, type HpRunner } from './hp-needed';
  import { signed, whole } from './hp-result';
  import { spurtTargets, staminaForRate, TARGET_RATE } from './hp-targets';
  import { buildHpTriggers } from './hp-triggers';
  import { runningStyleValue, witActivationChance, type HpRaceFacts } from './hp-untriggered';

  let {
    result,
    raw = '',
    busy = false,
    pending = false,
    dirty = false,
    error = '',
    onretry,
    onrecalculate,
    blocked = '',
    runner,
    umaSkills = [],
    plan,
    markers = [],
    debuffs = [],
    course,
    conditions,
    distance,
    forced = {},
    onforce
  }: {
    result?: StaminaResult;
    raw?: string;
    busy?: boolean;
    pending?: boolean;
    dirty?: boolean;
    error?: string;
    onretry?: () => void;
    onrecalculate?: () => void;
    blocked?: string;
    runner?: HpRunner & { base?: number; wit?: number };
    umaSkills?: SimulatorUma['skills'];
    plan?: HpPlan;
    markers?: PlanMarker[];
    /** HP debuffs the other two teams brought. */
    debuffs?: CountedDebuff[];
    course?: RaceCourse;
    /** The ground, weather and season the result ran in, as the simulator numbers them. */
    conditions?: Pick<HpRaceFacts, 'ground' | 'weather' | 'season'>;
    distance?: number;
    /** What the shown races were made to have or to lack. */
    forced?: ForcedModes;
    /** Asks for the next state of a mode; `false` lifts what was forced. */
    onforce?: (mode: ForcedMode, keep?: boolean) => void;
  } = $props();

  let rawOpen = $state(false);
  let chartView = $state<HpChartView>('full');
  let skillCatalog = $state.raw(new Map<number, SkillData>());
  let skillEffects = $state.raw(new Map<number, SkillEffectAlternative[]>());

  const showsCourse = $derived(Boolean(distance) && (result !== undefined || markers.length > 0));

  const courseLabel = $derived(
    course
      ? [
          (SURFACE_NAMES[course.surface] ?? 'Unknown') +
            ' ' +
            course.distance.toLocaleString('en-US') +
            ' m',
          DISTANCE_NAMES[course.distance_type],
          TURN_NAMES[course.turn]
        ]
          .filter(Boolean)
          .join(', ')
      : ''
  );

  const runnerWithDistance = $derived(
    runner ? { ...runner, distance: runner.distance ?? distance } : undefined
  );
  const spread = $derived(
    result && runnerWithDistance ? hpSpread(result, runnerWithDistance) : undefined
  );
  const verdict = $derived(spread ? hpVerdict(spread) : undefined);
  const budget = $derived(result && distance ? hpPhaseBudget(result, distance) : undefined);
  const needed = $derived(
    result && runnerWithDistance
      ? staminaForRate(result, runnerWithDistance, TARGET_RATE)
      : undefined
  );
  const targets = $derived(
    result && runnerWithDistance ? spurtTargets(result, runnerWithDistance) : []
  );
  const deathImpact = $derived(spread?.deathImpact);
  const deciding = $derived(decidingMode(result));
  const reducedSpeed = $derived(
    spread?.spurtSpeed !== undefined &&
      spread.fullSpurtSpeed !== undefined &&
      spread.fullSpurtSpeed - spread.spurtSpeed >= 0.005
      ? spread.spurtSpeed
      : undefined
  );

  /** Her spurt speed, against a full spurt's when it falls short, her time and how often she rushed. */
  const typicalRace = $derived.by(() => {
    if (!spread) return '';

    const reduced = reducedSpeed === undefined ? '' : reducedSpeed.toFixed(2) + ' / ';
    return [
      spread.fullSpurtSpeed && reduced + spread.fullSpurtSpeed.toFixed(2) + ' m/s',
      formatRaceTime(spread.time, 2),
      spread.rushed && 'rushed ' + Math.round((spread.rushed / spread.races) * 100) + '%'
    ]
      .filter(Boolean)
      .join(', ');
  });

  const decision = $derived(
    result && result.check_hp[0] != null && result.spurt_calculation_distances[0] != null
      ? {
          at: result.spurt_calculation_distances[0]!,
          check: result.check_hp[0]!,
          need: result.full_spurt_need_hp[0]!,
          delayedStart:
            result.last_spurt_start_distance_m != null &&
            result.last_spurt_start_distance_m > result.spurt_calculation_distances[0]!
              ? result.last_spurt_start_distance_m
              : undefined
        }
      : undefined
  );

  const decisionShort = $derived(Boolean(decision && decision.check < decision.need));

  const raceFacts = $derived<HpRaceFacts | undefined>(
    course && runner && conditions
      ? {
          ...conditions,
          runningStyle: runningStyleValue(runner.style),
          distanceType: course.distance_type,
          surface: course.surface,
          rotation: course.turn,
          trackId: course.race_track_id,
          distance: course.distance
        }
      : undefined
  );

  const activationChance = $derived(
    runner?.wit ? witActivationChance(runner.wit, runner.motivation) : undefined
  );

  const triggers = $derived(
    buildHpTriggers({
      result,
      umaSkills,
      markers,
      debuffs,
      plan,
      race: raceFacts,
      distance,
      catalog: skillCatalog,
      effects: skillEffects
    })
  );

  const ledger = $derived(result ? hpLedger(result, triggers.owned) : undefined);

  const spurtRecalcs = $derived(
    result && result.spurt_calculation_distances.length > 1
      ? result.spurt_calculation_distances.map((dist, idx) => ({
          distance: dist,
          time: result.spurt_calculation_times[idx],
          check: result.check_hp[idx],
          need: result.full_spurt_need_hp[idx],
          code: result.spurt_calculation_results[idx]
        }))
      : []
  );

  const shareWidth = (count: number, total: number) => (count / Math.max(1, total)) * 100 + '%';

  function spurtDecisionText(code: number | undefined): string {
    if (code === 1) return 'Full';
    if (code === 2) return 'Reduced';
    return 'None';
  }

  function formatLoss(lengths: number): string {
    return lengths < 0.05 ? '<0.1 L' : '−' + lengths.toFixed(1) + ' L';
  }

  onMount(() => {
    void loadSkills()
      .then((skills) => (skillCatalog = skills))
      .catch(() => {});
    void loadSkillEffects()
      .then((effects) => (skillEffects = effects))
      .catch(() => {});
  });
</script>

<div
  class="hp-output"
  aria-busy={busy}
>
  <header class="top">
    <div class="top-title">
      <h2>Result</h2>
      <InspectPopover
        label="About HP calculation"
        openOnHover
      >
        {#snippet trigger()}<InfoIcon />{/snippet}
        <p class="about-hp">
          Simulates {(spread?.races ?? 1000).toLocaleString('en-US')} full races on this course. Each
          one has eight new rivals with her stats and random skills that work here, in running styles
          as common as in Champions Meetings. Pace up, pace down, rushing, position fights and duels come
          from those races. A full spurt is one at top speed from the first check to the finish. Death
          impact is measured against the same race with HP to spare. Click Position fight or Rushed under
          Skills & triggers to race only without it, then only with it.
        </p>
      </InspectPopover>
      {#each forcedList(forced) as { mode, happens } (mode)}
        <span class="forced">
          <FilterChip
            label={forcedLabel(mode, happens)}
            selected
            removable
            onclick={() => onforce?.(mode)}
            onremove={() => onforce?.(mode, false)}
          />
        </span>
      {/each}
      {#if dirty && onrecalculate && !error}
        <Button
          size="sm"
          variant="primary"
          icon="refresh"
          onclick={onrecalculate}
        >
          Recalculate
        </Button>
      {:else if pending && result && !error}
        <span class="updating">Updating…</span>
      {/if}
    </div>
    {#if result && raw}
      <Button
        size="sm"
        variant="ghost"
        onclick={() => (rawOpen = true)}
      >
        Raw data
      </Button>
    {/if}
  </header>

  {#if error && !busy}
    <div
      class="status-banner bad"
      role="status"
    >
      <p class="status-title">
        <Icon
          name="warning"
          size={16}
        />Couldn’t calculate
      </p>
      <p class="status-detail">{error}</p>
      {#if onretry}
        <Button
          size="sm"
          variant="secondary"
          icon="refresh"
          onclick={onretry}
        >
          Try again
        </Button>
      {/if}
    </div>
  {:else if !result || !spread || !verdict}
    <div
      class="status-banner"
      role="status"
    >
      <p class="status-title">
        {busy ? 'Simulating 1,000 races…' : 'Ready to calculate'}
      </p>
      <p class="status-detail">
        {blocked ||
          (busy
            ? 'Checking full spurt rate, exhaustion impact, and skill triggers.'
            : 'Press Calculate HP to simulate 1,000 races against changing rivals.')}
      </p>
    </div>
  {:else}
    <!-- Single slim KPI strip: full spurt, exhaustion length loss, stamina needed, spurt check & speed. -->
    <div
      class="kpi-strip"
      role="status"
    >
      <div class={'kpi-cell ' + verdict.tone}>
        <span class="kpi-label">Full spurt</span>
        <strong class="kpi-value">{Math.round((spread.full / spread.races) * 100)}%</strong>
        {#if spread.races > 1}
          <div
            class="split"
            aria-hidden="true"
          >
            <i
              class="full"
              style:width={shareWidth(spread.full, spread.races)}
            ></i>
            <i
              class="reduced"
              style:width={shareWidth(spread.reduced, spread.races)}
            ></i>
            <i
              class="none"
              style:width={shareWidth(spread.none, spread.races)}
            ></i>
          </div>
        {/if}
        <span class="kpi-sub">
          {#if deciding}
            {deciding}
          {:else if spread.races === 1}
            {spread.full ? 'Full speed' : spread.reduced ? 'Reduced spurt' : 'No spurt'}
          {:else}
            {[
              spread.full.toLocaleString('en-US') + ' full',
              spread.reduced ? spread.reduced.toLocaleString('en-US') + ' reduced' : '',
              spread.none ? spread.none.toLocaleString('en-US') + ' none' : ''
            ]
              .filter(Boolean)
              .join(', ')}
          {/if}
        </span>
      </div>

      <div class={'kpi-cell ' + (deathImpact ? deathImpact.tone : 'good')}>
        <span class="kpi-label">Death impact</span>
        <strong class="kpi-value">
          {deathImpact ? formatLoss(deathImpact.lengthsLost.p50) : '0 L'}
        </strong>
        <span class="kpi-sub">
          {#if deathImpact}
            Ran out {Math.round(deathImpact.rate)}%, {Math.round(
              deathImpact.remainingM.p50
            ).toLocaleString('en-US')} m left{#if deathImpact.tone === 'good'}
              <span>(minor)</span>
            {/if}
          {:else}
            Never runs out, median <b>{signed(spread.finish.p50)} HP</b>
          {/if}
        </span>
      </div>

      <div class="kpi-cell">
        <span class="kpi-label">Stamina needed</span>
        <strong class="kpi-value">{needed ? '≈ ' + whole(needed) : 'Needs recovery'}</strong>
        <span class="kpi-sub">
          {#if needed}
            Full spurt in {fmtPct(TARGET_RATE * 100)}, has
            <b>{whole(runner?.stamina)}</b>
          {:else}
            Has <b>{whole(runner?.stamina)}</b>
          {/if}
        </span>
      </div>

      <div class="kpi-cell">
        <span class="kpi-label">Spurt check &amp; speed</span>
        <strong class="kpi-value">
          {#if decision}
            <span class:num-bad={decisionShort}>{whole(decision.check)}</span>
            <small>/ {whole(decision.need)} HP</small>
          {:else}
            {formatRaceTime(spread.time, 2)}
          {/if}
        </strong>
        <span class="kpi-sub">
          {typicalRace}{#if result.wasted_recovery_hp >= 1}
            <span class="num-warn">, overheal {whole(result.wasted_recovery_hp)}</span>
          {/if}
        </span>
      </div>
    </div>

    <!-- Side-by-side workspace matching Replay Diagnostics' DiagnosticsHp layout. -->
    <div class="hp-workspace">
      <div class="hp-visuals">
        {#if distance && showsCourse}
          <section class="course-card">
            {#if course}
              <header class="course-head">
                <SimulatorCoursePreview
                  {course}
                  compact
                />
                <span>
                  <strong>{trackName(course.race_track_id)}</strong>
                  {courseLabel}
                </span>
                <div class="course-head-right">
                  {#if decision}
                    <span class="check-badge">
                      Check {Math.round(decision.at).toLocaleString('en-US')} m
                    </span>
                    <SegmentedControl
                      compact
                      label="HP chart zoom"
                      options={[
                        { value: 'full', label: 'Full race' },
                        { value: 'spurt', label: 'Last spurt' }
                      ]}
                      value={chartView}
                      onchange={(next) => (chartView = next as HpChartView)}
                    />
                  {/if}
                </div>
              </header>
            {/if}
            <HpChart
              {distance}
              events={triggers.courseEvents}
              band={result?.distribution?.hp_band}
              max={result?.max_hp}
              {decision}
              exhaustedAt={result?.exhausted_at?.distance_m}
              view={chartView}
              stale={pending}
              height={204}
            />
          </section>
        {/if}

        <HpFinishHistogram {result} />
      </div>

      <div class="hp-ledger">
        {#if ledger}
          <HpBill
            {ledger}
            {budget}
            median={Boolean(result.distribution)}
          />
        {/if}

        {#if targets.length || deathImpact}
          <section
            class="targets-card"
            aria-label="Full spurt targets"
          >
            <header class="card-head">
              <h3>{targets.length ? 'Full spurt targets' : 'Exhaustion impact'}</h3>
              {#if spread.fullSpurtSpeed}
                <span class="target-meta">
                  {#if reducedSpeed !== undefined}
                    Spurt speed <b>{reducedSpeed.toFixed(2)}</b>
                    /
                    <b>{spread.fullSpurtSpeed.toFixed(2)} m/s</b>
                  {:else}
                    Spurt speed <b>{spread.fullSpurtSpeed.toFixed(2)} m/s</b>
                  {/if}
                </span>
              {/if}
            </header>

            {#if targets.length}
              <table class="milestone-table">
                <caption class="sr-only">
                  Spurt speed, required HP or recoveries, and stamina for full spurt
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Full spurt</th>
                    {#if spread.fullSpurtSpeed}
                      <th scope="col">Spurt speed</th>
                    {/if}
                    <th scope="col">Requires</th>
                    <th scope="col">Stamina</th>
                  </tr>
                </thead>
                <tbody>
                  {#each targets as item (item.rate)}
                    <tr>
                      <th scope="row">{fmtPct(item.rate * 100)}</th>
                      {#if spread.fullSpurtSpeed}
                        <td class="target-speed">
                          {item.spurtSpeed !== undefined
                            ? item.spurtSpeed.toFixed(2) + ' m/s'
                            : spread.fullSpurtSpeed.toFixed(2) + ' m/s'}
                        </td>
                      {/if}
                      <td
                        class="target-req"
                        title="As recovery before the spurt check: 1 white = 1.5%, 1 gold = 5.5%"
                      >
                        <b>+{whole(Math.ceil(item.extraHp))} HP</b>
                        {#if item.recoveries}
                          <small>({item.recoveries})</small>
                        {/if}
                      </td>
                      <td class="target-stam">
                        {item.stamina === undefined ? '-' : whole(item.stamina)}
                        {#if item.stamina !== undefined && runner}
                          <small>(+{whole(Math.max(0, item.stamina - runner.stamina))})</small>
                        {/if}
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            {/if}

            {#if deathImpact}
              <div
                class={'death-strip ' + deathImpact.tone}
                class:with-border={targets.length > 0}
              >
                <span>
                  Runs out in <b>{Math.round(deathImpact.rate)}%</b>
                  of races ({Math.round(deathImpact.remainingM.p50).toLocaleString('en-US')} m left)
                </span>
                <strong class="death-loss">
                  {formatLoss(deathImpact.lengthsLost.p50)}
                  {#if deathImpact.lengthsLost.p90 - deathImpact.lengthsLost.p50 >= 0.15}
                    <small>(p90 {formatLoss(deathImpact.lengthsLost.p90)})</small>
                  {/if}
                </strong>
              </div>
            {/if}
          </section>
        {/if}

        {#if spurtRecalcs.length > 1}
          <Disclosure
            id="hp-spurt-recalcs"
            title="Spurt recalculations"
            description={spurtRecalcs.length + ' checks in median race'}
            compact
          >
            <table class="recalc-table">
              <thead>
                <tr>
                  <th scope="col">Distance</th>
                  <th scope="col">Check HP</th>
                  <th scope="col">Need HP</th>
                  <th scope="col">Decision</th>
                </tr>
              </thead>
              <tbody>
                {#each spurtRecalcs as step, idx (idx)}
                  <tr>
                    <td>{Math.round(step.distance).toLocaleString('en-US')} m</td>
                    <td
                      class:num-bad={step.check != null &&
                        step.need != null &&
                        step.check < step.need}
                    >
                      {whole(step.check)}
                    </td>
                    <td>{whole(step.need)}</td>
                    <td>{spurtDecisionText(step.code)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </Disclosure>
        {/if}
      </div>
    </div>
  {/if}

  {#if triggers.owned.length > 0 || triggers.extra.length > 0}
    <HpIncludedTriggers
      {triggers}
      {activationChance}
      {forced}
      {onforce}
    />
  {/if}
</div>

<Dialog
  bind:open={rawOpen}
  title="Raw simulator response"
  maxWidth="900px"
  maxHeight="90dvh"
>
  <pre>{raw}</pre>
  {#snippet actions()}
    <Button
      variant="secondary"
      onclick={() => (rawOpen = false)}
    >
      Close
    </Button>
  {/snippet}
</Dialog>

<style>
  @import './stamina-result.css';
</style>
