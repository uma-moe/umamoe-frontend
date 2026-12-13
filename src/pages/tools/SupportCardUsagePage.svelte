<script lang="ts">
  import AppPage from '@/layouts/AppPage.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import { statIconByName, supportCardHalf } from '@/lib/game-assets/art-links';
  import type { SupportTypeName } from '@/lib/game-data/support-cards/support-card-details';
  import {
    loadSupportCards,
    type SupportCardData
  } from '@/lib/game-data/support-cards/support-cards';
  import {
    loadCmManifest,
    pct,
    styleNames,
    styleOrder
  } from '@/pages/competitive/champions-meeting/cm-data';
  import type { Snapshot, Style } from '@/pages/competitive/hakuraku-types';
  import { supportCardUsageRepository } from './support-cards/support-card-usage-repository';
  import {
    distanceSnapshots,
    trackDistances,
    type TrackDistance
  } from './support-cards/support-card-usage-pooling';
  import {
    hasRankScores,
    hasTopThree,
    isLowUseCard,
    isStyle,
    supportCardUsageRows,
    type SupportCardUsage,
    type SupportCardUsageRow
  } from './support-cards/support-card-usage';

  type TypeFilter = 'all' | SupportTypeName;
  type StyleFilter = 'all' | Style;
  type Goal = 'wins' | 'rank';

  type UsageState =
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; usage: SupportCardUsage; cmCount: number };

  type Dataset = { kind: 'snapshot'; id: string } | { kind: 'distance'; distance: TrackDistance };

  const distancePrefix = 'distance:';

  const typeFilters: TypeFilter[] = ['Speed', 'Stamina', 'Power', 'Guts', 'Wit', 'Friend', 'Group'];

  const topThreeColumn: TableColumn = {
    key: 'topThreeRate',
    label: 'Top 3',
    numeric: true,
    sortable: true
  };

  const goalTabs = [
    { id: 'wins', label: 'CM wins' },
    { id: 'rank', label: 'High rank' }
  ];

  const sharedColumns: TableColumn[] = [
    { key: 'card', label: 'Card' },
    {
      key: 'type',
      label: 'Type',
      sortable: true,
      sortValue: (record) => typeFilters.indexOf(parseTypeFilter(String(record.type)))
    },
    { key: 'ownerShare', label: 'Players', short: 'Use', numeric: true, sortable: true }
  ];

  const limitBreakColumn: TableColumn = {
    key: 'averageLimitBreak',
    label: 'Avg LB',
    short: 'LB',
    numeric: true,
    sortable: true
  };

  const winsColumns: TableColumn[] = [
    ...sharedColumns,
    { key: 'topShare', label: 'Top teams', short: 'Top', numeric: true, sortable: true },
    { key: 'topLift', label: 'Top vs all', short: 'Lift', numeric: true, sortable: true },
    limitBreakColumn,
    { key: 'teamWinRate', label: 'Team win rate', short: 'Win', numeric: true, sortable: true },
    { key: 'carryShare', label: 'Carry share', short: 'Carry', numeric: true, sortable: true }
  ];

  const rankColumns: TableColumn[] = [
    ...sharedColumns,
    { key: 'topScorerShare', label: 'Top scorers', short: 'Top', numeric: true, sortable: true },
    {
      key: 'topScorerLift',
      label: 'Scorers vs all',
      short: 'Lift',
      numeric: true,
      sortable: true
    },
    { key: 'averageScore', label: 'Avg score', short: 'Score', numeric: true, sortable: true },
    limitBreakColumn
  ];

  const columnHelp: Record<string, string> = {
    Players:
      'Share of players with at least one runner whose deck has this card. Cards under 0.5% are hidden as low use until you include them.',
    'Top teams':
      'Share of players in the top 10% of teams by win rate (95% lower bound) who bring this card.',
    'Top vs all':
      'How much more often top teams bring this card than the whole field. Above 1x means top teams favour it.',
    'Avg LB':
      'Average limit break of the runners carrying this card, from 0 to 4. The crystals show it rounded. Hover them for the share at max limit break.',
    'Team win rate':
      'Win rate of teams with this card on any runner, with a 95% interval. It counts the whole team, so debuffer cards are not penalised for not winning themselves. It also reflects how strong the teams that can afford the card are, so read it next to usage.',
    'Carry share':
      "Share of its team's wins one runner with this card takes. 33% is an even split between three runners. Debuffer cards sit near 0% because their runner helps the team win rather than winning itself.",
    'Top scorers':
      'Share of the top 10% of runners by rank score whose deck has this card. Debuffers are left out, since they are built to block rather than to score. These are CM builds, so the scores come from runners trained for this track.',
    'Scorers vs all':
      'How much more often the top 10% by rank score carry this card than every runner with a known score. Above 1x means high scorers favour it.',
    'Avg score':
      'Average rank score of the runners carrying this card. It also reflects how well built the decks that hold the card are, so read it next to usage.',
    'Top 3':
      'How often the runner carrying this card finishes first, second or third, with a 95% interval. A steadier signal than wins alone.'
  };

  const params = new URLSearchParams(location.search);

  let snapshots = $state<Snapshot[]>([]);
  let datasetsLoaded = $state(false);
  let snapshotId = $state(params.get('snapshot') ?? '');
  let typeFilter = $state<TypeFilter>(parseTypeFilter(params.get('type')));
  let showLowUseCards = $state(params.get('lowUse') === 'shown');
  let styleFilter = $state<StyleFilter>(parseStyleFilter(params.get('style')));
  let goal = $state<Goal>(params.get('goal') === 'rank' ? 'rank' : 'wins');
  let catalog = $state<ReadonlyMap<number, SupportCardData>>(new Map());
  let manifestError = $state('');
  let usageState = $state<UsageState>({ status: 'loading' });
  let attempt = $state(0);
  let sortKey = $state('ownerShare');
  let sortDirection = $state<'ascending' | 'descending'>('descending');

  const distanceOptions = $derived(
    trackDistances.flatMap((distance) => {
      const cmCount = distanceSnapshots(snapshots, distance).length;
      if (!cmCount) return [];

      const label = `All ${distance} CMs (${cmCount})`;

      return [{ value: `${distancePrefix}${distance}`, label }];
    })
  );

  const snapshotOptions = $derived([
    ...snapshots.map((snapshot) => ({ value: snapshot.snapshotId, label: snapshot.label })),
    ...distanceOptions
  ]);

  const typeOptions = [
    { value: 'all', label: 'All types' },
    ...typeFilters.map((type) => ({ value: type, label: type, image: statIconByName(type) }))
  ];

  const availableStyles = $derived.by(() => {
    if (usageState.status !== 'ready') return [];

    const { styles } = usageState.usage;

    return styleOrder.filter((style): style is Style => isStyle(style) && style in styles);
  });

  const styleOptions = $derived([
    { value: 'all', label: 'All styles' },
    ...availableStyles.map((style) => ({ value: String(style), label: styleNames[style] ?? '' }))
  ]);

  // A style missing from this dataset falls back to every runner rather than an empty table.
  const usageSlice = $derived.by(() => {
    if (usageState.status !== 'ready') return undefined;
    if (styleFilter === 'all') return usageState.usage;

    return usageState.usage.styles[styleFilter] ?? usageState.usage;
  });

  const rankAvailable = $derived(usageSlice !== undefined && hasRankScores(usageSlice));

  // Datasets published before rank scores were counted only have the CM wins view.
  const shownGoal = $derived<Goal>(rankAvailable ? goal : 'wins');

  const usageRows = $derived(usageSlice ? supportCardUsageRows(usageSlice, catalog) : []);

  const typeRows = $derived(
    typeFilter === 'all' ? usageRows : usageRows.filter((row) => row.type === typeFilter)
  );

  const lowUseCount = $derived(typeRows.filter(isLowUseCard).length);

  const visibleRows = $derived(
    showLowUseCards ? typeRows : typeRows.filter((row) => !isLowUseCard(row))
  );

  const rowsById = $derived(new Map(visibleRows.map((row) => [row.id, row])));

  const tableRows = $derived(
    visibleRows.map((row) => ({
      id: row.id,
      card: row.name,
      type: row.type ?? '',
      ownerShare: row.ownerShare,
      topShare: row.topShare,
      topLift: row.topLift,
      averageLimitBreak: row.averageLimitBreak,
      teamWinRate: row.teamWinRate,
      carryShare: row.carryShare,
      // Sorts cards without these counts below every real value; their cells show a dash.
      topThreeRate: row.topThreeRate ?? -1,
      topScorerShare: row.rankScores?.topScorerShare ?? -1,
      topScorerLift: row.rankScores?.topScorerLift ?? -1,
      averageScore: row.rankScores?.averageScore ?? -1
    }))
  );

  const columns = $derived.by(() => {
    if (shownGoal === 'rank') return rankColumns;

    // Only simulations that keep full finishing orders publish top-three counts.
    return usageSlice && hasTopThree(usageSlice) ? [...winsColumns, topThreeColumn] : winsColumns;
  });

  const metadata = $derived.by(() => {
    if (!usageSlice) return undefined;

    const { owners, teams, runners, runnersWithDeck } = usageSlice.totals;
    const deckCoverage = runners > 0 ? runnersWithDeck / runners : 0;
    const cmCount = usageState.status === 'ready' ? usageState.cmCount : 1;
    const pooledPrefix = cmCount > 1 ? `${cmCount} CMs, ` : '';

    return `${pooledPrefix}${owners.toLocaleString()} players, ${teams.toLocaleString()} teams, ${pct(deckCoverage, 0)} of runners with a known deck`;
  });

  function parseStyleFilter(value: string | null): StyleFilter {
    const style = Number(value);

    return isStyle(style) ? style : 'all';
  }

  function parseDataset(value: string): Dataset {
    const distance = trackDistances.find((name) => value === `${distancePrefix}${name}`);

    return distance ? { kind: 'distance', distance } : { kind: 'snapshot', id: value };
  }

  function loadUsage(dataset: Dataset): Promise<{ usage: SupportCardUsage; cmCount: number }> {
    if (dataset.kind === 'distance')
      return supportCardUsageRepository.loadDistance(dataset.distance, snapshots);

    return supportCardUsageRepository.load(dataset.id).then((usage) => ({ usage, cmCount: 1 }));
  }

  function parseGoal(value: string): Goal {
    return value === 'rank' ? 'rank' : 'wins';
  }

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
        const requestedIsAvailable = snapshotOptions.some((option) => option.value === snapshotId);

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

    loadUsage(parseDataset(id))
      .then(({ usage, cmCount }) => {
        if (!cancelled) usageState = { status: 'ready', usage, cmCount };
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
    if (styleFilter === 'all') url.searchParams.delete('style');
    else url.searchParams.set('style', String(styleFilter));
    if (goal === 'rank') url.searchParams.set('goal', 'rank');
    else url.searchParams.delete('goal');
    if (showLowUseCards) url.searchParams.set('lowUse', 'shown');
    else url.searchParams.delete('lowUse');

    history.replaceState(history.state, '', url);
  });

  // A sort column the new view lacks falls back to usage, so the table never sorts by nothing.
  $effect(() => {
    const visibleKeys = columns.map((column) => column.key);

    if (!visibleKeys.includes(sortKey)) {
      sortKey = 'ownerShare';
      sortDirection = 'descending';
    }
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
      {#if rankAvailable}
        <Tabs
          compact
          label="What the cards are ranked for"
          items={goalTabs}
          value={shownGoal}
          onchange={(value) => (goal = parseGoal(value))}
          variant="pills"
        />
      {/if}
      <div class="filters">
        <div class="pickers">
          <div class="type-picker">
            <SelectField
              id="support-usage-type"
              label="Support type"
              hideLabel
              options={typeOptions}
              value={typeFilter}
              onchange={(value) => (typeFilter = parseTypeFilter(value))}
            />
          </div>
          {#if availableStyles.length}
            <div class="style-picker">
              <SelectField
                id="support-usage-style"
                label="Running style"
                hideLabel
                options={styleOptions}
                value={String(styleFilter)}
                onchange={(value) => (styleFilter = parseStyleFilter(value))}
              />
            </div>
          {/if}
        </div>
        {#if lowUseCount > 0}
          <div class="low-use-toggle">
            <Checkbox
              id="support-usage-low-use"
              label="{lowUseCount} low-use {lowUseCount === 1 ? 'card' : 'cards'}"
              ariaLabel="Include {lowUseCount} cards fewer than 0.5% of players bring"
              bind:checked={showLowUseCards}
            />
          </div>
        {/if}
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
          {:else if column.key === 'type'}
            {@const icon = row.type && statIconByName(row.type)}
            {#if row.type && icon}
              <img
                class="type-icon"
                src={icon}
                alt={row.type}
                title={row.type}
                width="22"
                height="22"
              />
            {:else}
              -
            {/if}
          {:else if column.key === 'topLift'}
            {row.topLift.toFixed(1)}x
          {:else if column.key === 'topScorerShare'}
            {row.rankScores ? pct(row.rankScores.topScorerShare) : '-'}
          {:else if column.key === 'topScorerLift'}
            {row.rankScores ? `${row.rankScores.topScorerLift.toFixed(1)}x` : '-'}
          {:else if column.key === 'averageScore'}
            {row.rankScores ? Math.round(row.rankScores.averageScore).toLocaleString() : '-'}
          {:else if column.key === 'averageLimitBreak'}
            <span class="average-limit-break">
              <LimitBreak
                value={Math.round(row.averageLimitBreak)}
                label="Average limit break {row.averageLimitBreak.toFixed(1)}, {pct(
                  row.maxLimitBreakShare
                )} at max limit break"
              />
              {row.averageLimitBreak.toFixed(1)}
            </span>
          {:else if column.key === 'topThreeRate'}
            {#if row.topThreeRate !== undefined && row.topThreeRateCI}
              <span
                title="95% interval {pct(row.topThreeRateCI[0])} to {pct(row.topThreeRateCI[1])}"
              >
                {pct(row.topThreeRate)}
              </span>
            {:else}
              -
            {/if}
          {:else if column.key === 'teamWinRate'}
            {#if row.teamWinRateCI}
              <span title="95% interval {pct(row.teamWinRateCI[0])} to {pct(row.teamWinRateCI[1])}">
                {pct(row.teamWinRate)}
              </span>
            {:else}
              {pct(row.teamWinRate)}
            {/if}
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

  .type-icon {
    display: block;
  }

  .filters {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .average-limit-break {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .average-limit-break :global(.lb-diamonds) {
    gap: 1px;
    font-size: 0.85em;
  }

  .low-use-toggle {
    flex: none;
  }

  .dataset-picker {
    width: 400px;
    max-width: 100%;
  }

  .pickers {
    display: flex;
    gap: 6px;
    min-width: 0;
  }

  .type-picker,
  .style-picker {
    width: 160px;
  }

  @media (max-width: 767px) {
    .dataset-picker {
      width: 100%;
    }

    .filters {
      flex-direction: column;
      align-items: stretch;
    }

    .type-picker,
    .style-picker {
      flex: 1 1 0;
      width: auto;
      min-width: 0;
    }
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
