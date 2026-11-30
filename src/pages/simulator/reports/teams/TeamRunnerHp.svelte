<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import SimulatorDistributionRow, {
    type ChangeTone,
    type DistributionTile
  } from '../SimulatorDistributionRow.svelte';
  import { histogramAxis, histogramCounts, type HistogramAxis } from '../simulation-comparison';
  import type { SimulatorUma } from '../../simulator-uma';
  import type { TeamComparison } from '../../simulator-repository';
  import RunnerGroupLabel from './RunnerGroupLabel.svelte';
  import { teamColor } from './team-comparison';
  import { roomAverage } from './team-runner-figures';
  import { spareHp } from './team-rooms';

  /**
   * The HP every runner has over what a full spurt needs when her spurt is decided, room by room and team by team.
   * It is what her full spurts hang on, so a change to her stamina or her recoveries shows here first.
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

  const MINUS = '−';

  const uid = $props.id();

  const baseline = $derived(comparison.teams[baselineIndex]);
  const baselineName = $derived(baseline?.name ?? 'the baseline');
  const hasRivals = $derived(comparison.teams.length > 1);

  interface Line {
    team: number;
    name: string;
    spare: number[];
    average: number | undefined;
    againstBaseline: number | undefined;
  }

  // A runner's teams share one axis, with zero on a bin edge: left of it she was short of a full spurt. Runners
  // carry very different HP, so one axis for the whole chart would flatten the ones with little to spare.
  const groups = $derived(
    (baseline?.members ?? []).map((against, place) => {
      const baselineSpare = roomAverage(spareHp(against.races));
      const lines = comparison.teams.flatMap((team, index): Line[] => {
        const member = team.members[place];
        if (!member) return [];

        const spare = spareHp(member.races);
        const average = roomAverage(spare);
        const againstBaseline =
          index === baselineIndex || average === undefined || baselineSpare === undefined
            ? undefined
            : average - baselineSpare;

        return [{ team: index, name: team.name, spare, average, againstBaseline }];
      });
      const axis = histogramAxis(
        lines.flatMap((line) => line.spare),
        {
          steps: [5, 10, 20, 25, 50, 100, 200, 250, 500],
          tickSteps: [50, 100, 200, 250, 500, 1000, 2000],
          minSpan: 100,
          zero: true
        }
      );

      return { place, lines, axis };
    })
  );

  const count = (value: number) => value.toLocaleString('en-US');

  function signedHp(value: number) {
    const rounded = Math.round(value);
    if (rounded === 0) return '0';

    return (rounded > 0 ? '+' : MINUS) + count(Math.abs(rounded));
  }

  function changeTone(value: number | undefined): ChangeTone {
    const rounded = Math.round(value ?? 0);
    if (rounded > 0) return 'good';
    if (rounded < 0) return 'bad';
    return '';
  }

  function tiles(line: Line): DistributionTile[] {
    const spare: DistributionTile = {
      label: 'Spare HP',
      value: line.average === undefined ? '-' : signedHp(line.average),
      detail: 'on average over ' + count(line.spare.length) + ' rooms',
      tone: changeTone(line.average) === 'bad' ? 'bad' : ''
    };
    if (!hasRivals) return [spare];

    return [
      spare,
      {
        label: 'vs base',
        value: line.againstBaseline === undefined ? '-' : signedHp(line.againstBaseline),
        detail: 'against ' + baselineName,
        tone: changeTone(line.againstBaseline)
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

    const range =
      from + to > 0
        ? count(from) + ' to ' + count(to) + ' HP to spare'
        : 'short by ' + count(-to) + ' to ' + count(-from) + ' HP';

    return name + ', ' + range + ': ' + count(counts[bin]!) + ' of ' + count(rooms) + ' rooms';
  }
</script>

<ChartFrame
  id={uid + '-runner-hp'}
  title="HP at the spurt check"
  description={'What each runner has over the HP a full last spurt needs, at the moment her spurt is decided. Spare HP is her average' +
    (hasRivals ? ', and vs base is how far that is from the same runner on ' + baselineName : '') +
    '. Each bar counts the rooms that ended with that much: right of zero in green she had enough for a full spurt, left of zero in red she was short. The dashed line is her average.'}
>
  <div class="rows">
    {#each groups as byRunner (byRunner.place)}
      {#each byRunner.lines as line, index (line.team)}
        {@const axis = byRunner.axis}
        {@const counts = histogramCounts(line.spare, axis)}
        <SimulatorDistributionRow
          runner={{
            name: line.name,
            cardId: teams[line.team]?.umas[byRunner.place]?.cardId,
            color: teamColor(line.team)
          }}
          whoLabel="Team"
          tiles={tiles(line)}
          {counts}
          {axis}
          tick={(value) => signedHp(value)}
          zero
          binTitle={(bin) =>
            binTitle({ name: line.name, axis, counts, rooms: line.spare.length, bin })}
          binTone={(bin) => (axis.min + (bin + 0.5) * axis.width > 0 ? 'good' : 'bad')}
          marker={line.average === undefined
            ? undefined
            : { value: line.average, label: 'Average ' + signedHp(line.average) + ' HP' }}
          compact
          header={byRunner.place === 0 && index === 0}
          footer={index === byRunner.lines.length - 1}
          chartLabel="HP over a full spurt’s need in every room"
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
