<script lang="ts">
  import { sharedRaceAnalysisHref } from '@/pages/competitive/race-analysis/race-handoff';
  import { tick } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Card from '@/components/cards/Card.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import OpenHistory from './OpenHistory.svelte';
  import { fieldPoints } from './leagues/league-score';
  import RaceStandings from './RaceStandings.svelte';
  import RaceLineup from '@/pages/competitive/sessions/races/RaceLineup.svelte';
  import { percent, type Round } from '../records/records-data';
  import {
    fieldRounds,
    opponentResults,
    opponentName,
    raceWinner,
    type Field,
    type Entrant
  } from './race-fields';
  import type { Lobby } from './meetings/win-rates';
  import type { MeetingReplayRef } from './meetings/meeting-replay';
  import { opposingTrainers } from './meetings/meeting-performance';
  import OpponentResults from './OpponentResults.svelte';

  interface Props {
    fields: Field[];
    league?: boolean;
    lobby?: Lobby;
    rounds: Round[];
    totalRaces?: number;
    teamName: string;
    accountId: string;
    meeting: number;
    characters: ReadonlyMap<number, CharacterData>;
    canImport: boolean;
    onwatch?: (race: MeetingReplayRef) => void;
  }

  let {
    fields,
    league = false,
    lobby = $bindable(),
    rounds,
    totalRaces,
    teamName,
    accountId,
    meeting,
    characters,
    canImport,
    onwatch
  }: Props = $props();

  const pageSize = 11;
  const panelId = $props.id();
  let local = $state.raw<Field[]>();
  let selection = $state(0);
  let outcome = $state('all');
  let chosenRound = $state('');
  let expanded = $state(false);
  let showOpponents = $state(false);
  let details = $state<HTMLDivElement>();
  let raceHeading = $state<HTMLHeadingElement>();
  let grouping = $state('teams');

  const races = $derived(local ?? fields);
  const finalRound = $derived(
    rounds.findLast((r) => r.final != null && r.final > 0)?.round ?? (onwatch ? 3 : undefined)
  );
  const groups = $derived.by(() => {
    const groups = fieldRounds(races, finalRound, rounds);
    if (!league) return groups;

    for (const group of groups) {
      group.label = group.round ? 'Set ' + group.round : 'Race';
    }

    return groups;
  });
  const points = $derived(league ? races.map(fieldPoints) : []);
  const hasPoints = $derived(points.some((value) => value != null));
  const opponents = $derived(opponentResults(races));
  const trainers = $derived(opposingTrainers(races));
  const scopedRounds = $derived(
    chosenRound ? groups.filter((group) => String(group.round) === chosenRound) : groups
  );
  const entries = $derived(scopedRounds.flatMap((group) => group.entries));
  function outcomeFor(index: number, won: boolean | null) {
    if (!league) {
      if (won === null) return 'unknown';

      return won ? 'wins' : 'losses';
    }

    const value = points[index];
    if (value == null) return 'unknown';

    return value === 200 ? 'perfect' : 'dropped';
  }

  const filters = $derived.by(() => {
    const options = league
      ? [
          { value: 'perfect', label: 'Perfect' },
          { value: 'dropped', label: 'Below 200' }
        ]
      : [
          { value: 'wins', label: 'Wins' },
          { value: 'losses', label: 'Losses' }
        ];
    const results = entries.map((entry) => outcomeFor(entry.index, entry.won));
    if (results.includes('unknown') || outcome === 'unknown')
      options.push({ value: 'unknown', label: 'Unknown' });

    return [
      { value: 'all', label: 'All ' + entries.length },
      ...options.map(({ value, label }) => ({
        value,
        label: label + ' ' + results.filter((result) => result === value).length
      }))
    ];
  });
  const showFilters = $derived(
    outcome !== 'all' || entries.some((entry) => outcomeFor(entry.index, entry.won) !== 'unknown')
  );
  const hasEstimates = $derived(races.some((field) => field.winChance != null));
  const hasReplays = $derived(Boolean(onwatch) && races.some((field) => field.replay));
  const roundOptions = $derived([
    { value: '', label: league ? 'All sets' : 'All rounds' },
    ...groups.flatMap((group) =>
      group.entries.length ? [{ value: String(group.round), label: group.label }] : []
    )
  ]);
  const filtered = $derived.by(() => {
    if (outcome === 'all') return scopedRounds;

    return scopedRounds.flatMap((group) => {
      const matches = group.entries.filter(
        (entry) => outcomeFor(entry.index, entry.won) === outcome
      );
      return matches.length ? [{ ...group, entries: matches }] : [];
    });
  });
  const sequence = $derived(filtered.flatMap((group) => group.entries.map((entry) => entry.index)));
  const active = $derived.by(() => {
    if (!local && lobby?.meeting === meeting) {
      const current = lobby;
      const match = sequence.find((index) => {
        const field = races[index];
        return field?.number === current.race && field.round === current.round;
      });
      if (match != null) return match;

      // An odds-only race may have no recorded lineup or replay.
      if (!races.some((field) => field.number === current.race && field.round === current.round))
        return undefined;
    }

    return sequence.includes(selection) ? selection : sequence[0];
  });
  const position = $derived(active === undefined ? -1 : sequence.indexOf(active));
  const race = $derived(active === undefined ? undefined : races[active]);
  const showCoverage = $derived(
    !local && opponents.recorded > 0 && totalRaces != null && totalRaces > opponents.recorded
  );
  const pageStart = $derived.by(() => {
    if (expanded || sequence.length <= pageSize) return 0;

    const start = Math.floor(Math.max(position, 0) / pageSize) * pageSize;
    return Math.min(start, sequence.length - pageSize);
  });
  const pageEnd = $derived(
    expanded ? sequence.length : Math.min(sequence.length, pageStart + pageSize)
  );
  const visible = $derived.by(() => {
    if (expanded || sequence.length <= pageSize) return filtered;

    let offset = 0;
    return filtered.flatMap((group) => {
      const start = Math.max(0, pageStart - offset);
      const end = Math.max(0, pageEnd - offset);
      offset += group.entries.length;
      const entries = group.entries.slice(start, end);
      return entries.length ? [{ ...group, entries }] : [];
    });
  });

  function name(card: number) {
    return characters.get(card)?.name ?? 'Uma #' + card;
  }

  function raceLabel(field: Field) {
    const suffix = 'Race ' + field.number;
    if (field.round == null) return suffix;
    if (league) return 'Set ' + field.round + ' / ' + suffix;

    const label = field.round === finalRound ? 'Final' : 'Round ' + field.round;
    return label + ' / ' + suffix;
  }

  function resultLabel(field: Field) {
    if (field.teamWon == null) return 'Result unavailable';

    return field.teamWon ? 'Won' : 'Lost';
  }

  function hasThreeTeams(index: number) {
    const entrants = races[index]?.entrants;
    if (!entrants?.[0]?.own) return false;

    return new Set(entrants.map((entry) => entry.team)).size === 3;
  }

  function lineup(field: Field) {
    const teams = new Map<number, Entrant[]>();
    for (const entry of field.entrants) {
      const team = teams.get(entry.team);
      if (team) team.push(entry);
      else teams.set(entry.team, [entry]);
    }
    return Array.from(teams, ([team, members]) => {
      const own = members.some((entry) => entry.own);
      return {
        own,
        label: own
          ? teamName
          : opponentName(
              field.trainers?.find((row) => row.team === team),
              team
            ),
        runners: members.map((entry) => ({
          cardId: entry.card,
          name: name(entry.card),
          place: entry.rank ?? undefined
        }))
      };
    });
  }

  function filterResults(next: string) {
    outcome = next;
    selection = -1;
    showOpponents = false;
    expanded = false;

    const nextIndex = active ?? sequence[0];
    if (nextIndex != null) select(nextIndex);
  }

  export function hasLocalHistory() {
    return local != null;
  }

  export function revealLobby(target: Lobby) {
    if (local) return;

    showOpponents = false;
    grouping = 'teams';
    const index = fields.findIndex(
      (field) => field.round === target.round && field.number === target.race
    );
    if (index >= 0 && !sequence.includes(index)) {
      chosenRound = '';
      outcome = 'all';
    }
  }

  function select(index: number) {
    selection = index;
    const field = races[index];
    if (!local && field?.round != null && onwatch) {
      lobby = { meeting, round: field.round, race: field.number };
    }
  }

  async function inspect(index: number) {
    if (!sequence.includes(index)) {
      chosenRound = '';
      outcome = 'all';
    }

    select(index);
    showOpponents = false;
    await tick();
    raceHeading?.focus({ preventScroll: true });
    details?.scrollIntoView({ block: 'nearest' });
  }

  function setHistory(history: Field[] | undefined) {
    local = history;
    chosenRound = '';
    filterResults('all');
  }
