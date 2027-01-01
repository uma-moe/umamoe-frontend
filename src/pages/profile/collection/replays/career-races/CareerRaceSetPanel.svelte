<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { ordinalPlace } from '@/lib/race/replay/race-display';
  import { completion } from '@/pages/training/logs/completion';
  import { ownerRunPath } from '@/pages/training/run-links';
  import RecordVisibility from '../../../records/RecordVisibility.svelte';
  import CareerRaceDeleteDialog from './CareerRaceDeleteDialog.svelte';
  import CareerRacePlayer from './CareerRacePlayer.svelte';
  import CareerRaceShareDialog from './CareerRaceShareDialog.svelte';
  import { CareerRaceSharing } from './career-race-sharing.svelte';
  import {
    careerRaceItems,
    careerRaceSetTitle,
    careerRaceTitle,
    loadCareerRaceNames,
    removeCareerRaceSet,
    type CareerRaceItem,
    type CareerRaceSetDetailResponse,
    type CareerRaceSetSummary
  } from './career-races';

  export interface TurnRaceInfo {
    turn: number;
    raceName: string;
    calendarLabel: string;
  }

  interface Props {
    accountId: string;
    set: CareerRaceSetSummary | CareerRaceSetDetailResponse;
    characters: ReadonlyMap<number, CharacterData>;
    sharing?: CareerRaceSharing;
    raceNames?: ReadonlyMap<number, string>;
    turnRaces?: readonly TurnRaceInfo[];
    hideRunLink?: boolean;
    initialReplayId?: string;
    onBack?: () => void;
    onRefresh?: () => void;
    onDeleted?: (setId: string) => void;
  }

  let {
    accountId,
    set,
    characters,
    sharing: externalSharing,
    raceNames: providedRaceNames,
    turnRaces = [],
    hideRunLink = false,
    initialReplayId,
    onBack,
    onRefresh,
    onDeleted
  }: Props = $props();

  let ownedSharing = $derived(externalSharing ? null : new CareerRaceSharing(accountId));
  const sharing = $derived(externalSharing ?? ownedSharing!);

  let loadedRaceNames = $state.raw<ReadonlyMap<number, string>>(new Map());
  let activeRace = $state.raw<CareerRaceItem | null>(null);
  let appliedInitialReplayId = '';
  let confirmDeleteOpen = $state(false);
  let deleting = $state(false);
  let deleteError = $state('');
  let sortKey = $state('turn');
  let sortDirection = $state<'ascending' | 'descending'>('ascending');

  const raceNames = $derived(providedRaceNames ?? loadedRaceNames);

  const turnRaceMap = $derived.by(() => {
    const names = new Map<number, string>();
    const calendars = new Map<number, string>();
    for (const entry of turnRaces) {
      if (entry.turn > 0) {
        if (entry.raceName) names.set(entry.turn, entry.raceName);
        if (entry.calendarLabel) calendars.set(entry.turn, entry.calendarLabel);
      }
    }
    return { names, calendars };
  });

  const races = $derived(
    'races' in set && Array.isArray(set.races) ? set.races : careerRaceItems(set)
  );

  const effectiveShare = $derived(sharing.effective(set));
  const setTitle = $derived(careerRaceSetTitle(set, raceNames));
  const recorded = $derived(completion(set.recorded_at));
  const shareTarget = $derived({
    setId: set.set_id,
    title: setTitle,
    visibility: effectiveShare.visibility,
    redactTrainer: effectiveShare.redact_trainer,
    packed: set.packed
  });

  const tableRows = $derived(
    races.map((race, index) => {
      const title = careerRaceTitle(race, raceNames, turnRaceMap.names);
      const calendar = race.turn > 0 ? (turnRaceMap.calendars.get(race.turn) ?? '') : '';
      return {
        id: race.replay_id,
        index,
        turn: race.turn > 0 ? race.turn : Number.MAX_SAFE_INTEGER,
        turnLabel: race.turn > 0 ? `T${race.turn}` : '-',
        title,
        calendar,
        rank: race.rank > 0 ? race.rank : Number.MAX_SAFE_INTEGER,
        rankLabel: race.rank > 0 ? ordinalPlace(race.rank) : '-'
      };
    })
  );

  const columns: TableColumn[] = [
    { key: 'turn', label: 'Turn', numeric: true },
    { key: 'title', label: 'Race' },
    { key: 'rank', label: 'Place', numeric: true },
    { key: 'share', label: 'Share', sortable: false },
    { key: 'play', label: 'Play', sortable: false }
  ];

  $effect(() => {
    if (!initialReplayId || initialReplayId === appliedInitialReplayId) return;
    const found = races.find((item) => item.replay_id === initialReplayId);
    if (found) {
      appliedInitialReplayId = initialReplayId;
      activeRace = found;
    }
  });

  onMount(() => {
    if (providedRaceNames) return;
    let active = true;
    void loadCareerRaceNames().then((names) => {
      if (active) loadedRaceNames = names;
    });
    return () => {
      active = false;
    };
  });

  function raceForRow(row: Record<string, string | number>): CareerRaceItem | undefined {
    return races[Number(row.index)];
  }

  function handleShareRace(race: CareerRaceItem, title: string) {
    if (!set.packed) {
      sharing.openOptions(shareTarget, race.replay_id);
      return;
    }

    if (effectiveShare.visibility !== 'private') {
      void sharing.copyRaceLink(set.set_id, race.replay_id, title);
      return;
    }

    sharing.openOptions(shareTarget, race.replay_id);
  }

  async function confirmDelete() {
    if (deleting) return;
    deleting = true;
    deleteError = '';

    try {
      await removeCareerRaceSet(accountId, set.set_id);
      confirmDeleteOpen = false;
      activeRace = null;
      sharing.changes.delete(set.set_id);
      onDeleted?.(set.set_id);
    } catch {
      deleteError = 'Could not delete this career race set. Try again.';
    } finally {
      deleting = false;
    }
  }
