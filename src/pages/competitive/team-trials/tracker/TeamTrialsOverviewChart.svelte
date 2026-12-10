<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Icon from '@/components/Icon.svelte';
  import { portrait } from '../../analysis-view';
  import {
    effectiveTeamTrialStats,
    SCORE_SLICES,
    skillSliceTotals,
    type ScoreSliceId,
    type TeamTrialLeaderboard,
    type TeamTrialRaceStats,
    type TeamTrialUmaEntry
  } from './team-trial-leaderboard';
  import {
    POINT_SOURCES,
    type PointSourceId,
    type RunnerPoints,
    type TeamTrialPoints
  } from './team-trial-points';

  let {
    leaderboard,
    pointsData,
    dark: _dark = false,
    compact = false,
    oninspectuma
  }: {
    leaderboard: TeamTrialLeaderboard;
    pointsData?: TeamTrialPoints;
    dark?: boolean;
    compact?: boolean;
    oninspectuma?: (umaKey: string) => void;
  } = $props();

  const sectionId = $props.id();

  let chartMode = $state<'slices' | 'bonus-split'>('slices');
  let hiddenSlices = $state<ScoreSliceId[]>([]);
  let hiddenBonusSources = $state<PointSourceId[]>([]);
  let selectedUmaKey = $state<string | null>(null);

  const sliceLabels: Record<ScoreSliceId, string> = {
    position: 'Position',
    white_skills: 'White',
    gold_skills: 'Gold',
    unique_skills: 'Unique',
    strong_start: 'Strong Start',
    bonuses: 'Bonuses'
  };

  const DISTANCE_NAMES: Readonly<Record<number, string>> = {
    1: 'Sprint',
    2: 'Mile',
    3: 'Med',
    4: 'Long',
    5: 'Dirt'
  };

  interface ChartSegment {
    id: string;
    label: string;
    color: string;
    value: number;
    share: number;
    note?: string;
    x: number;
    width: number;
  }

  interface OverviewDisplayRow {
    key: string;
    name: string;
    cardId?: number;
    slotLabel: string;
    races: number;
    avgScore: number;
    shownTotal: number;
    segments: ChartSegment[];
    breakdownItems: Array<{
      id: string;
      label: string;
      color: string;
      value: number;
      share: number;
      note?: string;
    }>;
    spread?: {
      minX: number;
      p25X: number;
      medX: number;
      p75X: number;
      maxX: number;
      min: number;
      p25: number;
      median: number;
      p75: number;
      max: number;
    };
    uma?: TeamTrialUmaEntry;
    stats?: TeamTrialRaceStats;
    title: string;
  }

  const currentTeamRows = $derived(
    leaderboard.umas
      .filter((uma) => uma.inCurrentTeam && Object.keys(uma.scoreComponents).length > 0)
      .map((uma) => ({ uma, stats: effectiveTeamTrialStats(uma).stats }))
      .sort((a, b) => a.stats.avgScore - b.stats.avgScore)
  );

  const earnedBonusSources = $derived.by(() => {
    if (!pointsData) return [];
    return POINT_SOURCES.filter(
      (source) =>
        !source.penalty && pointsData.runners.some((entry) => entry.meanBySource[source.id] !== 0)
    );
  });

  const activeMode = $derived<'slices' | 'bonus-split'>(
    chartMode === 'bonus-split' && pointsData && pointsData.runners.length > 0
      ? 'bonus-split'
      : currentTeamRows.length > 0
        ? 'slices'
        : pointsData && pointsData.runners.length > 0
          ? 'bonus-split'
          : 'slices'
  );

  const umaByKey = $derived(new Map(leaderboard.umas.map((u) => [u.key, u])));

  function shortCategory(label: string | null | undefined): string {
    if (!label) return '';
    if (label === 'Medium') return 'Med';
    return label;
  }

  function formatInt(value: number): string {
    return Math.round(value).toLocaleString('en-US');
  }

  function formatCompact(value: number): string {
    if (value === 0) return '0';
    return Math.abs(value) >= 1000 ? `${+(value / 1000).toFixed(1)}k` : String(Math.round(value));
  }

  function formatPct(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  const chartModel = $derived.by(() => {
    if (activeMode === 'slices') {
      if (!currentTeamRows.length) return null;
      const shown = SCORE_SLICES.filter((slice) => !hiddenSlices.includes(slice.id));
      const teamAvg =
        currentTeamRows.reduce((sum, r) => sum + r.stats.avgScore, 0) / currentTeamRows.length;

      const rawMax = Math.max(
        1,
        ...currentTeamRows.map((row) => {
          const shownSum = shown.reduce(
            (sum, slice) => sum + Math.max(0, row.uma.scoreComponents[slice.id]?.mean ?? 0),
            0
          );
          return Math.max(row.stats.scoreMax, shownSum, row.stats.avgScore);
        })
      );
      const axisMax = Math.ceil((rawMax * 1.04) / 5000) * 5000;
      const scaleX = (value: number) => Math.max(0, Math.min(1000, (value / axisMax) * 1000));

      const rows: OverviewDisplayRow[] = currentTeamRows.map(({ uma, stats }) => {
        const denom = Math.max(1, uma.overall.avgScore);
        let cursor = 0;
        const segments: ChartSegment[] = [];
        for (const slice of shown) {
          const mean = Math.max(0, uma.scoreComponents[slice.id]?.mean ?? 0);
          if (mean <= 0) continue;
          const width = (mean / axisMax) * 1000;
          const proc = slice.skillKind ? uma.skillProc?.[slice.skillKind] : undefined;
          segments.push({
            id: slice.id,
            label: slice.label,
            color: slice.color,
            value: mean,
            share: Math.round((mean / denom) * 100),
            note: proc ? `${proc.carried} carried · ${formatPct(proc.rate)} proc` : undefined,
            x: cursor,
            width
          });
          cursor += width;
        }

        const breakdownItems = SCORE_SLICES.map((slice) => {
          const mean = uma.scoreComponents[slice.id]?.mean ?? 0;
          const proc = slice.skillKind ? uma.skillProc?.[slice.skillKind] : undefined;
          return {
            id: slice.id,
            label: slice.label,
            color: slice.color,
            value: mean,
            share: Math.round((mean / denom) * 100),
            note: proc ? `${proc.carried} carried · ${formatPct(proc.rate)} proc` : undefined
          };
        }).filter((item) => item.value !== 0);

        const shownTotal = shown.reduce(
          (sum, slice) => sum + Math.max(0, uma.scoreComponents[slice.id]?.mean ?? 0),
          0
        );
        const catShort = shortCategory(uma.currentTeamSlot ?? uma.currentTeamDistanceCategory);
        const titleParts = breakdownItems.map(
          (item) => `${item.label}: ${formatInt(item.value)} (${item.share}%)`
        );

        return {
          key: uma.key,
          name: uma.name,
          cardId: uma.cardId,
          slotLabel: catShort ? `${catShort} · ${stats.races}r` : `${stats.races}r`,
          races: stats.races,
          avgScore: stats.avgScore,
          shownTotal,
          segments,
          breakdownItems,
          spread:
            stats.races >= 2
              ? {
                  minX: scaleX(stats.scoreMin),
                  p25X: scaleX(stats.scoreP25),
                  medX: scaleX(stats.scoreMedian),
                  p75X: scaleX(stats.scoreP75),
                  maxX: scaleX(stats.scoreMax),
                  min: stats.scoreMin,
                  p25: stats.scoreP25,
                  median: stats.scoreMedian,
                  p75: stats.scoreP75,
                  max: stats.scoreMax
                }
              : undefined,
          uma,
          stats,
          title: `${uma.name} — Avg ${formatInt(stats.avgScore)} | ${titleParts.join(' · ')}`
        };
      });

      const ticks = [0, 0.25, 0.5, 0.75, 1].map((frac) => ({
        pct: frac * 100,
        label: formatCompact(axisMax * frac)
      }));

      return {
        rows,
        axisMax,
        teamAvg,
        teamAvgPct: Math.max(0, Math.min(100, (teamAvg / axisMax) * 100)),
        teamAvgX: scaleX(teamAvg),
        ticks
      };
    }

    if (!pointsData || !pointsData.runners.length) return null;
    const shown = earnedBonusSources.filter((source) => !hiddenBonusSources.includes(source.id));
    const ordered: RunnerPoints[] = [...pointsData.runners].sort(
      (a, b) => a.meanTotal - b.meanTotal
    );
    const teamAvg = pointsData.runnerAverage;
    const rawMax = Math.max(
      1,
      ...ordered.map((entry) => {
        const shownSum = shown.reduce(
          (sum, source) => sum + Math.max(0, entry.meanBySource[source.id] ?? 0),
          0
        );
        return Math.max(entry.spread?.max ?? entry.meanTotal, shownSum, entry.meanTotal);
      })
    );
    const axisMax = Math.ceil((rawMax * 1.04) / 5000) * 5000;
    const scaleX = (value: number) => Math.max(0, Math.min(1000, (value / axisMax) * 1000));

    const rows: OverviewDisplayRow[] = ordered.map((entry) => {
      const denom = Math.max(1, entry.meanTotal);
      let cursor = 0;
      const segments: ChartSegment[] = [];
      for (const source of shown) {
        const mean = Math.max(0, entry.meanBySource[source.id] ?? 0);
        if (mean <= 0) continue;
        const width = (mean / axisMax) * 1000;
        segments.push({
          id: source.id,
          label: source.label,
          color: source.color,
          value: mean,
          share: Math.round((mean / denom) * 100),
          x: cursor,
          width
        });
        cursor += width;
      }

      const breakdownItems = POINT_SOURCES.map((source) => ({
        id: source.id,
        label: source.label,
        color: source.color,
        value: entry.meanBySource[source.id] ?? 0,
        share: Math.round(((entry.meanBySource[source.id] ?? 0) / denom) * 100)
      })).filter((item) => item.value !== 0);

      const shownTotal = shown.reduce(
        (sum, source) => sum + Math.max(0, entry.meanBySource[source.id] ?? 0),
        0
      );
      const uma = umaByKey.get(entry.key);
      const distName =
        entry.distanceTypes.length === 1
          ? (DISTANCE_NAMES[entry.distanceTypes[0]!] ?? '')
          : shortCategory(uma?.currentTeamSlot);
      const titleParts = breakdownItems.map(
        (item) => `${item.label}: ${formatInt(item.value)} (${item.share}%)`
      );

      return {
        key: entry.key,
        name: uma?.name ?? entry.runner.name,
        cardId: uma?.cardId ?? entry.runner.cardId,
        slotLabel: distName ? `${distName} · ${entry.races}r` : `${entry.races}r`,
        races: entry.races,
        avgScore: entry.meanTotal,
        shownTotal,
        segments,
        breakdownItems,
        spread: entry.spread
          ? {
              minX: scaleX(entry.spread.min),
              p25X: scaleX(entry.spread.lowerQuartile),
              medX: scaleX(entry.spread.median),
              p75X: scaleX(entry.spread.upperQuartile),
              maxX: scaleX(entry.spread.max),
              min: entry.spread.min,
              p25: entry.spread.lowerQuartile,
              median: entry.spread.median,
              p75: entry.spread.upperQuartile,
              max: entry.spread.max
            }
          : undefined,
        uma,
        stats: uma ? effectiveTeamTrialStats(uma).stats : undefined,
        title: `${uma?.name ?? entry.runner.name} — Avg ${formatInt(entry.meanTotal)} | ${titleParts.join(' · ')}`
      };
    });

    const ticks = [0, 0.25, 0.5, 0.75, 1].map((frac) => ({
      pct: frac * 100,
      label: formatCompact(axisMax * frac)
    }));

    return {
      rows,
      axisMax,
      teamAvg,
      teamAvgPct: Math.max(0, Math.min(100, (teamAvg / axisMax) * 100)),
      teamAvgX: scaleX(teamAvg),
      ticks
    };
  });

  function toggleSlice(id: ScoreSliceId, shown: boolean) {
    hiddenSlices = shown ? hiddenSlices.filter((item) => item !== id) : [...hiddenSlices, id];
  }

  function toggleBonusSource(id: PointSourceId, shown: boolean) {
    hiddenBonusSources = shown
      ? hiddenBonusSources.filter((item) => item !== id)
      : [...hiddenBonusSources, id];
  }

  function toggleRowBreakdown(key: string) {
    selectedUmaKey = selectedUmaKey === key ? null : key;
  }
</script>

<div class="tt-overview-panel">
  <ChartFrame
    id={`${sectionId}-overview`}
    title={activeMode === 'slices' ? 'Current team score' : 'Point breakdown by bonus'}
    description="Ordered weakest average first so remake targets sit at the top. Click any Uma row to expand her exact score breakdown by slice, skill proc rates, and race spread."
    plain
    surface
    expandable
    state={chartModel ? 'ready' : 'empty'}
    emptyTitle="No score breakdown recorded"
    emptyDetail="Score slices appear when captures include Team Trials scoring rows."
  >
    {#snippet actions()}
      {#if currentTeamRows.length > 0 && pointsData && pointsData.runners.length > 0}
        <SegmentedControl
          compact
          label="Breakdown mode"
          options={[
            { value: 'slices', label: 'Skill rarities', short: 'Skills' },
            { value: 'bonus-split', label: 'Base vs bonuses', short: 'Bonuses' }
          ]}
          bind:value={chartMode}
        />
      {/if}
    {/snippet}

    {#if chartModel}
      {#if activeMode === 'slices'}
        <div
          class="tt-legend-strip"
          role="group"
          aria-label="Shown score slices"
        >
          {#each SCORE_SLICES as slice (slice.id)}
            <div
              class="tt-legend-item"
              style:--color-accent={slice.color}
            >
              <Checkbox
                id={`${sectionId}-slice-${slice.id}`}
                label={sliceLabels[slice.id]}
                checked={!hiddenSlices.includes(slice.id)}
                onchange={(shown) => toggleSlice(slice.id, shown)}
              />
            </div>
          {/each}
        </div>
      {:else}
        <div
          class="tt-legend-strip"
          role="group"
          aria-label="Shown point sources"
        >
          {#each earnedBonusSources as source (source.id)}
            <div
              class="tt-legend-item"
              style:--color-accent={source.color}
            >
              <Checkbox
                id={`${sectionId}-bonus-${source.id}`}
                label={source.label}
                checked={!hiddenBonusSources.includes(source.id)}
                onchange={(shown) => toggleBonusSource(source.id, shown)}
              />
            </div>
          {/each}
        </div>
      {/if}

      <div
        class="chart-host tt-condensed-chart"
        class:is-compact={compact}
      >
        <div class="tt-chart-scale-row">
          <span class="tt-chart-col-label">Runner</span>
          <div class="tt-chart-axis">
            <span
              class="tt-avg-tag"
              style:left={`${chartModel.teamAvgPct}%`}
            >
              avg {formatInt(chartModel.teamAvg)}
            </span>
          </div>
          <span class="tt-chart-col-score">Avg</span>
        </div>

        <div
          class="tt-chart-rows"
          role="list"
          aria-label="Team Trials runner score breakdown"
        >
          {#each chartModel.rows as row (row.key)}
            {@const isOpen = selectedUmaKey === row.key}
            {@const allSkills = row.uma ? skillSliceTotals(row.uma) : null}
            <div
              class="tt-chart-item"
              class:is-open={isOpen}
              role="listitem"
            >
              <button
                type="button"
                class="tt-chart-row-btn"
                aria-expanded={isOpen}
                title={row.title}
                onclick={() => toggleRowBreakdown(row.key)}
              >
                <span class="tt-chart-runner">
                  {#if row.cardId !== undefined}
                    <Artwork
                      src={portrait(row.cardId)}
                      alt=""
                      size="xs"
                    />
                  {/if}
                  <span class="tt-chart-runner-text">
                    <strong class="tt-chart-runner-name">{row.name}</strong>
                    <span class="tt-chart-runner-sub">{row.slotLabel}</span>
                  </span>
                </span>

                <span class="tt-chart-bar-wrap">
                  <svg
                    class="tt-bar-svg"
                    viewBox="0 0 1000 22"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <line
                      x1="250"
                      y1="0"
                      x2="250"
                      y2="22"
                      class="tt-grid-line"
                    />
                    <line
                      x1="500"
                      y1="0"
                      x2="500"
                      y2="22"
                      class="tt-grid-line"
                    />
                    <line
                      x1="750"
                      y1="0"
                      x2="750"
                      y2="22"
                      class="tt-grid-line"
                    />
                    {#each row.segments as seg (seg.id)}
                      <rect
                        x={seg.x}
                        y="2"
                        width={Math.max(1, seg.width)}
                        height="11"
                        rx="1.5"
                        fill={seg.color}
                      />
                    {/each}
                    <line
                      x1={chartModel.teamAvgX}
                      y1="0"
                      x2={chartModel.teamAvgX}
                      y2="22"
                      class="tt-avg-line"
                    />
                    {#if row.spread}
                      <line
                        x1={row.spread.p25X}
                        y1="17.5"
                        x2={row.spread.p75X}
                        y2="17.5"
                        class="tt-spread-iqr"
                      />
                      <line
                        x1={row.spread.medX}
                        y1="15"
                        x2={row.spread.medX}
                        y2="20"
                        class="tt-spread-med"
                      />
                      <rect
                        x={row.spread.minX - 2}
                        y="16"
                        width="4"
                        height="3"
                        class="tt-spread-end"
                      />
                      <rect
                        x={row.spread.maxX - 2}
                        y="16"
                        width="4"
                        height="3"
                        class="tt-spread-end"
                      />
                    {/if}
                  </svg>
                </span>

                <span class="tt-chart-score-cell">
                  <strong>{formatInt(row.avgScore)}</strong>
                  <span
                    class="tt-chart-chevron"
                    class:is-open={isOpen}
                    aria-hidden="true"
                  >
                    <Icon
                      name="chevron"
                      size={12}
                    />
                  </span>
                </span>
              </button>

              {#if isOpen}
                <div class="tt-inline-breakdown">
                  <div class="tt-inline-slices">
                    {#each row.breakdownItems as item (item.id)}
                      <div class="tt-inline-slice">
                        <span class="tt-inline-slice-name">
                          <i style:background={item.color}></i>
                          {item.label}
                        </span>
                        <span class="tt-inline-slice-val">
                          <strong>{formatInt(item.value)}</strong>
                          <span>{item.share}%</span>
                        </span>
                        {#if item.note}
                          <span class="tt-inline-slice-note">{item.note}</span>
                        {/if}
                      </div>
                    {/each}
                  </div>

                  <div class="tt-inline-breakdown-foot">
                    <div class="tt-inline-meta">
                      {#if allSkills && allSkills.total > 0 && activeMode === 'slices'}
                        <span>
                          Skills total <strong>{formatInt(allSkills.total)}</strong>
                          {#if allSkills.proc}
                            {` (${formatPct(allSkills.proc.rate)} proc)`}
                          {/if}
                        </span>
                      {/if}
                      {#if row.spread}
                        <span>
                          Med <strong>{formatInt(row.spread.median)}</strong>
                          · Range{' '}
                          {formatInt(row.spread.min)}-{formatInt(row.spread.max)}
                        </span>
                      {/if}
                      {#if row.stats}
                        <span>
                          Avg #{row.stats.avgFinishOrder.toFixed(1)} · Win{' '}
                          {formatPct(row.stats.winRate)}
                          {#if row.stats.fullSpurtRate !== null}
                            {` · Spurt ${formatPct(row.stats.fullSpurtRate)}`}
                          {/if}
                        </span>
                      {/if}
                    </div>
                    {#if oninspectuma}
                      <Button
                        size="sm"
                        variant="ghost"
                        onclick={() => oninspectuma(row.key)}
                      >
                        Full inspector
                      </Button>
                    {/if}
                  </div>
                </div>
              {/if}
            </div>
          {/each}
        </div>

        <div
          class="tt-chart-ticks-row"
          aria-hidden="true"
        >
          <span></span>
          <div class="tt-chart-ticks">
            {#each chartModel.ticks as tick (tick.pct)}
              <span style:left={`${tick.pct}%`}>{tick.label}</span>
            {/each}
          </div>
          <span></span>
        </div>
      </div>
    {:else}
      <EmptyState
        compact
        icon="chart"
        title="No score breakdown recorded"
        description="Score slices appear when captures include Team Trials scoring rows."
      />
    {/if}
  </ChartFrame>
</div>
