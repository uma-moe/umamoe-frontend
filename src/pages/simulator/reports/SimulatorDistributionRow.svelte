<script
  lang="ts"
  module
>
  export type DistributionTile = {
    label: string;
    value: string;
    detail?: string;
    tone?: 'ahead' | '';
    main?: boolean;
    /** This figure is where the histogram's dashed marker stands, so the tile carries the marker's key. */
    marked?: boolean;
  };

  export type BinTone = 'runner' | 'strong' | 'muted';

  /** What one end of the axis means; a narrow axis says the short form. */
  export type AxisSide = { text: string; short?: string; cardId?: number };
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { layoutAxis } from './distribution-axis';
  import SimulatorRunnerFace from './SimulatorRunnerFace.svelte';
  import type { HistogramAxis } from './simulation-comparison';

  /**
   * One runner's results over every race: key figures as tiles and the races as a histogram on an axis shared by every row.
   * `compact` turns it into a single table line for whole-field views; the first compact row carries the column labels
   * and the last one the axis. A full row with nothing to plot, such as the build others are measured against, puts its
   * own content beside the tiles through `aside`.
   */
  type Runner = { name: string; cardId?: number; color: string };

  const NO_AXIS: HistogramAxis = { min: 0, max: 1, width: 1, bins: 1, ticks: [] };

  /** Under this many pixels the axis says each side's short form, which leaves the tick values their room. */
  const NARROW_AXIS = 520;

  let {
    runner,
    heading,
    detail,
    aside,
    tiles,
    counts = [],
    axis = NO_AXIS,
    tick = String,
    binTitle = () => '',
    binTone = () => 'runner',
    marker,
    sides,
    zeroLabel,
    zero = false,
    reversed = false,
    compact = false,
    header = false,
    footer = true,
    chartLabel = '',
    onselect
  }: {
    runner: Runner;
    heading?: Snippet;
    /** Shown under a full row's heading, above its tiles. */
    detail?: Snippet;
    /** Shown beside a full row's tiles in place of the histogram. */
    aside?: Snippet;
    tiles: DistributionTile[];
    counts?: number[];
    axis?: HistogramAxis;
    tick?: (value: number) => string;
    binTitle?: (index: number) => string;
    binTone?: (index: number) => BinTone;
    marker?: { value: number; label: string };
    /**
     * What each end of a full row's axis means, said on the tick line itself; on a margin axis (`zero`) the side that
     * is ahead takes the runner's colour.
     */
    sides?: { left: AxisSide; right: AxisSide };
    /** Said at zero in place of its tick value, such as how many races sit there and are left out of the bars. */
    zeroLabel?: string;
    zero?: boolean;
    /** Draws the axis from its highest value on the left to its lowest on the right. */
    reversed?: boolean;
    compact?: boolean;
    header?: boolean;
    footer?: boolean;
    chartLabel?: string;
    onselect?: () => void;
  } = $props();

  const peak = $derived(Math.max(1, ...counts));
  const x = (value: number) => {
    const fromMin = Math.max(0, Math.min(100, ((value - axis.min) / (axis.max - axis.min)) * 100));
    return reversed ? 100 - fromMin : fromMin;
  };

  const summary = $derived(
    runner.name + ': ' + tiles.map((tile) => tile.label + ' ' + tile.value).join(', ')
  );

  let axisWidth = $state(600),
    leftSideWidth = $state(0),
    rightSideWidth = $state(0);

  const axisSides = $derived(compact ? undefined : sides);
  const narrow = $derived(axisWidth < NARROW_AXIS);
  const sideText = (side: AxisSide) => (narrow ? (side.short ?? side.text) : side.text);

  const layout = $derived(
    layoutAxis({
      ticks: axis.ticks,
      text: tick,
      position: x,
      width: axisWidth,
      zeroText: zeroLabel,
      sideWidths: axisSides ? { left: leftSideWidth, right: rightSideWidth } : undefined
    })
  );
</script>

