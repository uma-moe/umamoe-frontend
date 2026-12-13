<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import DataTable, { type TableColumn } from '@/components/data/DataTable.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import { statIcon, statIconByName, supportCardHalf } from '@/lib/game-assets/art-links';
  import { matchesSupportSearch } from '@/lib/game-data/support-cards/support-card-details';
  import type { SupportRosterEntry } from '../../companion-repository';
  import { CAREER_PLAN_NAME_MAX_LENGTH } from '../career-plan-repository';
  import type { MasterSupportCardEffects } from '../local-master';
  import {
    SLOT_KIND_OPTIONS,
    computeSetupDeckBonuses,
    deckTypeSummary,
    slotKindLabel,
    supportTypeToSlotKind
  } from './career-setup-state';
  import type { SetupDeckData } from './setup-library';

  interface Props {
    name: string;
    data: SetupDeckData;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    supportCardEffects?: ReadonlyMap<number, MasterSupportCardEffects> | null;
    supportCardLevels?: ReadonlyMap<number, number[]> | null;
    usageCount?: number;
    isArmed?: boolean;
    isCustomOverride?: boolean;
    onRename?: (name: string) => void;
    onChange: (updater: (current: SetupDeckData) => SetupDeckData) => void;
    onArmForCareer?: () => void;
    onDuplicate?: () => void;
    onDelete?: () => void;
    onPromoteToReusable?: () => void;
  }

  let {
    name,
    data,
    supportCards,
    roster,
    supportCardEffects = null,
    supportCardLevels = null,
    usageCount = 0,
    isArmed = false,
    isCustomOverride = false,
    onRename,
    onChange,
    onArmForCareer,
    onDuplicate,
    onDelete,
    onPromoteToReusable
  }: Props = $props();

  const RARITY_SEGMENTS: Segment[] = [
    { value: 'All', label: 'All' },
    { value: 'SSR', label: 'SSR' },
    { value: 'SR', label: 'SR' },
    { value: 'R', label: 'R' }
  ];

  const TYPE_FILTERS: ReadonlyArray<{ value: string; label: string; icon?: string }> = [
    { value: 'All', label: 'All' },
    { value: 'Speed', label: 'Speed', icon: statIcon('speed') },
    { value: 'Stamina', label: 'Stamina', icon: statIcon('stamina') },
    { value: 'Power', label: 'Power', icon: statIcon('power') },
    { value: 'Guts', label: 'Guts', icon: statIcon('guts') },
    { value: 'Wit', label: 'Wit', icon: statIcon('wit') },
    { value: 'Friend', label: 'Friend', icon: statIcon('friend') },
    { value: 'Group', label: 'Group', icon: statIcon('group') }
  ];

  const RARITY_RANK: Record<string, number> = { SSR: 3, SR: 2, R: 1 };

  let activeSlot = $state(0);
  let cardQuery = $state('');
  let typeFilter = $state('All');
  let rarityFilter = $state('All');
  let ownedOnly = $state(false);
  let sortKey = $state('ownedRank');
  let sortDirection = $state<'ascending' | 'descending'>('descending');

  const rosterById = $derived(new Map(roster.map((entry) => [entry.support_card_id, entry])));
  const cardById = $derived(new Map(supportCards.map((card) => [Number(card.id), card])));

  const filledCount = $derived(
    data.slots.filter((slot) => slot.supportCardId !== null).length
  );

  const typeCounts = $derived(deckTypeSummary(data.slots, supportCards));

  const deckBonuses = $derived(
    computeSetupDeckBonuses({
      slots: data.slots,
      roster,
      draft: null,
      supportCardEffects,
      supportCardLevels
    })
  );

  const activeSlotData = $derived(data.slots[activeSlot] ?? data.slots[0]);

  function slotForCard(supportCardId: number): number {
    return data.slots.findIndex((slot) => slot.supportCardId === supportCardId);
  }

  function cardShortName(supportCardId: number): string {
    const card = cardById.get(supportCardId);
    return card?.character || card?.title || `Support ${supportCardId}`;
  }

  const tableColumns = $derived<TableColumn[]>([
    { key: 'title', label: 'Support Card', priority: 'primary' },
    { key: 'type', label: 'Type', short: 'Type' },
    { key: 'rarityRank', label: 'Rarity', short: 'Rar', numeric: true },
    { key: 'ownedRank', label: 'Roster', short: 'LB', numeric: true },
    { key: 'action', label: 'Slot', sortable: false }
  ]);

  const tableRows = $derived.by(() => {
    const out: Record<string, string | number>[] = [];
    for (const card of supportCards) {
      const id = Number(card.id);
      if (!Number.isFinite(id) || id <= 0) continue;
      const owned = rosterById.get(id);
      if (ownedOnly && !owned) continue;
      if (typeFilter !== 'All' && card.type !== typeFilter) continue;
      if (rarityFilter !== 'All' && card.rarity !== rarityFilter) continue;
      if (
        cardQuery.trim() &&
        !matchesSupportSearch(
          card.searchText ?? `${card.id} ${card.title} ${card.character ?? ''}`,
          cardQuery
        )
      ) {
        continue;
      }
      const rarityRank = RARITY_RANK[card.rarity ?? 'R'] ?? 1;
      const ownedRank = owned ? 100 + owned.limit_break * 10 + rarityRank : rarityRank;
      out.push({
        id,
        title: card.title,
        character: card.character ?? '',
        type: card.type,
        rarity: card.rarity ?? 'R',
        rarityRank,
        ownedRank,
        limitBreak: owned ? owned.limit_break : -1
      });
    }
    return out;
  });

  function assignCardToActiveSlot(supportCardId: number): void {
    const card = cardById.get(supportCardId);
    if (!card) return;
    const existingIndex = slotForCard(supportCardId);
    if (existingIndex === activeSlot) {
      clearSlot(activeSlot);
      return;
    }

    const slotKind = supportTypeToSlotKind(card.type);
    const targetIndex = activeSlot;
    let nextSlots = data.slots;

    onChange((current) => {
      nextSlots = current.slots.map((slot, index) => {
        if (index === targetIndex) {
          return { ...slot, supportCardId, kind: slotKind };
        }
        if (existingIndex >= 0 && index === existingIndex) {
          return { ...slot, supportCardId: null };
        }
        return slot;
      });
      return { ...current, slots: nextSlots };
    });

    const nextEmpty = nextSlots.findIndex(
      (slot, index) => index > targetIndex && slot.supportCardId === null
    );
    if (nextEmpty !== -1) {
      activeSlot = nextEmpty;
    } else {
      const anyEmpty = nextSlots.findIndex((slot) => slot.supportCardId === null);
      if (anyEmpty !== -1) activeSlot = anyEmpty;
    }
  }

  function clearSlot(index: number): void {
    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, supportCardId: null, why: null } : slot
      )
    }));
    activeSlot = index;
  }

  function clearAllSlots(): void {
    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot) => ({ ...slot, supportCardId: null, why: null }))
    }));
    activeSlot = 0;
  }

  function updateSlotKind(index: number, next: string): void {
    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, kind: next } : slot
      )
    }));
  }

  function updateSlotWhy(index: number, next: string): void {
    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, why: next } : slot
      )
    }));
  }
