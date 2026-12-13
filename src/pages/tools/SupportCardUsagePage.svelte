<script lang="ts">
  import AppPage from '@/layouts/AppPage.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { statIconByName, supportCardHalf } from '@/lib/game-assets/art-links';
  import type { SupportTypeName } from '@/lib/game-data/support-cards/support-card-details';
  import {
    loadSupportCards,
    type SupportCardData
  } from '@/lib/game-data/support-cards/support-cards';
  import { loadCmManifest, pct } from '@/pages/competitive/champions-meeting/cm-data';
  import type { Snapshot } from '@/pages/competitive/hakuraku-types';
  import { supportCardUsageRepository } from './support-cards/support-card-usage-repository';
  import {
    isRareCard,
    supportCardUsageRows,
    type SupportCardUsage,
    type SupportCardUsageRow
  } from './support-cards/support-card-usage';

  type TypeFilter = 'all' | SupportTypeName;

  type UsageState =
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; usage: SupportCardUsage };

  const typeFilters: TypeFilter[] = ['Speed', 'Stamina', 'Power', 'Guts', 'Wit', 'Friend', 'Group'];

  const columns: TableColumn[] = [
    { key: 'card', label: 'Card' },
    { key: 'ownerShare', label: 'Players', short: 'Use', numeric: true, sortable: true },
    { key: 'topShare', label: 'Top teams', short: 'Top', numeric: true, sortable: true },
    { key: 'topLift', label: 'Top vs all', short: 'Lift', numeric: true, sortable: true },
    { key: 'maxLimitBreakShare', label: 'MLB', numeric: true, sortable: true },
    { key: 'teamWinRate', label: 'Team win rate', short: 'Win', numeric: true, sortable: true }
  ];

  const columnHelp: Record<string, string> = {
    Players:
      'Share of players with at least one runner whose deck has this card. Cards under 0.5% stay hidden until Rare is checked.',
    'Top teams':
      'Share of players in the top 10% of teams by win rate (95% lower bound) who bring this card.',
    'Top vs all':
      'How much more often top teams bring this card than the whole field. Above 1x means top teams favour it.',
    MLB: 'Share of runners carrying this card at max limit break.',
    'Team win rate':
      'Win rate of teams with this card on any runner, with a 95% interval. It counts the whole team, so debuffer cards are not penalised for not winning themselves. It also reflects how strong the teams that can afford the card are, so read it next to usage.'
  };

  const params = new URLSearchParams(location.search);

  let snapshots = $state<Snapshot[]>([]);
  let datasetsLoaded = $state(false);
  let snapshotId = $state(params.get('snapshot') ?? '');
  let typeFilter = $state<TypeFilter>(parseTypeFilter(params.get('type')));
  let showRareCards = $state(params.get('rare') === 'shown');
  let catalog = $state<ReadonlyMap<number, SupportCardData>>(new Map());
  let manifestError = $state('');
  let usageState = $state<UsageState>({ status: 'loading' });
  let attempt = $state(0);
  let sortKey = $state('ownerShare');
  let sortDirection = $state<'ascending' | 'descending'>('descending');

  const snapshotOptions = $derived(
    snapshots.map((snapshot) => ({ value: snapshot.snapshotId, label: snapshot.label }))
  );

  const typeOptions = [
    { value: 'all', label: 'All' },
    ...typeFilters.map((type) => ({ value: type, label: type, image: statIconByName(type) }))
  ];

  const usageRows = $derived(
    usageState.status === 'ready' ? supportCardUsageRows(usageState.usage, catalog) : []
  );

  const visibleRows = $derived(
    usageRows.filter((row) => {
      const matchesType = typeFilter === 'all' || row.type === typeFilter;

      return matchesType && (showRareCards || !isRareCard(row));
    })
  );

  const rowsById = $derived(new Map(visibleRows.map((row) => [row.id, row])));

  const tableRows = $derived(
    visibleRows.map((row) => ({
      id: row.id,
      card: row.name,
      ownerShare: row.ownerShare,
      topShare: row.topShare,
      topLift: row.topLift,
      maxLimitBreakShare: row.maxLimitBreakShare,
      teamWinRate: row.teamWinRate
    }))
  );

  const metadata = $derived.by(() => {
    if (usageState.status !== 'ready') return undefined;

    const { owners, teams, runners, runnersWithDeck } = usageState.usage.totals;
    const deckCoverage = runners > 0 ? runnersWithDeck / runners : 0;

    return `${owners.toLocaleString()} players, ${teams.toLocaleString()} teams, ${pct(deckCoverage, 0)} of runners with a known deck`;
  });

  function parseTypeFilter(value: string | null): TypeFilter {
    return typeFilters.find((type) => type === value) ?? 'all';
  }

  function usageError(reason: unknown): UsageState {
    return {
      status: 'error',
      message: reason instanceof Error ? reason.message : 'Support card usage could not be loaded.'
    };
  }

  $effect(() => {
    attempt;
    manifestError = '';

    let cancelled = false;

    Promise.all([loadCmManifest(), loadSupportCards()])
      .then(([manifest, cards]) => {
        if (cancelled) return;

        snapshots = manifest.snapshots.filter((snapshot) => snapshot.supportCardUsage);
        catalog = new Map(cards.map((card) => [Number(card.id), card]));
        datasetsLoaded = true;

        const [newest] = snapshots;
        const requestedIsAvailable = snapshots.some(
          (snapshot) => snapshot.snapshotId === snapshotId
        );

        if (newest && !requestedIsAvailable) snapshotId = newest.snapshotId;
      })
      .catch((reason: unknown) => {
        if (!cancelled)
          manifestError =
            reason instanceof Error ? reason.message : 'Datasets could not be loaded.';
      });

    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const id = snapshotId;
    attempt;
    usageState = { status: 'loading' };

    if (!id || !snapshots.length) return;

    let cancelled = false;

    supportCardUsageRepository
      .load(id)
      .then((usage) => {
        if (!cancelled) usageState = { status: 'ready', usage };
      })
      .catch((reason: unknown) => {
        if (!cancelled) usageState = usageError(reason);
      });

    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const url = new URL(location.href);

    if (snapshotId) url.searchParams.set('snapshot', snapshotId);
    if (typeFilter === 'all') url.searchParams.delete('type');
    else url.searchParams.set('type', typeFilter);
    if (showRareCards) url.searchParams.set('rare', 'shown');
    else url.searchParams.delete('rare');

    history.replaceState(history.state, '', url);
  });