</script>

{#snippet watch(field: Field, full = false)}
  {@const replay = field.replay}
  {#if replay && onwatch}
    <Button
      size="sm"
      icon="play"
      variant={full ? 'secondary' : 'row-accent'}
      title={'Watch ' + raceLabel(field)}
      ariaLabel={(full ? 'Replay selected race / ' : 'Watch ') + raceLabel(field)}
      href={replay.shareId ? sharedRaceAnalysisHref(replay.shareId) : undefined}
      target={replay.shareId ? '_blank' : undefined}
      onclick={replay.shareId ? undefined : () => onwatch(replay)}
    >
      {#if full}Replay{/if}
    </Button>
  {:else if !full}
    <span
      class="unavailable"
      title="No replay data for this race"
      aria-label="No replay data"
    >
      -
    </span>
  {/if}
{/snippet}

{#snippet opponentToggle()}
  {#if opponents.recorded >= 2 || trainers.length}
    <Button
      size="sm"
      variant="secondary"
      icon={showOpponents ? 'arrow-left' : 'users'}
      ariaLabel="Opponent results"
      ariaExpanded={showOpponents}
      onclick={() => (showOpponents = !showOpponents)}
    >
      {showOpponents ? 'Lineup' : 'Opponents'}
    </Button>
  {/if}
{/snippet}

<div class="field-view">
  <Card padding="sm">
    <div
      class="browser"
      class:split={race !== undefined}
      class:balanced={!expanded &&
        !showOpponents &&
        sequence.length >= pageSize &&
        (race?.entrants.length === 9 || race?.entrants.length === 12)}
      class:with-odds={!local && hasEstimates}
    >
      <section
        class="rounds-report"
        aria-label="Race history"
      >
        <header class="history-head">
          <div class="history-title">
            <h3>
              Races
              {#if !expanded && sequence.length > pageSize}
                <small>{pageStart + 1}-{pageEnd} of {sequence.length}</small>
              {/if}
            </h3>
            {#if !expanded && sequence.length > pageSize}
              <Button
                size="sm"
                variant="secondary"
                ariaExpanded={false}
                ariaLabel={'Show all ' + sequence.length + ' races'}
                onclick={() => (expanded = true)}
              >
                Show all
              </Button>
            {/if}
          </div>
          {#if races.length && showFilters}
            <SegmentedControl
              label="Filter race results"
              compact
              options={filters}
              value={outcome}
              onchange={filterResults}
            />
          {/if}
          {#if roundOptions.length > 2}
            <div class="round-select">
              <SelectField
                id={panelId + '-round'}
                label={league ? 'Set' : 'Round'}
                hideLabel
                options={roundOptions}
                value={chosenRound}
                onchange={(round) => {
                  chosenRound = round;
                  filterResults(outcome);
                }}
              />
            </div>
          {/if}
          {#if canImport}
            {#if local}
              <Button
                size="sm"
                variant="secondary"
                onclick={() => setHistory(undefined)}
              >
                Close file
              </Button>
            {:else}
              <OpenHistory
                {meeting}
                {accountId}
                onopen={(history) => setHistory(history.fields)}
              />
            {/if}
          {/if}
          {#if showCoverage}
            <small class="coverage">
              {opponents.recorded} of {totalRaces} races recorded
              {#if !league}
                / {opponents.losses} {opponents.losses === 1 ? 'loss' : 'losses'}
              {/if}
            </small>
          {/if}
        </header>
        {#if visible.length && sequence.length}
          <div
            class="results"
            class:estimates={hasEstimates}
            class:playable={hasReplays}
          >
            {#each visible as group}
              {#if group.entries.length}
                <div class="race-grid labels table-heading">
                  <strong class="round-title">{group.label}</strong>
                  {#if !league && group.entries.every((entry) => hasThreeTeams(entry.index))}
                    <span class="team-headings">
                      <span title={teamName}>{teamName}</span>
                      <span>Opponents</span>
                    </span>
                  {:else}
                    <span class="lineup-title">Lineup</span>
                  {/if}
                  <span class="victor">Winner</span>
                  <span class="best">{hasPoints ? 'Points' : 'Best'}</span>
                  {#if hasEstimates}<span class="chance">Calc. WR</span>{/if}
                  {#if hasReplays}<span class="play-label">Replay</span>{/if}
                </div>
                {#each group.entries as entry}
                  {@const field = races[entry.index]}
                  {#if field}
                    {@const first = raceWinner(field)}
                    {@const score = points[entry.index]}
                    {@const label = raceLabel(field)}
                    {@const action = field.entrants.length ? 'View lineup' : 'View result'}
                    <div
                      class="race-grid race-row"
                      class:active={active === entry.index && !showOpponents}
                    >
                      <button
                        type="button"
                        class="inspect"
                        aria-controls={panelId}
                        aria-pressed={active === entry.index && !showOpponents}
                        aria-label={label +
                          ' / ' +
                          (entry.best ? 'Best finish #' + entry.best : resultLabel(field)) +
                          ' / ' +
                          action}
                        title={action + ' for ' + label}
                        onclick={() => inspect(entry.index)}
                      >
                        <span
                          class="race-number"
                          class:win={league ? score === 200 : entry.won === true}
                          class:loss={!league && entry.won === false}
                        >
                          {#if !league && entry.won != null}
                            <Icon
                              name={entry.won ? 'check' : 'close'}
                              size={14}
                            />
                          {/if}
                          #{entry.number}
                        </span>
                        {#if field.entrants.length}
                          <RaceLineup
                            teams={lineup(field)}
                            fit
                          />
                        {:else}
                          <span>{resultLabel(field)}</span>
                        {/if}
                        <span
                          class="victor"
                          class:own={first?.own}
                          title={first ? name(first.card) : undefined}
                        >
                          {first ? name(first.card) : '-'}
                        </span>
                        <strong
                          class="best"
                          class:gold={hasPoints ? score === 200 : entry.best === 1}
                        >
                          {#if hasPoints}
                            {score ?? '-'}
                          {:else}
                            {entry.best ? ordinalPlace(entry.best) : '-'}
                          {/if}
                        </strong>
                        {#if hasEstimates}<span class="chance">
                            {field.winChance != null ? percent(field.winChance, 1) : '-'}
                          </span>{/if}
                      </button>
                      {#if hasReplays}<div class="play">{@render watch(field)}</div>{/if}
                    </div>
                  {/if}
                {/each}
              {/if}
            {/each}
          </div>
        {/if}

        {#if !races.length}
          {#if canImport}
            <p>Open race-history.json from Companion to see opponent lineups.</p>
          {:else}
            <p>No race lineups recorded.</p>
          {/if}
        {:else if !sequence.length}
          <p>No races match these filters.</p>
          <Button
            size="sm"
            variant="secondary"
            onclick={() => {
              chosenRound = '';
              filterResults('all');
            }}
          >
            Show all races
          </Button>
        {/if}
        {#if expanded && sequence.length > pageSize}
          <Button
            size="sm"
            variant="secondary"
            ariaExpanded={true}
            onclick={() => (expanded = false)}
          >
            Show fewer races
          </Button>
        {/if}
      </section>

      {#if race && active != null}
        <div
          class="details"
          bind:this={details}
          id={panelId}
        >
          <section
            class="race-report"
            aria-label="Race results"
          >
            <header class="details-head">
              <div class="picker">
                <h4
                  aria-live="polite"
                  tabindex="-1"
                  bind:this={raceHeading}
                >
                  {showOpponents ? 'Opponents' : raceLabel(race)}
                </h4>
                {#if sequence.length > 1 && !showOpponents}
                  <IconButton
                    variant="toolbar"
                    size="sm"
                    label="Previous race"
                    icon="arrow-left"
                    disabled={position <= 0}
                    onclick={() => select(sequence[position - 1] ?? active)}
                  />
                  <IconButton
                    variant="toolbar"
                    size="sm"
                    label="Next race"
                    icon="arrow-right"
                    disabled={position === sequence.length - 1}
                    onclick={() => select(sequence[position + 1] ?? active)}
                  />
                {/if}
              </div>
              {#if showOpponents}
                {@render opponentToggle()}
              {:else}
                {@render watch(race, true)}
              {/if}
            </header>
            {#if showOpponents}
              <OpponentResults
                {opponents}
                {trainers}
                {races}
                {characters}
                {raceLabel}
                {inspect}
                watch={onwatch ? watch : undefined}
              />
            {:else}
              <div class="views">
                {#if race.entrants.length}
                  <SegmentedControl
                    compact
                    label="Group race results"
                    options={[
                      { value: 'teams', label: 'Teams' },
                      { value: 'order', label: 'Finish order' }
                    ]}
                    bind:value={grouping}
                  />
                {:else}
                  <strong>{resultLabel(race)}</strong>
                {/if}
                {@render opponentToggle()}
              </div>
              {#if race.entrants.length && !raceWinner(race)}
                <small>{resultLabel(race)}</small>
              {/if}
              <RaceStandings
                {teamName}
                {accountId}
                {characters}
                {race}
                {name}
                finishOrder={grouping === 'order'}
              />
              {#if !race.replay && onwatch}
                <small class="no-replay">
                  Replay unavailable. Reconstructing this race needs the original seed, all nine
                  builds and race conditions.
                </small>
              {/if}
            {/if}
          </section>
        </div>
      {/if}
    </div>
  </Card>
</div>

<style>
  @import './race-fields.css';
  @import '@/components/data/table-heading.css';
</style>
