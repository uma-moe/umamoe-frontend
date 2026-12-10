<script lang="ts">
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { runningStyleName } from '@/lib/race/replay/race-display';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { portrait } from '../../analysis-view';
  import {
    DISTANCE_CATEGORIES,
    distanceCategoryFromMeters,
    effectiveTeamTrialStats,
    SCORE_SLICES,
    type TeamTrialDistanceCategory,
    type TeamTrialLeaderboard,
    type TeamTrialUmaEntry
  } from './team-trial-leaderboard';

  let {
    captures,
    leaderboard,
    activeDistance = '',
    onselectdistance,
    oninspectuma
  }: {
    captures: ParsedRaceCapture[];
    leaderboard: TeamTrialLeaderboard;
    activeDistance?: '' | TeamTrialDistanceCategory;
    onselectdistance: (category: '' | TeamTrialDistanceCategory) => void;
    oninspectuma?: (umaKey: string) => void;
  } = $props();

  const CATEGORY_BY_TYPE: Readonly<Record<number, TeamTrialDistanceCategory>> = {
    1: 'Sprint',
    2: 'Mile',
    3: 'Medium',
    4: 'Long',
    5: 'Dirt'
  };

  const CATEGORY_DOT_COLORS: Readonly<Record<TeamTrialDistanceCategory, string>> = {
    Sprint: 'var(--distance-sprint)',
    Mile: 'var(--distance-mile)',
    Medium: 'var(--distance-medium)',
    Long: 'var(--distance-long)',
    Dirt: 'var(--distance-dirt)'
  };

  function shortStyle(label: string | null | undefined): string | null {
    if (!label) return null;
    const lower = label.toLowerCase();
    if (lower.includes('runaway') || lower.includes('oonige')) return 'Runaway';
    if (lower.includes('front')) return 'Front';
    if (lower.includes('pace')) return 'Pace';
    if (lower.includes('late')) return 'Late';
    if (lower.includes('end')) return 'End';
    return label;
  }

  function umaStyle(uma: TeamTrialUmaEntry): string | null {
    const fromMatch = shortStyle(uma.matches[0]?.runningStyle);
    if (fromMatch) return fromMatch;
    const rawNum = Number(
      uma.runner.result?.runningStyle ?? uma.runner.raw.running_style ?? uma.runner.raw.runningStyle
    );
    if (Number.isFinite(rawNum) && rawNum >= 1 && rawNum <= 5) {
      return shortStyle(rawNum === 5 ? 'Runaway' : runningStyleName(rawNum));
    }
    return null;
  }

  function captureCategory(capture: ParsedRaceCapture): TeamTrialDistanceCategory | null {
    const tt = capture.teamTrial;
    if (!tt) return null;
    if (tt.distanceType !== undefined && Object.hasOwn(CATEGORY_BY_TYPE, tt.distanceType)) {
      return CATEGORY_BY_TYPE[tt.distanceType]!;
    }
    if (tt.surface === 'Dirt') return 'Dirt';
    if (capture.raceDistance && capture.raceDistance > 0) {
      return distanceCategoryFromMeters(capture.raceDistance);
    }
    return null;
  }

  function formatInt(value: number): string {
    return Math.round(value).toLocaleString('en-US');
  }

  const rows = $derived.by(() => {
    const roundBuckets = new Map<
      TeamTrialDistanceCategory,
      { rounds: number; wins: number; scoreSum: number; scoreCount: number }
    >();

    for (const capture of captures) {
      const tt = capture.teamTrial;
      if (!tt || tt.unmatchedTeam) continue;
      const cat = captureCategory(capture);
      if (!cat) continue;
      const bucket = roundBuckets.get(cat) ?? { rounds: 0, wins: 0, scoreSum: 0, scoreCount: 0 };
      bucket.rounds += 1;
      if (tt.winType === 1) bucket.wins += 1;
      let roundScore = tt.teamTotalScore;
      if (roundScore === undefined) {
        const playerSum = capture.runners
          .filter((r) => r.isPlayer && r.teamTrialScores?.length)
          .reduce(
            (sum, r) => sum + (r.teamTrialScores?.reduce((acc, s) => acc + s.score, 0) ?? 0),
            0
          );
        if (playerSum > 0) roundScore = playerSum;
      }
      if (roundScore !== undefined && Number.isFinite(roundScore)) {
        bucket.scoreSum += roundScore;
        bucket.scoreCount += 1;
      }
      roundBuckets.set(cat, bucket);
    }

    const built = DISTANCE_CATEGORIES.map((category) => {
      const bucket = roundBuckets.get(category) ?? {
        rounds: 0,
        wins: 0,
        scoreSum: 0,
        scoreCount: 0
      };
      const teamUmas = leaderboard.umas
        .filter(
          (u) =>
            u.inCurrentTeam &&
            (u.currentTeamDistanceCategory === category || u.currentTeamSlot === category)
        )
        .map((uma) => ({
          uma,
          avgScore: effectiveTeamTrialStats(uma, category).stats.avgScore,
          style: umaStyle(uma)
        }))
        .sort((a, b) => b.avgScore - a.avgScore);

      const styleCounts = new Map<string, number>();
      for (const member of teamUmas) {
        if (member.style) styleCounts.set(member.style, (styleCounts.get(member.style) ?? 0) + 1);
      }
      const styleEntries = [...styleCounts.entries()].sort((a, b) => b[1] - a[1]);
      const hasCollision = styleEntries.some(([, count]) => count >= 2);
      const styleSummary = styleEntries.length
        ? styleEntries.map(([name, count]) => (count > 1 ? `${count}x ${name}` : name)).join(' · ')
        : '-';

      const sliceMeans = SCORE_SLICES.map((slice) => ({
        id: slice.id,
        label: slice.shortLabel,
        color: slice.color,
        value: teamUmas.reduce(
          (sum, member) => sum + Math.max(0, member.uma.scoreComponents[slice.id]?.mean ?? 0),
          0
        )
      })).filter((item) => item.value > 0);
      const sliceSum = sliceMeans.reduce((sum, item) => sum + item.value, 0);

      const avgTeamScore = bucket.scoreCount > 0 ? bucket.scoreSum / bucket.scoreCount : null;
      const breakdownTitle = sliceMeans
        .map(
          (s) =>
            `${s.label}: ${formatInt(s.value)} (${sliceSum > 0 ? Math.round((s.value / sliceSum) * 100) : 0}%)`
        )
        .join(' · ');

      return {
        category,
        rounds: bucket.rounds,
        wins: bucket.wins,
        winRate: bucket.rounds > 0 ? bucket.wins / bucket.rounds : null,
        avgTeamScore,
        styleSummary,
        hasCollision,
        members: teamUmas,
        slices: sliceMeans,
        sliceSum,
        breakdownTitle
      };
    }).filter((row) => row.rounds > 0 || row.members.length > 0);

    const maxScore = Math.max(1, ...built.map((r) => r.avgTeamScore ?? r.sliceSum));
    return built.map((row) => ({
      ...row,
      barFillPct: Math.min(100, ((row.avgTeamScore ?? row.sliceSum) / maxScore) * 100)
    }));
  });

  const teamBreakdown = $derived.by(() => {
    const active = leaderboard.umas.filter(
      (u) => u.inCurrentTeam && Object.keys(u.scoreComponents).length > 0
    );
    const pool = active.length > 0 ? active : leaderboard.umas;
    if (!pool.length) return null;

    const totalAvgPerRunner =
      pool.reduce((sum, u) => sum + effectiveTeamTrialStats(u).stats.avgScore, 0) / pool.length;

    const slices = SCORE_SLICES.map((slice) => {
      const meanPerRunner =
        pool.reduce((sum, u) => sum + Math.max(0, u.scoreComponents[slice.id]?.mean ?? 0), 0) /
        pool.length;
      const matchProjected = meanPerRunner * pool.length;

      let procAvg: number | null = null;
      if (slice.skillKind) {
        const rates = pool
          .map((u) => u.skillProc?.[slice.skillKind!]?.rate)
          .filter((r): r is number => r !== undefined);
        if (rates.length > 0) {
          procAvg = rates.reduce((sum, r) => sum + r, 0) / rates.length;
        }
      }

      return {
        id: slice.id,
        label: slice.shortLabel,
        fullLabel: slice.label,
        color: slice.color,
        meanPerRunner,
        matchProjected,
        procAvg
      };
    });

    const sliceTotal = slices.reduce((sum, s) => sum + s.meanPerRunner, 0);
    const denom = Math.max(1, sliceTotal || totalAvgPerRunner);

    return {
      runnerCount: pool.length,
      slices: slices
        .map((s) => ({
          ...s,
          share: Math.round((s.meanPerRunner / denom) * 100)
        }))
        .filter((s) => s.meanPerRunner > 0)
    };
  });
