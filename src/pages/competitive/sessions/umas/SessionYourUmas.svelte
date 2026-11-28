<script lang="ts">
  import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import SessionKpis from '../SessionKpis.svelte';
  import SessionRaceHistory from '../races/SessionRaceHistory.svelte';
  import SessionUmaRecords from './SessionUmaRecords.svelte';
  import { rate } from '../../analysis-view';
  import { formatRate, isSmallSample } from '../session-insights';
  import { toneAgainst, type SessionKpi } from '../session-kpis';
  import type { TeamFocusScope } from '../team/session-team-focus';
  import { average, runConditions, shareOf, type UmaRecord } from './session-uma-records';

  interface Props {
    scope: TeamFocusScope;
    records: UmaRecord[];
    selectedUmaKey?: string;
    activeRaceIndex?: number;
    survivalTolerance?: number;
    skillCatalog?: Map<number, SkillData>;
    pending: boolean;
    onbuild: (runner: RaceRunner, raceIndex: number) => void;
    oninspectuma?: (umaKey: string) => void;
    onselectrace?: (raceIndex: number, runnerIndex?: number) => void;
  }

  let {
    scope,
    records,
    selectedUmaKey,
    activeRaceIndex,
    survivalTolerance = $bindable(0),
    skillCatalog,
    pending,
    onbuild,
    oninspectuma,
    onselectrace
  }: Props = $props();

  const allRuns = $derived(records.flatMap((record) => record.runs));
  const conditions = $derived(runConditions(survivalTolerance));
  const focusLabel = $derived(scope.isPlayerFocus || scope.isAllTeams ? 'You' : 'Selected');

  const kpis = $derived.by(() => {
    const list: SessionKpi[] = [];
    if (scope.playerRaces.length === 0) return list;

    const winRate = rate(scope.wins, scope.playerRaces.length);
    const comparison =
      scope.neutralTeamWinRate === undefined
        ? undefined
        : (() => {
            const tone = toneAgainst(winRate, scope.neutralTeamWinRate);
            const word = tone === 'even' ? 'about' : tone === 'over' ? 'above' : 'below';
            return { tone, text: `${word} the even ${formatRate(scope.neutralTeamWinRate)}` };
          })();

    list.push({
      id: 'team-wins',
      label: scope.isAllTeams
        ? 'Your teams won'
        : scope.isPlayerFocus
          ? 'Your team won'
          : `${scope.label} won`,
      value: formatRate(winRate),
      comparison,
      tone: comparison?.tone,
      detail: `${scope.wins} of ${scope.playerRaces.length} races, ${scope.podiums} top-3`,
      few: isSmallSample(scope.playerRaces.length)
    });

    list.push(conditionKpi('spurt', 'Full last spurts'));
    list.push(
      conditionKpi(
        'survived',
        survivalTolerance > 0
          ? `Survived (≤${Math.round(survivalTolerance)} m)`
          : 'Finished with HP'
      )
    );

    const topRunner = topRunnerKpi();
    list.push(topRunner ?? conditionKpi('rushed', 'Rushed'));

    return list;
  });

  function topRunnerKpi(): SessionKpi | undefined {
    const ranked = records
      .filter((record) => record.runs.length > 0)
      .map((record) => {
        const wins = record.runs.filter((run) => run.finishOrder === 1).length;
        const top3 = record.runs.filter((run) => run.finishOrder <= 3).length;
        const avgFinish = average(record.runs.map((run) => run.finishOrder)) ?? 99;
        return {
          record,
          wins,
          top3,
          winRate: rate(wins, record.runs.length),
          avgFinish
        };
      })
      .sort(
        (left, right) =>
          right.wins - left.wins ||
          right.winRate - left.winRate ||
          left.avgFinish - right.avgFinish ||
          right.record.runs.length - left.record.runs.length
      );

    const top = ranked[0];
    if (!top) return undefined;

    const runs = top.record.runs.length;
    const winLabel = top.wins === 1 ? '1 win' : `${top.wins} wins`;
    const runLabel = runs === 1 ? '1 run' : `${runs} runs`;

    return {
      id: 'top-runner',
      label: top.wins > 0 ? 'Top winner' : 'Best average finish',
      value: top.wins > 0 ? formatRate(top.winRate) : `#${top.avgFinish.toFixed(1)}`,
      subjects: [{ cardId: top.record.cardId, text: top.record.name }],
      detail: `${winLabel}, ${top.top3} top-3 in ${runLabel}`,
      few: isSmallSample(runs)
    };
  }

  function conditionKpi(id: string, label: string): SessionKpi {
    const condition = conditions.find((item) => item.id === id);
    const share = condition ? shareOf(allRuns, condition) : undefined;

    if (!share) {
      return {
        id,
        label,
        value: pending ? '…' : '-',
        detail: pending ? 'resimulating the races' : 'appears once the races are resimulated'
      };
    }

    return {
      id,
      label,
      value: formatRate(share.rate),
      detail: `${share.held} of ${share.measured} measured runs`
    };
  }
</script>

<div class="your-umas">
  <SessionKpis
    label="Your runners at a glance"
    {kpis}
  />
  <SessionUmaRecords
    {records}
    selectedKey={selectedUmaKey}
    neutral={{ win: scope.neutralUmaWinRate, top3: scope.neutralTop3Rate }}
    bind:survivalTolerance
    {skillCatalog}
    {pending}
    oninspect={oninspectuma}
  />
  <SessionRaceHistory
    races={scope.races}
    {activeRaceIndex}
    {focusLabel}
    {skillCatalog}
    {onselectrace}
    {onbuild}
  />
</div>

<style>
  .your-umas {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }
</style>
