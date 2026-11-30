<script lang="ts">
  import { hpRemainingColor } from '@/lib/race/replay/race-display';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import HpChart from '@/components/charts/hp/HpChart.svelte';
  import {
    HP_MEDIAN_COLOR,
    HP_NEED_COLOR,
    type HpChartView
  } from '@/components/charts/hp/hp-chart';
  import { formatRate } from '../session-insights';
  import type { FocusedRace } from '../team/session-team-focus';
  import { buildSessionHpChart, type SessionHpChartData } from './session-uma-hp-band';
  import SessionUmaRecoveryCard from './SessionUmaRecoveryCard.svelte';
  import {
    average,
    median,
    recoveryScenarioKey,
    runConditions,
    shareOf,
    type RecoveryNaming,
    type UmaRun
  } from './session-uma-records';
  import { theme } from '@/stores/theme';

  interface Props {
    umaName: string;
    runs: UmaRun[];
    /** The races the runs come from, whose frames the chart is built from unless `chartFor` supplies it. */
    playerRaces?: FocusedRace[];
    neutralWin: number;
    courseDistance?: number;
    survivalTolerance: number;
    /** Builds the HP chart for the given runs when they do not come from recorded captures. */
    chartFor?: (runs: UmaRun[]) => SessionHpChartData | undefined;
    /**
     * Whether a scenario also tells runs apart by how many debuffs hit her and whether she rushed. A large batch
     * turns those into hundreds of near-identical scenarios, so it groups by her own recoveries alone.
     */
    scenariosCountDebuffs?: boolean;
    /** How many scenarios show before the list scrolls; every scenario shows when unset. */
    scenarioRows?: number;
    /** Names scenarios by their recovery skills, or by how many recoveries fired when a batch holds too many mixes. */
    scenarioNaming?: RecoveryNaming;
  }

  let {
    umaName,
    runs,
    playerRaces = [],
    neutralWin,
    courseDistance,
    survivalTolerance,
    chartFor,
    scenariosCountDebuffs = true,
    scenarioRows,
    scenarioNaming = 'skills'
  }: Props = $props();

  const scenarioKey = (run: UmaRun) =>
    recoveryScenarioKey(run, { includeDebuffs: scenariosCountDebuffs, naming: scenarioNaming });

  let chartView = $state<HpChartView>('full');
  let selectedScenarioKey = $state<string>();

  const activeScenarioKey = $derived(
    selectedScenarioKey && runs.some((run) => scenarioKey(run) === selectedScenarioKey)
      ? selectedScenarioKey
      : undefined
  );
  const activeRuns = $derived(
    activeScenarioKey ? runs.filter((run) => scenarioKey(run) === activeScenarioKey) : runs
  );

  const conditions = $derived(runConditions(survivalTolerance));
  const spurtShare = $derived(
    shareOf(
      activeRuns,
      conditions.find((item) => item.id === 'spurt')!
    )
  );
  const survivalShare = $derived(
    shareOf(
      activeRuns,
      conditions.find((item) => item.id === 'survived')!
    )
  );

  const avgCheckHp = $derived(average(activeRuns.map((run) => run.checkHp)));
  const avgRequiredHp = $derived(average(activeRuns.map((run) => run.requiredHp)));
  const spareValues = $derived(
    activeRuns.flatMap((run) => (run.spareHp === undefined ? [] : [run.spareHp]))
  );
  const avgSpareHp = $derived(average(spareValues));
  const spareRange = $derived.by(() => {
    if (spareValues.length < 2) return undefined;
    const low = Math.min(...spareValues);
    const high = Math.max(...spareValues);
    if (high - low < 10) return undefined;
    const fmt = (value: number) => `${value >= 0 ? '+' : ''}${Math.round(value)}`;
    return `${fmt(low)} to ${fmt(high)}`;
  });

  const avgDelay = $derived(average(activeRuns.map((run) => run.spurtDelay)));
  const medDelay = $derived(
    median(activeRuns.flatMap((run) => (run.spurtDelay === undefined ? [] : [run.spurtDelay])))
  );
  const showMedDelay = $derived(
    activeRuns.length > 1 &&
      avgDelay !== undefined &&
      medDelay !== undefined &&
      Math.abs(medDelay - avgDelay) >= 0.2
  );
  const spurtDelayed = $derived(avgDelay !== undefined && avgDelay >= 3);

  const avgFinishHp = $derived(average(activeRuns.map((run) => run.finishHp)));
  const avgFinishPercent = $derived(average(activeRuns.map((run) => run.finishHpPercent)));

  const skillHpSummary = $derived.by(() => {
    const netPerRun: number[] = [];
    let recoveries = 0;
    let drains = 0;

    for (const run of activeRuns) {
      let hasMeasuredDelta = false;
      let runNet = 0;
      for (const event of run.hpEvents) {
        if (event.kind === 'recovery') recoveries += 1;
        else drains += 1;
        if (event.hpDelta !== undefined) {
          runNet += event.hpDelta;
          hasMeasuredDelta = true;
        }
      }

      if (hasMeasuredDelta) netPerRun.push(runNet);
    }

    if (recoveries === 0 && drains === 0) return undefined;

    const avgNet = netPerRun.length > 0 ? average(netPerRun) : undefined;
    const count = Math.max(1, activeRuns.length);
    const parts: string[] = [];
    if (recoveries > 0) {
      const perRun = recoveries / count;
      parts.push(
        Number.isInteger(perRun)
          ? `${perRun} ${perRun === 1 ? 'rec' : 'recs'}`
          : `${perRun.toFixed(1)} rec`
      );
    }

    if (drains > 0) {
      const perRun = drains / count;
      parts.push(
        Number.isInteger(perRun)
          ? `${perRun} ${perRun === 1 ? 'drain' : 'drains'}`
          : `${perRun.toFixed(1)} drains`
      );
    }

    return { avgNet, note: parts.join(', ') };
  });

  const hasLineKeys = $derived(
    avgCheckHp !== undefined || avgRequiredHp !== undefined || spurtDelayed
  );
  const chartData = $derived(
    chartFor ? chartFor(activeRuns) : buildSessionHpChart(activeRuns, playerRaces, courseDistance)
  );
  const effectiveView = $derived<HpChartView>(
    chartView === 'spurt' && chartData?.decision ? 'spurt' : 'full'
  );
