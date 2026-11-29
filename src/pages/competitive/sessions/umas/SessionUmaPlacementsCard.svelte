<script lang="ts">
  import { moodIcon } from '@/lib/game-assets/art-links';
  import { moodName, ordinalPlace } from '@/lib/race/replay/race-display';
  import { rate } from '../../analysis-view';
  import { formatRate } from '../session-insights';
  import { rateClass } from '../session-kpis';
  import { average, type UmaRun } from './session-uma-records';

  /** Where one Uma finished across her runs, and how each mood she ran in did. */
  let {
    runs,
    neutralWin,
    fieldSize
  }: {
    runs: UmaRun[];
    neutralWin: number;
    /** The largest field she ran in, so every finishing place gets a column. */
    fieldSize: number;
  } = $props();

  const neutral = $derived({ win: neutralWin });
  const podiums = $derived(runs.filter((run) => run.finishOrder <= 3).length);
  const podiumRate = $derived(rate(podiums, runs.length));

  const placementCounts = $derived.by(() => {
    const maxFinish = Math.max(
      0,
      ...runs.map((run) => (Number.isFinite(run.finishOrder) ? Math.floor(run.finishOrder) : 0))
    );
    const field = Math.max(1, Math.min(36, Math.max(fieldSize, maxFinish)));
    const counts = Array<number>(field).fill(0);
    for (const run of runs) {
      const slot = Math.floor(run.finishOrder) - 1;
      if (slot >= 0 && slot < counts.length) {
        counts[slot] = (counts[slot] ?? 0) + 1;
      }
    }

    return counts;
  });
  const mostPlacements = $derived(Math.max(1, ...placementCounts));

  const moodBreakdown = $derived.by(() => {
    const groups = new Map<number, UmaRun[]>();
    for (const run of runs) {
      if (run.mood === undefined) continue;
      const list = groups.get(run.mood);
      if (list) list.push(run);
      else groups.set(run.mood, [run]);
    }

    return [5, 4, 3, 2, 1]
      .filter((mood) => groups.has(mood))
      .map((mood) => {
        const list = groups.get(mood)!;
        const moodWins = list.filter((run) => run.finishOrder === 1).length;
        const moodTop3 = list.filter((run) => run.finishOrder <= 3).length;
        const label = moodName(mood);
        return {
          mood,
          label: label ?? String(mood),
          icon: label ? moodIcon(label) : undefined,
          runs: list.length,
          wins: moodWins,
          top3: moodTop3,
          winRate: rate(moodWins, list.length),
          top3Rate: rate(moodTop3, list.length),
          avgFinish: average(list.map((run) => run.finishOrder)) ?? 0
        };
      });
  });
</script>

<section
  class="report-block report-card placements-mood-card"
  aria-label="Placements and mood breakdown"
>
  <header class="section-heading">
    <h3>
      Placements &amp; mood
      <small>
        {runs.length}
        {runs.length === 1 ? 'run' : 'runs'}, {formatRate(podiumRate)} podium
      </small>
    </h3>
  </header>

  <div
    class="placements-mood-body"
    class:has-mood={moodBreakdown.length > 0}
  >
    <ol
      class="placements"
      style:--places={placementCounts.length}
    >
      {#each placementCounts as count, index (index)}
        {@const share = rate(count, runs.length)}
        <li
          title={`${ordinalPlace(index + 1)}: ${count} ${count === 1 ? 'race' : 'races'} (${formatRate(share)})`}
        >
          <strong>{count > 0 ? Math.round(share) + '%' : '0%'}</strong>
          <span class="bar">
            <i
              class:win={index === 0}
              class:podium={index === 1 || index === 2}
              style:height={(count / mostPlacements) * 100 + '%'}
            ></i>
          </span>
          <span class="place-label">{ordinalPlace(index + 1)}</span>
          <small>{count}</small>
        </li>
      {/each}
    </ol>

    {#if moodBreakdown.length > 0}
      <div class="mood-panel">
        <table class="compact-table">
          <thead>
            <tr>
              <th scope="col">Mood</th>
              <th scope="col">Runs</th>
              <th scope="col">Win</th>
              <th scope="col">Top 3</th>
              <th scope="col">Avg.</th>
            </tr>
          </thead>
          <tbody>
            {#each moodBreakdown as item (item.mood)}
              <tr>
                <th scope="row">
                  <span class="mood-row-label">
                    {#if item.icon}
                      <img
                        src={item.icon}
                        alt=""
                        width="20"
                        height="20"
                      />
                    {/if}
                    <span>{item.label}</span>
                  </span>
                </th>
                <td>{item.runs}</td>
                <td>
                  <strong class={rateClass(item.winRate, item.runs, neutral.win)}>
                    {formatRate(item.winRate)}
                  </strong>
                  <small>{item.wins}/{item.runs}</small>
                </td>
                <td>{formatRate(item.top3Rate)}</td>
                <td>#{item.avgFinish.toFixed(1)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}
  </div>
</section>

<style>
  @import '../../race-analysis/diagnostics/diagnostics-section.css';
  @import '../../race-analysis/diagnostics/report-card.css';
  @import '../../race-analysis/diagnostics/report/report-section.css';
  @import './session-uma-placements.css';
</style>
