<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import MetricBar from '@/components/data/MetricBar.svelte';
  import DataTable from '@/components/data/DataTable.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import RunningStyle from '../RunningStyle.svelte';
  import { runnerFinish, runnerStarts } from './runner-starts';
  import type { Runner } from '../../records/records-data';
  import type { RaceResult } from '../results';

  type RunnerRow = {
    id: string | number;
    source: 'sync' | 'lineup';
    veteran?: number;
    card: number;
    name: string;
    races: number | '-';
    wins: number;
    rate: number | '-';
    podium: number | '-';
    second?: number;
    third?: number;
    style?: number;
    average: number | '-';
    finishCount: number;
  };

  let {
    event,
    runnerName,
    runnerCard,
    onrunner,
    recordedRows = [],
    coverage
  }: {
    event: RaceResult;
    runnerName: (runner: Runner) => string;
    runnerCard: (runner: Runner) => number | undefined;
    onrunner?: (event: RaceResult, runner: Runner) => void;
    recordedRows?: RunnerRow[];
    coverage?: string;
  } = $props();

  const threeRowHeight = 31 + 3 * 39;
  let expanded = $state(false);
  const synced = $derived(event.runners.length > 0);
  const inspectable = $derived(synced && onrunner != null);
  const rows = $derived.by(() => {
    const roster = event.runners.map((runner): RunnerRow => {
      const card = runnerCard(runner);
      const finish = runnerFinish(runner, runnerStarts(event, runner, card));

      return {
        source: 'sync',
        id: runner.veteran,
        veteran: runner.veteran,
        name: runnerName(runner),
        card: card ?? 0,
        races: runner.races ?? '-',
        wins: runner.wins,
        second: runner.second,
        third: runner.third,
        style: runner.style ?? undefined,
        podium: runner.races ? (runner.wins + runner.second + runner.third) / runner.races : '-',
        rate: runner.races ? runner.wins / runner.races : '-',
        average: finish?.average ?? '-',
        finishCount: finish?.count ?? 0
      };
    });

    roster.push(...recordedRows);
    return roster.sort((a, b) => {
      const startsA = a.races === '-' ? 0 : a.races;
      const startsB = b.races === '-' ? 0 : b.races;
      return b.wins - a.wins || startsB - startsA;
    });
  });
  const hasFinishes = $derived(rows.some((runner) => runner.finishCount > 0));
  const manyRunners = $derived(event.kind === 'cm' && rows.length > 3);
  const repeatedNames = $derived.by(() => {
    const seen = new Set<string>();
    const repeated = new Set<string>();
    for (const runner of rows) {
      if (seen.has(runner.name)) repeated.add(runner.name);
      seen.add(runner.name);
    }

    return repeated;
  });

  function inspect(id: string | number | undefined) {
    const runner = event.runners.find((row) => row.veteran === id);
    if (runner) onrunner?.(event, runner);
  }
</script>

<div
  class="performance"
  class:averages={hasFinishes}
>
  <header>
    <h3>Runner performance</h3>
    {#if recordedRows.length && coverage}<small>{coverage}</small>{/if}
    {#if manyRunners}
      <Button
        size="sm"
        variant="ghost"
        icon="chevron"
        ariaLabel={expanded ? 'Collapse runner list' : 'Show all ' + rows.length + ' runners'}
        ariaExpanded={expanded}
        onclick={() => (expanded = !expanded)}
      >
        {expanded ? 'Show less' : 'All ' + rows.length}
      </Button>
    {/if}
  </header>
  <DataTable
    compact
    plain
    caption="Runner results"
    rowKey="id"
    maxHeight={manyRunners && !expanded ? threeRowHeight : undefined}
    pinnedColumns={1}
    onrowclick={inspectable && !recordedRows.length ? (row) => inspect(row.id) : undefined}
    columns={[
      { key: 'name', label: 'Runner' },
      { key: 'wins', label: 'Wins', numeric: true },
      { key: 'races', label: 'Starts', numeric: true },
      { key: 'rate', label: 'Win %', numeric: true },
      ...(hasFinishes
        ? [{ key: 'average', label: 'Avg. finish', short: 'Avg. pos.', numeric: true }]
        : []),
      ...(rows.some((r) => r.podium !== '-')
        ? [{ key: 'podium', label: 'Top 3 %', numeric: true }]
        : []),
      ...(synced
        ? [
            { key: 'second', label: '2nd', numeric: true },
            { key: 'third', label: '3rd', numeric: true }
          ]
        : []),
      ...(inspectable ? [{ key: 'action', label: 'Details', short: 'View', sortable: false }] : [])
    ]}
    {rows}
  >
    {#snippet cell(row, col)}
      {#if col.key === 'name'}
        <span class="runner">
          {#if row.card}
            <Artwork
              size="xs"
              shape="circle"
              alt=""
              src={umaPortrait(Number(row.card))}
            />
          {/if}
          <strong title={String(row.name)}>{row.name}</strong>
          {#if repeatedNames.has(String(row.name))}
            <small class="identity">{row.veteran != null ? '#' + row.veteran : 'Unknown ID'}</small>
          {:else if synced && row.source === 'lineup'}
            <small class="identity">Recorded</small>
          {:else if typeof row.style === 'number'}
            <small><RunningStyle style={row.style} /></small>
          {/if}
        </span>
      {:else if col.key === 'wins'}
        <strong>{row.wins}</strong>
      {:else if col.key === 'average' && typeof row.average === 'number'}
        <span
          class="average"
          title="Average finishing position, lower is better"
        >
          <strong>{row.average.toFixed(1)}</strong>
          {#if row.finishCount !== row.races}
            <small>{row.finishCount} recorded</small>
          {/if}
        </span>
      {:else if col.key === 'action'}
        {#if row.source === 'sync'}
          <Button
            variant="row-accent"
            icon="enter"
            size="sm"
            title={'Details for ' + row.name}
            ariaLabel={'Details for ' + row.name}
            onclick={() => inspect(row.id)}
          />
        {:else}
          -
        {/if}
      {:else if col.key === 'rate' || col.key === 'podium'}
        {@const value = row[col.key]}
        {#if typeof value === 'number' && value >= 0}
          <MetricBar
            compact
            value={Math.round(value * 1000) / 10}
            tone={col.key === 'rate' ? 'accent' : 'success'}
          />
        {:else}
          -
        {/if}
      {:else}
        {row[col.key] ?? '-'}
      {/if}
    {/snippet}
  </DataTable>
</div>

<style>
  @import './runner-performance.css';
</style>
