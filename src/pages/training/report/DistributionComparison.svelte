<script lang="ts">
  import SelectField from '@/components/controls/SelectField.svelte';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { ranks, type Benchmark } from './benchmarks';

  let { rows, title }: { rows: Benchmark[]; title: (r: Benchmark) => string } = $props();
  let first = $state('');
  let second = $state('');
  const options = $derived(
    rows.map((row) => ({
      value: key(row),
      label: row.card ? title(row) + ' / ' + scenarioLabel(row.scenario) : title(row) + ' / All'
    }))
  );
  const a = $derived(rows.find((row) => key(row) === first) ?? rows[0]);
  const b = $derived(
    rows.find((row) => key(row) === second && row !== a) ?? rows.find((row) => row !== a)
  );
  const low = $derived(Math.min(a?.scores[0] ?? 0, b?.scores[0] ?? 0));
  const high = $derived(Math.max(a?.scores[5] ?? 0, b?.scores[5] ?? 0));
  function key(row: Benchmark) {
    return row.scenario + '/' + (row.card ?? 'all');
  }
  function number(value: number) {
    return value.toLocaleString('en-US');
  }
  function relative(distance: number) {
    return (distance * 100) / Math.max(1, high - low) + '%';
  }
</script>

{#if a && b}
  <div class="choices">
    <SelectField
      id="rating-first"
      label="Baseline"
      {options}
      value={key(a)}
      onchange={(value) => (first = value)}
    />
    <SelectField
      id="rating-second"
      label="Comparison"
      options={options.filter((o) => o.value !== key(a))}
      value={key(b)}
      onchange={(value) => (second = value)}
    />
  </div>
  <div class="line labels">
    <span>Rank</span>
    <span>{number(a.runs)} runs</span>
    <span>Rating range</span>
    <span>{number(b.runs)} runs</span>
    <span>Change</span>
  </div>
  {#each ranks as rank, i}
    {@const left = a.scores[i] ?? 0}
    {@const right = b.scores[i] ?? 0}
    {@const delta = right - left}
    <div class="line">
      <strong>P{rank}</strong>
      <span class="first">{number(left)}</span>
      <span class="plot">
        <i
          style:left={relative(Math.min(left, right) - low)}
          style:width={relative(Math.abs(delta))}
        ></i>
        <b
          class="first"
          style:left={relative(left - low)}
        ></b>
        <b
          class="second"
          style:left={relative(right - low)}
        ></b>
      </span>
      <span class="second">{number(right)}</span>
      <strong>{delta > 0 ? '+' : ''}{number(delta)}</strong>
    </div>
  {/each}
{:else}<p>Choose a wider sample to compare two groups.</p>{/if}

<style>
  .choices {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
    margin: 6px 0;
  }
  .line {
    display: grid;
    grid-template-columns: 44px 90px minmax(0, 1fr) 90px 70px;
    gap: 12px;
    padding: 5px 0;
    align-items: center;
    text-align: right;
    font-size: var(--font-sm);
    font-variant-numeric: tabular-nums;
  }
  .line > :first-child {
    text-align: left;
  }
  .line > :nth-child(3) {
    text-align: center;
  }
  .labels {
    font-size: var(--font-xs);
    color: var(--color-text-muted);
  }
  .first {
    color: var(--color-accent);
  }
  .second {
    color: var(--color-warning);
  }
  .plot {
    position: relative;
    height: 2px;
    background: var(--surface-3);
  }
  .plot > * {
    position: absolute;
  }
  .plot i {
    top: -1px;
    height: 4px;
    background: var(--color-text-muted);
  }
  .plot b {
    width: 8px;
    height: 8px;
    top: -3px;
    border-radius: 50%;
    background: currentColor;
    transform: translateX(-50%);
  }
  @container (max-width:530px) {
    .choices {
      grid-template-columns: 1fr;
    }
    .line {
      grid-template-columns: 30px 52px minmax(0, 1fr) 52px 50px;
      gap: 6px;
      font-size: var(--font-xs);
    }
  }
</style>
