<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import SimulatorDistributionRow, {
    type DistributionTile
  } from '../SimulatorDistributionRow.svelte';
  import {
    histogramCounts,
    marginValuesAxis,
    signedSeconds,
    type HistogramAxis
  } from '../simulation-comparison';
  import type { SimulatorUma } from '../../simulator-uma';
  import type { TeamComparison } from '../../simulator-repository';
  import RunnerGroupLabel from './RunnerGroupLabel.svelte';
  import { percent, teamColor } from './team-comparison';
  import { runnerLead, type RunnerLead } from './team-rooms';

  /**
   * Every runner against the same runner on the baseline team, room by room: how often she finishes earlier or later,
   * and by how much. One line a team under each runner, on an axis the runner's lines share.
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

  // A runner's teams share one axis. A change to one runner moves her far more than her teammates, so an axis for
  // the whole chart would squeeze theirs into a single bar.
  const groups = $derived(
    (baseline?.members ?? []).map((against, place) => {
      const lines = comparison.teams.flatMap((team, index) => {
        const member = team.members[place];
        if (index === baselineIndex || !member) return [];

        return [{ team: index, name: team.name, lead: runnerLead(member.races, against.races) }];
      });
      const axis = marginValuesAxis(
        lines.flatMap((line) => line.lead.changed),
        'seconds'
      );

      return { place, lines, axis };
    })
  );

  const count = (value: number) => value.toLocaleString('en-US');
  const ofRooms = (rooms: number) => ' of ' + count(rooms) + ' rooms';

  /** Seconds are written as a finish-time difference, as the report writes them: negative is earlier. */
  function tick(axis: HistogramAxis, value: number) {
    if (Math.abs(value) < 1e-9) return '0';

    const fine = axis.ticks.some((mark) => Math.abs(mark * 10 - Math.round(mark * 10)) > 1e-6);
    return signedSeconds(-value, fine ? 2 : 1);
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

  function binTitle(options: {
    name: string;
    axis: HistogramAxis;
    counts: number[];
    rooms: number;
    bin: number;
  }) {
    const { name, axis, counts, rooms, bin } = options;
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
        {@const axis = byRunner.axis}
        {@const counts = histogramCounts(line.lead.changed, axis)}
        <SimulatorDistributionRow
          runner={{
            name: line.name,
            cardId: teams[line.team]?.umas[byRunner.place]?.cardId,
            color: teamColor(line.team)
          }}
          whoLabel="Team"
          tiles={standing(line.lead)}
          {counts}
          {axis}
          tick={(value) => tick(axis, value)}
          zero
          reversed
          binTitle={(bin) =>
            binTitle({ name: line.name, axis, counts, rooms: line.lead.rooms, bin })}
          binTone={(bin) => (axis.min + (bin + 0.5) * axis.width > 0 ? 'good' : 'bad')}
          marker={{ value: line.lead.mean, label: 'Average ' + signedSeconds(-line.lead.mean) }}
          compact
          header={byRunner.place === 0 && index === 0}
          footer={index === byRunner.lines.length - 1}
          chartLabel="Finish time in every room, earlier on the left"
        >
          {#snippet group()}
            {#if index === 0}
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
