<script lang="ts">
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { statNames } from '../logs/compare';
  import { fetchPaceScenarios, type PaceScenario, type PaceTurn } from '../turn-pace';
  let { initial }: { initial: number } = $props();
  let scenario = $state('');
  let metric = $state('Stats');
  let cursor = $state(37);
  let retry = $state(0);
  let request = $state<Promise<Map<number, PaceScenario>>>();
  const axes = ['Stats', ...statNames, 'SP', 'Fans', 'Orange bonds'];
  const legend = ['Train', 'Rest', 'Race', 'Recreation', 'Infirmary', 'Friendship'];
  const format = (v?: number) =>
    v === undefined ? '-' : v.toLocaleString('en-US', { maximumFractionDigits: 1 });
  function lookup(t: PaceTurn, key: string, upper: boolean) {
    if (key === 'Stats') return upper ? t.topTen : t.median;
    if (key === 'SP') return upper ? t.highSp : t.medianSp;
    if (key === 'Fans') return upper ? undefined : t.medianFans;
    if (key === 'Orange bonds') return upper ? undefined : t.medianBonds;
    const index = statNames.findIndex((name) => name === key);
    return (upper ? t.highStats : t.medianStats)?.[index];
  }
  function chart(points: PaceTurn[], key: string) {
    const first = points[0]?.turn ?? 1;
    const last = points.at(-1)?.turn ?? 1;
    const x = (t: number) => (1000 * (t - first)) / Math.max(1, last - first);
    const max = Math.max(
      1,
      ...points.flatMap((t) => [lookup(t, key, false) ?? 0, lookup(t, key, true) ?? 0])
    );
    function line(upper: boolean) {
      let prev: number | undefined;
      let path = '';
      for (const point of points) {
        const n = lookup(point, key, upper);
        if (n === undefined) continue;
        path +=
          (prev === point.turn - 1 ? 'L' : 'M') + x(point.turn) + ' ' + (140 - (132 * n) / max);
        prev = point.turn;
      }
      return path;
    }
    return { first, last, x, max, median: line(false), high: line(true) };
  }
  $effect(() => {
    retry;
    const controller = new AbortController();
    request = fetchPaceScenarios(controller.signal);
    return () => controller.abort();
  });
</script>

{#if request}
  {#await request}<Spinner
      centered
      label="Loading turn statistics"
    />
  {:then pools}
    {@const available = Array.from(pools.values()).filter((item) => item.turns.size > 0)}
    {@const group = available.find((g) => g.id === (Number(scenario) || initial)) ?? available[0]}
    {#if group}
      {@const points = [...group.turns.values()].sort((a, b) => a.turn - b.turn)}
      {@const graph = chart(points, metric)}
      {@const active = points.reduce((best, t) =>
        Math.abs(t.turn - cursor) < Math.abs(best.turn - cursor) ? t : best
      )}
      <div class="selectors">
        <SelectField
          id="curve-scenario"
          label="Scenario"
          hideLabel
          options={available.map((g) => ({
            label: scenarioLabel(g.id) ?? 'Scenario ' + g.id,
            value: String(g.id)
          }))}
          value={String(group.id)}
          onchange={(v) => {
            scenario = v;
            metric = 'Stats';
          }}
        />
        <SelectField
          id="curve-metric"
          label="Turn metric"
          hideLabel
          options={axes
            .filter((k) => points.some((p) => lookup(p, k, false) != null))
            .map((k) => ({ label: k, value: k }))}
          bind:value={metric}
        />
      </div>
      <div class="readings">
        <strong>T{active.turn}</strong>
        <span>{format(active.runs)} runs</span>
        <b>P50 {format(lookup(active, metric, false))}</b>
        {#if graph.high}<strong>P90 {format(lookup(active, metric, true))}</strong>{/if}
      </div>
      <div class="plot">
        <div class="axis">
          <span>{format(graph.max)}</span>
          <span>{format(graph.max / 2)}</span>
          <span>0</span>
        </div>
        <div class="graph">
          <svg
            viewBox="0 0 1000 144"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M0 74H1000M0 140H1000"
              stroke="var(--border-primary)"
            />
            {#each [25, 49] as turn}
              {#if graph.last >= turn}<path
                  d={'M' + graph.x(turn) + ' 0v140'}
                  stroke="var(--border-primary)"
                  stroke-dasharray="4 4"
                />{/if}
            {/each}
            <path
              d={graph.high}
              stroke="var(--stat-power)"
            />
            <path
              d={graph.median}
              stroke="var(--stat-speed)"
            />
            <path
              d={'M' + graph.x(active.turn) + ' 0v140'}
              stroke="var(--color-text-muted)"
            />
          </svg>
          {#each points as point}
            <button
              tabindex={-1}
              aria-label={'Inspect turn ' + point.turn}
              aria-pressed={point === active}
              onclick={() => (cursor = point.turn)}
              style:left={graph.x(point.turn) / 10 + '%'}
              style:width={100 / Math.max(1, graph.last - graph.first) + '%'}
            ></button>
          {/each}
        </div>
      </div>
      <div class="timeline">
        {#each points as point}{#if point.turn === graph.first || point.turn === graph.last || (point.turn % 12 === 0 && point.turn - graph.first > 6 && graph.last - point.turn > 6)}<span
              style:left={graph.x(point.turn) / 10 + '%'}
            >
              T{point.turn}
            </span>{/if}{/each}
      </div>
      {#if graph.last > graph.first}
        <div class="scrubber">
          <Slider
            id="curve-turn"
            label="Career turn"
            hideLabel
            bind:value={cursor}
            min={graph.first}
            max={graph.last}
            showOutput={false}
          />
        </div>
      {/if}
      <div class="turn-stats">
        {#each axes as key}
          {#if lookup(active, key, false) != null}<div>
              <small>
                {#if statNames.some((n) => n === key)}<img
                    width="14"
                    height="14"
                    alt=""
                    src={statIcon(statNames.find((n) => n === key) ?? 'Speed')}
                  />{/if}{key}
              </small>
              <b>{format(lookup(active, key, false))}</b>
              <strong>{format(lookup(active, key, true))}</strong>
            </div>{/if}
        {/each}
      </div>
      {#if group.phases?.length}
        <h3>Choices by year</h3>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>Year</th>
                {#each legend as label}<th>{label}</th>{/each}
                <th>Stats / turn</th>
              </tr>
            </thead>
            <tbody>
              {#each group.phases as phase}<tr>
                  <th>{phase.name}</th>
                  {#each phase.percentages as n}<td>{n}%</td>{/each}
                  <td>{phase.gain}</td>
                </tr>{/each}
            </tbody>
          </table>
        </div>
      {/if}
      <div class="report-note">
        <Disclosure
          size="sm"
          title="About these comparisons"
          icon="info"
        >
          Scenario snapshots combine regions and training modes. Each point needs at least 10 runs.
          Blue is the median and orange is the top 10% cutoff. Each stat is ranked separately.
          Friendship uses training actions as its denominator.
        </Disclosure>
      </div>
    {:else}<p>No turn samples available.</p>{/if}
  {:catch}<p>
      Turn benchmarks unavailable. <Button
        size="sm"
        onclick={() => retry++}
      >
        Retry
      </Button>
    </p>{/await}
{/if}

<style>
  @import './scenario-trends.css';
</style>
