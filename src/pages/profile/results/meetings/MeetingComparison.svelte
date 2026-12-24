<script lang="ts">
  import type { Snippet } from 'svelte';
  import { sharedRaceAnalysisHref } from '@/pages/competitive/race-analysis/race-handoff';
  import Icon from '@/components/Icon.svelte';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import RaceStandings from '../RaceStandings.svelte';
  import CupWinOdds from './CupWinOdds.svelte';
  import type { MoodDraws } from './mood-draws.svelte';
  import { percent } from '../../records/records-data';
  import {
    compareWins,
    mostUnexpected,
    simulatedWins,
    type CupMoods,
    type MoodView,
    drawsPerRace,
    replayFor,
    sameLobby,
    signed,
    type Lobby,
    type LobbyOutcome
  } from './win-rates';
  import type { MeetingReplayRef } from './meeting-replay';
  import type { TeamRecord } from '../team-record';
  import { estimateBeforeRace, type UpcomingRace } from './race-forecast';
  import type { Field } from '../race-fields';

  let {
    outcomes,
    moods,
    draws,
    onmood,
    record,
    phase,
    upcoming,
    fields,
    teamName,
    accountId,
    characters,
    full = false,
    inlineLineup = full,
    performance,
    selection = $bindable(),
    onwatch
  }: {
    outcomes: LobbyOutcome[];
    moods: CupMoods;
    draws?: MoodDraws;
    onmood: (mode: MoodView) => void;
    record?: TeamRecord | null;
    phase?: number;
    upcoming?: UpcomingRace;
    fields: Field[];
    teamName: string;
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    full?: boolean;
    inlineLineup?: boolean;
    performance?: Snippet;
    selection?: Lobby;
    onwatch: (race: MeetingReplayRef) => void;
  } = $props();

  const rounds = $derived(
    [1, 2, 3].flatMap((round) => {
      const rows = moods.sample.filter((row) => row.round === round);
      const record = compareWins(rows, moods.mode);

      if (!record) return [];

      return [{ round, rows, record }];
    })
  );
  const visibleOutcomes = $derived(moods.sample.filter((row) => row.detailsVisible));
  const selected = $derived.by(() => {
    const current = selection;
    if (!current || current.meeting !== outcomes[0]?.meeting) {
      return mostUnexpected(visibleOutcomes, moods.mode);
    }

    return visibleOutcomes.find((row) => sameLobby(row, current));
  });
  const lineup = $derived(
    selected &&
      fields.find((field) => field.round === selected.round && field.number === selected.race)
  );

  function runnerName(card: number) {
    return characters.get(card)?.name ?? 'Uma #' + card;
  }

  function description(outcome: LobbyOutcome) {
    return (
      (outcome.round === 3 ? 'Final' : 'Round ' + outcome.round + ' / Race ' + outcome.race) +
      ' / ' +
      (outcome.won ? 'Win' : 'Loss') +
      ' / ' +
      percent(simulatedWins(outcome, moods.mode), drawsPerRace) +
      ' calculated WR'
    );
  }
</script>

