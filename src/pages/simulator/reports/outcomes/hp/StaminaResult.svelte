<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Icon from '@/components/Icon.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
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
  import { RUNAWAY_SKILL_ID } from '@/pages/competitive/race-analysis/replay/speed-up-check';
  import { percent as fmtPct } from '@/pages/competitive/race-analysis/simulation/win-rates/estimate-format';
  import SimulatorCoursePreview from '../../../courses/SimulatorCoursePreview.svelte';
  import type { CourseDebuff } from '../../../setup/hp/hp-debuffs';
  import type { DebuffMode, HpPlan, PlanMarker } from '../../../setup/hp/hp-plan';
  import type { StaminaResult } from '../../../simulator-repository';
  import type { SimulatorUma } from '../../../simulator-uma';
  import HpChart from '@/components/charts/hp/HpChart.svelte';
  import type { HpChartView } from '@/components/charts/hp/hp-chart';
  import HpAccuracy from './HpAccuracy.svelte';
  import HpBill from './HpBill.svelte';
  import HpFinishHistogram from './HpFinishHistogram.svelte';
  import HpIncludedTriggers from './HpIncludedTriggers.svelte';
  import HpCases from './HpCases.svelte';
  import { debufferCases, leadCases } from './hp-cases';
  import { hpLedger } from './hp-ledger';
  import {
    hpPhaseBudget,
    hpSpread,
    hpVerdict,
    lengthsText,
    percentOf,
    type HpRunner
  } from './hp-needed';
  import { signed, whole } from './hp-result';
  import { hpOptions, staminaForRate, TARGET_RATE } from './hp-targets';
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
    debuffMode = 'room',
    course,
    conditions,
    distance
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
    /** The counted HP debuffs, and what their counts mean. */
    debuffs?: Array<CourseDebuff & { count: number }>;
    debuffMode?: DebuffMode;
    course?: RaceCourse;
    /** The ground, weather and season the result ran in, as the simulator numbers them. */
    conditions?: Pick<HpRaceFacts, 'ground' | 'weather' | 'season'>;
    distance?: number;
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
  const missing = $derived(needed && runner ? Math.round(needed - runner.stamina) : undefined);
  const options = $derived(
    result && runnerWithDistance ? hpOptions(result, runnerWithDistance) : []
  );

  const lead = $derived(result && runnerWithDistance ? leadCases(result, runnerWithDistance) : []);
  const runaway = $derived(
    runner?.style === 'Oonige' || umaSkills.some((skill) => skill.skillId === RUNAWAY_SKILL_ID)
  );

  const frontStyle = $derived(runaway ? 'Runaway' : 'Front Runner');
  const debuffers = $derived(
    result && runnerWithDistance ? debufferCases(result, runnerWithDistance, runaway) : []
  );

  /** Average share of her maximum HP that debuffs took. */
  const debuffLoss = $derived.by(() => {
    const lost = result?.distribution?.debuff_hp_loss ?? [];
    if (!result || !lost.length) return 0;

    return (lost.reduce((sum, hp) => sum + hp, 0) / lost.length / result.max_hp) * 100;
  });

  /** With debuffs counted in the room, what they would take if every one hit her shows how many miss. */
  const debuffText = $derived.by(() => {
    const all = debuffs.reduce((sum, { count, percent }) => sum + count * percent, 0);
    const taken = 'debuffs take ' + debuffLoss.toFixed(1) + '% HP';

    return debuffMode === 'room' && all > debuffLoss
      ? taken + ' of the ' + all.toFixed(1) + '% in the room'
      : taken;
  });

  const outcomes = $derived(
    spread
      ? [
          { tone: 'enough', count: spread.enough, text: 'enough' },
          { tone: 'close', count: spread.close, text: 'short by under a length' },
          { tone: 'short', count: spread.short, text: 'short by more' }
        ].filter((outcome) => percentOf(outcome.count, spread.races) !== '0%')
      : []
  );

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
      debuffsHit: debuffMode === 'hit',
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
          from those races. Enough HP means a full spurt from the first check with HP left at the finish.
          What being short costs is measured against the same race with HP to spare.
        </p>
      </InspectPopover>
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
    <!-- One strip: does her HP last, what it costs when it does not, and the stamina that settles it. -->
    <div
      class="kpi-strip"
      role="status"
    >
      <div class={'kpi-cell wide ' + verdict.tone}>
        <span class="kpi-label">Enough HP</span>
        <strong class="kpi-value">
          {percentOf(spread.enough, spread.races)}
          <small>of races</small>
        </strong>
        <div
          class="split"
          aria-hidden="true"
        >
          {#each outcomes as outcome (outcome.tone)}
            <i
              class={outcome.tone}
              style:width={shareWidth(outcome.count, spread.races)}
            ></i>
          {/each}
        </div>
        <span class="kpi-sub">
          {outcomes
            .map((outcome) => percentOf(outcome.count, spread.races) + ' ' + outcome.text)
            .join(', ')}
        </span>
      </div>

      <div class="kpi-cell">
        <span class="kpi-label">When short</span>
        <strong class="kpi-value">
          {spread.lengthsLost ? '−' + lengthsText(spread.lengthsLost.p50) : 'Never short'}
        </strong>
        <span class="kpi-sub">
          {spread.lengthsLost ? 'A bad race −' + lengthsText(spread.lengthsLost.p90) + ', ' : ''}
          {spread.out
            ? 'runs out in ' + percentOf(spread.out, spread.races) + ' of races'
            : 'HP never runs out'}
        </span>
      </div>

      <div class="kpi-cell">
        <span class="kpi-label">Stamina for 8 in 10 races</span>
        <strong class="kpi-value">{needed ? whole(needed) : 'Needs recovery'}</strong>
        <span class="kpi-sub">
          {#if missing === undefined}
            Stamina alone cannot do it, she has <b>{whole(runner?.stamina)}</b>
          {:else if missing <= 0}
            She has <b>{whole(runner?.stamina)}</b>
          {:else}
            She has <b>{whole(runner?.stamina)}</b>
            and is
            <b>{whole(missing)}</b>
            short
          {/if}
        </span>
      </div>

      <div class="kpi-cell">
        <span class="kpi-label">Typical race</span>
        <strong class="kpi-value">{formatRaceTime(spread.time, 2)}</strong>
        <span class="kpi-sub">
          {[
            decision
              ? whole(decision.check) + ' HP at the spurt check, needs ' + whole(decision.need)
              : '',
            spread.fullSpurtSpeed ? 'full spurt ' + spread.fullSpurtSpeed.toFixed(2) + ' m/s' : '',
            debuffLoss >= 0.05 ? debuffText : ''
          ]
            .filter(Boolean)
            .join(', ')}
        </span>
      </div>
    </div>

    {#if lead.length || debuffers.length}
      <div class="hp-cases">
        {#if debuffers.length}
          <HpCases
            title="By debuffers in the race"
            note={'How she does against each number of debuffers among the 6 opponents' +
              (runaway && lead.length ? ', without another Runaway.' : '.')}
            heading="Debuffers"
            cases={debuffers}
            label={(rivals) => (rivals ? String(rivals) : 'None')}
          />
        {/if}
        {#if lead.length}
          <HpCases
            title="Alone in front or not"
            note={'Two ' +
              frontStyle +
              's fight for the lead early in the race, and that burns HP.'}
            heading="Rivals"
            cases={lead}
            label={(rivals) => (rivals ? 'Another ' : 'No other ') + frontStyle}
          />
        {/if}
      </div>
    {/if}

    <HpAccuracy {debuffMode} />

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

        {#if spread.enough < spread.races}
          <section
            class="options-card"
            aria-label="What would help"
          >
            <header class="card-head">
              <h3>What would help</h3>
              <span class="card-meta">Races with enough HP</span>
            </header>
            <table class="options-table">
              <caption class="sr-only">Share of races with enough HP after each change</caption>
              <tbody>
                {#each [{ label: 'As she is', share: spread.enough / spread.races }, ...options] as option, index (option.label)}
                  <tr class:now={index === 0}>
                    <th scope="row">{option.label}</th>
                    <td class="option-bar">
                      <i style:width={option.share * 100 + '%'}></i>
                    </td>
                    <td class="option-share">{fmtPct(option.share * 100)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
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
