<script lang="ts">
  import { getAbortSignal, onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { completion } from '@/pages/training/logs/completion';
  import { ownerRunPath } from '@/pages/training/run-links';
  import RecordError from '../../../records/RecordError.svelte';
  import RecordVisibility from '../../../records/RecordVisibility.svelte';
  import { recordLabel } from '../../../records/records-data';
  import CareerRaceDeleteDialog from './CareerRaceDeleteDialog.svelte';
  import CareerRaceSetPanel from './CareerRaceSetPanel.svelte';
  import CareerRaceShareDialog from './CareerRaceShareDialog.svelte';
  import { CareerRaceSharing } from './career-race-sharing.svelte';
  import {
    careerRaceSetSummaryText,
    careerRaceSetTitle,
    careerRaceTitle,
    fetchCareerRaceSet,
    fetchCareerRaceSets,
    loadCareerRaceNames,
    removeCareerRaceSet,
    type CareerRaceSetDetailResponse,
    type CareerRaceSetSummary
  } from './career-races';

  interface Props {
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
    search?: string;
    refreshKey?: number;
    pageSize?: number;
    clearSearch?: () => void;
  }

  let {
    accountId,
    characters,
    search = '',
    refreshKey = 0,
    pageSize = 25,
    clearSearch
  }: Props = $props();

  const sharing = $derived(new CareerRaceSharing(accountId));
  let raceNames = $state.raw<ReadonlyMap<number, string>>(new Map());
  let offset = $state(0);
  let attempt = $state(0);
  let deletedIds = $state.raw<ReadonlySet<string>>(new Set());
  let selectedSetId = $state<string | null>(null);
  let selectedInitialReplayId = $state<string | undefined>(undefined);
  let detailAttempt = $state(0);
  let pendingDelete = $state.raw<CareerRaceSetSummary | null>(null);
  let deleting = $state(false);
  let deleteError = $state('');
  let sortKey = $state('recorded');
  let sortDirection = $state<'ascending' | 'descending'>('descending');

  const listRequest = $derived.by(() => {
    attempt;
    refreshKey;
    const owner = accountId;
    return fetchCareerRaceSets(owner, { limit: pageSize + 1, offset }, getAbortSignal());
  });

  const detailRequest = $derived.by(() => {
    detailAttempt;
    if (!selectedSetId) return null;
    return fetchCareerRaceSet(accountId, selectedSetId, getAbortSignal());
  });

  const columns: TableColumn[] = [
    { key: 'title', label: 'Career' },
    { key: 'summary', label: 'Races', numeric: true },
    { key: 'recorded', label: 'Recorded', short: 'Date', numeric: true },
    { key: 'visibility', label: 'Visibility', short: 'Access' },
    { key: 'actions', label: 'Actions', sortable: false }
  ];

  onMount(() => {
    let active = true;
    void loadCareerRaceNames().then((names) => {
      if (active) raceNames = names;
    });
    return () => {
      active = false;
    };
  });

  $effect(() => {
    refreshKey;
    deletedIds = new Set();
    sharing.changes.clear();
  });

  function visibleSets(rows: CareerRaceSetSummary[]) {
    return rows.slice(0, pageSize).filter((row) => !deletedIds.has(row.set_id));
  }

  function buildRows(sets: CareerRaceSetSummary[]) {
    const query = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const mapped = sets.map((set, index) => {
      const share = sharing.effective(set);
      const title = careerRaceSetTitle(set, raceNames);
      const summary = careerRaceSetSummaryText(set);
      const when = completion(set.recorded_at);
      const raceLabels = set.race_ids.map((raceId, raceIndex) =>
        careerRaceTitle({ race_id: raceId, turn: set.turns[raceIndex] ?? 0 }, raceNames)
      );
      const preview =
        set.replay_ids.length > 1
          ? raceLabels.slice(0, 3).join(', ')
          : set.is_career_known
            ? (raceLabels[0] ?? '')
            : 'Standalone career race';
      const status = set.packed ? recordLabel(share.visibility) : 'Packing';
      const terms = [
        title,
        summary,
        preview,
        ...raceLabels,
        set.region,
        when?.day,
        when?.time,
        status
      ]
        .join(' ')
        .toLowerCase();

      return {
        id: set.set_id,
        index,
        title,
        preview,
        summary,
        raceCount: set.replay_ids.length,
        recorded: when ? Date.parse(when.dateTime) : Number.NaN,
        date: when?.day ?? '-',
        shortDate: when?.day.replace(/ \d{4}$/, '') ?? '-',
        time: when?.time ?? '',
        visibility: status,
        terms
      };
    });

    return query.length
      ? mapped.filter((row) => query.every((term) => row.terms.includes(term)))
      : mapped;
  }

  function shareTargetFor(set: CareerRaceSetSummary) {
    const share = sharing.effective(set);
    return {
      setId: set.set_id,
      title: careerRaceSetTitle(set, raceNames),
      visibility: share.visibility,
      redactTrainer: share.redact_trainer,
      packed: set.packed
    };
  }

  function openSet(set: CareerRaceSetSummary, initialReplayId?: string) {
    selectedInitialReplayId = initialReplayId;
    selectedSetId = set.set_id;
  }

  function closeSet() {
    selectedSetId = null;
    selectedInitialReplayId = undefined;
  }

  function markDeleted(setId: string) {
    const next = new Set(deletedIds);
    next.add(setId);
    deletedIds = next;
    sharing.changes.delete(setId);
    if (selectedSetId === setId) closeSet();
  }

  async function confirmDelete() {
    const target = pendingDelete;
    if (!target || deleting) return;
    deleting = true;
    deleteError = '';

    try {
      await removeCareerRaceSet(accountId, target.set_id);
      pendingDelete = null;
      markDeleted(target.set_id);
    } catch {
      deleteError = 'Could not delete this career race set. Try again.';
    } finally {
      deleting = false;
    }
  }

  function changePage(delta: number) {
    offset = Math.max(0, offset + delta);
    closeSet();
  }
</script>

<div class="career-races">
  {#if selectedSetId && detailRequest}
    {#await detailRequest}
      <Spinner
        centered
        minHeight="140px"
        label="Loading career race set"
      />
    {:then detail}
      <CareerRaceSetPanel
        {accountId}
        set={detail as CareerRaceSetDetailResponse}
        {characters}
        {sharing}
        {raceNames}
        initialReplayId={selectedInitialReplayId}
        onBack={closeSet}
        onRefresh={() => detailAttempt++}
        onDeleted={markDeleted}
      />
    {:catch error}
      <div class="career-races-bar">
        <Button
          size="sm"
          variant="secondary"
          icon="arrow-left"
          onclick={closeSet}
        >
          Back to sets
        </Button>
      </div>
      <RecordError
        {error}
        retry={() => detailAttempt++}
      />
    {/await}
  {:else}
    {#await listRequest}
      <Spinner
        centered
        minHeight="140px"
        label="Loading career races"
      />
    {:then rawSets}
      {@const sets = visibleSets(rawSets)}
      {@const rows = buildRows(sets)}
      {#if !sets.length}
        <EmptyState
          compact
          icon="race"
          title={offset > 0 ? 'No more career race sets' : 'No career races synced yet'}
          description={offset > 0
            ? 'Go back to the previous page to see earlier career races.'
            : 'Run career races with Companion syncing replays to see them here.'}
        >
          {#snippet actions()}
            {#if offset > 0}
              <Button
                size="sm"
                variant="secondary"
                onclick={() => changePage(-pageSize)}
              >
                Previous
              </Button>
            {:else}
              <Button
                size="sm"
                variant="secondary"
                href="/companion/sync"
              >
                Open Companion sync
              </Button>
            {/if}
          {/snippet}
        </EmptyState>
      {:else if !rows.length && clearSearch}
        <EmptyState
          compact
          icon="search"
          title="No matching career races on this page"
        >
          {#snippet actions()}
            <Button
              size="sm"
              variant="secondary"
              onclick={clearSearch}
            >
              Clear search
            </Button>
          {/snippet}
        </EmptyState>
      {:else}
        <div class="career-races-table">
          <DataTable
            plain
            compact
            caption="Career race sets"
            {columns}
            {rows}
            bind:sortKey
            bind:sortDirection
          >
            {#snippet cell(row, column)}
              {@const set = sets[Number(row.index)]}
              {#if !set}
                <span class="career-races-missing">-</span>
              {:else if column.key === 'title'}
                <div class="career-race-cell-title">
                  <strong title={String(row.title)}>{row.title}</strong>
                  {#if row.preview}
                    <span
                      class="career-race-cell-sub"
                      title={String(row.preview)}
                    >
                      {row.preview}
                    </span>
                  {/if}
                </div>
              {:else if column.key === 'summary'}
                <span>{row.summary}</span>
              {:else if column.key === 'recorded'}
                <span
                  class="career-races-recorded"
                  title={row.date + ' ' + row.time}
                >
                  <span class="career-races-recorded-full">{row.date}</span>
                  <span class="career-races-recorded-short">{row.shortDate}</span>
                  {#if row.time}
                    <span class="career-races-time">{row.time}</span>
                  {/if}
                </span>
              {:else if column.key === 'visibility'}
                {#if set.packed}
                  {@const effective = sharing.effective(set)}
                  <RecordVisibility
                    title={String(row.title)}
                    visibility={effective.visibility}
                    pending={sharing.pending.has(set.set_id)}
                    change={(visibility) =>
                      void sharing.changeVisibility(shareTargetFor(set), visibility)}
                    options={() => sharing.openOptions(shareTargetFor(set))}
                  />
                {:else}
                  <span
                    class="career-races-packing"
                    title="Sharing becomes available once packing finishes."
                  >
                    Packing
                  </span>
                {/if}
              {:else if column.key === 'actions'}
                <div class="career-races-row-actions">
                  {#if set.is_career_known}
                    <Button
                      size="sm"
                      variant="row"
                      icon="external"
                      ariaLabel={'Open training run for ' + String(row.title)}
                      title="Open training run"
                      href={ownerRunPath(accountId, set.set_id)}
                    />
                  {/if}
                  <Button
                    size="sm"
                    variant="row-accent"
                    icon="play"
                    ariaLabel={set.replay_ids.length === 1
                      ? 'Play ' + String(row.title)
                      : 'View races in ' + String(row.title)}
                    title={set.replay_ids.length === 1 ? 'Play career race' : 'View career races'}
                    onclick={() =>
                      openSet(set, set.replay_ids.length === 1 ? set.replay_ids[0] : undefined)}
                  />
                  <span class="career-races-delete-action">
                    <Button
                      size="sm"
                      variant="row"
                      icon="trash"
                      ariaLabel={'Delete ' + String(row.title)}
                      title={'Delete ' + String(row.title)}
                      disabled={sharing.pending.has(set.set_id) || deleting}
                      onclick={() => {
                        deleteError = '';
                        pendingDelete = set;
                      }}
                    />
                  </span>
                </div>
              {/if}
            {/snippet}
          </DataTable>
        </div>

        {#if offset > 0 || rawSets.length > pageSize}
          <div class="career-races-pager">
            <Button
              size="sm"
              variant="secondary"
              disabled={!offset}
              onclick={() => changePage(-pageSize)}
            >
              Previous
            </Button>
            <small>Page {Math.floor(offset / pageSize) + 1}</small>
            <Button
              size="sm"
              variant="secondary"
              disabled={rawSets.length <= pageSize}
              onclick={() => changePage(pageSize)}
            >
              Next
            </Button>
          </div>
        {/if}
      {/if}
    {:catch error}
      <RecordError
        {error}
        retry={() => attempt++}
      />
    {/await}
  {/if}
</div>

<CareerRaceShareDialog {sharing} />

<CareerRaceDeleteDialog
  open={Boolean(pendingDelete)}
  title={pendingDelete ? careerRaceSetTitle(pendingDelete, raceNames) : ''}
  raceCount={pendingDelete?.replay_ids.length ?? 0}
  {deleting}
  error={deleteError}
  oncancel={() => (pendingDelete = null)}
  onconfirm={() => void confirmDelete()}
/>

<style>
  @import './career-races.css';

  .career-races-table :global(.table-wrap.compact th[aria-label='Races']),
  .career-races-table :global(.table-wrap.compact td[data-label='Races']) {
    width: 136px;
  }

  .career-races-table :global(.table-wrap.compact th[aria-label='Recorded']),
  .career-races-table :global(.table-wrap.compact td[data-label='Recorded']) {
    text-align: left;
    width: var(--recorded-width);
  }

  .career-races-table :global(.table-wrap.compact th[aria-label='Visibility']),
  .career-races-table :global(.table-wrap.compact td[data-label='Visibility']) {
    padding-inline: 0;
    width: var(--access-width);
  }

  .career-races-table :global(.table-wrap.compact th[aria-label='Actions']),
  .career-races-table :global(.table-wrap.compact td[data-label='Actions']) {
    padding-inline: 0;
    width: calc(var(--action-width) * 3);
    text-align: center;
  }

  .career-races-row-actions {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
  }

  .career-races-recorded {
    display: grid;
    align-items: center;
    gap: var(--space-2);
    grid-template-columns: 5.5rem auto;
  }

  .career-races-recorded-short {
    display: none;
  }

  .career-races-time {
    color: var(--color-text-muted);
    font-size: var(--font-xs);
  }

  .career-races-pager {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-3);
    margin-top: var(--space-2);
  }

  .career-races-pager small {
    color: var(--color-text-muted);
    font-size: var(--font-xs);
  }

  @container (max-width: 925px) {
    .career-races-recorded {
      grid-template-columns: 1fr;
      gap: 0;
    }
  }

  @container (max-width: 640px) {
    .career-races-recorded-full {
      display: none;
    }

    .career-races-recorded-short {
      display: block;
    }
  }
</style>
