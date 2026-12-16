<script lang="ts">
  import AptitudeGrid from '@/components/game/AptitudeGrid.svelte';
  import Button from '@/components/controls/Button.svelte';
  import type { LiveCareerViewModel } from '../career-helper';
  import type { LiveSparkReadiness } from '../career-sparks';

  interface Props {
    career: LiveCareerViewModel;
    showRecommendation: boolean;
    showEvScore: boolean;
    paceStatus: 'loading' | 'ready' | 'error';
    turnActionSummary: { label: string; reason: string } | null;
    liveSparkReadiness: LiveSparkReadiness | null;
    wantedBlueCount: number;
    onshowsparks: () => void;
  }

  let {
    career,
    showRecommendation,
    showEvScore,
    paceStatus,
    turnActionSummary,
    liveSparkReadiness,
    wantedBlueCount,
    onshowsparks
  }: Props = $props();

  function blueSparkPct(readiness: LiveSparkReadiness | null, wantedBlueCount: number): number {
    if (!readiness) return 0;
    if (wantedBlueCount > 0) return readiness.targetBlueHitPct;
    return readiness.any3StarBluePct;
  }

  const bluePct = $derived(blueSparkPct(liveSparkReadiness, wantedBlueCount));
</script>

<div
  class="career-intel-body"
  aria-label="Run pace, live percentile judge, and aptitudes"
>
  {#if career.livePaceJudge}
    <div class="intel-pace-banner">
      <strong>
        P{career.livePaceJudge.parsePct}
        {career.livePaceJudge.verdict}
      </strong>
      <span>{career.livePaceJudge.detail}</span>
    </div>
  {:else if paceStatus === 'loading'}
    <span>Loading turn comparisons...</span>
  {:else if paceStatus === 'error'}
    <span>Community turn comparisons are unavailable.</span>
  {:else}
    <span>No comparison for this scenario and turn.</span>
  {/if}

  <div class="pace-strip">
    <div class="pace-kpi">
      <span>Total Stats</span>
      <strong>{career.pace.totalStats.toLocaleString('en-US')}</strong>
      <small>
        {career.pace.statsPerTurn}/t
        {#if career.turnDelta && career.turnDelta.totalStats !== 0}
          ({career.turnDelta.totalStats > 0 ? '+' : ''}{career.turnDelta.totalStats})
        {/if}
      </small>
    </div>
    <div class="pace-kpi">
      <span>Projected</span>
      <strong>{career.pace.projectedFinalStats.toLocaleString('en-US')}</strong>
      <small>at T{career.maxTurns}</small>
    </div>
    <div class="pace-kpi">
      <span>SP Pace</span>
      <strong>{career.pace.spPerTurn}/t</strong>
      <small>{career.skillPoints} banked</small>
    </div>
    <div
      class="pace-kpi"
      title={career.pace.benchmarkBestScore === null && showRecommendation
        ? turnActionSummary?.reason
        : undefined}
    >
      <span>
        {career.pace.benchmarkBestScore !== null ? 'Best Score' : 'Best Move'}
      </span>
      <strong>
        {#if career.pace.benchmarkBestScore !== null}
          {career.pace.benchmarkBestScore.toLocaleString('en-US')}
        {:else if showRecommendation && career.turnAction && turnActionSummary}
          {turnActionSummary.label}
          {#if showEvScore && career.turnAction.kind === 'train'}
            ({Math.round(career.turnAction.evScore)})
          {/if}
        {:else}
          -
        {/if}
      </strong>
      <small>
        {#if career.pace.benchmarkAvgScore !== null}
          Avg {career.pace.benchmarkAvgScore.toLocaleString('en-US')}
        {:else}
          This turn
        {/if}
      </small>
    </div>
  </div>

  {#if liveSparkReadiness}
    <div
      class="spark-readiness-row"
      aria-label="Live parent spark readiness summary"
    >
      <div class="spark-readiness-head">
        <div class="spark-readiness-inline">
          <span class="spark-readiness-title">
            Sparks {liveSparkReadiness.readinessScore}%
          </span>
          <span class="spark-readiness-metrics">
            <strong title="3-star Blue spark odds at current stats">
              3★ Blue {bluePct.toFixed(1)}%
            </strong>
            <span
              title={`Eligible A/S Pink aptitudes: ${liveSparkReadiness.eligiblePinkKeys.join(', ')}`}
            >
              Pink {liveSparkReadiness.pinkPerAptPct}%
            </span>
            <span
              title={`Expected white sparks from ${liveSparkReadiness.whiteCandidateCount} candidates`}
            >
              Avg {liveSparkReadiness.expectedWhites}W
            </span>
          </span>
        </div>
        <div class="spark-pace-link">
          <Button
            variant="ghost"
            size="sm"
            onclick={onshowsparks}
          >
            Sparks
          </Button>
        </div>
      </div>
    </div>
  {/if}

  {#if career.aptitudes.length > 0}
    <AptitudeGrid
      items={career.aptitudes}
      layout="rows"
      compact
    />
  {/if}
</div>

<style>
  @import './career-pace-intel.css';
</style>