</script>

<section
  class="career-races"
  aria-label="Career race set"
>
  {#if activeRace}
    {@const activeTitle = careerRaceTitle(activeRace, raceNames, turnRaceMap.names)}
    <CareerRacePlayer
      {accountId}
      setId={set.set_id}
      replayId={activeRace.replay_id}
      title={activeTitle}
      turn={activeRace.turn > 0 ? activeRace.turn : null}
      rank={activeRace.rank > 0 ? activeRace.rank : null}
      shareable={set.packed && effectiveShare.visibility !== 'private'}
      {characters}
      onBack={() => (activeRace = null)}
      onShare={set.packed
        ? () => {
            if (activeRace) handleShareRace(activeRace, activeTitle);
          }
        : undefined}
    />
  {:else}
    <header class="career-races-bar">
      {#if onBack}
        <Button
          size="sm"
          variant="secondary"
          icon="arrow-left"
          onclick={onBack}
        >
          Back to sets
        </Button>
      {/if}

      <div class="career-races-heading">
        <h3>{setTitle}</h3>
        <span class="career-races-meta">
          {[races.length === 1 ? '1 race' : `${races.length} races`, recorded?.day]
            .filter(Boolean)
            .join(', ')}
        </span>
      </div>

      <div class="career-races-controls">
        {#if set.is_career_known && !hideRunLink}
          <Button
            size="sm"
            variant="ghost"
            icon="external"
            href={ownerRunPath(accountId, set.set_id)}
          >
            Open run
          </Button>
        {/if}

        {#if set.packed}
          <RecordVisibility
            title={setTitle}
            visibility={effectiveShare.visibility}
            pending={sharing.pending.has(set.set_id)}
            change={(visibility) => void sharing.changeVisibility(shareTarget, visibility)}
            options={() => sharing.openOptions(shareTarget)}
          />
        {:else}
          <span
            class="career-races-packing"
            title="Sharing becomes available once packing finishes."
          >
            Packing
          </span>
        {/if}

        <span class="career-races-delete-action">
          <Button
            size="sm"
            variant="row"
            icon="trash"
            ariaLabel={'Delete ' + setTitle}
            title={'Delete ' + setTitle}
            disabled={sharing.pending.has(set.set_id) || deleting}
            onclick={() => {
              deleteError = '';
              confirmDeleteOpen = true;
            }}
          />
        </span>

        {#if onRefresh}
          <Button
            size="sm"
            variant="toolbar"
            icon="refresh"
            ariaLabel="Refresh career races"
            title="Refresh career races"
            onclick={onRefresh}
          />
        {/if}
      </div>
    </header>

    {#if !races.length}
      <EmptyState
        compact
        icon="race"
        title="No career races in this set"
      />
    {:else}
      <div class="career-races-table">
        <DataTable
          plain
          compact
          caption="Career races"
          {columns}
          rows={tableRows}
          bind:sortKey
          bind:sortDirection
        >
          {#snippet cell(row, column)}
            {@const race = raceForRow(row)}
            {#if column.key === 'turn'}
              <strong>{row.turnLabel}</strong>
            {:else if column.key === 'title'}
              <div class="career-race-cell-title">
                <strong title={String(row.title)}>{row.title}</strong>
                {#if row.calendar}
                  <span class="career-race-cell-sub">{row.calendar}</span>
                {/if}
              </div>
            {:else if column.key === 'rank'}
              {#if row.rankLabel !== '-'}
                <span class="career-races-place">{row.rankLabel}</span>
              {:else}
                <span class="career-races-missing">-</span>
              {/if}
            {:else if column.key === 'share' && race}
              {@const isShared = set.packed && effectiveShare.visibility !== 'private'}
              {@const label = !set.packed
                ? 'Sharing is available once packing finishes'
                : (isShared ? 'Copy link for ' : 'Share ') + String(row.title)}
              <Button
                size="sm"
                variant="row"
                icon={isShared ? 'copy' : 'share'}
                ariaLabel={label}
                title={label}
                disabled={!set.packed || sharing.pending.has(set.set_id)}
                onclick={() => handleShareRace(race, String(row.title))}
              />
            {:else if column.key === 'play' && race}
              <Button
                size="sm"
                variant="row-accent"
                icon="play"
                ariaLabel={'Play ' + String(row.title)}
                title={'Play ' + String(row.title)}
                onclick={() => (activeRace = race)}
              />
            {/if}
          {/snippet}
        </DataTable>
      </div>
    {/if}
  {/if}
</section>

{#if !externalSharing}
  <CareerRaceShareDialog {sharing} />
{/if}

<CareerRaceDeleteDialog
  open={confirmDeleteOpen}
  title={setTitle}
  raceCount={races.length}
  {deleting}
  error={deleteError}
  oncancel={() => (confirmDeleteOpen = false)}
  onconfirm={() => void confirmDelete()}
/>

<style>
  @import './career-races.css';

  .career-races-heading {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    min-width: 0;
    margin-inline-end: auto;
  }

  .career-races-heading h3 {
    margin: 0;
    font-size: var(--font-md);
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .career-races-meta {
    color: var(--color-text-muted);
    font-size: var(--font-xs);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .career-races-controls {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    flex-wrap: wrap;
  }

  .career-races-controls :global(.ui-button--sm) {
    min-height: var(--control-height);
  }

  .career-races-table :global(.table-wrap.compact th[aria-label='Turn']),
  .career-races-table :global(.table-wrap.compact td[data-label='Turn']) {
    width: 64px;
  }

  .career-races-table :global(.table-wrap.compact th[aria-label='Place']),
  .career-races-table :global(.table-wrap.compact td[data-label='Place']) {
    width: 78px;
  }

  .career-races-table :global(.table-wrap.compact th[aria-label='Share']),
  .career-races-table :global(.table-wrap.compact td[data-label='Share']),
  .career-races-table :global(.table-wrap.compact th[aria-label='Play']),
  .career-races-table :global(.table-wrap.compact td[data-label='Play']) {
    padding-inline: 0;
    width: var(--action-width);
    text-align: center;
  }

  .career-races-place {
    font-weight: 600;
  }

  @container (max-width: 640px) {
    .career-races-heading {
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
    }
  }
</style>
