<script lang="ts">
  import {
    formatRaceTime,
    hpRemainingColor,
    runningStyleIcon
  } from '@/lib/race/replay/race-display';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import StatStrip from '@/components/game/StatStrip.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Icon from '@/components/Icon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { portrait, styleColors } from '@/pages/competitive/analysis-view';
  import { theme } from '@/stores/theme';
  import { runnerStatItems, runnerStyle, runnerStyleId } from '../runner-profile';
  import { signedSeconds, SPURT_THRESHOLDS, STAMINA_THRESHOLDS } from '../simulation-comparison';
  import { simulatorTeamColor, simulatorTeamLabel } from '../../simulator-roster.svelte';
  import type { SimulatorUma } from '../../simulator-uma';
  import { formatShare, type FieldRow } from './field-overview';

  let {
    rows: fieldRows,
    umas,
    runs,
    focus,
    oninspect
  }: {
    rows: FieldRow[];
    umas: SimulatorUma[];
    runs: number;
    /** The runner the detail views follow. */
    focus: number;
    oninspect: (source: number) => void;
  } = $props();

  type TableRow = Record<string, string | number>;

  const MISSING = '-';

  const columnHelp: Record<string, string> = {
    Places:
      'Share of races finished 1st, 2nd, 3rd and lower, with the average finishing place below.',
    'Last spurt':
      'Share of races where she can afford the full last spurt, with the average speed of the spurts she ran below.',
    'HP result':
      'Share of races where she still has HP at the finish line, with the average HP left below.',
    Finish:
      'Typical (median) finish time, with the gap to the fastest typical finish in the field below.'
  };

  /** Below this card width the stats give way, so the results fit without scrolling sideways. */
  const STATS_MIN_WIDTH = 1240;

  let cardWidth = $state(0);
  const showsStats = $derived(cardWidth === 0 || cardWidth >= STATS_MIN_WIDTH);

  const hasBehaviour = $derived(fieldRows.some((row) => row.behaviour !== undefined));
  const hasTeams = $derived(umas.some((uma) => Boolean(uma.teamId)));

  const columns = $derived<TableColumn[]>([
    { key: 'name', label: 'Uma' },
    { key: 'style', label: 'Style', sortable: false },
    { key: 'winRate', label: 'Win rate', short: 'Win', numeric: true },
    { key: 'place', label: 'Places', numeric: true },
    { key: 'spurt', label: 'Last spurt', short: 'Spurt', numeric: true },
    { key: 'hp', label: 'HP result', short: 'HP', numeric: true },
    ...(hasBehaviour
      ? [
          { key: 'blocked', label: 'Blocked', numeric: true },
          { key: 'rushed', label: 'Rushed', numeric: true },
          { key: 'duels', label: 'Duel', numeric: true }
        ]
      : []),
    { key: 'finish', label: 'Finish', numeric: true },
    ...(showsStats ? [{ key: 'stats', label: 'Stats', sortable: false }] : [])
  ]);

  const bySource = $derived(new Map(fieldRows.map((row) => [row.source, row])));

  const rows = $derived<TableRow[]>(
    fieldRows.map((row) => ({
      id: row.source,
      name: umas[row.source]!.name,
      winRate: row.winRate,
      place: row.averagePlace ?? MISSING,
      spurt: row.outcome.fullSpurtRate ?? MISSING,
      hp: row.outcome.exhaustedRate === null ? MISSING : 100 - row.outcome.exhaustedRate,
      blocked: row.behaviour?.blocked ?? MISSING,
      rushed: row.behaviour?.rushed ?? MISSING,
      duels: row.behaviour?.duels ?? MISSING,
      finish: row.outcome.finish.count > 0 ? row.outcome.finish.median : MISSING
    }))
  );

  /** First, second and third place each get a segment; every lower place shares the last one. */
  function placeSegments(row: FieldRow) {
    const lower = row.places.slice(3).reduce((sum, count) => sum + count, 0);

    return [
      { id: 'first', label: '1st', count: row.places[0] ?? 0 },
      { id: 'second', label: '2nd', count: row.places[1] ?? 0 },
      { id: 'third', label: '3rd', count: row.places[2] ?? 0 },
      { id: 'lower', label: '4th or lower', count: lower }
    ].filter((segment) => segment.count > 0);
  }

  function placesSummary(row: FieldRow): string {
    return placeSegments(row)
      .map((segment) => segment.label + ' in ' + segment.count + ' of ' + runs)
      .join(', ');
  }

  function gapToFastest(row: FieldRow): string {
    return row.secondsBehind < 0.005 ? 'Fastest' : signedSeconds(row.secondsBehind);
  }

  const seconds = (value: number | undefined) =>
    value === undefined ? '' : value.toFixed(1) + ' s';
</script>

<section
  id="simulation-field-overview"
  class="field-results"
  aria-label="Field overview"
  bind:clientWidth={cardWidth}
