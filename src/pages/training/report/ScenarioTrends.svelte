<script lang="ts">
  import { fitScenarioLogo } from '@/lib/game-assets/fit-scenario-logo';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import Card from '@/components/cards/Card.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import { statNames } from '../logs/compare';
  import { paceReport } from './pace';
  import YearChoices from './analytics/YearChoices.svelte';
  import CareerGains from './gains/CareerGains.svelte';
  import type { CareerGains as Gains } from './gains/career-gains';
  import RunChanges from './analytics/RunChanges.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { scenarioLogo, statIcon } from '@/lib/game-assets/art-links';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { fetchPaceScenarios, type PaceScenario } from '../turn-pace';
  import { formatTurnCalendarLabel, type AnalyzedTurnRow } from '../training-analysis';
  import {
    metricLabel,
    turnWindow,
    readings,
    runValue,
    trendPlot,
    turnMetrics,
    turnTrend,
    type TurnMetric
  } from './scenario-trends';

  interface Props {
    initial: number;
    turns: AnalyzedTurnRow[];
    runHref?: string;
    gains?: Gains;
  }

  let { initial, turns, runHref, gains }: Props = $props();

  type Trend = ReturnType<typeof turnTrend>;
  type Plot = ReturnType<typeof trendPlot>;

  const id = $props.id();
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
  const hasChoices = $derived(turns.some((row) => row.action !== 'unknown'));
  const series = {
    median: 'var(--accent-primary)',
    high: 'var(--accent-warning)',
    personal: 'var(--color-success)'
  };

  let scenario = $state('');
  let metric = $state<TurnMetric>('Stats');
  let cursor = $state<number>();
  let holdSelection = false;
  let width = $state(800);
  let year = $state('');
  let retry = $state(0);
  let request = $state<Promise<Map<number, PaceScenario>>>();

  function format(value?: number) {
    return value == null ? '-' : number.format(value);
  }

  function changeYear(value: string) {
    year = value;
    cursor = undefined;
    holdSelection = false;
  }

  function signed(value?: number) {
    return value != null && value > 0 ? '+' + format(value) : format(value);
  }

  function calendar(turn: number) {
    if (turn > 72) return 'Finals ' + (turn - 72);

    const { year, label } = formatTurnCalendarLabel(turn);
    return year + ' / ' + label;
  }

  function chooseMetric(value: string) {
    const next = turnMetrics.find((item) => item === value);
    if (!next) return;

    metric = next;
  }

  function nearest(values: Trend['values'], turn: number) {
    return values.reduce((best, row) =>
      Math.abs(row.point.turn - turn) < Math.abs(best.point.turn - turn) ? row : best
    );
  }

  function scrub(event: PointerEvent & { currentTarget: SVGSVGElement }, plot: Plot) {
    const offset = event.clientX - event.currentTarget.getBoundingClientRect().left;
    const candidate = Math.floor((offset - plot.left) / plot.stride) + plot.first;
    cursor = Math.max(plot.first, Math.min(candidate, plot.last));
  }

  function navigate(event: KeyboardEvent, trend: Trend, turn: number) {
    const index = trend.values.findIndex((value) => value.point.turn === turn);
    const last = trend.values.length - 1;
    const choices: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      PageUp: index + 12,
      PageDown: index - 12,
      Home: 0,
      End: last
    };
    const next = choices[event.key];
    if (next == null) return;

    event.preventDefault();
    holdSelection = true;
    cursor = trend.values[Math.max(0, Math.min(next, last))]?.point.turn;
  }

  $effect(() => {
    retry;
    const controller = new AbortController();
    request = fetchPaceScenarios(controller.signal);
    return () => controller.abort();
  });
</script>