{#if outcomes.length}
  <section aria-label="Win rate comparison">
    <CupWinOdds
      {outcomes}
      {moods}
      {draws}
      {onmood}
      {record}
      {phase}
      {upcoming}
      {full}
      {characters}
    />
    {@render performance?.()}
    <Card padding="sm">
      <div class="history">
        <header>
          <h3>{visibleOutcomes.length ? 'Race odds' : 'Round odds'}</h3>
          <InspectPopover label="How calculated WR works">
            {#snippet trigger()}<InfoIcon />{/snippet}
            <div class="help">
              <strong>1,000 resims per race</strong>
              <p>
                The mood setting above applies to every qualifying race. Calculated WR averages the
                team's win chance across the matched races.
              </p>
              <p>
                Only races with both a result and an estimate count. The gap is actual minus
                calculated WR, in percentage points. Positive means more wins than expected.
              </p>
              <p>
                Pre-race uses only earlier matched results in the same cup. It starts with one win
                per team and excludes this race, later results and simulation data.
              </p>
              <p>
                The probability combines the individual chances assuming independent races.
                Estimates depend on the simulation model.
              </p>
            </div>
          </InspectPopover>
          {#if visibleOutcomes.length}
            <span class="coverage">Calculated WR per race</span>
            <div class="legend">
              <span class="win">
                <Icon
                  name="check"
                  size={14}
                />Win
              </span>
              <span class="loss">
                <Icon
                  name="close"
                  size={14}
                />Loss
              </span>
            </div>
          {/if}
        </header>
        {#each rounds as group (group.round)}
          {@const roundLabel = group.round === 3 ? 'Final' : 'Round ' + group.round}
          {@const { record } = group}
          {@const visibleRows = group.rows.filter((row) => row.detailsVisible)}
          <div
            class="round"
            role="group"
            aria-label={roundLabel + ' odds'}
          >
            <div class="summary">
              <div class="round-name">
                <strong>{roundLabel}</strong>
                <span>{record.wins}W / {record.races - record.wins}L</span>
              </div>
              <div>
                <span>Actual</span>
                <strong>{record.actual}</strong>
              </div>
              <div>
                <span>Calculated</span>
                <strong>{record.calculated}</strong>
              </div>
              <div>
                <span>Gap</span>
                <strong
                  class:positive={record.difference > 0}
                  class:negative={record.difference < 0}
                >
                  {signed(record.difference)} pp
                </strong>
              </div>
            </div>
            {#if visibleRows.length}
              <div
                class="races"
                class:solo={visibleRows.length === 1}
              >
                {#each visibleRows as row (row.race)}
                  {@const label = description(row)}
                  {@const wins = simulatedWins(row, moods.mode)}
                  <div
                    class="race"
                    class:loss={!row.won}
                    class:win={row.won}
                  >
                    <Button
                      size="sm"
                      variant="secondary"
                      ariaPressed={row === selected}
                      ariaLabel={label}
                      title={label}
                      onclick={() =>
                        (selection = { meeting: row.meeting, round: row.round, race: row.race })}
                    >
                      <span class="outcome">
                        {#if group.round === 3}
                          {row.won ? 'Won' : 'Lost'}
                        {:else}
                          #{row.race}
                        {/if}
                        <Icon
                          name={row.won ? 'check' : 'close'}
                          size={15}
                        />
                      </span>
                      <strong>{percent(wins, drawsPerRace)}</strong>
                    </Button>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
        {#if selected}
          {@const selectedWins = simulatedWins(selected, moods.mode)}
          {@const replay = replayFor(selected)}
          {@const before = estimateBeforeRace(outcomes, selected)}
          <footer>
            <strong>
              {selected.round === 3
                ? 'Final'
                : 'Round ' + selected.round + ' / Race ' + selected.race}
            </strong>
            <b
              class:positive={selected.won}
              class:negative={!selected.won}
            >
              {selected.won ? 'Won' : 'Lost'}
            </b>
            <div class="estimate">
              <span title={before.races + ' earlier results in this cup'}>
                Pre-race <strong>{before.rate}</strong>
              </span>
              {#if moods.paired && selected.round !== 3 && selected.dealtTeamWins != null}
                {@const effect =
                  (100 * (selected.teamWins - selected.dealtTeamWins)) / drawsPerRace}
                <span class:active={moods.mode === 'dealt'}>
                  Random <strong>{percent(selected.dealtTeamWins, drawsPerRace)}</strong>
                </span>
                <span class:active={moods.mode === 'captured'}>
                  Recorded <strong>{percent(selected.teamWins, drawsPerRace)}</strong>
                </span>
                <span>
                  Mood effect
                  <strong
                    class:positive={effect > 0}
                    class:negative={effect < 0}
                  >
                    {signed(effect)} pp
                  </strong>
                </span>
              {:else}
                <span class="active">
                  Calculated WR <strong>{percent(selectedWins, drawsPerRace)}</strong>
                </span>
                <span>
                  <strong>{selectedWins} / 1,000</strong>
                  <span>simulated wins</span>
                </span>
              {/if}
            </div>

            {#if inlineLineup && replay}
              <div class="actions">
                <Button
                  icon="play"
                  size="sm"
                  variant="secondary"
                  href={replay.shareId ? sharedRaceAnalysisHref(replay.shareId) : undefined}
                  target={replay.shareId ? '_blank' : undefined}
                  onclick={replay.shareId ? undefined : () => onwatch(replay)}
                >
                  Replay
                </Button>
              </div>
            {/if}
          </footer>
          {#if inlineLineup && lineup?.entrants.length}
            <div
              role="region"
              aria-label="Selected race teams"
            >
              <RaceStandings
                {teamName}
                race={lineup}
                {accountId}
                {characters}
                name={runnerName}
                teamsOnly
              />
            </div>
          {:else if !lineup?.entrants.length}
            <p class="missing">No lineup recorded for this race.</p>
          {/if}
        {/if}
      </div>
    </Card>
  </section>
{/if}

<style>
  @import '../race-grid.css';
  @import './meeting-comparison.css';
</style>
