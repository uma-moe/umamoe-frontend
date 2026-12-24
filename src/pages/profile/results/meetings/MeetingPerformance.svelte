<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import RunnerPerformance from '../runners/RunnerPerformance.svelte';
  import MetricBar from '@/components/data/MetricBar.svelte';
  import DataTable from '@/components/data/DataTable.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import { recordDate, type Runner } from '../../records/records-data';
  import { teamRecord } from '../team-record';
  import { fieldRounds } from '../race-fields';
  import type { MeetingResult, RaceResult } from '../results';
  import { leadingRunners, recordedPerformance, unsyncedRunners } from './meeting-performance';

  let {
    isOwner,
    teamName,
    meeting,
    characters,
    lookupCard,
    runnerName,
    runnerCard,
    onrunner
  }: {
    isOwner: boolean;
    teamName: string;
    meeting: MeetingResult;
    characters: ReadonlyMap<number, CharacterData>;
    lookupCard: (veteran: number) => number | null | undefined;
    runnerName: (runner: Runner) => string;
    runnerCard: (runner: Runner) => number | undefined;
    onrunner?: (event: RaceResult, runner: Runner) => void;
  } = $props();

  const recorded = $derived(recordedPerformance(meeting.fields));
  const coverage = $derived.by(() => {
    const total = meeting.record?.races ?? recorded.races;
    const count = total > recorded.races ? recorded.races + ' of ' + total : recorded.races;
    return count + (total === 1 ? ' race' : ' races') + ' with results';
  });
  const synced = $derived(meeting.runners.length > 0);
  const runners = $derived(
    unsyncedRunners(recorded.runners, meeting.runners, runnerCard).map((row) => ({
      id: row.id,
      source: 'lineup' as const,
      veteran: row.veteran,
      card: row.card,
      name: name(row.card),
      races: row.starts,
      average: row.finish?.average ?? ('-' as const),
      finishCount: row.placements,
      wins: row.wins,
      rate: row.wins / row.starts,
      podium: row.starts === row.placements ? row.podiums / row.starts : ('-' as const)
    }))
  );
  const rounds = $derived(
    fieldRounds([], 3, meeting.rounds).flatMap(({ summary, label }) => {
      if (!summary) return [];

      const result = teamRecord(summary.wins, summary.losses);
      const placement =
        summary.final != null && summary.final > 0 ? ordinalPlace(summary.final) : '';
      const team = summary.team.flatMap((id) => lookupCard(id) ?? []);
      const leaders = leadingRunners(summary, recorded.byRound.get(summary.round));
      const empty = summary.wins === 0 && summary.losses === 0;
      return [
        {
          id: summary.round,
          label,
          date: recordDate(summary.date),
          group: summary.group,
          team,
          leaders,
          rate: result ? Math.round((1000 * result.wins) / result.races) / 10 : '-',
          result:
            [placement, result?.label].filter(Boolean).join(' / ') || (empty ? 'No races' : '-')
        }
      ];
    })
  );
  const hasLeaders = $derived(rounds.some((round) => round.leaders.length));
  const hasTeam = $derived(rounds.some((round) => round.team.length));
  const split = $derived(Boolean(rounds.length && (synced || runners.length)));

  function name(card: number) {
    return characters.get(card)?.name ?? 'Uma #' + card;
  }
</script>

{#if rounds.length || synced || runners.length}
  <Card padding="sm">
    <div
      class="performance"
      class:split
    >
      {#if rounds.length}
        <div class="report">
          <h3>
            {#if isOwner}
              Your performance
            {:else if teamName === 'Unknown'}
              Round performance
            {:else}
              {teamName}’s performance
            {/if}
          </h3>
          <DataTable
            compact
            plain
            caption="Round results"
            pinnedColumns={1}
            columns={[
              { key: 'label', label: 'Round', sortable: false },
              { key: 'result', label: 'Result', numeric: true, sortable: false },
              { key: 'rate', label: 'WR', numeric: true, sortable: false },
              ...(hasLeaders || hasTeam
                ? [{ key: 'team', label: hasLeaders ? 'Most wins' : 'Team', sortable: false }]
                : [])
            ]}
            rows={rounds.map(({ id, label, result, rate, date, group }) => ({
              id,
              label,
              result,
              rate,
              detail: [group && 'Group ' + group, date === '-' ? '' : date]
                .filter(Boolean)
                .join(' / ')
            }))}
          >
            {#snippet cell(row, col)}
              {#if col.key === 'label'}
                <div class="stage">
                  <strong>{row.label}</strong>
                  {#if row.detail}<small>{row.detail}</small>{/if}
                </div>
              {:else if col.key === 'team'}
                {@const round = rounds.find((entry) => entry.id === row.id)}
                {#if hasLeaders && round?.leaders.length}
                  {@const count = round.leaders[0]?.wins}
                  <div
                    class="leader"
                    title={round.leaders.map((runner) => name(runner.card)).join(', ')}
                  >
                    {#each round.leaders.slice(0, 3) as runner}
                      <Artwork
                        src={umaPortrait(runner.card)}
                        shape="circle"
                        size="xs"
                        alt={name(runner.card)}
                      />
                      {#if round.leaders.length === 1}<span>{name(runner.card)}</span>{/if}
                    {/each}
                    {#if round.leaders.length > 3}
                      <small aria-label={round.leaders.length + ' tied leaders'}>
                        +{round.leaders.length - 3}
                      </small>
                    {/if}
                    <b>{count}W</b>
                  </div>
                {:else if !hasLeaders && round?.team.length}
                  <div class="leader">
                    {#each round.team.slice(0, 3) as card}
                      <Artwork
                        src={umaPortrait(card)}
                        shape="circle"
                        size="xs"
                        alt={name(card)}
                      />
                    {/each}
                    {#if round.team.length > 3}<small>+{round.team.length - 3}</small>{/if}
                  </div>
                {:else}
                  -
                {/if}
              {:else if col.key === 'rate' && typeof row.rate === 'number'}
                <MetricBar
                  compact
                  value={row.rate}
                />
              {:else}
                <strong>{row[col.key]}</strong>
              {/if}
            {/snippet}
          </DataTable>
        </div>
      {/if}
      {#if synced || runners.length}
        <RunnerPerformance
          event={meeting}
          {runnerName}
          {runnerCard}
          {onrunner}
          recordedRows={runners}
          {coverage}
        />
      {/if}
    </div>
  </Card>
{/if}

<style>
  @import './meeting-performance.css';
</style>