{#if request}
  {#await request}
    <Spinner
      centered
      label="Loading turn statistics"
    />
  {:then pools}
    {@const available = Array.from(pools.values()).filter((item) => item.turns.size > 0)}
    {@const group = available.find((g) => g.id === (Number(scenario) || initial)) ?? available[0]}
    {#if group}
      {@const points = [...group.turns.values()].sort((a, b) => a.turn - b.turn)}
      {@const metrics = turnMetrics.filter((key) =>
        points.some((point) => readings(point, key).median != null)
      )}
      {@const run =
        initial === group.id && turns.length
          ? new Map(turns.map((row) => [row.turn, row]))
          : undefined}
      {@const range = turnWindow(points, metric, year)}
      {@const trend = turnTrend(range.points, metric, run)}
      {@const standings = run ? paceReport(turns, group).turns : undefined}
      {@const plot = trendPlot(trend, width, range.year)}
      {@const widest = trend.widest}
      {@const jump = trend.jump}
      {@const active = nearest(
        trend.values,
        cursor ?? trend.lastChange ?? trend.lastMeasured ?? plot.last
      )}
      {@const turn = active.point.turn}
      {@const row = run?.get(turn)}
      {@const pace = standings?.get(turn)}
      {@const personal = run !== undefined}
      {@const gap = personal ? active.delta : active.gap}

      {#if turns.length && group.id !== initial}
        <p class="missing-run">
          {#if available.some((item) => item.id === initial)}
            Choose {scenarioLabel(initial) ?? 'scenario ' + initial} to see your run.
          {:else}
            No turn benchmarks yet for {scenarioLabel(initial) ?? 'scenario ' + initial}.
          {/if}
        </p>
      {/if}

      <Card padding="sm">
        <ChartFrame
          {id}
          title="Training by turn"
          plain
          compact
          description={'Each point shows progress at the start of a turn. It includes at least 10 runs in this scenario across regions and modes. Training options vary by run. Stat pace ranks total stats. P90 is the top 10% cutoff for the selected metric. ' +
            (personal
              ? 'Each bar shows the change in your run from the start of that turn to the start of the next, including events and purchases. '
              : 'Where available, bars show the difference between P90 and the median. ') +
            'Click a turn to keep it selected or use the arrow keys to inspect it.'}
        >
          {#snippet titleActions()}
            <span class="scope">All regions and modes</span>
            {#if runHref && !run}
              <Button
                size="sm"
                variant="secondary"
                href={runHref}
              >
                Open run
              </Button>
            {/if}
          {/snippet}
          {#snippet actions()}
            <div
              class="selectors"
              onloadcapture={fitScenarioLogo}
            >
              {#if range.options.length > 1}
                <SegmentedControl
                  compact
                  label="Career year"
                  options={[
                    { value: '', label: 'All' },
                    ...range.options.map((label) => ({ value: label, label }))
                  ]}
                  value={range.year ?? ''}
                  onchange={changeYear}
                />
              {/if}
              <SelectField
                id="curve-scenario"
                disabled={available.length === 1}
                label="Scenario"
                hideLabel
                options={available.map((g) => ({
                  label: scenarioLabel(g.id) ?? 'Scenario ' + g.id,
                  value: String(g.id),
                  image: scenarioLogo(g.id)
                }))}
                value={String(group.id)}
                onchange={(value) => {
                  scenario = value;
                  metric = 'Stats';
                  changeYear('');
                }}
              />
              <SelectField
                id="curve-metric"
                label="Turn metric"
                hideLabel
                options={metrics.map((key) => ({ label: metricLabel(key), value: key }))}
                value={metric}
                onchange={chooseMetric}
              />
            </div>
          {/snippet}

          <div
            class="progression"
            bind:clientWidth={width}
          >
            <div class="readings">
              <div class="turn">
                <strong>T{turn} / {calendar(turn)}</strong>
                <span>{format(active.point.runs)} runs</span>
              </div>
              {#if personal}
                <div class="personal">
                  <span>This run</span>
                  <strong>{format(active.personal)}</strong>
                </div>
              {/if}
              <div class="median">
                <span>Median</span>
                <strong>{format(active.median)}</strong>
              </div>
              {#if active.high != null}
                <div class="high">
                  <span>P90</span>
                  <strong>{format(active.high)}</strong>
                </div>
              {/if}
              {#if personal || gap != null}
                <div
                  class:positive={personal && gap != null && gap > 0}
                  class:negative={personal && gap != null && gap < 0}
                  class:gap={!personal}
                >
                  <span>{personal ? 'vs median' : 'P90 gap'}</span>
                  <strong>{signed(gap)}</strong>
                </div>
              {/if}
            </div>

            <svg
              {width}
              height={plot.height}
              tabindex="0"
              role="slider"
              aria-label={metric + ' by career turn'}
              aria-valuenow={turn}
              aria-valuemin={plot.first}
              aria-valuemax={plot.last}
              aria-valuetext={'Turn ' +
                turn +
                ', ' +
                metricLabel(metric) +
                ' median ' +
                format(active.median) +
                (run
                  ? ', This run ' +
                    format(active.personal) +
                    ', versus median ' +
                    signed(active.delta)
                  : '') +
                (active.net == null
                  ? ''
                  : ', net change by turn ' + (turn + 1) + ' ' + signed(active.net)) +
                (active.high == null
                  ? ', P90 unavailable'
                  : ', P90 ' + format(active.high) + ', gap ' + signed(active.gap)) +
                ', ' +
                format(active.point.runs) +
                ' runs' +
                (pace ? ', stat pace P' + pace.rank : '')}
              onpointerdown={(event) => {
                holdSelection = true;
                event.currentTarget.setPointerCapture(event.pointerId);
                scrub(event, plot);
              }}
              onpointermove={(event) => {
                if (!holdSelection || event.buttons) scrub(event, plot);
              }}
              onpointerenter={() => (holdSelection = false)}
              onkeydown={(event) => navigate(event, trend, turn)}
            >
              {#each plot.phases as phase}
                {#if phase.width > 42}
                  <text
                    class="phase"
                    x={phase.center}
                    y={12}
                    text-anchor="middle"
                  >
                    {phase.name}
                  </text>
                {/if}
                {#if phase.left > plot.left}
                  <line
                    class="separator"
                    x1={phase.left}
                    x2={phase.left}
                    y1={plot.top}
                    y2={plot.bottom}
                  />
                {/if}
              {/each}
              {#each plot.scale.ticks as tick}
                <line
                  x1={plot.left}
                  x2={plot.right}
                  y1={plot.y(tick)}
                  y2={plot.y(tick)}
                />
                <text
                  x={plot.left - 7}
                  y={plot.y(tick) + 3}
                  text-anchor="end"
                >
                  {format(tick)}
                </text>
              {/each}
              {#each plot.lines as line}
                <path
                  d={line.path}
                  stroke={series[line.key]}
                  stroke-width={line.key === 'personal' ? 2.5 : 2}
                  stroke-dasharray={line.key === 'high' ? '5 3' : undefined}
                  fill="none"
                />
                {#each line.singles as single}
                  <circle
                    cx={single.x}
                    cy={single.y}
                    r="3"
                    fill={series[line.key]}
                  />
                {/each}
              {/each}
              {#if plot.hasBars}
                <text
                  x={plot.left - 7}
                  y={plot.bottom - 25}
                  text-anchor="end"
                  class:gap={!personal}
                >
                  {personal ? 'Change' : 'P90 gap'}
                </text>
                <text
                  x={plot.left - 7}
                  y={plot.bottom - 44}
                  text-anchor="end"
                >
                  {format(plot.upperBar)}
                </text>
                <text
                  x={plot.left - 7}
                  y={plot.bottom + 3}
                  text-anchor="end"
                >
                  {format(plot.lowerBar)}
                </text>
                <line
                  x1={plot.left}
                  x2={plot.right}
                  y1={plot.zero}
                  y2={plot.zero}
                />
                {#each trend.values as sample}
                  {@const value = sample[trend.barKey]}
                  {#if value != null && value !== 0}
                    {@const height = Math.abs(value) * plot.barScale}
                    {@const barWidth = Math.min(24, plot.stride * 0.8)}
                    <rect
                      class="bar"
                      class:selected={sample === active}
                      class:personal
                      x={plot.x(sample.point.turn) - barWidth / 2}
                      y={value > 0 ? plot.zero - height : plot.zero}
                      width={barWidth}
                      {height}
                    />
                  {/if}
                {/each}
              {/if}
              <line
                class="cursor"
                x1={plot.x(turn)}
                x2={plot.x(turn)}
                y1={plot.top}
                y2={plot.bottom}
              />
              {#each plot.lines as line}
                {@const value = active[line.key]}
                {#if value != null}
                  <circle
                    cx={plot.x(turn)}
                    cy={plot.y(value)}
                    r="4"
                    fill={series[line.key]}
                  />
                {/if}
              {/each}
              {#each plot.ticks as tick}
                <text
                  x={Math.min(plot.right - 5, plot.x(tick))}
                  y={plot.height - 5}
                  text-anchor="middle"
                >
                  T{tick}
                </text>
              {/each}
            </svg>

            {#if !run && widest && widest.gap > 0}
              <div class="jumps">
                <Button
                  size="sm"
                  variant="ghost"
                  onclick={() => (cursor = widest.turn)}
                >
                  Widest gap <strong>T{widest.turn}</strong>
                  {signed(widest.gap)}
                </Button>
                {#if jump}
                  <Button
                    size="sm"
                    variant="ghost"
                    title="Largest increase in the gap since the previous turn"
                    onclick={() => (cursor = jump.turn)}
                  >
                    Biggest rise <strong>T{jump.turn}</strong>
                    {signed(jump.change)}
                  </Button>
                {/if}
              </div>
            {/if}
          </div>
        </ChartFrame>
      </Card>

      {#if run}
        <Card padding="sm">
          <RunChanges
            {row}
            {runHref}
            sample={active}
            {metric}
            next={run.get(turn + 1)}
          />
        </Card>
      {/if}

      {@const horizontal = width >= 980}
      {@const benchmarks = metrics.map((key) => {
        const { median, high } = readings(active.point, key);
        const mine = runValue(row, key);
        const compared = run ? mine : high;
        const difference = median == null || compared == null ? undefined : compared - median;
        return { key, mine, median, high, difference };
      })}
      {@const measures = [
        ...(run ? [{ key: 'mine', label: 'This run' } as const] : []),
        { key: 'median', label: 'Median' },
        { key: 'high', label: 'P90' },
        { key: 'difference', label: run ? 'vs P50' : 'P90 gap' }
      ] as const}

      {#snippet metricButton(key: TurnMetric)}
        {@const stat = statNames.find((name) => name === key)}
        <Button
          size="sm"
          variant="ghost"
          ariaPressed={metric === key}
          onclick={() => chooseMetric(key)}
        >
          {#if stat}
            <img
              src={statIcon(stat)}
              width="16"
              height="16"
              alt=""
            />
          {/if}
          {metricLabel(key)}
        </Button>
      {/snippet}
      {#snippet reading(key: TurnMetric, measure: (typeof measures)[number]['key'], value?: number)}
        <td
          class:chosen={key === metric}
          class:personal={measure === 'mine'}
          class:median={measure === 'median'}
          class:high={measure === 'high'}
          class:p90={measure === 'high'}
          class:positive={run && measure === 'difference' && value != null && value > 0}
          class:negative={run && measure === 'difference' && value != null && value < 0}
        >
          {measure === 'difference' ? signed(value) : format(value)}
        </td>
      {/snippet}

      <Card padding="sm">
        <div class="turn-title">
          <strong>Start of turn {turn}</strong>
          {#if pace}
            <span class="rank">
              Stat pace <strong style:color={pace.color}>P{pace.rank}</strong>
            </span>
          {:else if !run}
            <span>Community benchmarks</span>
          {/if}
        </div>

        <table
          aria-label={'Benchmarks at turn ' + turn}
          class="metrics"
          class:horizontal
          class:comparing={run !== undefined}
        >
          <thead class="table-heading">
            <tr>
              <th scope="col">{horizontal ? 'Benchmark' : 'Metric'}</th>
              {#if horizontal}
                {#each metrics as key}
                  <th
                    scope="col"
                    class:chosen={key === metric}
                  >
                    {@render metricButton(key)}
                  </th>
                {/each}
              {:else}
                {#each measures as measure}
                  <th
                    scope="col"
                    class:p90={measure.key === 'high'}
                  >
                    {measure.label}
                  </th>
                {/each}
              {/if}
            </tr>
          </thead>
          <tbody>
            {#if horizontal}
              {#each measures as measure}
                <tr>
                  <th scope="row">{measure.label}</th>
                  {#each benchmarks as point}
                    {@render reading(point.key, measure.key, point[measure.key])}
                  {/each}
                </tr>
              {/each}
            {:else}
              {#each benchmarks as point}
                <tr>
                  <th
                    scope="row"
                    class:chosen={point.key === metric}
                  >
                    {@render metricButton(point.key)}
                  </th>
                  {#each measures as measure}
                    {@render reading(point.key, measure.key, point[measure.key])}
                  {/each}
                </tr>
              {/each}
            {/if}
          </tbody>
        </table>
      </Card>

      {#if run && gains}
        <CareerGains a={gains} />
      {/if}

      {#if group.phases?.length || (run && hasChoices)}
        <YearChoices
          phases={group.phases ?? []}
          turns={run ? turns : []}
        />
      {/if}
    {:else}
      <Card padding="sm">
        <EmptyState
          title="No turn samples available"
          description="Turn comparisons need at least 10 runs in the same scenario."
          icon="chart"
        />
        {#if runHref}
          <Button
            size="sm"
            variant="secondary"
            href={runHref}
          >
            Open run
          </Button>
        {/if}
      </Card>
    {/if}
  {:catch}
    <Card padding="sm">
      <div
        class="issue"
        role="status"
      >
        Turn benchmarks unavailable.
        {#if runHref}
          <Button
            size="sm"
            variant="secondary"
            href={runHref}
          >
            Open run
          </Button>
        {/if}
        <Button
          size="sm"
          onclick={() => retry++}
        >
          Retry
        </Button>
      </div>
    </Card>
  {/await}
{/if}

<style>
  @import './scenario-trends.css';
  @import '@/components/data/table-heading.css';
</style>
