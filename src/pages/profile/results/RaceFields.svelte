<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Card from '@/components/cards/Card.svelte';
  import DataTable from '@/components/data/DataTable.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import RaceStandings from './RaceStandings.svelte';
  import RaceLineup from '@/pages/competitive/sessions/races/RaceLineup.svelte';
  import { replayTeamColors } from '@/pages/competitive/race-analysis/replay/team-colors';
  import { teamRecord } from './team-record';
  import { recordDate, percent, type Round } from '../records/records-data';
  import {
    fieldRounds,
    opponentResults,
    raceWinner,
    readArchive,
    type Field,
    type Entrant
  } from './race-fields';
  import type { Lobby } from './meetings/win-rates';
  import type { MeetingReplayRef } from './meetings/meeting-replay';
  import OpponentResults from './OpponentResults.svelte';

  interface Props {
    fields: Field[];
    lobby?: Lobby;
    rounds: Round[];
    totalRaces?: number;
    lookupCard: (veteran: number) => number | null | undefined;
    accountId: string;
    meeting: number;
    characters: ReadonlyMap<number, CharacterData>;
    canImport: boolean;
    onwatch?: (race: MeetingReplayRef) => void;
  }

  let {
    fields,
    lobby = $bindable(),
    rounds,
    totalRaces,
    lookupCard,
    accountId,
    meeting,
    characters,
    canImport,
    onwatch
  }: Props = $props();

  const firstPage = 10;
  const panelId = $props.id();
  let file = $state<HTMLInputElement>();
  let local = $state.raw<Field[]>();
  let busy = $state(false);
  let error = $state('');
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
  const groups = $derived(fieldRounds(races, finalRound, rounds));
  const opponents = $derived(opponentResults(races));
  const scopedRounds = $derived(
    chosenRound ? groups.filter((group) => String(group.round) === chosenRound) : groups
  );
  const summaries = $derived.by(() => {
    if (outcome !== 'all' || !scopedRounds.some((group) => group.summary && !group.entries.length))
      return [];

    return scopedRounds.flatMap((group) => {
      const row = group.summary;
      if (!row) return [];

      const record = teamRecord(row.wins, row.losses);
      const finish = row.final != null && row.final > 0 ? ordinalPlace(row.final) : null;
      const noRaces = row.wins === 0 && row.losses === 0;
      const hasTeam = row.team.some((id) => lookupCard(id));

      return [
        {
          id: row.round,
          round: group.label,
          group: row.group || '-',
          date: recordDate(row.date),
          team: hasTeam ? row.round : '-',
          result: record?.label ?? finish ?? (noRaces ? 'No races' : '-'),
          rate: record?.rate ?? '-'
        }
      ];
    });
  });
  const summaryColumns = $derived.by(() => {
    const columns = [
      { key: 'round', label: 'Round', sortable: false },
      { key: 'group', label: 'Group', sortable: false },
      { key: 'date', label: 'Recorded', sortable: false, priority: 'secondary' },
      { key: 'team', label: 'Team', sortable: false },
      { key: 'result', label: 'Result', numeric: true, sortable: false },
      { key: 'rate', label: 'WR', numeric: true, sortable: false }
    ] as const;

    return columns.filter(
      ({ key }) => key === 'result' || summaries.some((row) => row[key] !== '-')
    );
  });
  const entries = $derived(scopedRounds.flatMap((group) => group.entries));
  const wins = $derived(entries.filter((entry) => entry.won === true).length);
  const losses = $derived(entries.filter((entry) => entry.won === false).length);
  const unknown = $derived(entries.length - wins - losses);
  const hasEstimates = $derived(races.some((field) => field.winChance != null));
  const hasReplays = $derived(Boolean(onwatch) && races.some((field) => field.replay));
  const roundOptions = $derived([
    { value: '', label: 'All rounds' },
    ...groups.flatMap((group) =>
      group.entries.length ? [{ value: String(group.round), label: group.label }] : []
    )
  ]);
  const filtered = $derived.by(() => {
    if (outcome === 'all') return scopedRounds;

    return scopedRounds.flatMap((group) => {
      const matches = group.entries.filter((entry) => {
        if (outcome === 'unknown') return entry.won === null;
        return entry.won === (outcome === 'wins');
      });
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
    }

    return sequence.includes(selection) ? selection : sequence[0];
  });
  const position = $derived(active === undefined ? -1 : sequence.indexOf(active));
  const race = $derived(active === undefined ? undefined : races[active]);
  const pageSize = $derived(expanded ? sequence.length : Math.max(firstPage, position + 1));
  const visible = $derived.by(() => {
    if (pageSize >= sequence.length) return filtered;
    let left = pageSize;
    return filtered.flatMap((group) => {
      if (!left) return [];
      const shown = group.entries.slice(0, left);
      left -= shown.length;
      return [{ ...group, entries: shown }];
    });
  });
  const winner = $derived(race && raceWinner(race));

  function name(card: number) {
    return characters.get(card)?.name ?? 'Uma #' + card;
  }

  function raceLabel(field: Field) {
    const suffix = 'Race ' + field.number;
    if (field.round == null) return suffix;

    const label = field.round === finalRound ? 'Final' : 'Round ' + field.round;
    return label + ' / ' + suffix;
  }

  function resultLabel(field: Field) {
    if (field.teamWon == null) return 'Result unavailable';

    return field.teamWon ? 'Won' : 'Lost';
  }

  function lineup(field: Field) {
    const teams = new Map<number, Entrant[]>();
    for (const entry of field.entrants) {
      const team = teams.get(entry.team);
      if (team) team.push(entry);
      else teams.set(entry.team, [entry]);
    }
    return Array.from(teams, ([team, members], index) => {
      const own = members.some((entry) => entry.own);
      return {
        own,
        label: own ? 'Trainer' : 'Team ' + team,
        color: replayTeamColors[index % replayTeamColors.length],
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

  function closeFile() {
    local = undefined;
    chosenRound = '';
    error = '';
    filterResults('all');
  }

  async function open() {
    const source = file?.files?.[0];
    if (!source || busy) return;

    error = '';
    busy = true;
    try {
      if (source.size > 5000000) throw new Error('Choose a file smaller than 5 MB.');

      local = readArchive(JSON.parse(await source.text()), meeting, accountId);
      chosenRound = '';
      filterResults('all');
    } catch (reason) {
      error =
        reason instanceof Error && !(reason instanceof SyntaxError)
          ? reason.message
          : 'Could not read the race archive.';
    } finally {
      busy = false;
      if (file) file.value = '';
    }
  }
</script>

{#snippet roster(summary: Round)}
  <div class="roster">
    {#each summary.team as veteran}
      {@const card = lookupCard(veteran)}
      {#if card}
        <span title={name(card)}>
          <Artwork
            size="xs"
            shape="circle"
            src={umaPortrait(card)}
            alt={name(card)}
          />
        </span>
      {/if}
    {/each}
  </div>
{/snippet}

{#snippet watch(field: Field, full = false)}
  {@const replay = field.replay}
  {#if replay && onwatch}
    <Button
      size="sm"
      icon="play"
      variant={full ? 'primary' : 'secondary'}
      title={'Watch ' + raceLabel(field)}
      ariaLabel={(full ? 'Replay selected race / ' : 'Watch ') + raceLabel(field)}
      onclick={() => onwatch(replay)}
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

<div class="field-view">
  <div
    class="browser"
    class:split={race !== undefined}
  >
    <Card padding="sm">
      <section
        class="rounds-report"
        aria-label="Race history"
      >
        <header class="history-head">
          <h3>{!races.length && summaries.length ? 'Rounds' : 'Races'}</h3>
          {#if races.length && (wins || losses || outcome !== 'all')}
            <SegmentedControl
              label="Filter race results"
              compact
              options={[
                { value: 'all', label: 'All ' + entries.length },
                { value: 'wins', label: 'Wins ' + wins },
                { value: 'losses', label: 'Losses ' + losses },
                ...(unknown || outcome === 'unknown'
                  ? [{ value: 'unknown', label: 'Unknown ' + unknown }]
                  : [])
              ]}
              value={outcome}
              onchange={filterResults}
            />
          {/if}
          {#if roundOptions.length > 2}
            <div class="round-select">
              <SelectField
                id={panelId + '-round'}
                label="Round"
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
            <input
              type="file"
              hidden
              accept=".json,application/json"
              bind:this={file}
              onchange={open}
            />
            {#if local}
              <Button
                size="sm"
                variant="secondary"
                onclick={closeFile}
              >
                Close file
              </Button>
            {:else}
              <Button
                size="sm"
                variant="secondary"
                icon="upload"
                loading={busy}
                title="Open race-history.json from Companion. The file stays in your browser."
                onclick={() => file?.click()}
              >
                Open history
              </Button>
            {/if}
          {/if}
        </header>
        {#if error}<p role="alert">{error}</p>{/if}
        {#if summaries.length}
          <DataTable
            compact
            plain
            caption="Round results"
            rows={summaries}
            columns={summaryColumns}
            pinnedColumns={1}
          >
            {#snippet cell(row, column)}
              {#if column.key === 'team' && row.team !== '-'}
                {@const summary = rounds.find((round) => round.round === row.team)}
                {#if summary}
                  {@render roster(summary)}
                {/if}
              {:else if column.key === 'round' || column.key === 'rate'}
                <strong>{row[column.key]}</strong>
              {:else}
                {row[column.key]}
              {/if}
            {/snippet}
          </DataTable>
        {/if}
        {#if visible.length && sequence.length}
          <div
            class="results"
            class:estimates={hasEstimates}
            class:playable={hasReplays}
          >
            {#each visible as group}
              {@const summary = group.summary}
              {@const record = teamRecord(summary?.wins ?? null, summary?.losses ?? null)}
              {#if group.entries.length}
                <div class="race-grid labels table-heading">
                  <span class="round-title">
                    <strong>{group.label}</strong>
                    {#if !summaries.length}
                      <span class="round-score">
                        {#if summary?.group}Group {summary.group}{/if}
                        {#if record}
                          <span>{record.label}</span>
                          <b>{record.rate} WR</b>
                        {/if}
                      </span>
                    {/if}
                  </span>
                  <span class="victor">Winner</span>
                  <span class="best">Best</span>
                  {#if hasEstimates}<span class="chance">Calc. WR</span>{/if}
                  {#if hasReplays}<span class="play-label">Replay</span>{/if}
                </div>
                {#each group.entries as entry}
                  {@const field = races[entry.index]}
                  {#if field}
                    {@const first = raceWinner(field)}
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
                        <span class="race-number">
                          #{entry.number}<Icon
                            name="arrow-right"
                            size={14}
                          />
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
                          class:gold={entry.best === 1}
                        >
                          {entry.best ? ordinalPlace(entry.best) : '-'}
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
          {#if pageSize < sequence.length}
            <Button
              size="sm"
              variant="secondary"
              onclick={() => (expanded = true)}
            >
              Show all {sequence.length} races
            </Button>
          {/if}
        {/if}

        {#if !races.length}
          {#if canImport}
            <p>Open race-history.json from Companion to see opponent lineups.</p>
          {:else if !summaries.length}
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
      </section>
    </Card>

    {#if race && active != null}
      <div
        class="details"
        bind:this={details}
        id={panelId}
      >
        <Card padding="sm">
          <section
            class="race-report"
            aria-label="Race results"
          >
            <header class="details-head">
              <div class="picker">
                {#if sequence.length > 1 && !showOpponents}
                  <IconButton
                    size="sm"
                    label="Previous race"
                    title="Previous race"
                    icon="arrow-left"
                    disabled={position <= 0}
                    onclick={() => select(sequence[position - 1] ?? active)}
                  />
                {/if}
                <h4
                  aria-live="polite"
                  tabindex="-1"
                  bind:this={raceHeading}
                >
                  {showOpponents ? 'Opponents' : raceLabel(race)}
                </h4>
                {#if sequence.length > 1 && !showOpponents}
                  <IconButton
                    size="sm"
                    label="Next race"
                    title="Next race"
                    icon="arrow-right"
                    disabled={position === sequence.length - 1}
                    onclick={() => select(sequence[position + 1] ?? active)}
                  />
                {/if}
              </div>
              {#if opponents.recorded >= 2}
                <Button
                  size="sm"
                  variant={showOpponents ? 'primary' : 'secondary'}
                  icon={showOpponents ? 'arrow-left' : 'users'}
                  ariaLabel="Opponent results"
                  ariaExpanded={showOpponents}
                  onclick={() => (showOpponents = !showOpponents)}
                >
                  {showOpponents ? 'Lineup' : 'Opponents'}
                </Button>
              {/if}
            </header>
            {#if showOpponents}
              <OpponentResults
                {opponents}
                {races}
                {characters}
                {raceLabel}
                {inspect}
                watch={onwatch ? watch : undefined}
              />
            {:else}
              <div class="result-meta">
                {#if winner}
                  <small>{winner.own ? 'Winning runner' : 'Winner / Team ' + winner.team}</small>
                  <strong class="gold">{name(winner.card)}</strong>
                {:else}
                  <span>{resultLabel(race)}</span>
                {/if}
                {@render watch(race, true)}
              </div>
              <RaceStandings
                {accountId}
                {characters}
                {race}
                {name}
                bind:grouping
              />
              {#if !race.replay && onwatch}
                <small class="no-replay">
                  Replay unavailable. Reconstructing this race needs the original seed, all nine
                  builds and race conditions.
                </small>
              {/if}
            {/if}
            {#if opponents.recorded && !local && totalRaces && totalRaces > opponents.recorded}
              <small>
                {opponents.recorded} of {totalRaces} races recorded / {opponents.losses}
                {opponents.losses === 1 ? 'loss' : 'losses'}
              </small>
            {/if}
          </section>
        </Card>
      </div>
    {/if}
  </div>
</div>

<style>
  @import './race-fields.css';
  @import '@/components/data/table-heading.css';
</style>
