<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { MeetingCatalog } from '@/lib/game-data/profile/profile-catalog';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import { sharedRaceAnalysisHref } from '@/pages/competitive/race-analysis/race-handoff';
  import ReplayList from '../../../collection/replays/ReplayList.svelte';
  import { recordDate } from '../../../records/records-data';
  import RaceStandings from '../../RaceStandings.svelte';
  import type { MeetingReplayRef } from '../meeting-replay';
  import type { MeetingFinalResult } from './meeting-final';

  interface Props {
    result: MeetingFinalResult;
    teamName: string;
    characters: ReadonlyMap<number, CharacterData>;
    catalog: MeetingCatalog;
    accountId: string;
    showTeams: boolean;
    onwatch: (race: MeetingReplayRef) => void;
  }

  let { result, teamName, characters, catalog, accountId, showTeams, onwatch }: Props = $props();

  let sortKey = $state('recorded');
  let sortDirection = $state<'ascending' | 'descending'>('ascending');
  const date = $derived(recordDate(result.date ?? ''));
  const replay = $derived(result.field?.replay);
  const showOverview = $derived(!result.field?.entrants.length && result.recording != null);
  const share = $derived(replay?.shareId ?? result.recording?.share_id);

  function name(card: number) {
    return characters.get(card)?.name ?? 'Uma #' + card;
  }
</script>

<Card padding="sm">
  <section aria-label="Final">
    <header>
      <h3>Final</h3>
      {#if result.place != null}
        <strong
          class="placement"
          class:first={result.place === 1}
          class:podium={result.place === 2 || result.place === 3}
        >
          {#if result.place === 1}
            <Icon
              name="trophy"
              size={16}
            />
          {/if}
          {ordinalPlace(result.place)}
        </strong>
      {/if}
      {#if result.won != null}
        <strong
          class:won={result.won}
          class:lost={!result.won}
        >
          {result.won ? 'Won' : 'Lost'}
        </strong>
      {/if}
      {#if result.group}
        <small>Group {result.group}</small>
      {/if}
      {#if date !== '-' && !showOverview}
        <small>{date}</small>
      {/if}
      {#if !showOverview && (share || replay)}
        <Button
          size="sm"
          icon="play"
          variant="secondary"
          ariaLabel="Open replay for Final"
          href={share ? sharedRaceAnalysisHref(share) : undefined}
          target={share ? '_blank' : undefined}
          onclick={!share && replay ? () => replay && onwatch(replay) : undefined}
        >
          Replay
        </Button>
      {/if}
    </header>
    {#if showOverview && result.recording}
      <ReplayList
        rows={[result.recording]}
        meetings={catalog}
        {characters}
        cupView
        bind:sortKey
        bind:sortDirection
      />
    {:else if showTeams && result.field?.entrants.length}
      <RaceStandings
        race={result.field}
        {teamName}
        {characters}
        {accountId}
        {name}
        teamsOnly
      />
    {/if}
  </section>
</Card>

<style>
  @import '../../final-result.css';
  @import './meeting-final.css';
</style>