{#snippet plot(height?: number)}
  <div
    class="plot"
    style:height={height === undefined ? undefined : height + 'px'}
    role="img"
    aria-label={summary}
  >
    {#each axis.ticks as value}<i
        class="grid"
        class:zero={zero && Math.abs(value) < 1e-9}
        style:left={x(value) + '%'}
      ></i>{/each}
    <div
      class="bars"
      class:reversed
    >
      {#each counts as count, index}<span
          class="bin {binTone(index)}"
          title={binTitle(index)}
        >
          {#if count}<i
              style:height={Math.max(compact ? 6 : 2, (count / peak) * 100) + '%'}
            ></i>{/if}
        </span>{/each}
    </div>
    {#if marker}<i
        class="marker"
        style:left={x(marker.value) + '%'}
        title={marker.label}
      ></i>{/if}
  </div>
{/snippet}
{#snippet ticks()}
  <div
    class="axis"
    bind:clientWidth={axisWidth}
  >
    {#each layout.labels as label (label.value)}<span
        class="tick {label.anchor}"
        style:left={label.at + '%'}
        aria-hidden="true"
      >
        {label.text}
      </span>{/each}
    {#if axisSides}
      <span
        class="side left"
        class:ahead={zero && reversed}
        class:crowded={!layout.sides.left}
        bind:clientWidth={leftSideWidth}
      >
        <span aria-hidden="true">◀</span>
        {#if axisSides.left.cardId !== undefined}<SimulatorRunnerFace
            cardId={axisSides.left.cardId}
            size={14}
          />{/if}
        {sideText(axisSides.left)}
      </span>
      <span
        class="side right"
        class:ahead={zero && !reversed}
        class:crowded={!layout.sides.right}
        bind:clientWidth={rightSideWidth}
      >
        {#if axisSides.right.cardId !== undefined}<SimulatorRunnerFace
            cardId={axisSides.right.cardId}
            size={14}
          />{/if}
        {sideText(axisSides.right)}
        <span aria-hidden="true">▶</span>
      </span>
    {/if}
  </div>
{/snippet}

{#if compact}
  {#if header}<div
      class="line head"
      class:stacked={tiles.length >= 3}
      style:--stats={tiles.length}
      aria-hidden="true"
    >
      <span>Runner</span>
      {#each tiles as tile}<span class="num">{tile.label}</span>{/each}
      <span>{chartLabel}</span>
    </div>{/if}
  <div
    class="line"
    class:stacked={tiles.length >= 3}
    style:--stats={tiles.length}
    style:--runner={runner.color}
  >
    <button
      type="button"
      class="who"
      onclick={onselect}
      disabled={!onselect}
      title={runner.name}
    >
      <i
        class="dot"
        aria-hidden="true"
      ></i>
      <SimulatorRunnerFace
        cardId={runner.cardId}
        size={20}
      />
      <span>{runner.name}</span>
    </button>
    {#each tiles as tile}<span
        class="num"
        class:ahead={tile.tone === 'ahead'}
        title={tile.label + (tile.detail ? ', ' + tile.detail : '')}
      >
        <small class="label">{tile.label}</small>
        {tile.value}
      </span>{/each}
    {@render plot(26)}
  </div>
  {#if footer}<div
      class="line foot"
      class:stacked={tiles.length >= 3}
      style:--stats={tiles.length}
    >
      <span></span>
      {#each tiles as _}<span></span>{/each}{@render ticks()}
    </div>{/if}
{:else}
  <div
    class="row"
    style:--runner={runner.color}
  >
    <div class="summary">
      {#if heading}<p class="heading">{@render heading()}</p>{/if}
      {@render detail?.()}
      {#if tiles.length > 0}
        <dl
          class="tiles"
          style:--tiles={tiles.length}
        >
          {#each tiles as tile}<div
              class="tile"
              class:ahead={tile.tone === 'ahead'}
              class:main={tile.main}
            >
              <dt>
                {#if tile.marked}<i
                    class="marker-key"
                    aria-hidden="true"
                  ></i>{/if}
                {tile.label}
              </dt>
              <dd>
                <strong>{tile.value}</strong>
                {#if tile.detail}<small>{tile.detail}</small>{/if}
              </dd>
            </div>{/each}
        </dl>
      {/if}
    </div>
    <div
      class="chart"
      class:aside={aside !== undefined}
    >
      {#if aside}
        {@render aside()}
      {:else}
        {@render plot()}
        {@render ticks()}
      {/if}
    </div>
  </div>
{/if}

<style>
  @import './simulator-distribution-row.css';
</style>
