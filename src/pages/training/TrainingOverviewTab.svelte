<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import { umaOutfitIcon } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { theme } from '@/stores/theme';
  import { feedPlayerName, getParseTier } from './training-analysis';
  import { buildPersonalTrendChart } from './training-charts';
  import type { TrainingOverviewOutput, TrainingRunFeedRow, TrainingTab } from './training-types';

  interface Props {
    overview: TrainingOverviewOutput;
    ownRuns: readonly TrainingRunFeedRow[];
    characters: ReadonlyMap<number, CharacterData>;
    onOpenTab: (tab: TrainingTab) => void;
    onInspectRun: (run: TrainingRunFeedRow) => void;
  }

  let { overview, ownRuns, characters, onOpenTab, onInspectRun }: Props = $props();

  const personalTrendOption = $derived(
    ownRuns.length >= 2 ? buildPersonalTrendChart($theme, ownRuns) : null
  );

  function traineeName(cardId: number): string {
    return characters.get(cardId)?.name ?? (cardId ? `Trainee #${cardId}` : 'Unknown');
  }

  function formatScenario(id: number): string {
    return scenarioLabel(id) ?? `Scenario #${id}`;
  }
</script>

<div class="training-stack">
  <div
    class="kpi-grid"
    aria-label="Global flywheel metrics"
  >
    <div class="kpi-tile">
      <small>Completed Runs</small>
      <strong>{overview.total_runs.toLocaleString('en-US')}</strong>
      <span class="kpi-tile-sub">
        {overview.manual_runs.toLocaleString('en-US')} manual, {overview.independent_runs.toLocaleString(
          'en-US'
        )} independent
      </span>
    </div>
    <div class="kpi-tile">
      <small>Unique Decks</small>
      <strong>{overview.unique_decks.toLocaleString('en-US')}</strong>
      <span class="kpi-tile-sub">
        {overview.unique_players.toLocaleString('en-US')} contributors
      </span>
    </div>
    <div class="kpi-tile">
      <small>Best Score</small>
      <div style="display:flex;align-items:center;gap:8px;">
        <strong>{overview.best_score.toLocaleString('en-US')}</strong>
        {#if overview.best_score > 0}
          <RankBadge
            score={overview.best_score}
            size="sm"
          />
        {/if}
      </div>
      <span class="kpi-tile-sub">
        Best 5-Stat: {overview.best_stat_sum.toLocaleString('en-US')}
      </span>
    </div>
    <div class="kpi-tile">
      <small>Best Fans</small>
      <strong>{overview.best_fans.toLocaleString('en-US')}</strong>
      <span class="kpi-tile-sub">
        {overview.turns_analyzed.toLocaleString('en-US')} turns analyzed
      </span>
    </div>
  </div>

  {#if personalTrendOption}
    <section class="training-card">
      <div class="training-card-head">
        <h2>Your Recent Progression (Score &amp; FFLogs Parse %)</h2>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => onOpenTab('runs')}
        >
          All My Runs
        </Button>
      </div>
      <LazyEChartsSurface
        option={personalTrendOption}
        label="Personal training score and parse percentile trend"
        height={240}
      />
    </section>
  {/if}

  <section
    class="training-card"
    aria-labelledby="scenario-cutoffs-heading"
  >
    <div class="training-card-head">
      <h2 id="scenario-cutoffs-heading">Scenario Parse Cutoffs (FFLogs Benchmarks)</h2>
      <span class="training-muted">Rating thresholds across active scenarios</span>
    </div>
    <div class="training-table-wrap">
      <table class="training-table">
        <thead>
          <tr>
            <th>Scenario</th>
            <th class="num-cell">Runs</th>
            <th class="num-cell">Turn Logs</th>
            <th class="num-cell">P50 (Rare)</th>
            <th class="num-cell">P75 (Epic)</th>
            <th class="num-cell">P90 (High)</th>
            <th class="num-cell">P95 (Orange)</th>
            <th class="num-cell">P99 (Pink)</th>
            <th class="num-cell">Best</th>
            <th class="num-cell">Avg 5-Stat</th>
          </tr>
        </thead>
        <tbody>
          {#each overview.scenarios as sc (sc.scenario_id)}
            <tr>
              <td><strong>{formatScenario(sc.scenario_id)}</strong></td>
              <td class="num-cell">{sc.total_runs.toLocaleString('en-US')}</td>
              <td class="num-cell">{sc.turn_log_runs.toLocaleString('en-US')}</td>
              <td
                class="num-cell"
                style="color:var(--parse-blue);font-weight:700;"
              >
                {Math.round(sc.score_percentiles.p50).toLocaleString('en-US')}
              </td>
              <td
                class="num-cell"
                style="color:var(--parse-purple);font-weight:700;"
              >
                {Math.round(sc.score_percentiles.p75).toLocaleString('en-US')}
              </td>
              <td
                class="num-cell"
                style="color:var(--parse-purple);font-weight:700;"
              >
                {Math.round(sc.score_percentiles.p90).toLocaleString('en-US')}
              </td>
              <td
                class="num-cell"
                style="color:var(--parse-orange);font-weight:700;"
              >
                {Math.round(sc.score_percentiles.p95).toLocaleString('en-US')}
              </td>
              <td
                class="num-cell"
                style="color:var(--parse-pink);font-weight:700;"
              >
                {Math.round(sc.score_percentiles.p99).toLocaleString('en-US')}
              </td>
              <td class="num-cell"><strong>{sc.best_score.toLocaleString('en-US')}</strong></td>
              <td class="num-cell">{Math.round(sc.avg_stat_sum).toLocaleString('en-US')}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>

  <div class="two-col-grid">
    <section class="training-card">
      <div class="training-card-head">
        <h2>Latest Uploaded Runs</h2>
        <Button
          variant="ghost"
          size="sm"
          onclick={() => onOpenTab('runs')}
        >
          All runs →
        </Button>
      </div>
      <div class="run-feed-list">
        {#each overview.latest_runs.slice(0, 8) as run (run.run_id)}
          {@const tier = getParseTier(run.parse_pct)}
          <button
            type="button"
            class="run-feed-row"
            onclick={() => onInspectRun(run)}
          >
            <span class="entity-cell">
              <img
                src={umaOutfitIcon(run.card_id, 'normal')}
                alt={traineeName(run.card_id)}
                loading="lazy"
              />
              <span class="entity-cell-text">
                <strong>{traineeName(run.card_id)}</strong>
                <small>
                  {formatScenario(run.scenario_id)}, {run.races_run} races, {feedPlayerName(run)}
                </small>
              </span>
            </span>
            <span style="display:inline-flex;align-items:center;gap:8px;">
              <span
                class="parse-pill"
                style:color={tier.color}
                style:background={tier.bg}
              >
                {Math.round(run.parse_pct)}
              </span>
              <strong>{run.rank_score.toLocaleString('en-US')}</strong>
              <RankBadge
                score={run.rank_score}
                size="xs"
              />
            </span>
          </button>
        {/each}
      </div>
    </section>

    <section class="training-card">
      <div class="training-card-head">
        <h2>Top Scores (Last 30 Days)</h2>
        <Button
          variant="ghost"
          size="sm"
          onclick={() => onOpenTab('decks')}
        >
          Deck meta →
        </Button>
      </div>
      <div class="run-feed-list">
        {#each overview.top_runs_30d.slice(0, 8) as run (run.run_id)}
          {@const tier = getParseTier(run.parse_pct)}
          <button
            type="button"
            class="run-feed-row"
            onclick={() => onInspectRun(run)}
          >
            <span class="entity-cell">
              <img
                src={umaOutfitIcon(run.card_id, 'normal')}
                alt={traineeName(run.card_id)}
                loading="lazy"
              />
              <span class="entity-cell-text">
                <strong>{traineeName(run.card_id)}</strong>
                <small>
                  {formatScenario(run.scenario_id)}, 5-Stat {run.stat_sum.toLocaleString('en-US')}
                  {#if run.has_turn_log}
                    <Badge tone="success">Turn Log</Badge>
                  {/if}
                </small>
              </span>
            </span>
            <span style="display:inline-flex;align-items:center;gap:8px;">
              <span
                class="parse-pill"
                style:color={tier.color}
                style:background={tier.bg}
              >
                {Math.round(run.parse_pct)}
              </span>
              <strong>{run.rank_score.toLocaleString('en-US')}</strong>
              <RankBadge
                score={run.rank_score}
                size="xs"
              />
            </span>
          </button>
        {/each}
      </div>
    </section>
  </div>
</div>