</script>

<svelte:head>
  <title>Support Card Usage · uma.moe</title>
  <meta
    name="description"
    content="Which support cards Champions Meeting players bring, and how often the top teams bring them."
  />
</svelte:head>

{#snippet cardCell(row: SupportCardUsageRow)}
  <span class="card-identity">
    <img
      src={supportCardHalf(row.id)}
      alt=""
      loading="lazy"
      width="32"
      height="32"
    />
    <span class="card-name">
      <span>{row.name}</span>
      {#if row.title}
        <span class="card-title">{row.title}</span>
      {/if}
    </span>
  </span>
{/snippet}

<AppPage
  routeId="support-card-usage"
  title="Support Card Usage"
  description="What Champions Meeting players bring, from captured teams."
  {metadata}
  width="wide"
  compactHeading
>
  {#snippet actions()}
    {#if snapshots.length}
      <div class="dataset-picker">
        <SelectField
          id="support-usage-snapshot"
          label="Dataset"
          hideLabel
          options={snapshotOptions}
          bind:value={snapshotId}
        />
      </div>
    {/if}
  {/snippet}

  {#if manifestError}
    <div
      class="message"
      role="alert"
    >
      <p>{manifestError}</p>
      <Button
        variant="secondary"
        onclick={() => attempt++}
      >
        Retry
      </Button>
    </div>
  {:else if datasetsLoaded && !snapshots.length}
    <EmptyState
      title="No support card data yet"
      description="Support card usage appears here once a Champions Meeting dataset includes it."
    />
  {:else if !snapshots.length || usageState.status === 'loading'}
    <Spinner label="Loading support card usage…" />
  {:else if usageState.status === 'error'}
    <div
      class="message"
      role="alert"
    >
      <p>{usageState.message}</p>
      <Button
        variant="secondary"
        onclick={() => attempt++}
      >
        Retry
      </Button>
    </div>
  {:else}
    <section class="usage">
      <div class="filters">
        <SegmentedControl
          label="Support type"
          options={typeOptions}
          value={typeFilter}
          onchange={(value) => (typeFilter = parseTypeFilter(value))}
          compact
        />
        <div class="rare-toggle">
          <Checkbox
            id="support-usage-rare"
            label="Rare"
            ariaLabel="Show rare cards"
            bind:checked={showRareCards}
          />
        </div>
      </div>
      <DataTable
        caption="Support card usage in this Champions Meeting"
        {columns}
        rows={tableRows}
        {columnHelp}
        bind:sortKey
        bind:sortDirection
        emptyMessage="No cards of this type were brought"
        compact
      >
        {#snippet cell(record, column)}
          {@const row = rowsById.get(Number(record.id))}
          {#if !row}
            -
          {:else if column.key === 'card'}
            {@render cardCell(row)}
          {:else if column.key === 'topLift'}
            {row.topLift.toFixed(1)}x
          {:else if column.key === 'teamWinRate'}
            <span title="95% interval {pct(row.teamWinRateCI[0])} to {pct(row.teamWinRateCI[1])}">
              {pct(row.teamWinRate)}
            </span>
          {:else}
            {pct(Number(record[column.key]))}
          {/if}
        {/snippet}
      </DataTable>
    </section>
  {/if}
</AppPage>

<style>
  .usage {
    display: grid;
    gap: 8px;
  }

  .filters {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .rare-toggle {
    flex: none;
  }

  .dataset-picker {
    min-width: 200px;
  }

  .card-identity {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .card-identity img {
    flex: none;
    border-radius: 4px;
    object-fit: cover;
  }

  .card-name {
    display: grid;
    /* Keeps the name readable when a phone pins this column beside the scrolling values. */
    min-width: 6.5rem;
  }

  .card-name > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .card-title {
    color: var(--color-text-muted);
    font-size: 0.85em;
  }

  .message {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }
</style>
