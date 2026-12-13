<script lang="ts">
  import './loop-planner.css';
  import Badge from '@/components/Badge.svelte';
  import Card from '@/components/cards/Card.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import type { SelectOption } from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { statIconByName } from '@/lib/game-assets/art-links';
  import {
    normalizeSupportSearch,
    supportCardDisplay,
    type SupportCardData
  } from '@/lib/game-data/support-cards/support-card-details';
  import {
    GRANDMASTER_CARD_TYPES,
    GRANDMASTER_CARDS,
    GRANDMASTER_SPECIALIZATIONS,
    matchGrandmasterCardToOwnedRoster
  } from '@/lib/lineage/loop/grandmaster-cards-data';
  import type {
    GrandmasterCardEntry,
    GrandmasterCardType,
    GrandmasterRosterMatch
  } from '@/lib/lineage/loop/loop-types';

  interface Props {
    supportCards?: readonly SupportCardData[];
    ownedRoster?: ReadonlyMap<number, number>;
    rosterLoading?: boolean;
    rosterWarning?: string;
  }

  let {
    supportCards = [],
    ownedRoster = new Map<number, number>(),
    rosterLoading = false,
    rosterWarning = ''
  }: Props = $props();

  let typeFilter = $state<'all' | GrandmasterCardType>('all');
  let lbFilter = $state<'all' | '4' | '3' | '2' | '1' | '0'>('all');
  let specFilter = $state<string>('all');
  let search = $state('');
  let onlyOwned = $state(false);
  let sortKey = $state('score');
  let sortDirection = $state<'ascending' | 'descending'>('descending');
  let expandedRow = $state<string | undefined>(undefined);

  const typeShortLabels: Record<GrandmasterCardType, string> = {
    Speed: 'Spd',
    Power: 'Pow',
    Stamina: 'Sta',
    Guts: 'Gut',
    Friend: 'Fri',
    Group: 'Grp'
  };

  const typeOptions: Segment[] = [
    { value: 'all', label: 'All', short: 'All' },
    ...GRANDMASTER_CARD_TYPES.map((type) => ({
      value: type,
      label: type,
      short: typeShortLabels[type]
    }))
  ];

  const lbOptions: Segment[] = [
    { value: 'all', label: 'All LBs', short: 'All' },
    { value: '4', label: 'MLB', short: 'MLB' },
    { value: '3', label: '3LB', short: '3LB' },
    { value: '2', label: '2LB', short: '2LB' },
    { value: '1', label: '1LB', short: '1LB' },
    { value: '0', label: '0LB', short: '0LB' }
  ];

  const specOptions: SelectOption[] = [
    { value: 'all', label: 'All Specializations' },
    ...GRANDMASTER_SPECIALIZATIONS.map((spec) => ({
      value: spec,
      label: spec
    }))
  ];

  const columns: TableColumn[] = [
    { key: 'cardName', label: 'Card', sortable: true },
    { key: 'textType', label: 'Type', sortable: true },
    { key: 'lb', label: 'LB', numeric: true, sortable: true },
    { key: 'score', label: 'Score', short: 'Scr', numeric: true, sortable: true, helpKey: 'Score' },
    {
      key: 'totalCardStat',
      label: 'Stats',
      short: 'Stat',
      numeric: true,
      sortable: true,
      helpKey: 'Stats'
    },
    {
      key: 'estimatedSpYield',
      label: 'Est. SP',
      short: 'SP',
      numeric: true,
      sortable: true,
      helpKey: 'Est. SP'
    },
    {
      key: 'raceBonus',
      label: 'RB%',
      short: 'RB',
      numeric: true,
      sortable: true,
      helpKey: 'RB%'
    },
    {
      key: 'hintsPerRun',
      label: 'Hint/Run',
      short: 'Hint',
      numeric: true,
      sortable: true,
      helpKey: 'Hint/Run'
    }
  ];

  const columnHelp: Record<string, string> = {
    Score:
      'Composite Grandmasters parent-farming score weighing stat totals, estimated SP yield, race bonus, and hint value.',
    Stats: 'Total Speed, Stamina, Power, Guts, and Wit gained from the card in Grandmasters.',
    'Est. SP': 'Estimated Skill Points contributed per run including hint value discounts.',
    'RB%': 'Race Bonus percentage applied to post-race stats and SP across G1 rotations.',
    'Hint/Run': 'Expected hint events per run. 0 indicates no hint events or a Friend card.'
  };

  const hasRoster = $derived(ownedRoster.size > 0 && supportCards.length > 0);

  const supportCardsById = $derived(new Map(supportCards.map((card) => [Number(card.id), card])));

  interface EnrichedCardItem {
    entry: GrandmasterCardEntry;
    match: GrandmasterRosterMatch;
    icon?: string;
  }

  const enrichedMap = $derived.by(() => {
    const map = new Map<string, EnrichedCardItem>();
    for (const entry of GRANDMASTER_CARDS) {
      const match = hasRoster
        ? matchGrandmasterCardToOwnedRoster(entry, supportCards, ownedRoster)
        : {
            matched: false,
            exactLbMatch: false,
            ambiguousMatch: false,
            matchedSupportCardIds: [],
            preferredSupportCardId: null,
            bestOwnedLimitBreak: null
          };
      map.set(entry.id, {
        entry,
        match,
        icon: statIconByName(entry.textType)
      });
    }
    return map;
  });

  const ownedMatchCount = $derived.by(() => {
    let count = 0;
    for (const item of enrichedMap.values()) {
      if (item.match.matched) count += 1;
    }
    return count;
  });

  const rows = $derived.by(() => {
    const needle = normalizeSupportSearch(search);
    return GRANDMASTER_CARDS.filter((entry) => {
      if (typeFilter !== 'all' && entry.textType !== typeFilter) return false;
      if (lbFilter !== 'all' && entry.lb !== Number(lbFilter)) return false;
      if (specFilter !== 'all' && !entry.specializations.includes(specFilter)) return false;
      if (onlyOwned && hasRoster) {
        const item = enrichedMap.get(entry.id);
        if (!item?.match.matched) return false;
      }
      if (!needle) return true;
      const haystack = normalizeSupportSearch(
        [entry.cardName, entry.textType, entry.lbLabel, ...entry.specializations].join(' ')
      );
      return haystack.includes(needle);
    }).map((entry) => ({
      id: entry.id,
      cardName: entry.cardName,
      textType: entry.textType,
      lb: entry.lb,
      score: entry.score,
      totalCardStat: entry.totalCardStat,
      estimatedSpYield: entry.estimatedSpYield,
      raceBonus: entry.raceBonus,
      hintsPerRun: entry.hintsPerRun
    }));
  });

  function formatLb(lb: number): string {
    return lb >= 4 ? 'MLB' : `${lb}LB`;
  }

  function supportCardLabel(supportCardId: number): string {
    const card = supportCardsById.get(supportCardId);
    if (!card) return `Card #${supportCardId}`;
    const display = supportCardDisplay(card);
    const ownedLb = ownedRoster.get(supportCardId);
    const lbText = ownedLb != null ? ` (${formatLb(ownedLb)})` : '';
    return `${display.title} ${display.character}${lbText}`;
  }

  function toggleRow(row: Record<string, string | number>): void {
    const id = String(row.id);
    expandedRow = expandedRow === id ? undefined : id;
  }
