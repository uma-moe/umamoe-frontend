<script lang="ts">
  import { untrack, type Snippet } from 'svelte';
  import { innerHeight } from 'svelte/reactivity/window';
  import { statIcon } from '@/lib/game-assets/art-links';
  import { chanceLabel } from './rolls';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import PlotZoomControls from '@/components/charts/PlotZoomControls.svelte';
  import { PlotZoom, ZOOM_STEP } from '@/components/charts/plot-zoom.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import { metrics, statNames, signed, type Metric } from '../logs/compare';
  import { getParseTier } from '../training-analysis';
  import type { CareerStep } from './turns';
  import type { TurnPace } from './pace';
  import type { luckMoments } from './moments';
  import {
    friendshipBar,
    gainScale,
    graphPoints,
    seriesPath,
    turnTracks,
    type Series,
    type GraphPoint
  } from './turn-graph';

  interface Props {
    example: boolean;
    fullReport: boolean;
    scenario: string;
    steps: CareerStep[];
    active: number;
    pace: Map<number, TurnPace>;
    luck: ReturnType<typeof luckMoments>;
    switchView: Snippet;
    select: (turn: number) => void;
  }

  let { steps, example, fullReport, scenario, active, pace, luck, switchView, select }: Props =
    $props();
  const id = $props.id();
  const zoom = new PlotZoom({ x: true, y: false });
  const options = metrics.map((value) => ({
    value,
    label: value === 'Stats' ? 'All stats' : value
  }));
  const colors = {
    gain: 'var(--accent-primary)',
    mean: 'var(--accent-warning)',
    rank: 'var(--accent-purple)',
    luck: 'var(--color-success)'
  };
  let metric = $state<Metric>('Stats');
  let visible = $state({ gain: true, mean: true, rank: true, luck: true });
  let expanded = $state(false);
  let width = $state(800);
  let hovered = $state<number>();
  const points = $derived(graphPoints(steps, metric, pace, luck.boards));
  const series = $derived.by(() => {
    const labels: Record<Series, string> = {
      gain: metric === 'Stats' ? 'Stat gain' : metric + ' gain',
      mean: '5-turn avg',
      rank: 'Stat pace',
      luck: 'Friendship luck'
    };
    const keys: Series[] = ['gain', 'mean', 'rank', 'luck'];
    return keys
      .filter((key) => points.some((p) => p[key] !== null))
      .map((key) => ({ key, label: labels[key] }));
  });
  const enabled = $derived(series.filter((item) => visible[item.key]));
  const tracks = $derived(enabled.length ? enabled : series);
  const hasGain = $derived(tracks.some((item) => item.key === 'gain' || item.key === 'mean'));
  const hasRank = $derived(tracks.some((item) => item.key === 'rank'));
  const hasLuck = $derived(tracks.some((item) => item.key === 'luck'));
  const focus = $derived(hovered ?? active);
  const point = $derived(points[focus]);
  const step = $derived(steps[focus]);
  const first = $derived(points[0]?.turn ?? 1);
  const last = $derived(points.at(-1)?.turn ?? first);
  const domain = $derived(zoom.visible('x', first - 0.5, last + 0.5));
  const normalHeight = $derived(
    (width < 500 ? 216 : 270) + (hasGain && hasRank && hasLuck ? 76 : 0)
  );
  const height = $derived(
    expanded ? Math.max(270, (innerHeight.current ?? 720) - 250) : normalHeight
  );
  const scale = $derived(gainScale(points.map((p) => p.gain)));
  const left = $derived(hasGain && scale.ticks.some((n) => Math.abs(n) >= 1000) ? 48 : 34);
  const right = $derived(Math.max(left + 1, width - 8));
  const top = 23;
  const bottom = $derived(height - 24);
  const layout = $derived(turnTracks({ top, bottom, gain: hasGain, rank: hasRank, luck: hasLuck }));
  const percentileTracks = $derived(tracks.filter(({ key }) => key === 'rank' || key === 'luck'));
  const stride = $derived((right - left) / (domain.max - domain.min));
  const barWidth = $derived(Math.min(36, stride * 0.76));
  const firstRoll = $derived(points.find((sample) => sample.luck !== null)?.turn);
  const emptyStart = $derived(
    firstRoll === undefined ? 0 : Math.min(right, x(firstRoll - 0.5)) - left
  );
  const tickStep = $derived(
    [1, 2, 3, 4, 6, 8, 12, 24].find((step) => step * stride >= (fullReport ? 45 : 33)) ?? 24
  );
  const ticks = $derived.by(() => {
    const turns: number[] = [];
    for (let turn = Math.ceil(domain.min); turn <= domain.max; turn++) {
      if (
        (turn === 1 || turn % tickStep === 0) &&
        (turns.length === 0 || (turn - (turns.at(-1) ?? turn)) * stride >= 30)
      )
        turns.push(turn);
    }
    return turns;
  });
  const phases = $derived.by(() => {
    const ranges: { label: string; start: number; end: number }[] = [];
    for (const { row } of steps) {
      const previous = ranges.at(-1);
      if (previous && previous.label === row.phase) previous.end = row.turn + 0.5;
      else ranges.push({ label: row.phase, start: row.turn - 0.5, end: row.turn + 0.5 });
    }
    return ranges;
  });
  const paths = $derived(
    tracks.filter((track) => track.key !== 'luck').map(({ key }) => seriesPath(points, key, x, y))
  );
  const showDetail = $derived(
    hovered !== undefined && point && width > 530 && x(point.turn) >= left && x(point.turn) <= right
  );

  function x(turn: number) {
    return left + (turn - domain.min) * stride;
  }

  function y(key: Series, value: number) {
    const { rankBottom, rankTop, gainBottom, luckTop } = layout;
    if (key === 'rank') return rankBottom - ((rankBottom - rankTop) * value) / 100;
    if (key === 'luck') return bottom - ((bottom - luckTop) * value) / 100;

    return gainBottom - ((gainBottom - top) * (value - scale.min)) / (scale.max - scale.min);
  }

  function luckColor(value: number) {
    if (value === 50) return 'var(--color-text-muted)';

    return value > 50 ? colors.luck : 'var(--color-danger)';
  }

  function readout(key: Series, sample: GraphPoint) {
    const value = sample[key];
    if (value === null) return '-';
    if (key === 'rank' || key === 'luck') return 'P' + value;
    return signed(value);
  }

  function locate(event: MouseEvent) {
    if (!(event.currentTarget instanceof SVGElement)) return;
    const px = event.clientX - event.currentTarget.getBoundingClientRect().left;
    if (px < left || px > right) return;
    const turn = Math.round(domain.min + (px - left) / stride);
    const index = points.findIndex((p) => p.turn === turn);
    return index >= 0 ? index : undefined;
  }

  function inspect(event: MouseEvent) {
    const index = locate(event);
    if (index !== undefined) choose(index);
  }

  function choose(index: number) {
    const item = points[index];
    if (!item) return;
    hovered = undefined;
    expanded = false;
    select(item.turn);
  }

  function navigate(event: KeyboardEvent) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const next = focus + (event.key === 'ArrowLeft' ? -1 : 1);
      if (points[next]) hovered = next;
      return;
    }

    if (event.key === '+' || event.key === '=' || event.key === '-') {
      event.preventDefault();
      zoom.zoomAt(event.key === '-' ? 1 / ZOOM_STEP : ZOOM_STEP);
      return;
    }

    if (event.key === 'Home') {
      event.preventDefault();
      zoom.reset();
      return;
    }

    if (event.key === 'Escape') hovered = undefined;

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      choose(focus);
    }
  }

  function toggleSeries(key: Series, checked: boolean) {
    if (!enabled.length) {
      for (const track of series) visible[track.key] = true;
    }

    visible[key] = checked;
  }

  function setMetric(value: string) {
    const next = metrics.find((m) => m === value);
    if (next) metric = next;
  }

  $effect(() => {
    const turn = points[focus]?.turn;
    if (turn === undefined) return;
    const { min, max } = untrack(() => domain);
    if (turn < min || turn > max) zoom.pan((turn - (max + min) / 2) / (max - min), 0);
  });
