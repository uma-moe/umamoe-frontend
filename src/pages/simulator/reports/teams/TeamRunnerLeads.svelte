<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import SimulatorDistributionRow, {
    type DistributionTile
  } from '../SimulatorDistributionRow.svelte';
  import { histogramCounts, marginValuesAxis, signedSeconds } from '../simulation-comparison';
  import type { SimulatorUma } from '../../simulator-uma';
  import type { TeamComparison } from '../../simulator-repository';
  import RunnerGroupLabel from './RunnerGroupLabel.svelte';
  import { percent, teamColor } from './team-comparison';
  import { runnerLead, type RunnerLead } from './team-rooms';

  /**
   * Every runner against the same runner on the baseline team, room by room: how often she finishes earlier or later,
   * and by how much. Against a single team each runner is one line; with more, a line a team under each runner.
   */
  let {
    comparison,
    teams,
    baselineIndex
  }: {
    comparison: TeamComparison;
    teams: Array<{ name: string; umas: SimulatorUma[] }>;
    baselineIndex: number;
  } = $props();

  const uid = $props.id();

  const baseline = $derived(comparison.teams[baselineIndex]);
  const baselineName = $derived(baseline?.name ?? 'the baseline');

  const groups = $derived(
    (baseline?.members ?? []).map((against, place) => ({
      place,
      lines: comparison.teams.flatMap((team, index) => {
        const member = team.members[place];
        if (index === baselineIndex || !member) return [];

        return [{ team: index, lead: runnerLead(member.races, against.races) }];
      })
    }))
  );

  const lines = $derived(groups.flatMap((group) => group.lines));
  const lastLine = $derived(lines.at(-1));

  /** The one team read against the baseline, when there is only one: its runners need no heading each. */
  const onlyRival = $derived(
    comparison.teams.length === 2 ? comparison.teams[lines[0]?.team ?? -1] : undefined
  );

  // Every line shares one axis and so one row of ticks, as the report's other margins do.
  const axis = $derived(
    marginValuesAxis(
      lines.flatMap((line) => line.lead.changed),
      'seconds'
    )
  );

  const fineTicks = $derived(
    axis.ticks.some((mark) => Math.abs(mark * 10 - Math.round(mark * 10)) > 1e-6)
  );

  const count = (value: number) => value.toLocaleString('en-US');
  const ofRooms = (rooms: number) => ' of ' + count(rooms) + ' rooms';

  const runnerName = (team: number, place: number) =>
    teams[team]?.umas[place]?.name ?? 'Runner ' + (place + 1);

  /** What a line is called: her name against a single team, the team's name under her heading otherwise. */
  const lineName = (team: number, place: number) =>
    onlyRival ? runnerName(team, place) : (comparison.teams[team]?.name ?? 'Team ' + (team + 1));

  /** Seconds are written as a finish-time difference, as the report writes them: negative is earlier. */
  function tick(value: number) {
    if (Math.abs(value) < 1e-9) return '0';

    return signedSeconds(-value, fineTicks ? 2 : 1);
  }

  /** The side she is on more often takes its colour, and the other stays plain. */
  function standing(lead: RunnerLead): DistributionTile[] {
    const share = (rooms: number) => percent(lead.rooms > 0 ? rooms / lead.rooms : 0);

    return [
      {
        label: 'Ahead in',
        value: share(lead.ahead),
        detail: count(lead.ahead) + ofRooms(lead.rooms),
        tone: lead.ahead > lead.behind ? 'good' : ''
      },
      {
        label: 'Behind in',
        value: share(lead.behind),
        detail: count(lead.behind) + ofRooms(lead.rooms),
        tone: lead.behind > lead.ahead ? 'bad' : ''
      }
    ];
  }

  function binTitle(name: string, counts: number[], rooms: number, bin: number) {
    const from = axis.min + bin * axis.width,
      to = from + axis.width;

    const side = from + to > 0 ? ' earlier by ' : ' later by ';
    const near = Math.min(Math.abs(from), Math.abs(to)),
      far = Math.max(Math.abs(from), Math.abs(to));

    return (
      name +
      side +
      near.toFixed(2) +
      ' to ' +
      far.toFixed(2) +
      ' s: ' +
      count(counts[bin]!) +
      ofRooms(rooms)
    );
  }
</script>

<ChartFrame
  id={uid + '-runner-leads'}
  title={'Finish against ' + baselineName}
  description={'Each runner against the same runner on ' +
    baselineName +
    ', room by room: every team raced the same rooms on the same seeds. Ahead in and behind in are the rooms she finished earlier or later in, and the rest ended the same. Each bar counts the rooms that ended that far apart: earlier on the left in green, later on the right in red. The dashed line is her average over every room. Seconds are finish-time differences, so negative is earlier.'}
>
  <div class="rows">
    {#each groups as byRunner (byRunner.place)}
      {#each byRunner.lines as line, index (line.team)}
        {@const name = lineName(line.team, byRunner.place)}
        {@const counts = histogramCounts(line.lead.changed, axis)}
        <SimulatorDistributionRow
          runner={{
            name,
            cardId: teams[line.team]?.umas[byRunner.place]?.cardId,
            color: teamColor(line.team)
          }}
          whoLabel={onlyRival?.name ?? 'Team'}
          tiles={standing(line.lead)}
          {counts}
          {axis}
          {tick}
          zero
          reversed
          binTitle={(bin) => binTitle(name, counts, line.lead.rooms, bin)}
          binTone={(bin) => (axis.min + (bin + 0.5) * axis.width > 0 ? 'good' : 'bad')}
          marker={{ value: line.lead.mean, label: 'Average ' + signedSeconds(-line.lead.mean) }}
          compact
          header={byRunner.place === 0 && index === 0}
          footer={line === lastLine}
          chartLabel="Finish time in every room, earlier on the left"
        >
          {#snippet group()}
            {#if !onlyRival && index === 0}
              <RunnerGroupLabel
                uma={teams[baselineIndex]?.umas[byRunner.place]}
                place={byRunner.place}
              />
            {/if}
          {/snippet}
        </SimulatorDistributionRow>
      {/each}
    {/each}
  </div>
</ChartFrame>

<style>
  .rows {
    display: grid;
    min-width: 0;
  }
</style>
