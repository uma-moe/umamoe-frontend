<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { loadProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
  import { pageSize } from '@/pages/training/logs/log-repository';
  import { router } from '@/routes/router';
  import RecordError from '../../records/RecordError.svelte';
  import ReplayList from './ReplayList.svelte';
  import { publicReplays } from './public-replays';
  import { replayPagesBySource, replaySources } from './replay-sources';

  interface Props {
    accountId: string;
    characters: ReadonlyMap<number, CharacterData>;
  }

  let { accountId, characters }: Props = $props();

  let historySection: HTMLDivElement;
  let source = $derived<string>(router.route.search.source === 'cm' ? 'cm' : '');
  let search = $state('');
  let offset = $state(0);
  let attempt = $state(0);
  let sortKey = $state('recorded');
  let sortDirection = $state<'ascending' | 'descending'>('descending');

  const history = $derived.by(() => {
    attempt;
    const signal = getAbortSignal();
    const id = accountId;
    const kinds = new SvelteSet<string>();

    async function load(kind: string, start: number) {
      const rows = await publicReplays({
        accountId: id,
        signal,
        source: kind,
        offset: start,
        limit: pageSize + 1
      });
      for (const row of rows) kinds.add(row.race_kind);
      return rows;
    }

    return { load, kinds, first: load('', 0) };
  });
  const page = $derived(
    replayPagesBySource({ first: history.first, load: history.load, pageSize, source })
  );
  const request = $derived(Promise.all([page(offset), loadProfileCatalog()]));

  function changePage(next: number) {
    search = '';
    if (offset === next) return;

    offset = next;
    historySection.scrollIntoView({ block: 'start' });
  }

  function changeSource(value: string) {
    source = value;
    changePage(0);
  }

  function refresh() {
    changePage(0);
    attempt++;
  }

  function open(shareId: string) {
    router.navigate('/replays/:shareId', { params: { shareId } });
  }
</script>

<div
  class="replay-history"
  bind:this={historySection}
>
  <Card padding="sm">
    <header class="toolbar replay-toolbar">
      <h2>Public replays</h2>
      <div class="replay-sources">
        {#await history.first then first}
          {@const sources = replaySources(
            history.kinds,
            first.length <= pageSize ? first : undefined
          )}
          {#if sources.length > 5}
            <SelectField
              id="replay-source"
              label="Replay source"
              hideLabel
              options={sources}
              value={source}
              onchange={changeSource}
            />
          {:else}
            <SegmentedControl
              compact
              label="Replay source"
              options={sources}
              value={source}
              onchange={changeSource}
            />
          {/if}
        {:catch}
          <small>Sources unavailable</small>
        {/await}
      </div>
      <div class="replay-search">
        <TextField
          id="replay-search"
          label="Search replays on this page"
          hideLabel
          prefixIcon="search"
          type="search"
          placeholder="Search this page"
          bind:value={search}
        />
      </div>
      <Button
        size="sm"
        variant="secondary"
        icon="refresh"
        ariaLabel="Refresh"
        title="Refresh"
        onclick={refresh}
      />
    </header>
  </Card>
  <Card padding="sm">
    {#await request}
      <Spinner
        centered
        label="Loading replays"
      />
    {:then [rows, catalog]}
      {#if rows.length}
        <ReplayList
          rows={rows.slice(0, pageSize)}
          meetings={catalog.meetings}
          {characters}
          {search}
          clear={() => (search = '')}
          {open}
          bind:sortKey
          bind:sortDirection
        />
      {:else}
        <EmptyState
          compact
          title={source ? 'No public replays for this source' : 'No public replays'}
          icon="play"
        />
      {/if}
      {#if offset || rows.length > pageSize}
        <div class="more">
          <Button
            size="sm"
            variant="secondary"
            disabled={!offset}
            onclick={() => changePage(offset - pageSize)}
          >
            Previous
          </Button>
          <small>Page {offset / pageSize + 1}</small>
          <Button
            size="sm"
            variant="secondary"
            disabled={rows.length <= pageSize}
            onclick={() => changePage(offset + pageSize)}
          >
            Next
          </Button>
        </div>
      {/if}
    {:catch error}
      <RecordError
        {error}
        retry={refresh}
      />
    {/await}
  </Card>
</div>

<style>
  @import '../../records/record-toolbar.css';
  @import './replay-toolbar.css';
  .replay-history {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
    container-type: inline-size;
    scroll-margin-top: calc(var(--utility-height, 60px) + var(--space-2));
  }
  .toolbar {
    margin-bottom: 0;
  }
  .replay-search {
    min-width: 0;
  }
  .more {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: var(--space-2);
  }
</style>
