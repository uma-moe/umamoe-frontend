<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import RaceFields from './RaceFields.svelte';
  import { loadProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
  import CompetitionHistory from './CompetitionHistory.svelte';
  import DataTable from '@/components/data/DataTable.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import { characterIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { formatProfileNumber as format } from '@/lib/profile/profile-display';
  import type { ProfileResponse } from '../profile-repository';
  import { recordDate, recordLabel, percent, type Runner } from '../records/records-data';
  import { recordsRepository } from '../records/records-repository';
  import RecordError from '../records/RecordError.svelte';
  import { meetingResults, leagueResults } from './results';

  interface Props {
    isOwner: boolean;
    accountId: string;
    mode: 'cm' | 'loh' | 'events';
    characters: ReadonlyMap<number, CharacterData>;
    profile: ProfileResponse;
  }
  let { isOwner, accountId, mode, characters, profile }: Props = $props();
  let focus = $state<number | null>(null);
  let query = $state('');
  let attempt = $state(0);
  const request = $derived.by(() => {
    attempt;
    return load(mode, accountId);
  });
  const veteranCards = $derived(
    new Map(profile.veterans?.map((row) => [row.trained_chara_id, row.card_id]))
  );
  const label = $derived(mode === 'cm' ? 'Champions Meeting' : 'League of Heroes');

  async function load(section: Props['mode'], id: string) {
    if (section === 'events') {
      return { kind: 'events' as const, events: await recordsRepository.events(id) };
    }

    if (section === 'loh') {
      const { results, runners } = await recordsRepository.leagues(id);
      return { kind: 'races' as const, items: leagueResults(results, runners) };
    }

    const [{ results, runners }, catalog] = await Promise.all([
      recordsRepository.meetings(id),
      loadProfileCatalog()
    ]);
    return { kind: 'races' as const, items: meetingResults(results, runners, catalog.meetings) };
  }

  function runnerCard(runner: Runner) {
    return runner.card ?? veteranCards.get(runner.veteran) ?? undefined;
  }

  function runnerName(runner: Runner) {
    const card = runnerCard(runner);
    if (!card) return 'Veteran #' + runner.veteran;

    return characters.get(card)?.name ?? 'Uma #' + card;
  }

  function matches(values: string[]) {
    return (
      !query.trim() ||
      values.some((text) => text.toLowerCase().includes(query.trim().toLowerCase()))
    );
  }

  $effect(() => {
    mode;
    focus = null;
    query = '';
  });
</script>

{#snippet search(title: string, count: number, placeholder: string)}
  <div class="toolbar">
    <h2>
      {title}
      <span>{count}</span>
    </h2>
    <div class="search">
      <TextField
        id="result-search"
        label="Search results"
        type="search"
        hideLabel
        prefixIcon="search"
        {placeholder}
        bind:value={query}
        oninput={() => (focus = null)}
      />
    </div>
  </div>
{/snippet}

{#snippet runnerStats(runners: Runner[])}
  <DataTable
    compact
    caption="Runner results"
    columns={[
      { key: 'name', label: 'Runner' },
      {
        key: 'rate',
        label: 'Win %',
        numeric: true,
        sortValue: (row) => parseFloat(String(row.rate)) || 0
      },
      { key: 'races', label: 'Races', numeric: true },
      { key: 'wins', label: '1st', numeric: true },
      { key: 'second', label: '2nd', numeric: true },
      { key: 'third', label: '3rd', numeric: true }
    ]}
    rows={runners.map((r) => ({
      name: runnerName(r),
      card: runnerCard(r) ?? 0,
      races: r.races ?? '-',
      wins: r.wins,
      second: r.second,
      third: r.third,
      rate: percent(r.wins, r.races)
    }))}
  >
    {#snippet cell(row, col)}
      {#if col.key === 'name'}
        <span class="runner">
          {#if row.card}<Artwork
              size="sm"
              shape="circle"
              alt=""
              src={umaPortrait(Number(row.card))}
            />{/if}
          <strong>{row.name}</strong>
        </span>
      {:else}
        {row[col.key]}
      {/if}
    {/snippet}
  </DataTable>
{/snippet}

{#await request}
  <Spinner
    centered
    label="Loading results"
  />
{:then data}
  {#if data.kind === 'events'}
    {@const events = data.events.filter((e) => matches([recordLabel(e.type), String(e.id)]))}
    {@render search('Events', events.length, 'Event name or ID')}
    {#if data.events.length}
      <DataTable
        caption="Event results"
        columns={[
          { key: 'event', label: 'Event' },
          { key: 'rank', label: 'Rank', numeric: true },
          { key: 'score', label: 'Score', numeric: true },
          { key: 'wins', label: 'Wins', numeric: true },
          { key: 'clears', label: 'Clears', numeric: true },
          { key: 'date', label: 'Updated' }
        ]}
        rows={events.map((e) => ({
          event: recordLabel(e.type) + ' #' + e.id,
          rank: e.rank ?? '-',
          score: e.score?.toLocaleString('en-US') ?? '-',
          wins: e.wins ?? '-',
          clears: e.clears ?? '-',
          date: recordDate(e.date)
        }))}
      />
    {:else}
      <EmptyState
        title="No event results synced yet"
        icon="timeline"
        description="Event scores and placements will appear here after syncing."
      />
    {/if}
  {:else}
    {@const items = data.items.filter((item) =>
      matches([item.title, item.subtitle, ...item.runners.map(runnerName)])
    )}
    {@render search(label, items.length, 'Competition, course or runner')}
    {#if !items.length}
      <EmptyState
        icon="trophy"
        description={data.items.length
          ? 'Try a different search.'
          : 'Placements and runner results will appear here after syncing.'}
        title={data.items.length ? 'No matching results' : 'No results synced yet'}
      />
    {:else}
      <CompetitionHistory
        {items}
        mode={mode === 'loh' ? 'loh' : 'cm'}
        {runnerName}
        {runnerCard}
        {focus}
        onfocus={(id) => (focus = id)}
      >
        {#snippet report(item)}
          {@const league = item.league}
          <section
            class="meetings"
            aria-label={item.title}
          >
            <div class="event-label">
              <span class="identity">
                <strong>{item.title}</strong>
                <small>{item.subtitle}</small>
              </span>
              <span class="team">
                {#each item.runners.slice(0, 3) as runner (runner.veteran)}
                  {@const card = runnerCard(runner)}
                  {#if card}<Artwork
                      size="sm"
                      shape="circle"
                      src={umaPortrait(card)}
                      alt={runnerName(runner)}
                    />{/if}
                {/each}
              </span>
              <span class="numbers">
                <strong>{item.score}</strong>
                <span class:champion={item.finalRank === 1}>
                  {#if item.finalRank === 1}<Icon
                      name="trophy"
                      size={15}
                    />{/if}{item.outcome}
                </span>
              </span>
            </div>
            <div class="details">
              {#if item.rounds.length}
                <div class="rounds">
                  {#each item.rounds as round (round.round)}
                    <div>
                      <div class="name">
                        <strong>
                          {round.final && round.final > 0
                            ? 'Final'
                            : 'Round ' + round.round}{round.group ? ' / Group ' + round.group : ''}
                        </strong>
                        <small>{recordDate(round.date)}</small>
                      </div>
                      <div class="team">
                        {#each round.team as veteran (veteran)}
                          {@const card =
                            veteranCards.get(veteran) ??
                            item.runners.find((r) => r.veteran === veteran)?.card}
                          {#if card}<Artwork
                              size="xs"
                              shape="circle"
                              src={umaPortrait(card)}
                              alt={characters.get(card)?.name ?? 'Uma #' + card}
                            />{/if}
                        {/each}
                      </div>
                      <div
                        class="measure"
                        class:champion={round.final === 1}
                      >
                        <strong>
                          {round.wins}
                          {round.wins === 1 ? 'win' : 'wins'} / {round.losses}
                          {round.losses === 1 ? 'loss' : 'losses'}
                        </strong>
                        <small>
                          {round.final && round.final > 0
                            ? 'Placed #' + round.final
                            : percent(round.wins, round.wins + round.losses) + ' wins'}
                        </small>
                      </div>
                    </div>
                  {/each}
                </div>
              {/if}
              {#if league}
                {#if league.score != null && league.perfect != null && league.perfect > 0 && league.score <= league.perfect}
                  <div class="perfect">
                    <span>Score progress</span>
                    <progress
                      value={league.score}
                      max={league.perfect}
                      aria-label="Points toward perfect score"
                    ></progress>
                    <b>{percent(league.score, league.perfect)}</b>
                  </div>
                {/if}
                <div class="stats">
                  {#if league.leagueRank != null}<span>
                      League rank <strong>{league.leagueRank}</strong>
                    </span>{/if}
                  {#if league.perfect != null}<span>
                      Perfect score <strong>{format(league.perfect)}</strong>
                    </span>{/if}
                  {#if league.score != null && league.perfect != null && league.perfect >= league.score}<span
                    >
                      Points short <strong>{format(league.perfect - league.score)}</strong>
                    </span>{/if}
                  {#if league.stage != null}<span>
                      Stage <strong>
                        {league.stage}{#if league.stageStep != null}
                          / {league.stageStep}{/if}
                      </strong>
                    </span>{/if}
                  {#if league.gauge != null}<span>
                      Hero gauge <strong>{league.gauge}</strong>
                    </span>{/if}
                  {#if league.updated}<small>Updated {recordDate(league.updated)}</small>{/if}
                  {#if league.rank && (league.final || league.finalist)}<strong>
                      League #{format(league.rank)}
                    </strong>{/if}{#if league.finalist}<strong>Finalist</strong>{/if}
                  {#if league.honor}
                    <span class="runner">
                      <Artwork
                        size="sm"
                        shape="circle"
                        alt=""
                        src={characterIcon(league.honor)}
                      />Hero
                      <strong>
                        {characters.get(league.honor * 100 + 1)?.name ?? '#' + league.honor}
                      </strong>
                    </span>
                  {/if}
                </div>
              {/if}
              <RaceFields
                fields={item.fields}
                finalRound={item.rounds.find((r) => r.final !== null && r.final > 0)?.round}
                {accountId}
                {characters}
                meeting={item.id}
                canImport={mode === 'cm' && isOwner}
              />
              {#if item.runners.length}<h3>Runner performance</h3>
                {@render runnerStats(item.runners)}
              {:else if league}
                <small>No individual runner results synced.</small>
              {/if}
            </div>
          </section>
        {/snippet}
      </CompetitionHistory>
    {/if}
  {/if}
{:catch error}
  <RecordError
    {error}
    retry={() => attempt++}
  />
{/await}

<style>
  @import '../records/records.css';
  @import '../records/record-search.css';
  @import '../records/record-stats.css';
  @import './profile-results.css';
  .toolbar h2 span {
    font-size: var(--font-sm);
    color: var(--color-text-muted);
    font-weight: 500;
    margin-left: 4px;
  }
</style>
