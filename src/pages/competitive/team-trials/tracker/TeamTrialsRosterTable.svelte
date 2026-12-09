<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Icon from '@/components/Icon.svelte';
  import { portrait } from '../../analysis-view';
  import type { CourseData } from '../../race-analysis/replay/replay-course';
  import type { FocusedRace } from '../../sessions/team/session-team-focus';
  import type { UmaRecord } from '../../sessions/umas/session-uma-records';
  import {
    effectiveTeamTrialStats,
    strongStartAssessment,
    type TeamTrialDistanceCategory,
    type TeamTrialStartStats,
    type TeamTrialUmaEntry
  } from './team-trial-leaderboard';
  import TeamTrialsUmaInspector from './TeamTrialsUmaInspector.svelte';

  let {
    umas,
    viewMode = 'table',
    sortKey = 'avg_score',
    distanceFilter = '',
    strongStartBaseline,
    expandedKey = $bindable<string | undefined>(undefined),
    flashedKey,
    dark = false,
    compact = false,
    umaRecords = [],
    playerRaces = [],
    neutral = { win: 0, top3: 0 },
    captures = [],
    courses,
    skillNames = new Map<number, string>(),
    skillCatalog,
    skillEffects,
    survivalTolerance = $bindable(0),
    onwatchreplay
  }: {
    umas: TeamTrialUmaEntry[];
    viewMode?: 'table' | 'grid';
    sortKey?: string;
    distanceFilter?: '' | TeamTrialDistanceCategory;
    strongStartBaseline: TeamTrialStartStats;
    expandedKey?: string;
    flashedKey?: string;
    dark?: boolean;
    compact?: boolean;
    umaRecords?: UmaRecord[];
    playerRaces?: FocusedRace[];
    neutral?: { win: number; top3: number };
    captures?: ParsedRaceCapture[];
    courses?: CourseData;
    skillNames?: Map<number, string>;
    skillCatalog?: Map<number, SkillData>;
    skillEffects?: Map<number, SkillEffectAlternative[]>;
    survivalTolerance?: number;
    onwatchreplay?: (raceIndex: number, runnerIndex?: number) => void;
  } = $props();

  const narrowViewport = new MediaQuery('max-width: 719px');

  let tableSortKey = $state('');
  let tableSortDirection = $state<'ascending' | 'descending'>('descending');

  $effect(() => {
    sortKey;
    tableSortKey = '';
  });

  const columns: TableColumn[] = [
    { key: 'rank', label: '#', sortable: false },
    { key: 'name', label: 'Uma', sortable: true },
    { key: 'distance', label: 'Distance', short: 'Dist', sortable: true },
    { key: 'races', label: 'Races', numeric: true, sortable: true },
    { key: 'avgScore', label: 'Avg Score', short: 'Avg', numeric: true, sortable: true },
    { key: 'median', label: 'Median', short: 'Med', numeric: true, sortable: true },
    { key: 'cv', label: 'CV%', numeric: true, sortable: true },
    { key: 'top1', label: 'Top-1%', short: 'Top-1', numeric: true, sortable: true },
    { key: 'winRate', label: 'Team Win%', short: 'Win%', numeric: true, sortable: true },
    { key: 'fullSpurt', label: 'Full Spurt%', short: 'Spurt', numeric: true, sortable: true }
  ];

  const rows = $derived(
    umas.map((uma, index) => {
      const effective = effectiveTeamTrialStats(uma, distanceFilter);
      const stats = effective.stats;
      const distLabel = uma.currentTeamDistanceCategory ?? effective.category ?? '-';
      return {
        id: uma.key,
        rank: index + 1,
        name: uma.name,
        distance: distLabel,
        races: stats.races,
        avgScore: Math.round(stats.avgScore),
        median: Math.round(stats.scoreMedian),
        cv: Number((stats.scoreCv * 100).toFixed(1)),
        top1: Math.round(stats.top1Rate * 100),
        winRate: Math.round(stats.winRate * 100),
        fullSpurt: stats.fullSpurtRate !== null ? Math.round(stats.fullSpurtRate * 100) : '-'
      };
    })
  );

  const umaByKey = $derived(new Map(umas.map((uma) => [uma.key, uma])));

  function toggleExpand(key: string) {
    expandedKey = expandedKey === key ? undefined : key;
  }

  function exceptionsFor(uma: TeamTrialUmaEntry): Array<{
    label: string;
    tone: 'neutral' | 'warning' | 'success';
  }> {
    const items: Array<{ label: string; tone: 'neutral' | 'warning' | 'success' }> = [];
    if (!uma.inCurrentTeam) {
      items.push({ label: 'Bench', tone: 'neutral' });
    }
    if (uma.switchesDistance) {
      items.push({ label: 'Distance switch', tone: 'warning' });
    }
    if (uma.staminaCollapses >= 2) {
      items.push({ label: `${uma.staminaCollapses} collapses`, tone: 'warning' });
    }
    const startCheck = strongStartAssessment(uma.startStats, strongStartBaseline);
    if (startCheck && startCheck.tone === 'over') {
      items.push({ label: 'Strong start +', tone: 'success' });
    } else if (startCheck && startCheck.tone === 'under') {
      items.push({ label: 'Strong start -', tone: 'warning' });
    }
    return items;
  }

  function formatInt(value: number): string {
    return Math.round(value).toLocaleString('en-US');
  }

  function formatPct(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  function formatOne(value: number): string {
    return (Math.round(value * 10) / 10).toFixed(1);
  }
</script>

{#if umas.length === 0}
  <EmptyState
    title="No Umas match these filters"
    description="Reset the active filters or search query to see your tracked runners."
  />
{:else if viewMode === 'grid'}
  <div class="tt-detailed-grid">
    {#each umas as uma, index (uma.key)}
      {@const effective = effectiveTeamTrialStats(uma, distanceFilter)}
      {@const stats = effective.stats}
      {@const exceptions = exceptionsFor(uma)}
      {@const isExpanded = expandedKey === uma.key}
      <article
        class="tt-grid-card"
        class:is-flashed={flashedKey === uma.key}
        class:is-expanded={isExpanded}
        data-tt-uma-key={uma.key}
      >
        <div class="tt-grid-head">
          <div class="tt-grid-identity">
            <span class="tt-rank-num">#{index + 1}</span>
            {#if uma.cardId !== undefined}
              <Artwork
                src={portrait(uma.cardId)}
                alt=""
                size="sm"
              />
            {/if}
            <div class="tt-grid-titles">
              <h4>{uma.name}</h4>
              <span class="tt-role-line">
                {uma.inCurrentTeam ? 'Current' : 'Bench'}
                {#if uma.currentTeamDistanceCategory}
                  <span>
                    {uma.currentTeamDistanceCategory}{uma.currentTeamDistance
                      ? ` ${uma.currentTeamDistance}m`
                      : ''}
                  </span>
                {/if}
              </span>
            </div>
          </div>
          <Button
            size="sm"
            variant="secondary"
            ariaExpanded={isExpanded}
            onclick={() => toggleExpand(uma.key)}
          >
            {isExpanded ? 'Hide details' : 'Inspect'}
          </Button>
        </div>

        {#if exceptions.length}
          <div class="tt-exception-row">
            {#each exceptions as ex (ex.label)}
              <Badge tone={ex.tone}>{ex.label}</Badge>
            {/each}
          </div>
        {/if}

        <dl class="tt-grid-metrics">
          <div>
            <dt>Avg</dt>
            <dd>{formatInt(stats.avgScore)}</dd>
          </div>
          <div>
            <dt>Median</dt>
            <dd>{formatInt(stats.scoreMedian)}</dd>
          </div>
          <div>
            <dt>CV%</dt>
            <dd>{formatOne(stats.scoreCv * 100)}%</dd>
          </div>
          <div>
            <dt>Top-1</dt>
            <dd>{formatPct(stats.top1Rate)}</dd>
          </div>
          <div>
            <dt>Win%</dt>
            <dd>{formatPct(stats.winRate)}</dd>
          </div>
          <div>
            <dt>Races</dt>
            <dd>{stats.races}</dd>
          </div>
        </dl>

        {#if isExpanded}
          <div class="tt-grid-inspector">
            <TeamTrialsUmaInspector
              {uma}
              {distanceFilter}
              {strongStartBaseline}
              {dark}
              {compact}
              {umaRecords}
              {playerRaces}
              {neutral}
              {captures}
              {courses}
              {skillNames}
              {skillCatalog}
              {skillEffects}
              bind:survivalTolerance
              {onwatchreplay}
            />
          </div>
        {/if}
      </article>
    {/each}
  </div>
{:else if narrowViewport.current}
  <div
    class="tt-compact-list"
    role="list"
    aria-label="Roster performance"
  >
    {#each umas as uma, index (uma.key)}
      {@const effective = effectiveTeamTrialStats(uma, distanceFilter)}
      {@const stats = effective.stats}
      {@const exceptions = exceptionsFor(uma)}
      {@const isExpanded = expandedKey === uma.key}
      <div
        class="tt-compact-item"
        class:is-flashed={flashedKey === uma.key}
        class:is-expanded={isExpanded}
        role="listitem"
        data-tt-uma-key={uma.key}
      >
        <button
          type="button"
          class="tt-compact-row"
          aria-expanded={isExpanded}
          onclick={() => toggleExpand(uma.key)}
        >
          <span class="tt-compact-rank">{index + 1}</span>
          {#if uma.cardId !== undefined}
            <Artwork
              src={portrait(uma.cardId)}
              alt=""
              size="xs"
            />
          {/if}
          <span class="tt-compact-main">
            <span class="tt-compact-name">{uma.name}</span>
            <span class="tt-compact-sub">
              {uma.currentTeamDistanceCategory ?? effective.category ?? '-'}
              {uma.inCurrentTeam ? 'Current' : 'Bench'}
            </span>
          </span>
          <span class="tt-compact-nums">
            <strong>{formatInt(stats.avgScore)}</strong>
            <span>{formatPct(stats.winRate)} win</span>
          </span>
          <span
            class="tt-compact-chevron"
            class:is-open={isExpanded}
            aria-hidden="true"
          >
            <Icon
              name="chevron"
              size={14}
            />
          </span>
        </button>

        {#if exceptions.length}
          <div class="tt-compact-exceptions">
            {#each exceptions as ex (ex.label)}
              <Badge tone={ex.tone}>{ex.label}</Badge>
            {/each}
          </div>
        {/if}

        {#if isExpanded}
          <div class="tt-compact-detail">
            <TeamTrialsUmaInspector
              {uma}
              {distanceFilter}
              {strongStartBaseline}
              {dark}
              {compact}
              {umaRecords}
              {playerRaces}
              {neutral}
              {captures}
              {courses}
              {skillNames}
              {skillCatalog}
              {skillEffects}
              bind:survivalTolerance
              {onwatchreplay}
            />
          </div>
        {/if}
      </div>
    {/each}
  </div>
{:else}
  <div class="tt-roster-table">
    <DataTable
      caption="Team Trials Uma roster performance"
      {columns}
      {rows}
      rowKey="id"
      compact
      pinnedColumns={2}
      bind:sortKey={tableSortKey}
      bind:sortDirection={tableSortDirection}
      expandedRow={expandedKey}
      onrowclick={(row) => toggleExpand(String(row.id))}
    >
      {#snippet cell(row, column)}
        {@const uma = umaByKey.get(String(row.id))}
        {#if !uma}
          {row[column.key]}
        {:else if column.key === 'rank'}
          <span class="tt-rank-cell">{row.rank}</span>
        {:else if column.key === 'name'}
          {@const exceptions = exceptionsFor(uma)}
          <div
            class="tt-uma-cell"
            class:is-flashed={flashedKey === uma.key}
            data-tt-uma-key={uma.key}
          >
            <button
              type="button"
              class="tt-uma-trigger"
              aria-expanded={expandedKey === uma.key}
              onclick={(event) => {
                event.stopPropagation();
                toggleExpand(uma.key);
              }}
            >
              {#if uma.cardId !== undefined}
                <Artwork
                  src={portrait(uma.cardId)}
                  alt=""
                  size="sm"
                />
              {/if}
              <span class="tt-uma-identity-text">
                <span class="tt-uma-title-row">
                  <strong>{uma.name}</strong>
                  <span class="tt-role-label">
                    {uma.inCurrentTeam ? 'Current' : 'Bench'}
                  </span>
                </span>
                {#if exceptions.length}
                  <span class="tt-cell-exceptions">
                    {#each exceptions as ex (ex.label)}
                      <Badge tone={ex.tone}>{ex.label}</Badge>
                    {/each}
                  </span>
                {/if}
              </span>
            </button>
          </div>
        {:else if column.key === 'distance'}
          <span class="tt-dist-cell">
            {row.distance}
            {#if uma.currentTeamDistance && uma.currentTeamDistanceCategory === row.distance}
              <small>{uma.currentTeamDistance}m</small>
            {/if}
          </span>
        {:else if column.key === 'avgScore' || column.key === 'median'}
          <strong>{Number(row[column.key]).toLocaleString('en-US')}</strong>
        {:else if column.key === 'cv'}
          {Number(row.cv).toFixed(1)}%
        {:else if column.key === 'top1' || column.key === 'winRate'}
          {row[column.key]}%
        {:else if column.key === 'fullSpurt'}
          {typeof row.fullSpurt === 'number' ? `${row.fullSpurt}%` : '-'}
        {:else}
          {row[column.key]}
        {/if}
      {/snippet}

      {#snippet rowDetail(row)}
        {@const uma = umaByKey.get(String(row.id))}
        {#if uma}
          <TeamTrialsUmaInspector
            {uma}
            {distanceFilter}
            {strongStartBaseline}
            {dark}
            {compact}
            {umaRecords}
            {playerRaces}
            {neutral}
            {captures}
            {courses}
            {skillNames}
            {skillCatalog}
            {skillEffects}
            bind:survivalTolerance
            {onwatchreplay}
          />
        {/if}
      {/snippet}
    </DataTable>
  </div>
{/if}
