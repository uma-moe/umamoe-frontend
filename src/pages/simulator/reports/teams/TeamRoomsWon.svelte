<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import SimulatorRunnerFace from '../SimulatorRunnerFace.svelte';
  import type { SimulatorUma } from '../../simulator-uma';
  import type { TeamComparison } from '../../simulator-repository';
  import { percent, teamColor } from './team-comparison';
  import { memberWins, roomSwing, teamWins } from './team-rooms';

  /** Where each team's wins come from, and the rooms that changed hands against the baseline. */
  let {
    comparison,
    teams,
    baselineIndex
  }: {
    comparison: TeamComparison;
    teams: Array<{ name: string; umas: SimulatorUma[] }>;
    baselineIndex: number;
  } = $props();

  /** The bars end on a round share a little past the best team's likely rate. */
  const SCALE_STEP = 0.05;

  const uid = $props.id();

  const rooms = $derived(comparison.rooms);
  const baselineName = $derived(comparison.teams[baselineIndex]?.name ?? 'the baseline');
  const baselineRate = $derived(comparison.teams[baselineIndex]?.win_rate.mean ?? 0);
  const hasRivals = $derived(comparison.teams.length > 1);
  const wins = $derived(comparison.teams.map(teamWins));

  const scaleEnd = $derived.by(() => {
    const best = Math.max(...comparison.teams.map((team) => team.win_rate.mean), 0);
    return Math.min(1, Math.max(SCALE_STEP, Math.ceil(best / SCALE_STEP + 1e-9) * SCALE_STEP));
  });

  const rows = $derived(
    comparison.teams.map((team, index) => ({
      index,
      name: team.name,
      rate: team.win_rate.mean,
      shares: memberWins(team).map((won, place) => ({
        place,
        won,
        uma: teams[index]?.umas[place]
      })),
      swing: index === baselineIndex ? undefined : roomSwing(wins[index]!, wins[baselineIndex]!)
    }))
  );

  const widestSwing = $derived(
    Math.max(1, ...rows.flatMap((row) => (row.swing ? [row.swing.gained, row.swing.lost] : [])))
  );

  const share = (won: number) => (rooms > 0 ? won / rooms : 0);
  const along = (rate: number) => (rate / scaleEnd) * 100 + '%';
  const count = (value: number) => value.toLocaleString('en-US');
  const runnerName = (uma: SimulatorUma | undefined, place: number) =>
    uma?.name ?? 'Runner ' + (place + 1);
</script>

<ChartFrame
  id={uid + '-rooms-won'}
  title="Rooms won"
  description={'Each bar is the share of the ' +
    count(rooms) +
    ' rooms a team won, split by which of its runners took the win.' +
    (hasRivals
      ? ' The dashed line marks ' +
        baselineName +
        '’s win rate. Against ' +
        baselineName +
        ' counts the rooms that changed hands: the ones a team won where ' +
        baselineName +
        ' lost, in green, and the ones it lost where ' +
        baselineName +
        ' won, in red. Every team raced the same rooms, so the gap between the two is its difference in wins.'
      : '')}
>
  <div
    class="rooms-won"
    class:solo={!hasRivals}
    role="table"
    aria-label="Rooms won by team"
  >
    <div
      class="line head"
      role="row"
    >
      <span role="columnheader">Team</span>
      <span role="columnheader">Rooms won, by runner</span>
      <span
        class="num"
        role="columnheader"
      >
        Win rate
      </span>
      {#if hasRivals}
        <span
          class="against"
          role="columnheader"
        >
          Against {baselineName}
        </span>
      {/if}
    </div>
    {#each rows as row (row.index)}
      <div
        class="line"
        role="row"
        style:--team={teamColor(row.index)}
      >
        <span
          class="team"
          role="rowheader"
          title={row.name}
        >
          <i
            class="dot"
            aria-hidden="true"
          ></i>
          <span>{row.name}</span>
        </span>
        <span
          class="shares"
          role="cell"
        >
          {#each row.shares as part (part.place)}
            {#if part.won > 0}
              <span
                class="share"
                style:width={along(share(part.won))}
                title={runnerName(part.uma, part.place) +
                  ' won ' +
                  count(part.won) +
                  ' of ' +
                  count(rooms) +
                  ' rooms (' +
                  percent(share(part.won)) +
                  ')'}
              >
                <SimulatorRunnerFace
                  cardId={part.uma?.cardId}
                  size={16}
                />
                <b>{percent(share(part.won))}</b>
              </span>
            {/if}
          {/each}
          {#if hasRivals && row.index !== baselineIndex}
            <i
              class="baseline-mark"
              style:left={along(baselineRate)}
              title={baselineName + ' won ' + percent(baselineRate)}
            ></i>
          {/if}
        </span>
        <span
          class="num rate"
          role="cell"
        >
          {percent(row.rate)}
        </span>
        {#if hasRivals}
          <span
            class="against"
            role="cell"
          >
            {#if row.swing}
              <span
                class="swing"
                title={'Won ' +
                  count(row.swing.gained) +
                  ' rooms ' +
                  baselineName +
                  ' lost, lost ' +
                  count(row.swing.lost) +
                  ' rooms ' +
                  baselineName +
                  ' won'}
              >
                <b class="gained">+{count(row.swing.gained)}</b>
                <span
                  class="swing-bar"
                  aria-hidden="true"
                >
                  <span class="half gained">
                    <i style:width={(row.swing.gained / widestSwing) * 100 + '%'}></i>
                  </span>
                  <span class="half lost">
                    <i style:width={(row.swing.lost / widestSwing) * 100 + '%'}></i>
                  </span>
                </span>
                <b class="lost">−{count(row.swing.lost)}</b>
              </span>
            {:else}
              <span class="tag">Baseline</span>
            {/if}
          </span>
        {/if}
      </div>
    {/each}
  </div>
</ChartFrame>

<style>
  @import './team-rooms-won.css';
</style>