</script>

<div class="setup-sheet">
  <div class="setup-sheet__head">
    <div class="setup-sheet__identity">
      <div class="setup-sheet__name-field">
        <TextField
          id="deck-setup-name"
          label="Deck name"
          hideLabel
          maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
          placeholder="Deck name"
          value={name}
          oninput={(event) => onRename?.((event.currentTarget as HTMLInputElement).value)}
        />
      </div>
      {#if isCustomOverride}
        <Badge tone="warning">Uma override</Badge>
      {:else if usageCount > 0}
        <Badge tone="neutral">
          Used by {usageCount} {usageCount === 1 ? 'Uma' : 'Umas'}
        </Badge>
      {/if}
    </div>

    <div class="setup-sheet__head-actions">
      {#if isCustomOverride && onPromoteToReusable}
        <Button
          variant="secondary"
          size="sm"
          onclick={onPromoteToReusable}
        >
          Save as reusable
        </Button>
      {/if}
      {#if onArmForCareer}
        <Button
          variant={isArmed ? 'secondary' : 'primary'}
          size="sm"
          onclick={onArmForCareer}
        >
          {#if isArmed}
            <span
              class="setup-binder__active-dot"
              aria-hidden="true"
            ></span>
            Active in Career
          {:else}
            Use in Career
          {/if}
        </Button>
      {/if}
    </div>
  </div>

  <section class="setup-sheet__section">
    <div class="setup-sheet__section-head">
      <div class="setup-sheet__section-title">
        <h3>Slots ({filledCount}/6)</h3>
        {#if typeCounts.length > 0}
          <span class="setup-type-strip">
            {#each typeCounts as entry (entry.kind)}
              <span class="setup-type-pill">
                {#if entry.icon}
                  <img
                    src={entry.icon}
                    alt=""
                    width="14"
                    height="14"
                  />
                {/if}
                {entry.count}
              </span>
            {/each}
          </span>
        {/if}
        {#if deckBonuses.hasMasterData}
          <span class="setup-sheet__meta-text">
            Race +{deckBonuses.raceBonusPct}% / Fan +{deckBonuses.fanBonusPct}%
          </span>
        {/if}
      </div>
      {#if filledCount > 0}
        <Button
          variant="ghost"
          size="sm"
          onclick={clearAllSlots}
        >
          Clear deck
        </Button>
      {/if}
    </div>

    <div
      class="deck-slots"
      role="listbox"
      aria-label="Support deck slots"
    >
      {#each data.slots as slot, index (index)}
        {@const isSelected = activeSlot === index}
        {@const owned = slot.supportCardId ? rosterById.get(slot.supportCardId) : undefined}
        {@const kindIcon = statIconByName(slot.kind || slot.role)}
        <div
          class="deck-slot"
          class:is-active={isSelected}
        >
          <button
            type="button"
            class="deck-slot__btn"
            role="option"
            aria-selected={isSelected}
            onclick={() => (activeSlot = index)}
          >
            <span
              class="deck-slot__top"
              class:has-clear={slot.supportCardId !== null}
            >
              <span class="deck-slot__id">
                <span>{slot.role === 'friend' ? 'Borrow' : `#${index + 1}`}</span>
                {#if kindIcon}
                  <img
                    src={kindIcon}
                    alt={slotKindLabel(slot.kind, slot.role)}
                    width="13"
                    height="13"
                  />
                {/if}
              </span>
            </span>
            <span class="deck-slot__art">
              {#if slot.supportCardId}
                <img
                  class="deck-slot__img"
                  src={supportCardHalf(slot.supportCardId)}
                  alt=""
                  loading="lazy"
                />
              {:else}
                <Icon
                  name="add"
                  size={15}
                />
              {/if}
            </span>
            <span class="deck-slot__name">
              {slot.supportCardId ? cardShortName(slot.supportCardId) : 'Empty'}
            </span>
            <span class="deck-slot__lb">
              {#if slot.supportCardId}
                {#if owned}
                  <LimitBreak value={owned.limit_break} />
                {:else if slot.role === 'friend'}
                  Borrow
                {:else}
                  Unowned
                {/if}
              {:else}
                {isSelected ? 'Picking' : '-'}
              {/if}
            </span>
          </button>
          {#if slot.supportCardId !== null}
            <div class="deck-slot__clear">
              <IconButton
                icon="close"
                size="sm"
                label={`Clear slot ${index + 1}`}
                onclick={() => clearSlot(index)}
              />
            </div>
          {/if}
        </div>
      {/each}
    </div>

    {#if activeSlotData}
      <div class="deck-slot-editor">
        <span class="deck-slot-editor__label">
          {activeSlotData.role === 'friend' ? 'Borrow slot' : `Slot #${activeSlot + 1}`}
        </span>
        <div class="deck-slot-editor__kind">
          <SelectField
            id={`deck-slot-kind-${activeSlot}`}
            label="Slot type"
            hideLabel
            options={SLOT_KIND_OPTIONS}
            value={activeSlotData.kind}
            onchange={(next) => updateSlotKind(activeSlot, next)}
          />
        </div>
        <div class="deck-slot-editor__note">
          <TextField
            id={`deck-slot-note-${activeSlot}`}
            label="Slot note"
            hideLabel
            maxlength={160}
            placeholder="Optional substitute or borrow note"
            value={activeSlotData.why ?? ''}
            oninput={(event) =>
              updateSlotWhy(activeSlot, (event.currentTarget as HTMLInputElement).value)}
          />
        </div>
      </div>
    {/if}
  </section>

  <section class="setup-sheet__section">
    <div class="filter-toolbar">
      <div class="filter-toolbar__search">
        <TextField
          id="deck-card-search"
          label="Search support cards"
          hideLabel
          type="search"
          prefixIcon="search"
          placeholder="Search support cards"
          bind:value={cardQuery}
        />
      </div>

      <SegmentedControl
        compact
        label="Filter by support type"
        options={TYPE_FILTERS.map((filter) => ({
          value: filter.value,
          label: filter.label,
          image: filter.icon ?? undefined
        }))}
        value={typeFilter}
        onchange={(next) => (typeFilter = next)}
      />

      <SegmentedControl
        compact
        label="Card rarity"
        options={RARITY_SEGMENTS}
        value={rarityFilter}
        onchange={(next) => (rarityFilter = next)}
      />

      {#if roster.length > 0}
        <Checkbox
          id="deck-owned-only"
          label="Owned"
          checked={ownedOnly}
          onchange={(checked) => (ownedOnly = checked)}
        />
      {/if}

      <span class="setup-sheet__meta-text">{tableRows.length} cards</span>
    </div>

    <DataTable
      plain
      compact
      caption="Support card catalog"
      maxHeight={420}
      bind:sortKey
      bind:sortDirection
      columns={tableColumns}
      rows={tableRows}
      emptyMessage={supportCards.length === 0
        ? 'Loading support cards...'
        : 'No support cards match these filters.'}
      onrowclick={(row) => assignCardToActiveSlot(Number(row.id))}
    >
      {#snippet cell(row, column)}
        {@const cardId = Number(row.id)}
        {@const assignedSlot = slotForCard(cardId)}
        {#if column.key === 'title'}
          <div class="deck-table-card">
            <img
              class="deck-table-card__art"
              src={supportCardHalf(cardId)}
              alt=""
              width="28"
              height="28"
              loading="lazy"
            />
            <div class="deck-table-card__info">
              <span class="deck-table-card__name">{row.character || row.title}</span>
              {#if row.character && row.title !== row.character}
                <span class="deck-table-card__sub">{row.title}</span>
              {/if}
            </div>
          </div>
        {:else if column.key === 'type'}
          {@const icon = statIconByName(String(row.type))}
          <span class="deck-type-cell">
            {#if icon}
              <img
                src={icon}
                alt=""
                width="14"
                height="14"
              />
            {/if}
            {row.type}
          </span>
        {:else if column.key === 'rarityRank'}
          <Badge tone="neutral">{row.rarity}</Badge>
        {:else if column.key === 'ownedRank'}
          {#if Number(row.limitBreak) >= 0}
            <LimitBreak value={Number(row.limitBreak)} />
          {:else}
            <span class="setup-empty-cell">-</span>
          {/if}
        {:else if column.key === 'action'}
          <button
            type="button"
            class="deck-row-action-btn"
            class:is-assigned={assignedSlot >= 0}
            onclick={(event) => {
              event.stopPropagation();
              assignCardToActiveSlot(cardId);
            }}
          >
            {assignedSlot >= 0
              ? assignedSlot === 5
                ? 'Borrow'
                : `#${assignedSlot + 1}`
              : activeSlot === 5
                ? 'Borrow'
                : `Set #${activeSlot + 1}`}
          </button>
        {/if}
      {/snippet}
    </DataTable>
  </section>

  {#if !isCustomOverride && (onDuplicate || onDelete)}
    <div class="setup-sheet__foot">
      <span class="setup-sheet__foot-left">
        Saved automatically
      </span>
      <div class="setup-sheet__foot-actions">
        {#if onDuplicate}
          <Button
            variant="ghost"
            size="sm"
            onclick={onDuplicate}
          >
            Duplicate
          </Button>
        {/if}
        {#if onDelete}
          <Button
            variant="ghost"
            size="sm"
            onclick={onDelete}
          >
            Delete
          </Button>
        {/if}
      </div>
    </div>
  {/if}
</div>