</script>

<ChartFrame
  {id}
  title="Turn history"
  plain
  expandable
  maximize
  bind:expanded
  description={`${fullReport ? 'The blue column marks the selected turn. ' : ''}Gains include events before the next turn. The line averages five consecutive changes. Stat pace compares starting stats on the same turn in ${scenario}. P90 means top 10%. Rise and drop reflect the change at the next turn. ${example ? 'These example percentiles are illustrative.' : 'Each turn needs at least 10 runs.'} Friendship bars rise above P50 for better rolls and fall below for worse rolls. Gaps mean no eligible placement data. Diamonds mark the luckiest and unluckiest turns. Select a turn to inspect it.`}
>
  {#snippet titleActions()}
    {#if !expanded}
      {@render switchView()}
    {/if}
  {/snippet}
  {#snippet actions()}
    {#if width >= 980}
      <SegmentedControl
        label="Gain metric"
        compact
        {options}
        value={metric}
        onchange={setMetric}
      />
    {:else}
      <SelectField
        id={id + '-metric'}
        label="Gain metric"
        hideLabel
        {options}
        value={metric}
        onchange={setMetric}
      />
    {/if}
    {#if points.length > 1}
      <PlotZoomControls
        {zoom}
        hint={false}
      />
    {/if}
  {/snippet}

  <div
    class="turn-graph"
    class:full-report={fullReport}
    bind:clientWidth={width}
  >
    {#if point && step}
      <div class="readout">
        <div class="decision">
          <strong>T{point.turn} / {step.action}</strong>
          <span>{step.row.calendarLabel}{step.row.isSummerCamp ? ' / Summer camp' : ''}</span>
        </div>
        {#each series as { key, label } (key)}
          <div
            class="series"
            style:--color-accent={colors[key]}
            style:--reading={key === 'luck' && point.luck !== null
              ? getParseTier(point.luck).color
              : colors[key]}
          >
            {#if series.length === 1}
              <span class="single-series">
                {label}
                <strong>{readout(key, point)}</strong>
              </span>
            {:else}
              <Checkbox
                id={id + '-' + key}
                {label}
                checked={tracks.some((item) => item.key === key)}
                disabled={tracks.length === 1 && tracks[0]?.key === key}
                description={readout(key, point)}
                onchange={(v) => toggleSeries(key, v)}
              />
            {/if}
          </div>
        {/each}
      </div>
    {/if}
    {#if !series.length}
      <p>No recorded changes for this metric.</p>
    {:else}
      <div
        class="plot"
        {@attach zoom.gestures(() => ({ left, right, top, bottom }))}
      >
        <svg
          {width}
          {height}
          role="button"
          tabindex="0"
          aria-label={'Inspect turn ' +
            point?.turn +
            ', ' +
            step?.action +
            (hasLuck && point ? ', friendship luck ' + readout('luck', point) : '') +
            '. Arrows preview turns. Enter opens details. Plus and minus zoom. Home resets.'}
          onblur={() => (hovered = undefined)}
          onpointermove={(event) => {
            if (!event.buttons && event.pointerType === 'mouse') hovered = locate(event);
          }}
          onpointerleave={() => (hovered = undefined)}
          onclick={inspect}
          onkeydown={navigate}
        >
          <defs>
            <clipPath id={id + '-plot'}>
              <rect
                x={left}
                y="0"
                width={right - left}
                {height}
              />
            </clipPath>
          </defs>
          {#if hasGain}
            {#each scale.ticks as tick}
              {@const py = y('gain', tick)}
              <line
                class="rule"
                x1={left}
                x2={right}
                y1={py}
                y2={py}
              />
              <text
                x={left - 6}
                y={py + 3}
                text-anchor="end"
              >
                {tick}
              </text>
            {/each}
          {/if}
          {#each percentileTracks as { key, label }}
            {@const start = y(key, 100)}
            {#if start > top}
              <text
                class="track-label"
                x={left}
                y={start - 7}
              >
                {label}
              </text>
            {/if}
            {#each [0, 50, 100] as tick}
              {@const py = y(key, tick)}
              <line
                class="rule"
                class:median={tick === 50}
                x1={left}
                x2={right}
                y1={py}
                y2={py}
              />
              <text
                x={left - 6}
                y={py + 3}
                text-anchor="end"
              >
                P{tick}
              </text>
            {/each}
          {/each}
          {#each ticks as turn}
            <text
              x={Math.min(right - 6, x(turn))}
              y={height - 6}
              text-anchor="middle"
            >
              T{turn}
            </text>
          {/each}
          <g clip-path={'url(#' + id + '-plot)'}>
            {#each phases as phase}
              {@const start = Math.max(left, x(phase.start))}
              {@const end = Math.min(right, x(phase.end))}
              {#if end - start > 44}<text
                  class="phase"
                  x={(start + end) / 2}
                  y="12"
                  text-anchor="middle"
                >
                  {phase.label}
                </text>{/if}
              {#if phase.start > first}<line
                  class="split"
                  x1={start}
                  x2={start}
                  y1={4}
                  y2={bottom}
                />{/if}
            {/each}
            {#each steps as entry}
              {#if entry.row.isSummerCamp}
                <rect
                  x={x(entry.row.turn - 0.5)}
                  y={top}
                  width={stride}
                  height={bottom - top}
                  fill="var(--accent-warning)"
                  opacity=".07"
                />
              {/if}
            {/each}
            {#if fullReport && points[active]}
              <rect
                x={x(points[active].turn - 0.5)}
                y={top}
                width={stride}
                height={bottom - top}
                fill="var(--color-accent)"
                opacity=".12"
              />
            {/if}
            {#each paths as { key, line, fill, singles }}
              {#if fill}<path
                  d={fill}
                  fill={colors[key]}
                  opacity=".14"
                />{/if}
              <path
                d={line}
                fill="none"
                stroke={colors[key]}
                stroke-width={key === 'mean' ? 2.4 : 1.75}
                stroke-linejoin="round"
              />
              {#each singles as { turn, value }}<circle
                  cx={x(turn)}
                  cy={y(key, value)}
                  r="2.6"
                  fill={colors[key]}
                />{/each}
            {/each}
            {#if hasLuck}
              {#if emptyStart >= 84}
                <text
                  x={left + emptyStart / 2}
                  y={y('luck', 50) - 6}
                  text-anchor="middle"
                >
                  No estimate
                </text>
              {/if}
              {#each points as p}
                {#if p.luck !== null}
                  {@const bar = friendshipBar(p.luck, layout.luckTop, bottom)}
                  <rect
                    x={x(p.turn) - barWidth / 2}
                    y={bar.y}
                    width={barWidth}
                    height={bar.height}
                    fill={luckColor(p.luck)}
                    opacity={p.turn === point?.turn ? 1 : 0.85}
                  />
                {/if}
              {/each}
              {#each [luck.lucky, luck.unlucky] as moment}
                {#if moment}
                  <path
                    transform={'translate(' + x(moment.turn) + ' ' + (layout.luckTop + 1) + ')'}
                    d="M0 -4L4 0L0 4L-4 0Z"
                    fill={moment.lucky ? 'var(--color-success)' : 'var(--color-danger)'}
                    stroke="var(--color-surface-1)"
                  />
                {/if}
              {/each}
            {/if}
            {#if point}
              <line
                class="cursor"
                x1={x(point.turn)}
                x2={x(point.turn)}
                y1={top}
                y2={bottom}
              />
              {#each tracks as { key }}
                {@const value = point[key]}
                {#if value !== null}
                  <circle
                    cx={x(point.turn)}
                    cy={y(key, value)}
                    r="4"
                    fill={key === 'luck' ? luckColor(value) : colors[key]}
                    stroke="var(--color-surface-1)"
                    stroke-width="1.5"
                  />
                {/if}
              {/each}
            {/if}
          </g>
        </svg>
        {#if showDetail && point && step}
          {@const board = luck.boards.get(point.turn)}
          {@const training = luck.moments.find(
            (moment) => moment.turn === point.turn && moment.kind === 'training'
          )}
          {@const rankAfter = pace.get(point.turn + 1)}
          {@const rightSide = x(point.turn) > width / 2}
          <div
            class="detail"
            class:before={rightSide}
            style:left={x(point.turn) + 'px'}
          >
            <div class="detail-title">
              <strong>T{point.turn} / {step.action}</strong>
              {#if step.row.isRainbow}
                <span>Friendship</span>
              {/if}
              {#if step.failure === true}
                <span>{step.row.outcome === null ? 'Likely failed' : 'Failed'}</span>
              {/if}
            </div>
            {#if step.gain('Stats') !== null}
              <div class="stats">
                {#each statNames as stat}
                  <span>
                    <img
                      src={statIcon(stat)}
                      width="16"
                      height="16"
                      alt={stat}
                    />
                    {signed(step.gain(stat))}
                  </span>
                {/each}
              </div>
            {/if}
            <div class="resources">
              <span>Energy {signed(step.gain('Energy'))}</span>
              <span>SP {signed(step.gain('SP'))}</span>
            </div>
            {#if point.rank !== null && rankAfter}
              <div>Stat pace P{point.rank} to P{rankAfter.rank}</div>
            {/if}
            {#if hasLuck && board}
              <div class="resources">
                <strong style:color={getParseTier(board.percentile).color}>
                  Friendship P{board.percentile}
                </strong>
                <span>{board.hits} of {board.ready} on stat</span>
              </div>
              <div>{board.expected.toFixed(2)} expected / {board.taken} taken</div>
              <div>
                {chanceLabel(board.tail)} chance of {board.hits} or {board.high ? 'more' : 'fewer'}
              </div>
            {:else if hasLuck}
              <div>No friendship estimate this turn</div>
            {/if}
            {#if training}
              <div>{training.label} ({chanceLabel(training.chance)})</div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </div>
</ChartFrame>

<style>
  @import './turn-graph.css';
</style>