</script>

<section
  class="report-block report-card hp-report"
  aria-label="HP and spurt summary"
>
  <header class="section-heading">
    <h3>
      HP &amp; spurt
      {#if spurtShare}
        <small
          class:good={spurtShare.rate >= 80}
          class:bad={spurtShare.rate < 50}
        >
          {formatRate(spurtShare.rate)} full spurt
        </small>
      {/if}
      {#if activeScenarioKey}
        <small class="scope-note">
          {activeScenarioKey} ({activeRuns.length}/{runs.length})
        </small>
      {/if}
    </h3>
    {#if chartData?.decision}
      <SegmentedControl
        compact
        label="HP chart zoom"
        options={[
          { value: 'full', label: 'Full race' },
          { value: 'spurt', label: 'Last spurt' }
        ]}
        value={effectiveView}
        onchange={(next) => (chartView = next as HpChartView)}
      />
    {/if}
  </header>

  <div
    class="hp-overview"
    class:single={!chartData}
  >
    <dl
      class="report-facts hp-facts"
      class:has-keys={hasLineKeys}
      style:--hp-line={HP_MEDIAN_COLOR}
      style:--need-line={HP_NEED_COLOR}
    >
      {#if avgCheckHp !== undefined}
        <div>
          <dt>
            <i
              class="line-key hp-key"
              aria-hidden="true"
            ></i>
            HP at 2/3 check
          </dt>
          <dd>
            {Math.round(avgCheckHp).toLocaleString()}
            <small>HP</small>
          </dd>
        </div>
      {/if}
      {#if avgRequiredHp !== undefined}
        <div>
          <dt>
            <i
              class="line-key need-key"
              aria-hidden="true"
            ></i>
            Needed for full spurt
          </dt>
          <dd>
            {Math.round(avgRequiredHp).toLocaleString()}
            <small>HP</small>
          </dd>
        </div>
      {/if}
      {#if avgSpareHp !== undefined}
        <div>
          <dt>
            {avgSpareHp < 0 ? 'HP short' : 'HP spare'}
            {#if spareRange}
              <small>{spareRange}</small>
            {/if}
          </dt>
          <dd
            class:positive={avgSpareHp >= 0}
            class:negative={avgSpareHp < 0}
          >
            {avgSpareHp >= 0 ? '+' : ''}{Math.round(avgSpareHp).toLocaleString()}
            <small>HP</small>
          </dd>
        </div>
      {/if}
      <div>
        <dt>
          {#if spurtDelayed}
            <i
              class="line-key delay-key"
              aria-hidden="true"
            ></i>
          {/if}
          Spurt delay
          {#if showMedDelay && medDelay !== undefined}
            <small>med {medDelay.toFixed(1)} m</small>
          {/if}
        </dt>
        <dd
          class:positive={avgDelay !== undefined && !spurtDelayed}
          class:negative={spurtDelayed}
        >
          {avgDelay === undefined ? '-' : avgDelay.toFixed(1)}
          <small>{avgDelay === undefined ? '' : 'm'}</small>
        </dd>
      </div>
      <div>
        <dt>
          Full last spurt
          {#if spurtShare}
            <small>{spurtShare.held}/{spurtShare.measured}</small>
          {/if}
        </dt>
        <dd
          style:color={spurtShare
            ? hpRemainingColor(spurtShare.rate, $theme === 'dark')
            : undefined}
        >
          {spurtShare ? spurtShare.rate.toFixed(1) : '-'}
          <small>{spurtShare ? '%' : ''}</small>
        </dd>
      </div>
      <div>
        <dt>
          HP at finish
          {#if avgFinishPercent !== undefined && avgFinishHp !== undefined && avgFinishHp > 0}
            <small>{avgFinishPercent.toFixed(0)}% max</small>
          {/if}
        </dt>
        <dd
          class:positive={avgFinishHp !== undefined && avgFinishHp > 0}
          class:negative={avgFinishHp !== undefined && avgFinishHp <= 0}
        >
          {avgFinishHp === undefined ? '-' : Math.round(avgFinishHp).toLocaleString()}
          <small>{avgFinishHp === undefined ? '' : 'HP'}</small>
        </dd>
      </div>
      <div>
        <dt>
          {survivalTolerance > 0
            ? `Survived (≤${Math.round(survivalTolerance)}m)`
            : 'Finished with HP'}
          {#if survivalShare}
            <small>{survivalShare.held}/{survivalShare.measured}</small>
          {/if}
        </dt>
        <dd
          style:color={survivalShare
            ? hpRemainingColor(survivalShare.rate, $theme === 'dark')
            : undefined}
        >
          {survivalShare ? survivalShare.rate.toFixed(1) : '-'}
          <small>{survivalShare ? '%' : ''}</small>
        </dd>
      </div>
      {#if skillHpSummary && skillHpSummary.avgNet !== undefined}
        <div>
          <dt>
            HP from skills
            <small>{skillHpSummary.note}</small>
          </dt>
          <dd
            class:positive={skillHpSummary.avgNet > 0}
            class:negative={skillHpSummary.avgNet < 0}
          >
            {skillHpSummary.avgNet > 0 ? '+' : ''}{Math.round(
              skillHpSummary.avgNet
            ).toLocaleString()}
            <small>HP</small>
          </dd>
        </div>
      {/if}
    </dl>

    {#if chartData}
      <div class="hp-chart-host">
        <HpChart
          distance={chartData.distance}
          band={chartData.band}
          max={chartData.maxHp}
          decision={chartData.decision}
          exhaustedAt={chartData.exhaustedAt}
          events={chartData.events}
          view={effectiveView}
          height={176}
        />
      </div>
    {/if}
  </div>

  <SessionUmaRecoveryCard
    {umaName}
    {runs}
    {neutralWin}
    {survivalTolerance}
    countDebuffs={scenariosCountDebuffs}
    visibleRows={scenarioRows}
    naming={scenarioNaming}
    selectedKey={activeScenarioKey}
    onselect={(key) => (selectedScenarioKey = key)}
  />
</section>

<style>
  @import '../../race-analysis/diagnostics/diagnostics-section.css';
  @import '../../race-analysis/diagnostics/report-card.css';
  @import '../../race-analysis/diagnostics/report/report-section.css';
  @import '../../race-analysis/diagnostics/report/report-facts.css';
  @import './session-uma-hp-card.css';
</style>