</script>

{#if rows.length > 0}
  <div
    class="tt-category-panel"
    role="region"
    aria-label="Category breakdown"
  >
    <ChartFrame
      id="tt-squads-by-category"
      title="Squads by category"
      description="Average team score, active runners, and running-style mix by category. Select a category to filter the roster table or a portrait to inspect her build."
      plain
      surface
      state="ready"
    >
      {#snippet actions()}
        {#if activeDistance}
          <Button
            size="sm"
            variant="secondary"
            onclick={() => onselectdistance('')}
          >
            All distances
          </Button>
        {/if}
      {/snippet}

      <div class="tt-squad-body">
        <div class="tt-squad-head-row">
          <span>Category</span>
          <span>Runners</span>
          <span>Style mix & score</span>
        </div>

        <div class="tt-squad-list">
          {#each rows as row (row.category)}
            {@const isSelected = activeDistance === row.category}
            <div
              class="tt-squad-row"
              class:is-selected={isSelected}
            >
              <button
                type="button"
                class="tt-squad-cat-btn"
                aria-pressed={isSelected}
                onclick={() => onselectdistance(isSelected ? '' : row.category)}
              >
                <span class="tt-squad-cat-title">
                  <i
                    class="tt-dist-dot"
                    style:background={CATEGORY_DOT_COLORS[row.category]}
                    aria-hidden="true"
                  ></i>
                  <strong>{row.category}</strong>
                </span>
                {#if row.winRate !== null}
                  <span class="tt-squad-record">
                    {row.wins}-{row.rounds - row.wins} · {Math.round(row.winRate * 100)}%
                  </span>
                {/if}
              </button>

              <div
                class="tt-squad-portraits"
                aria-label={`${row.category} active runners`}
              >
                {#each row.members as member (member.uma.key)}
                  <button
                    type="button"
                    class="tt-squad-avatar-btn"
                    title={`${member.uma.name} (${member.style ?? '-'}) — Avg ${formatInt(member.avgScore)}`}
                    aria-label={`Inspect ${member.uma.name}`}
                    onclick={() => oninspectuma?.(member.uma.key)}
                  >
                    {#if member.uma.cardId !== undefined}
                      <Artwork
                        src={portrait(member.uma.cardId)}
                        alt=""
                        size="xs"
                      />
                    {/if}
                    <span class="tt-squad-avatar-score">{Math.round(member.avgScore / 1000)}k</span>
                  </button>
                {/each}
              </div>

              <div
                class="tt-squad-score-block"
                title={row.breakdownTitle}
              >
                <div class="tt-squad-score-top">
                  <span
                    class="tt-cat-styles"
                    class:is-collision={row.hasCollision}
                    title={row.hasCollision
                      ? 'Duplicate running styles compete for mid/late style-lead bonuses'
                      : 'Distinct running styles across all runners'}
                  >
                    {#if row.hasCollision}
                      <i
                        class="tt-collision-dot"
                        aria-hidden="true"
                      ></i>
                    {/if}
                    {row.styleSummary}
                  </span>
                  <strong class="tt-squad-avg">
                    {row.avgTeamScore !== null ? formatInt(row.avgTeamScore) : '-'}
                  </strong>
                </div>

                {#if row.slices.length > 0 && row.sliceSum > 0}
                  <div
                    class="tt-mini-stack-track"
                    aria-hidden="true"
                  >
                    <div
                      class="tt-mini-stack-bar"
                      style:width={`${row.barFillPct}%`}
                    >
                      {#each row.slices as seg (seg.id)}
                        <span
                          style:flex-grow={seg.value}
                          style:background={seg.color}
                        ></span>
                      {/each}
                    </div>
                  </div>
                {/if}
              </div>
            </div>
          {/each}
        </div>

        {#if teamBreakdown && teamBreakdown.slices.length > 0}
          <div
            class="tt-squad-sources"
            aria-label="Score sources"
          >
            <div class="tt-squad-sources-head">
              <h4>Score sources</h4>
              <span>{`Avg / runner (${teamBreakdown.runnerCount} active)`}</span>
            </div>

            <div
              class="tt-team-stack-bar"
              aria-hidden="true"
            >
              {#each teamBreakdown.slices as slice (slice.id)}
                <span
                  style:flex-grow={slice.meanPerRunner}
                  style:background={slice.color}
                  title={`${slice.fullLabel}: ${formatInt(slice.meanPerRunner)} / runner (${slice.share}%)`}
                ></span>
              {/each}
            </div>

            <div class="tt-team-slice-grid">
              {#each teamBreakdown.slices as slice (slice.id)}
                <div class="tt-team-slice-item">
                  <span class="tt-team-slice-label">
                    <i style:background={slice.color}></i>
                    {slice.label}
                  </span>
                  <span class="tt-team-slice-nums">
                    <strong>{formatInt(slice.meanPerRunner)}</strong>
                    <span>{slice.share}%</span>
                  </span>
                  <span class="tt-team-slice-proc">
                    {slice.procAvg !== null
                      ? `${Math.round(slice.procAvg * 100)}% proc`
                      : `${formatInt(slice.matchProjected)}/m`}
                  </span>
                </div>
              {/each}
            </div>
          </div>
        {/if}
      </div>
    </ChartFrame>
  </div>
{/if}
