<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import { chanceLabel } from '@/pages/training/report/rolls';
  import { visibleWinTotals, type compareWins } from './win-rates';

  let {
    summary,
    full = false
  }: { summary: NonNullable<ReturnType<typeof compareWins>>; full?: boolean } = $props();

  const id = $props.id();
  let allTotals = $state(false);
  let picked = $state<number>();
  let hovered = $state<number>();

  const focused = $derived(visibleWinTotals(summary.totals, summary.wins));
  const visible = $derived(full && allTotals ? summary.totals : focused);
  const first = $derived(visible[0]?.wins ?? 0);
  const last = $derived(first + visible.length - 1);
  const highlighted = $derived(hovered ?? picked ?? summary.wins);
  const active = $derived(visible[highlighted - first] ?? summary.observed);
  const maximum = $derived(Math.max(...visible.map((row) => row.chance)));
  const expectedPosition = $derived((100 * (summary.expected - first + 0.5)) / visible.length);
  const crowded = $derived(!full && visible.length > 12);
  const detail = $derived(
    (active.wins === 1 ? '1 win' : active.wins + ' wins') +
      ', exactly ' +
      odds(active.chance) +
      ', at most ' +
      odds(active.atMost) +
      ', at least ' +
      odds(active.atLeast)
  );

  function odds(value: number) {
    if (value > 0 && value < 0.0001) return '<0.01%';
    if (value < 1 - 1e-12 && value > 0.9999) return '>99.99%';

    return (value * 100).toFixed(2) + '%';
  }

  function inspect(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    const rect = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - rect.left) * visible.length) / rect.width);
    const total = visible[index];
    if (!total) return;

    if (event.type === 'pointerdown' || event.buttons) picked = total.wins;
    hovered = total.wins;
  }

  function navigate(event: KeyboardEvent) {
    if (event.key === 'Escape' && full) return;

    const options: Record<string, number> = {
      ArrowLeft: active.wins - 1,
      ArrowRight: active.wins + 1,
      ArrowUp: active.wins + 1,
      ArrowDown: active.wins - 1,
      Home: first,
      End: last,
      Escape: summary.wins
    };
    const next = options[event.key];
    if (next === undefined) return;

    event.preventDefault();
    hovered = undefined;
    picked = Math.max(first, Math.min(last, next));
  }
</script>

<ChartFrame
  {id}
  title="Win totals"
  plain
  description="Each bar shows the probability of a win total across the matched races. The dashed line marks expected wins. Standard deviation measures how much the win count typically varies. The focused range keeps at least 99.9% of the probability and the recorded result."
  compact
>
  {#snippet titleActions()}
    <div class="legend">
      <span class="actual">
        Actual <strong>{summary.wins}/{summary.races}</strong>
      </span>
      <span class="expected">
        <span class="full-label">Expected</span>
        <span class="short-label">Avg.</span>
        <strong>{summary.expected.toFixed(2)}</strong>
      </span>
      <span
        class="spread"
        title="Standard deviation in wins"
      >
        <span aria-hidden="true">σ</span>
        <span class="sr-only">Standard deviation</span>
        <strong>{summary.deviation.toFixed(2)}</strong>
      </span>
    </div>
  {/snippet}
  {#snippet actions()}
    {#if full && focused.length < summary.totals.length}
      <Button
        size="sm"
        variant="secondary"
        ariaPressed={allTotals}
        onclick={() => (allTotals = !allTotals)}
      >
        All totals
      </Button>
    {/if}
  {/snippet}
  <div
    class="chart"
    class:full
    class:crowded
  >
    <div
      class="scale"
      aria-hidden="true"
    >
      <span>{chanceLabel(maximum)}</span>
      <span>{chanceLabel(maximum / 2)}</span>
      <span>0%</span>
    </div>
    <div
      class="bars"
      role="slider"
      tabindex="0"
      aria-label="Inspect win total"
      aria-valuemin={first}
      aria-valuemax={last}
      aria-valuenow={active.wins}
      aria-valuetext={detail}
      onkeydown={navigate}
      onpointerdown={inspect}
      onpointermove={inspect}
      onpointerleave={() => (hovered = undefined)}
    >
      {#each visible as row}
        <div
          class="bin"
          class:observed={row.wins === summary.wins}
          class:selected={active === row}
          class:tick={row.wins % 5 === 0}
          class:major={row.wins % 10 === 0}
        >
          <div
            class="bar"
            style:height={(100 * row.chance) / maximum + '%'}
          >
            <span class="chance">{chanceLabel(row.chance)}</span>
          </div>
          <strong>
            {row.wins}
            <span class="denominator">/{summary.races}</span>
          </strong>
        </div>
      {/each}
      <div
        class="mean"
        style:left={expectedPosition + '%'}
      ></div>
    </div>
    <div class="readout">
      <span>
        Wins <strong>{active.wins}/{summary.races}</strong>
      </span>
      <span>
        Exactly <strong>{odds(active.chance)}</strong>
      </span>
      <span>
        At most <strong>{odds(active.atMost)}</strong>
      </span>
      <span>
        At least <strong>{odds(active.atLeast)}</strong>
      </span>
    </div>
  </div>
</ChartFrame>

<style>
  @import './win-distribution.css';
</style>
