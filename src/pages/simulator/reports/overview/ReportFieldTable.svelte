<script lang="ts">
  import { onMount } from 'svelte';
  import { moodIcon } from '@/lib/game-assets/art-links';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import {
    formatRaceTime,
    hpRemainingColor,
    moodName,
    runningStyleIcon
  } from '@/lib/race/replay/race-display';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import StatStrip from '@/components/game/StatStrip.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Icon from '@/components/Icon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { portrait, skillPointsStat, styleColors } from '@/pages/competitive/analysis-view';
  import { theme } from '@/stores/theme';
  import { runnerStatItems, runnerStyle, runnerStyleId } from '../runner-profile';
  import { signedSeconds, SPURT_THRESHOLDS, STAMINA_THRESHOLDS } from '../simulation-comparison';
  import type { MonteCarloResult } from '../../simulator-repository';
  import { simulatorTeamColor, simulatorTeamLabel } from '../../simulator-roster.svelte';
  import type { SimulatorUma } from '../../simulator-uma';
  import { formatShare, runnerMood, type FieldRow } from './field-overview';

  /** Every runner of the batch on one line, with the figures the race replay's results list for a single race. */
  let {
    result,
    rows: fieldRows,
    umas,
    focus,
    oninspect
  }: {
    result: MonteCarloResult;
    rows: FieldRow[];
    umas: SimulatorUma[];
    /** The runner the detail views follow. */
    focus: number;
    oninspect: (source: number) => void;
  } = $props();

  type TableRow = Record<string, string | number>;

  const MISSING = '-';

  const columnHelp: Record<string, string> = {
    Places:
      'Share of races finished 1st, 2nd, 3rd and lower, with the average finishing place below.',
    Time: 'Typical (median) finish time, with the gap to the fastest typical finish in the field below.',
    Delay:
      'Average start delay, with the share of races she starts late in (0.08 s or more) below.',
    'Last spurt':
      'Share of races where she can afford the full last spurt, with the average speed of the spurts she ran below.',
    'HP result':
      'Share of races where she still has HP at the finish line, with the average HP left below.',
    Duel: 'Share of races with a final-straight duel, with how long it lasts in those races below.',
    Downhill: 'Average seconds in downhill mode per race.',
    Incidents:
      'Share of races where she was blocked or rushed, with how long it lasts in those races.'
  };

  /** Below these card widths columns give way, least important first, so the results never scroll sideways. */
  const EXTRAS_MIN_WIDTH = 1440;
  const STATS_MIN_WIDTH = 1200;

  let cardWidth = $state(0);
  let catalog = $state.raw(new Map<number, SkillData>());

  onMount(() => {
    void loadSkills()
      .then((skills) => (catalog = skills))
      .catch(() => {});
  });

  const runs = $derived(result.runs);
  const showsStats = $derived(cardWidth === 0 || cardWidth >= STATS_MIN_WIDTH);
  const showsExtras = $derived(cardWidth === 0 || cardWidth >= EXTRAS_MIN_WIDTH);

  const hasBehaviour = $derived(fieldRows.some((row) => row.behaviour !== undefined));
  const hasDownhill = $derived(fieldRows.some((row) => (row.behaviour?.downhill ?? 0) > 0));
  const hasTeams = $derived(umas.some((uma) => Boolean(uma.teamId)));

  const columns = $derived<TableColumn[]>([
    { key: 'name', label: 'Uma' },
    { key: 'winRate', label: 'Win rate', short: 'Win', numeric: true },
    { key: 'place', label: 'Places', numeric: true },
    { key: 'finish', label: 'Time', numeric: true },
    { key: 'style', label: 'Style / mood', short: 'Style', sortable: false },
    ...(hasBehaviour && showsExtras ? [{ key: 'delay', label: 'Delay', numeric: true }] : []),
    { key: 'spurt', label: 'Last spurt', short: 'Spurt', numeric: true },
    { key: 'hp', label: 'HP result', short: 'HP', numeric: true },
    ...(hasBehaviour ? [{ key: 'duels', label: 'Duel', numeric: true }] : []),
    ...(hasDownhill && showsExtras ? [{ key: 'downhill', label: 'Downhill', numeric: true }] : []),
    ...(hasBehaviour
      ? [{ key: 'incidents', label: 'Incidents', numeric: true, sortable: false }]
      : []),
    ...(showsStats ? [{ key: 'stats', label: 'Stats', sortable: false }] : [])
  ]);

  const bySource = $derived(new Map(fieldRows.map((row) => [row.source, row])));

  const rows = $derived<TableRow[]>(
    fieldRows.map((row) => ({
      id: row.source,
      name: umas[row.source]!.name,
      winRate: row.winRate,
      place: row.averagePlace ?? MISSING,
      finish: row.outcome.finish.count > 0 ? row.outcome.finish.median : MISSING,
      delay: row.behaviour?.start ?? MISSING,
      spurt: row.outcome.fullSpurtRate ?? MISSING,
      hp: row.outcome.exhaustedRate === null ? MISSING : 100 - row.outcome.exhaustedRate,
      duels: row.behaviour?.duels ?? MISSING,
      downhill: row.behaviour?.downhill ?? MISSING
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

  /** Her five stats and what her learned skills cost; the cost reads as a dash until the skills can be priced. */
  function buildStats(uma: SimulatorUma) {
    const skillIds = uma.skills.map((skill) => skill.skillId);
    return [...runnerStatItems(uma), skillPointsStat(skillPointTotal(catalog, skillIds))];
  }

  const seconds = (value: number | undefined) =>
    value === undefined ? '' : value.toFixed(1) + ' s';
</script>

{#snippet incident(label: string, share: number, lasting: number | undefined)}
  <div>
    <dt>{label}</dt>
    <dd class:mode-active={label === 'Rushed' && share > 0}>
      {formatShare(share)}
      {#if share > 0 && lasting !== undefined}
        <small>{seconds(lasting)}</small>
      {/if}
    </dd>
  </div>
{/snippet}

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
        Every runner over the same {runs.toLocaleString('en-US')} races, most wins first, with the figures
        a race replay lists for one race averaged over all of them. Select a runner to open her details:
        stamina, HP, placements and race behaviour.
      </p>
      <p>
        Last spurt is green from {SPURT_THRESHOLDS.safe}% and amber from {SPURT_THRESHOLDS.marginal}%.
        HP result is green when she still has HP at the finish in at least {STAMINA_THRESHOLDS.safe}%
        of races and amber from {STAMINA_THRESHOLDS.marginal}%. The last stat is the skill points
        her learned skills cost before hint discounts.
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
        {@const mood = moodName(runnerMood(result, source, Number(uma.trainee.motivation)))}
        <span class="style-mood">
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
          {#if mood}
            <img
              class="mood"
              src={moodIcon(mood)}
              alt={mood + ' mood'}
              title={mood + ' mood'}
              width="34"
              height="34"
            />
          {/if}
        </span>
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
      {:else if column.key === 'delay'}
        {#if row.behaviour?.start === undefined}
          <span class="value unmeasured">{MISSING}</span>
        {:else}
          <span class="value">{(row.behaviour.start * 1000).toFixed(1)}ms</span>
          <small class:mode-active={row.behaviour.lateStarts > 0}>
            Late {formatShare(row.behaviour.lateStarts)}
          </small>
        {/if}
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
          {#if row.behaviour.duels > 0}
            <small>{seconds(row.behaviour.duelFor)}</small>
          {/if}
        {/if}
      {:else if column.key === 'downhill'}
        {#if row.behaviour?.downhill === undefined}
          <span class="value unmeasured">{MISSING}</span>
        {:else}
          <span class="value">{seconds(row.behaviour.downhill)}</span>
        {/if}
      {:else if column.key === 'incidents'}
        {#if row.behaviour === undefined}
          <span class="value unmeasured">{MISSING}</span>
        {:else}
          <dl class="mode-values">
            {@render incident('Blocked', row.behaviour.blocked, row.behaviour.blockedFor)}
            {@render incident('Rushed', row.behaviour.rushed, row.behaviour.rushedFor)}
          </dl>
        {/if}
      {:else if column.key === 'stats'}
        <div class="result-stats">
          <StatStrip
            items={buildStats(uma)}
            label={uma.name + ' build stats'}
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