</script>

<div class="loop-section">
  {#if rosterWarning}
    <Banner
      title="Support roster sync unavailable"
      tone="warning"
    >
      <p>{rosterWarning}</p>
    </Banner>
  {/if}

  <Card padding="md">
    <div class="loop-card-header">
      <div class="loop-card-title-row">
        <h2 class="loop-card-title">Grandmaster Support Cards</h2>
        <InspectPopover
          label="About Grandmaster Cards"
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p class="loop-popover-copy">
            All 102 evaluated Grandmasters parent-farming cards. Click any row to inspect the full
            stat distribution, hint frequency, specialization tags, and companion roster matches.
          </p>
        </InspectPopover>
      </div>
      <div class="loop-header-actions">
        <Badge tone="neutral">{rows.length} / {GRANDMASTER_CARDS.length} Cards</Badge>
        {#if hasRoster}
          <Badge tone="success">{ownedMatchCount} Owned Matches</Badge>
        {:else if rosterLoading}
          <Badge tone="accent">Checking Roster</Badge>
        {/if}
      </div>
    </div>

    <div class="loop-filter-bar">
      <SegmentedControl
        label="Card type"
        options={typeOptions}
        value={typeFilter}
        compact
        onchange={(next) => (typeFilter = next as 'all' | GrandmasterCardType)}
      />
      <SegmentedControl
        label="Limit break"
        options={lbOptions}
        value={lbFilter}
        compact
        onchange={(next) => (lbFilter = next as 'all' | '4' | '3' | '2' | '1' | '0')}
      />
    </div>

    <div class="loop-filter-bar">
      <div class="loop-filter-search">
        <TextField
          id="gm-card-search"
          label="Search Grandmaster cards"
          hideLabel
          type="search"
          prefixIcon="search"
          placeholder="Search card name or specialization"
          bind:value={search}
        />
      </div>
      <div class="loop-filter-select">
        <SelectFieldSlim
          id="gm-card-spec"
          label="Specialization"
          hideLabel
          options={specOptions}
          bind:value={specFilter}
        />
      </div>
      <Checkbox
        id="gm-card-only-owned"
        label="Only owned"
        description={hasRoster
          ? `${ownedRoster.size} cards synced`
          : 'Sign in with companion roster to filter'}
        variant="field"
        disabled={!hasRoster}
        bind:checked={onlyOwned}
      />
    </div>

    <div class="loop-table-region">
      <DataTable
        caption="Grandmaster card data and hint benchmarks"
        plain
        pinnedColumns={1}
        {columns}
        {rows}
        {columnHelp}
        bind:sortKey
        bind:sortDirection
        {expandedRow}
        onrowclick={toggleRow}
        emptyMessage="No Grandmaster cards match the active filters"
      >
        {#snippet cell(row, column)}
          {@const item = enrichedMap.get(String(row.id))}
          {#if item}
            {@const entry = item.entry}
            {#if column.key === 'cardName'}
              <span
                class="loop-pinned-cell"
                title={entry.cardName}
              >
                {#if item.icon}
                  <img
                    class="loop-card-type-icon"
                    src={item.icon}
                    alt=""
                  />
                {/if}
                <span class="loop-pinned-text">{entry.cardName}</span>
                {#if item.match.matched}
                  <span
                    class="loop-status-dot {item.match.exactLbMatch
                      ? 'loop-status-dot--success'
                      : 'loop-status-dot--accent'}"
                    title={item.match.exactLbMatch
                      ? 'Owned at exact limit break'
                      : 'Owned at different limit break'}
                  ></span>
                {/if}
              </span>
            {:else if column.key === 'textType'}
              <span class="loop-muted-copy">{entry.textType}</span>
            {:else if column.key === 'lb'}
              <Badge tone="neutral">{entry.lbLabel}</Badge>
            {:else if column.key === 'score'}
              <span class="loop-tabular">{entry.score.toFixed(2)}</span>
            {:else if column.key === 'totalCardStat'}
              <span class="loop-tabular">{entry.totalCardStat}</span>
            {:else if column.key === 'estimatedSpYield'}
              <span class="loop-tabular">{entry.estimatedSpYield}</span>
            {:else if column.key === 'raceBonus'}
              <span class="loop-tabular">{entry.raceBonus}%</span>
            {:else if column.key === 'hintsPerRun'}
              <span class="loop-tabular">{entry.hintsPerRun}</span>
            {/if}
          {/if}
        {/snippet}

        {#snippet rowDetail(row)}
          {@const item = enrichedMap.get(String(row.id))}
          {#if item}
            {@const entry = item.entry}
            <div class="loop-detail-panel">
              <div class="loop-inline-meta">
                <strong class="loop-step-title">
                  {entry.cardName} ({entry.textType}
                  {entry.lbLabel})
                </strong>
                <Badge tone="neutral">Spec: {entry.specializations.join(', ')}</Badge>
                <Badge tone="neutral">RB {entry.raceBonus}%</Badge>
                <Badge tone="neutral">Avg Hint {entry.averageHintValue}</Badge>
                <Badge tone="neutral">Hint Lv {entry.hintLevel}</Badge>
                <Badge tone="neutral">Freq {entry.frequency}%</Badge>
                <Badge tone="neutral">Hints/Run {entry.hintsPerRun}</Badge>
              </div>

              <div class="loop-detail-stats">
                <div class="loop-detail-stat">
                  <span class="loop-detail-stat-label loop-stat-speed">Speed</span>
                  <span class="loop-detail-stat-value">{entry.stats.speed}</span>
                </div>
                <div class="loop-detail-stat">
                  <span class="loop-detail-stat-label loop-stat-stamina">Stamina</span>
                  <span class="loop-detail-stat-value">{entry.stats.stamina}</span>
                </div>
                <div class="loop-detail-stat">
                  <span class="loop-detail-stat-label loop-stat-power">Power</span>
                  <span class="loop-detail-stat-value">{entry.stats.power}</span>
                </div>
                <div class="loop-detail-stat">
                  <span class="loop-detail-stat-label loop-stat-guts">Guts</span>
                  <span class="loop-detail-stat-value">{entry.stats.guts}</span>
                </div>
                <div class="loop-detail-stat">
                  <span class="loop-detail-stat-label loop-stat-wit">Wit</span>
                  <span class="loop-detail-stat-value">{entry.stats.wit}</span>
                </div>
                <div class="loop-detail-stat">
                  <span class="loop-detail-stat-label">SP</span>
                  <span class="loop-detail-stat-value">{entry.stats.sp}</span>
                </div>
              </div>

              {#if hasRoster}
                {#if item.match.matched}
                  <div class="loop-inline-meta">
                    <Badge tone={item.match.exactLbMatch ? 'success' : 'accent'}>
                      {item.match.exactLbMatch
                        ? 'Exact LB Owned'
                        : `Owned up to ${formatLb(item.match.bestOwnedLimitBreak ?? 0)}`}
                    </Badge>
                    {#each item.match.matchedSupportCardIds as supportId (supportId)}
                      <span class="loop-muted-copy">{supportCardLabel(supportId)}</span>
                    {/each}
                  </div>
                  {#if item.match.ambiguousMatch}
                    <p class="loop-muted-copy">
                      Multiple support card variants in your roster share this character name and
                      type. Check which card variant matches your deck goal.
                    </p>
                  {/if}
                {:else}
                  <p class="loop-muted-copy">Not found in your synced companion card roster.</p>
                {/if}
              {:else}
                <p class="loop-muted-copy">
                  Standalone reference mode active. Sync your companion support roster to highlight
                  owned cards and exact limit breaks.
                </p>
              {/if}
            </div>
          {/if}
        {/snippet}
      </DataTable>
    </div>
  </Card>
</div>
