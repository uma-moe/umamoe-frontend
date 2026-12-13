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
  import RankBadge from '@/components/game/RankBadge.svelte';
  import Icon from '@/components/Icon.svelte';
  import { portrait, styleColors } from '../../analysis-view';
  import type { CourseData } from '../../race-analysis/replay/replay-course';
  import type { FocusedRace } from '../../sessions/team/session-team-focus';
  import type { UmaRecord } from '../../sessions/umas/session-uma-records';
  import { runningStyleIcon, runningStyleName } from '@/lib/race/replay/race-display';
  import type { TtVeteranCandidate } from '../optimizer/tt-veterans';
  import {
    effectiveTeamTrialStats,
    SCORE_SLICES,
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
    veterans = [],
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
    veterans?: readonly TtVeteranCandidate[];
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

  const anyUmaHasRank = $derived(umas.some((uma) => umaRankScore(uma) !== null));

  function umaStyleCode(uma: TeamTrialUmaEntry): number | null {
    const rawNum = Number(
      uma.runner.result?.runningStyle ?? uma.runner.raw.running_style ?? uma.runner.raw.runningStyle
    );
    if (Number.isFinite(rawNum) && rawNum >= 1 && rawNum <= 5) return rawNum;
    const lower = (uma.matches[0]?.runningStyle ?? '').toLowerCase();
    if (lower.includes('runaway') || lower.includes('oonige')) return 5;
    if (lower.includes('front')) return 1;
    if (lower.includes('pace')) return 2;
    if (lower.includes('late')) return 3;
    if (lower.includes('end')) return 4;
    return null;
  }

  function shortStyle(uma: TeamTrialUmaEntry): string {
    const code = umaStyleCode(uma);
    if (code === 5) return 'Runaway';
    if (code !== null) return runningStyleName(code, true);
    return uma.matches[0]?.runningStyle || '-';
  }

  function umaRankScore(uma: TeamTrialUmaEntry): number | null {
    if (uma.rankScore !== null) return uma.rankScore;
    if (!veterans.length) return null;
    if (uma.trainedCharaId && uma.trainedCharaId > 0) {
      const found = veterans.find((v) => v.trainedCharaId === uma.trainedCharaId);
      if (found?.rankScore != null) return found.rankScore;
    }
    const rs = uma.runner.stats;
    if (
      uma.cardId &&
      rs.speed !== undefined &&
      rs.stamina !== undefined &&
      rs.power !== undefined &&
      rs.guts !== undefined &&
      rs.wit !== undefined
    ) {
      const found = veterans.find(
        (v) =>
          v.cardId === uma.cardId &&
          v.stats.speed === rs.speed &&
          v.stats.stamina === rs.stamina &&
          v.stats.power === rs.power &&
          v.stats.guts === rs.guts &&
          v.stats.wisdom === rs.wit
      );
      if (found?.rankScore != null) return found.rankScore;
    }
    return null;
  }

  const columns: TableColumn[] = [
    { key: 'rank', label: '#', sortable: false },
    { key: 'name', label: 'Uma', sortable: true },
    { key: 'distance', label: 'Distance', short: 'Dist', sortable: true },
    { key: 'style', label: 'Style', sortable: true },
    { key: 'races', label: 'Races', numeric: true, sortable: true },
    { key: 'avgScore', label: 'Avg Score', short: 'Avg', numeric: true, sortable: true },
    { key: 'median', label: 'Median', short: 'Med', numeric: true, sortable: true },
    { key: 'cv', label: 'CV%', numeric: true, sortable: true },
    { key: 'avgFinish', label: 'Avg Fin', short: 'Fin', numeric: true, sortable: true },
    { key: 'top1', label: 'Top-1%', short: 'Top-1', numeric: true, sortable: true },
    { key: 'winRate', label: 'Team Win%', short: 'Win%', numeric: true, sortable: true },
    { key: 'fullSpurt', label: 'Full Spurt%', short: 'Spurt', numeric: true, sortable: true },
    { key: 'procRate', label: 'Proc%', numeric: true, sortable: true }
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
        style: shortStyle(uma),
        races: stats.races,
        avgScore: Math.round(stats.avgScore),
        median: Math.round(stats.scoreMedian),
        cv: Number((stats.scoreCv * 100).toFixed(1)),
        avgFinish: Number(stats.avgFinishOrder.toFixed(1)),
        top1: Math.round(stats.top1Rate * 100),
        winRate: Math.round(stats.winRate * 100),
        fullSpurt: stats.fullSpurtRate !== null ? Math.round(stats.fullSpurtRate * 100) : '-',
        procRate: uma.skillProc?.all ? Math.round(uma.skillProc.all.rate * 100) : '-'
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

  function slicesForUma(uma: TeamTrialUmaEntry) {
    const items = SCORE_SLICES.map((slice) => ({
      id: slice.id,
      label: slice.shortLabel,
      color: slice.color,
      value: Math.max(0, uma.scoreComponents[slice.id]?.mean ?? 0)
    })).filter((item) => item.value > 0);
    const total = items.reduce((sum, item) => sum + item.value, 0);
    const title = items
      .map(
        (item) =>
          `${item.label}: ${formatInt(item.value)} (${total > 0 ? Math.round((item.value / total) * 100) : 0}%)`
      )
      .join(' · ');
    return { items, total, title };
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
      {@const umaSlices = slicesForUma(uma)}
      {@const rankScore = umaRankScore(uma)}
      {@const styleCode = umaStyleCode(uma)}
      {@const styleIcon = styleCode !== null ? runningStyleIcon(styleCode) : undefined}
      <article
        class="tt-grid-card"
        class:is-flashed={flashedKey === uma.key}
        class:is-expanded={isExpanded}
        data-tt-uma-key={uma.key}
      >
        <div class="tt-grid-head">
          <div class="tt-grid-identity">
            <span class="tt-rank-num">#{index + 1}</span>
            {#if rankScore !== null}
              <span class="tt-table-rank-slot">
                <RankBadge
                  score={rankScore}
                  size="sm"
                />
              </span>
            {/if}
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
                {#if uma.currentTeamDistanceCategory}
                  <span class="tt-role-dist">
                    {uma.currentTeamDistanceCategory}{uma.currentTeamDistance
                      ? ` ${uma.currentTeamDistance}m`
                      : ''}
                  </span>
                {/if}
                {#if styleIcon}
                  <img
                    class="tt-grid-style-icon"
                    src={styleIcon}
                    alt={shortStyle(uma)}
                    title={shortStyle(uma)}
                    width="20"
                    height="20"
                  />
                {:else}
                  <span>{shortStyle(uma)}</span>
                {/if}
                {#if !uma.inCurrentTeam}
                  <span>Bench</span>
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

        {#if umaSlices.items.length > 0}
          <div
            class="tt-mini-stack-track"
            title={umaSlices.title}
          >
            <div class="tt-mini-stack-bar is-full">
              {#each umaSlices.items as seg (seg.id)}
                <span
                  style:flex-grow={seg.value}
                  style:background={seg.color}
                ></span>
              {/each}
            </div>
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
              {veterans}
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
              {uma.currentTeamDistanceCategory ?? effective.category ?? '-'} · {shortStyle(uma)}
              {#if !uma.inCurrentTeam}
                · Bench
              {/if}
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
              {veterans}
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
      plain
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
          {@const rankScore = umaRankScore(uma)}
          <div
            class="tt-uma-cell"
            class:is-flashed={flashedKey === uma.key}
            data-tt-uma-key={uma.key}
          >
            <button
              type="button"
              class="tt-uma-trigger"
              class:is-open={expandedKey === uma.key}
              aria-expanded={expandedKey === uma.key}
              onclick={(event) => {
                event.stopPropagation();
                toggleExpand(uma.key);
              }}
            >
              {#if anyUmaHasRank}
                <span class="tt-table-rank-slot">
                  {#if rankScore !== null}
                    <RankBadge
                      score={rankScore}
                      size="sm"
                    />
                  {/if}
                </span>
              {/if}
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
                </span>
                {#if exceptions.length}
                  <span class="tt-cell-exceptions">
                    {#each exceptions as ex (ex.label)}
                      <Badge tone={ex.tone}>{ex.label}</Badge>
                    {/each}
                  </span>
                {/if}
              </span>
              <Icon
                name="arrow-right"
                size={13}
              />
            </button>
          </div>
        {:else if column.key === 'distance'}
          <span class="tt-dist-cell">
            {row.distance}
            {#if uma.currentTeamDistance && uma.currentTeamDistanceCategory === row.distance}
              <small>{uma.currentTeamDistance}m</small>
            {/if}
          </span>
        {:else if column.key === 'style'}
          {@const styleCode = umaStyleCode(uma)}
          {@const styleIcon = styleCode !== null ? runningStyleIcon(styleCode) : undefined}
          {#if styleIcon}
            <img
              class="tt-style-icon"
              src={styleIcon}
              alt={String(row.style)}
              title={String(row.style)}
              width="28"
              height="28"
            />
          {:else}
            <span
              class="tt-style-cell"
              style:color={styleCode !== null ? styleColors[styleCode] : undefined}
            >
              {row.style}
            </span>
          {/if}
        {:else if column.key === 'avgScore'}
          {@const umaSlices = slicesForUma(uma)}
          <div
            class="tt-score-cell"
            title={umaSlices.title || undefined}
          >
            <strong>{Number(row.avgScore).toLocaleString('en-US')}</strong>
            {#if umaSlices.items.length > 0}
              <span
                class="tt-cell-split-bar"
                aria-hidden="true"
              >
                {#each umaSlices.items as seg (seg.id)}
                  <span
                    style:flex-grow={seg.value}
                    style:background={seg.color}
                  ></span>
                {/each}
              </span>
            {/if}
          </div>
        {:else if column.key === 'median'}
          <strong>{Number(row.median).toLocaleString('en-US')}</strong>
        {:else if column.key === 'cv'}
          {Number(row.cv).toFixed(1)}%
        {:else if column.key === 'avgFinish'}
          <span
            class:finish-top1={Number(row.avgFinish) <= 1.5}
            class:finish-top3={Number(row.avgFinish) > 1.5 && Number(row.avgFinish) <= 3}
          >
            #{Number(row.avgFinish).toFixed(1)}
          </span>
        {:else if column.key === 'top1' || column.key === 'winRate'}
          {row[column.key]}%
        {:else if column.key === 'fullSpurt' || column.key === 'procRate'}
          {typeof row[column.key] === 'number' ? `${row[column.key]}%` : '-'}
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
            {veterans}
            bind:survivalTolerance
            {onwatchreplay}
          />
        {/if}
      {/snippet}
    </DataTable>
  </div>
{/if}