>
  <header>
    <h2>The field</h2>
    <InspectPopover label="Reading the field">
      {#snippet trigger()}
        <InfoIcon />
      {/snippet}
      <h3>Reading the field</h3>
      <p>
        Every runner over the same {runs.toLocaleString('en-US')} races, most wins first. Select a runner
        to open her details: stamina, HP, placements and race behaviour.
      </p>
      <p>
        Last spurt is green from {SPURT_THRESHOLDS.safe}% and amber from {SPURT_THRESHOLDS.marginal}%.
        HP result is green when she still has HP at the finish in at least {STAMINA_THRESHOLDS.safe}%
        of races and amber from {STAMINA_THRESHOLDS.marginal}%.
      </p>
    </InspectPopover>
  </header>

  <DataTable
    plain
    compact
    caption="The field"
    {columnHelp}
    pinnedColumns={1}
    emptyMessage="This batch has no runners."
    {rows}
    rowKey="id"
    onrowclick={(row) => oninspect(Number(row.id))}
    {columns}
  >
    {#snippet cell(tableRow, column)}
      {@const source = Number(tableRow.id)}
      {@const row = bySource.get(source)}
      {@const uma = umas[source]}
      {#if !row || !uma}
        {tableRow[column.key]}
      {:else if column.key === 'name'}
        <button
          type="button"
          class="runner-name"
          class:focused={focus === source}
          class:teamed={hasTeams && Boolean(uma.teamId)}
          style:--team={uma.teamColor ?? simulatorTeamColor(uma.teamId)}
          aria-label={'Open ' + uma.name + ' details'}
          onclick={(event) => {
            event.stopPropagation();
            oninspect(source);
          }}
        >
          <Artwork
            src={portrait(uma.cardId)}
            alt=""
            size="sm"
          />
          <span class="runner-meta">
            <strong>{uma.name}</strong>
            <small>
              #{source + 1}
              {#if hasTeams}
                <i
                  class="team-dot"
                  aria-hidden="true"
                ></i>
                <span class="team-label">{simulatorTeamLabel(uma.teamId, uma.teamColor)}</span>
              {/if}
            </small>
          </span>
          <Icon
            name="arrow-right"
            size={14}
          />
        </button>
      {:else if column.key === 'style'}
        {@const styleId = runnerStyleId(uma)}
        {@const styleIcon = runningStyleIcon(styleId)}
        {#if styleIcon}
          <img
            class="style-icon"
            src={styleIcon}
            alt={runnerStyle(uma)}
            title={runnerStyle(uma)}
            width="34"
            height="34"
          />
        {:else}
          <span
            class="style-pill"
            style:--style-color={styleColors[styleId] ?? styleColors[0]}
            title={runnerStyle(uma)}
          >
            {runnerStyle(uma, true)}
          </span>
        {/if}
      {:else if column.key === 'winRate'}
        <span
          class="value"
          class:winner={row.wins > 0}
        >
          {formatShare(row.winRate)}
        </span>
        <small>Top 3 {formatShare(row.top3)}</small>
      {:else if column.key === 'place'}
        <span
          class="places"
          role="img"
          aria-label={placesSummary(row)}
        >
          {#each placeSegments(row) as segment (segment.id)}
            <i
              class={segment.id}
              style:flex-grow={segment.count}
              title={segment.label + ' in ' + segment.count + ' of ' + runs + ' races'}
            ></i>
          {/each}
        </span>
        <small>
          {row.averagePlace === undefined ? MISSING : 'Avg. #' + row.averagePlace.toFixed(1)}
        </small>
      {:else if column.key === 'spurt'}
        {#if row.outcome.fullSpurtRate === null}
          <span class="value unmeasured">{MISSING}</span>
        {:else}
          <span
            class="value"
            style:color={hpRemainingColor(row.outcome.fullSpurtRate, $theme === 'dark')}
            title={row.outcome.spurt.label + ', ' + row.outcome.spurt.detail}
          >
            {formatShare(row.outcome.fullSpurtRate)}
          </span>
          {#if row.spurtSpeed !== undefined}
            <small>{row.spurtSpeed.toFixed(2)} m/s</small>
          {/if}
        {/if}
      {:else if column.key === 'hp'}
        {#if row.outcome.exhaustedRate === null}
          <span class="value unmeasured">{MISSING}</span>
        {:else}
          <span
            class="value"
            style:color={hpRemainingColor(100 - row.outcome.exhaustedRate, $theme === 'dark')}
            title={row.outcome.stamina.label + ', ' + row.outcome.stamina.detail}
          >
            {formatShare(100 - row.outcome.exhaustedRate)}
          </span>
          {#if row.outcome.finishHp}
            <small>{Math.round(row.outcome.finishHp.mean).toLocaleString('en-US')} HP avg</small>
          {/if}
        {/if}
      {:else if column.key === 'blocked' || column.key === 'rushed'}
        {@const share = row.behaviour?.[column.key]}
        {#if share === undefined}
          <span class="value unmeasured">{MISSING}</span>
        {:else}
          <span
            class="value"
            class:mode-active={column.key === 'rushed' && share > 0}
          >
            {formatShare(share)}
          </span>
          {#if share > 0}
            <small>
              {seconds(
                column.key === 'blocked' ? row.behaviour?.blockedFor : row.behaviour?.rushedFor
              )}
            </small>
          {/if}
        {/if}
      {:else if column.key === 'duels'}
        {#if row.behaviour === undefined}
          <span class="value unmeasured">{MISSING}</span>
        {:else}
          <span
            class="value"
            class:mode-active={row.behaviour.duels > 0}
          >
            {formatShare(row.behaviour.duels)}
          </span>
        {/if}
      {:else if column.key === 'finish'}
        {#if row.outcome.finish.count === 0}
          <span class="value unmeasured">{MISSING}</span>
        {:else}
          <span
            class="value"
            title={'Fastest ' +
              formatRaceTime(row.outcome.finish.min, 2) +
              ', slowest ' +
              formatRaceTime(row.outcome.finish.max, 2)}
          >
            {formatRaceTime(row.outcome.finish.median, 2)}
          </span>
          <small>{gapToFastest(row)}</small>
        {/if}
      {:else if column.key === 'stats'}
        <div class="result-stats">
          <StatStrip
            items={runnerStatItems(uma)}
            label={uma.name + ' stats'}
            presentation="values"
            compact
          />
        </div>
      {:else}
        {tableRow[column.key]}
      {/if}
    {/snippet}
  </DataTable>
</section>

<style>
  @import './report-field-table.css';
</style>
