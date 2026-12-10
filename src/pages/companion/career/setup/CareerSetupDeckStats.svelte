<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import {
    statIcon,
    statIconByName,
    statusRankIcon,
    supportCardHalf
  } from '@/lib/game-assets/art-links';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { matchesSupportSearch } from '@/lib/game-data/support-cards/support-card-details';
  import { getStatRankInfo } from '@/lib/rank';
  import RunBar from '@/pages/simulator/shell/RunBar.svelte';
  import type { SupportRosterEntry } from '../../companion-repository';
  import type { CareerDraftRecommendation } from '../career-draft-repository';
  import {
    CAREER_PLAN_NAME_MAX_LENGTH,
    CAREER_PLAN_STYLE_OPTIONS,
    type CareerPlanStyle,
    type CareerPlanVisibility
  } from '../career-plan-repository';
  import type { MasterSupportCardEffects } from '../local-master';
  import {
    SLOT_KIND_OPTIONS,
    STAT_SPECS,
    computeSetupDeckBonuses,
    deckSkillHintCarriers,
    deckTypeSummary,
    inventoryStateLabel,
    parseStatTarget,
    slotKindLabel,
    supportTypeToSlotKind,
    type SetupPlanDraft,
    type StatTargetKey
  } from './career-setup-state';

  interface Props {
    draft: CareerDraftRecommendation | null;
    planDraft: SetupPlanDraft;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    supportCardEffects?: ReadonlyMap<number, MasterSupportCardEffects> | null;
    supportCardHintSkills?: ReadonlyMap<number, number[]> | null;
    supportCardLevels?: ReadonlyMap<number, number[]> | null;
    skillCatalog?: ReadonlyMap<number, SkillData> | null;
    initialSlotIndex?: number;
    saving?: boolean;
    error?: string;
    notice?: string;
    onUpdatePlanDraft: (updater: (current: SetupPlanDraft) => SetupPlanDraft) => void;
    onSave: (visibility: CareerPlanVisibility) => void;
  }

  let {
    draft,
    planDraft,
    supportCards,
    roster,
    supportCardEffects = null,
    supportCardHintSkills = null,
    supportCardLevels = null,
    skillCatalog = null,
    initialSlotIndex = 0,
    saving = false,
    error = '',
    notice = '',
    onUpdatePlanDraft,
    onSave
  }: Props = $props();

  const STYLE_OPTIONS = CAREER_PLAN_STYLE_OPTIONS.map((option) => ({
    value: option.id,
    label: option.label
  }));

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
  const PAGE_STEP = 28;

  let activeSlot = $state(0);
  let lastInitialSlot = $state(-1);
  let cardQuery = $state('');
  let typeFilter = $state('All');
  let rarityFilter = $state('All');
  let ownedOnly = $state(false);
  let visibleCount = $state(PAGE_STEP);

  $effect(() => {
    if (initialSlotIndex !== lastInitialSlot) {
      lastInitialSlot = initialSlotIndex;
      activeSlot = Math.max(0, Math.min(5, initialSlotIndex));
    }
  });

  const rosterById = $derived(new Map(roster.map((entry) => [entry.support_card_id, entry])));
  const cardById = $derived(new Map(supportCards.map((card) => [Number(card.id), card])));

  const pickedCardIds = $derived(
    new Set(
      planDraft.slots
        .map((slot) => slot.supportCardId)
        .filter((id): id is number => id !== null && id > 0)
    )
  );

  const filledCount = $derived(
    planDraft.slots.filter((slot) => slot.supportCardId !== null).length
  );

  const missingCount = $derived(
    planDraft.slots.filter(
      (slot) =>
        slot.role !== 'friend' && slot.supportCardId !== null && !rosterById.has(slot.supportCardId)
    ).length
  );

  const inventoryText = $derived(
    draft
      ? inventoryStateLabel(draft.inventory_state, draft.stale)
      : roster.length > 0
        ? 'Live roster'
        : 'No roster uploaded'
  );

  const typeCounts = $derived(deckTypeSummary(planDraft.slots, supportCards));

  const deckBonuses = $derived(
    computeSetupDeckBonuses({
      slots: planDraft.slots,
      roster,
      draft,
      supportCardEffects,
      supportCardLevels
    })
  );

  const targetSkillHintHits = $derived.by(() => {
    const wanted = new Set([...planDraft.skills.needed, ...planDraft.skills.nice]);
    if (wanted.size === 0 || !supportCardHintSkills || supportCardHintSkills.size === 0) {
      return new Map<number, string[]>();
    }
    const result = new Map<number, string[]>();
    for (const slot of planDraft.slots) {
      if (slot.supportCardId === null) continue;
      const hints = supportCardHintSkills.get(slot.supportCardId) ?? [];
      const names: string[] = [];
      for (const skillId of hints) {
        if (!wanted.has(skillId)) continue;
        const name = skillCatalog?.get(skillId)?.name;
        if (name) names.push(name);
      }
      if (names.length > 0) result.set(slot.supportCardId, names);
    }
    return result;
  });

  const coveredWantedCount = $derived.by(() => {
    const wanted = new Set([...planDraft.skills.needed, ...planDraft.skills.nice]);
    if (wanted.size === 0) return 0;
    const carriers = deckSkillHintCarriers(planDraft.slots, supportCardHintSkills);
    let covered = 0;
    for (const skillId of wanted) {
      if (carriers.has(skillId)) covered += 1;
    }
    return covered;
  });

  const activeSlotData = $derived(planDraft.slots[activeSlot] ?? planDraft.slots[0]);

  const filteredCards = $derived.by(() => {
    const list = supportCards.filter((card) => {
      const id = Number(card.id);
      if (ownedOnly && !rosterById.has(id)) return false;
      if (typeFilter !== 'All' && card.type !== typeFilter) return false;
      if (rarityFilter !== 'All' && card.rarity !== rarityFilter) return false;
      return matchesSupportSearch(
        card.searchText ?? `${card.id} ${card.title} ${card.character ?? ''}`,
        cardQuery
      );
    });

    return [...list].sort((left, right) => {
      const leftId = Number(left.id);
      const rightId = Number(right.id);
      const leftOwned = rosterById.get(leftId);
      const rightOwned = rosterById.get(rightId);
      if (Boolean(leftOwned) !== Boolean(rightOwned)) return leftOwned ? -1 : 1;
      if (leftOwned && rightOwned && leftOwned.limit_break !== rightOwned.limit_break) {
        return rightOwned.limit_break - leftOwned.limit_break;
      }
      const leftRarity = RARITY_RANK[left.rarity ?? 'R'] ?? 0;
      const rightRarity = RARITY_RANK[right.rarity ?? 'R'] ?? 0;
      if (leftRarity !== rightRarity) return rightRarity - leftRarity;
      return left.title.localeCompare(right.title);
    });
  });

  const visibleCards = $derived(filteredCards.slice(0, visibleCount));

  function cardTitle(supportCardId: number): string {
    return cardById.get(supportCardId)?.title ?? `Support ${supportCardId}`;
  }

  function cardShortName(supportCardId: number): string {
    const card = cardById.get(supportCardId);
    return card?.character || card?.title || `Support ${supportCardId}`;
  }

  function optionShortName(card: SupportCardPickerOption): string {
    return card.character || card.title;
  }

  function slotLimitBreak(supportCardId: number | null, index: number): number | null {
    if (!supportCardId) return null;
    const rosterEntry = rosterById.get(supportCardId);
    if (rosterEntry) return rosterEntry.limit_break;
    const draftPick = draft?.slots[index]?.pick;
    if (draftPick?.support_card_id === supportCardId) return draftPick.limit_break;
    return null;
  }

  function slotForCard(supportCardId: number): number {
    return planDraft.slots.findIndex((slot) => slot.supportCardId === supportCardId);
  }

  function assignCardToActiveSlot(card: SupportCardPickerOption): void {
    const supportCardId = Number(card.id);
    if (!Number.isFinite(supportCardId) || supportCardId <= 0) return;

    const existingIndex = slotForCard(supportCardId);
    if (existingIndex === activeSlot) {
      clearSlot(activeSlot);
      return;
    }

    const slotKind = supportTypeToSlotKind(card.type);
    const targetIndex = activeSlot;
    let nextSlots = planDraft.slots;

    onUpdatePlanDraft((current) => {
      nextSlots = current.slots.map((slot, index) => {
        if (index === targetIndex) {
          return {
            ...slot,
            supportCardId,
            kind: slot.role === 'friend' ? slotKind : slotKind
          };
        }
        if (existingIndex >= 0 && index === existingIndex) {
          return { ...slot, supportCardId: null };
        }
        return slot;
      });
      return {
        ...current,
        slots: nextSlots,
        dirty: { ...current.dirty, deck: true }
      };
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
    onUpdatePlanDraft((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, supportCardId: null, why: null } : slot
      ),
      dirty: { ...current.dirty, deck: true }
    }));
    activeSlot = index;
  }

  function clearAllSlots(): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      slots: current.slots.map((slot) => ({ ...slot, supportCardId: null, why: null })),
      dirty: { ...current.dirty, deck: true }
    }));
    activeSlot = 0;
  }

  function updateSlotKind(index: number, next: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, kind: next } : slot
      ),
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateSlotWhy(index: number, next: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, why: next } : slot
      ),
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateStatTarget(key: StatTargetKey, value: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      targets: { ...current.targets, [key]: value },
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateName(value: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      name: value,
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateStyle(value: CareerPlanStyle): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      style: value,
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateNote(value: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      note: value,
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function setTypeFilter(value: string): void {
    typeFilter = value;
    visibleCount = PAGE_STEP;
  }

  function setRarityFilter(value: string): void {
    rarityFilter = value;
    visibleCount = PAGE_STEP;
  }
</script>

<div class="setup-deck">
  <div class="setup-panel">
    <section class="setup-deck__section">
      <div class="setup-deck__head">
        <div class="setup-deck__title-row">
          <h3>Support Deck</h3>
          <Badge tone={missingCount > 0 ? 'warning' : 'success'}>
            {missingCount === 0 ? `${filledCount}/6 ready` : `${missingCount} missing`}
          </Badge>
          {#if typeCounts.length > 0}
            <div
              class="setup-deck__type-strip"
              aria-label="Deck type composition"
            >
              {#each typeCounts as entry (entry.kind)}
                <span class="setup-deck__type-pill">
                  {#if entry.icon}
                    <img
                      src={entry.icon}
                      alt=""
                      width="14"
                      height="14"
                    />
                  {/if}
                  <span>{entry.count}</span>
                </span>
              {/each}
            </div>
          {/if}
          {#if deckBonuses.hasMasterData}
            <span class="setup-deck__bonus">
              Race +{deckBonuses.raceBonusPct}% / Fan +{deckBonuses.fanBonusPct}%
            </span>
          {/if}
          {#if coveredWantedCount > 0}
            <Badge tone="accent">
              {coveredWantedCount} target {coveredWantedCount === 1 ? 'hint' : 'hints'}
            </Badge>
          {/if}
        </div>
        <div class="setup-deck__head-right">
          <Badge tone={draft?.stale || roster.length === 0 ? 'warning' : 'neutral'}>
            {inventoryText}
          </Badge>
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
      </div>

      <div
        class="setup-deck__cards"
        role="listbox"
        aria-label="Support deck slots"
      >
        {#each planDraft.slots as slot, index (index)}
          {@const isSelected = activeSlot === index}
          {@const owned = slot.supportCardId ? rosterById.get(slot.supportCardId) : undefined}
          {@const limitBreak = slotLimitBreak(slot.supportCardId, index)}
          {@const kindIcon = statIconByName(slot.kind || slot.role)}
          {@const hintHits = slot.supportCardId
            ? targetSkillHintHits.get(slot.supportCardId)
            : undefined}
          <div
            class="setup-deck__tile"
            class:is-active={isSelected}
            class:is-filled={slot.supportCardId !== null}
          >
            <button
              type="button"
              class="setup-deck__tile-trigger"
              role="option"
              aria-selected={isSelected}
              title={slot.supportCardId ? cardTitle(slot.supportCardId) : undefined}
              aria-label={slot.supportCardId
                ? `${slot.role === 'friend' ? 'Friend slot' : `Slot ${index + 1}`}: ${cardTitle(slot.supportCardId)}`
                : `${slot.role === 'friend' ? 'Friend slot' : `Slot ${index + 1}`}: empty`}
              onclick={() => (activeSlot = index)}
            >
              <div class="setup-deck__tile-top">
                <span
                  class="setup-deck__slot-badge"
                  class:is-active={isSelected}
                >
                  {slot.role === 'friend' ? 'Borrow' : `#${index + 1}`}
                </span>
                {#if kindIcon}
                  <img
                    class="setup-deck__tile-type"
                    src={kindIcon}
                    alt={slotKindLabel(slot.kind, slot.role)}
                    width="16"
                    height="16"
                  />
                {/if}
              </div>

              <div class="setup-deck__tile-art">
                {#if slot.supportCardId}
                  <img
                    class="setup-deck__tile-img"
                    src={supportCardHalf(slot.supportCardId)}
                    alt=""
                    loading="lazy"
                  />
                {:else}
                  <span class="setup-deck__tile-placeholder">
                    <Icon
                      name="add"
                      size={18}
                    />
                    <span>{slotKindLabel(slot.kind, slot.role)}</span>
                  </span>
                {/if}
              </div>

              <div class="setup-deck__tile-meta">
                <span class="setup-deck__tile-name">
                  {slot.supportCardId ? cardShortName(slot.supportCardId) : 'Pick below'}
                </span>
                <div class="setup-deck__tile-foot">
                  {#if slot.supportCardId}
                    {#if owned}
                      <span class="setup-deck__lb">
                        <LimitBreak value={limitBreak} />
                      </span>
                    {:else if slot.role === 'friend'}
                      <Badge tone="accent">Borrow</Badge>
                    {:else}
                      <Badge tone="neutral">Not owned</Badge>
                    {/if}
                    {#if hintHits && hintHits.length > 0}
                      <span
                        class="setup-deck__hint-count"
                        title={hintHits.join(', ')}
                      >
                        {hintHits.length}
                        {hintHits.length === 1 ? 'hint' : 'hints'}
                      </span>
                    {/if}
                  {:else}
                    <span class="setup-deck__tile-empty">
                      {isSelected ? 'Picking' : 'Empty'}
                    </span>
                  {/if}
                </div>
              </div>
            </button>

            {#if slot.supportCardId !== null}
              <div class="setup-deck__tile-remove">
                <IconButton
                  icon="close"
                  size="sm"
                  label={`Clear ${slot.role === 'friend' ? 'friend slot' : `slot ${index + 1}`}`}
                  onclick={() => clearSlot(index)}
                />
              </div>
            {/if}
          </div>
        {/each}
      </div>

      {#if activeSlotData}
        <div class="setup-deck__slot-editor">
          <span class="setup-deck__slot-editor-label">
            {activeSlotData.role === 'friend' ? 'Borrow slot' : `Slot ${activeSlot + 1}`}
          </span>
          <div class="setup-deck__slot-kind">
            <SelectField
              id={`setup-deck-kind-${activeSlot}`}
              label={`Slot ${activeSlot + 1} type`}
              hideLabel
              options={SLOT_KIND_OPTIONS}
              value={activeSlotData.kind}
              onchange={(next) => updateSlotKind(activeSlot, next)}
            />
          </div>
          <div class="setup-deck__slot-why">
            <TextField
              id={`setup-deck-why-${activeSlot}`}
              label={`Slot ${activeSlot + 1} note`}
              hideLabel
              maxlength={160}
              placeholder={activeSlotData.role === 'friend'
                ? 'Borrow note (for example, MLB Speed borrow)'
                : 'Slot note or substitute guidance'}
              value={activeSlotData.why ?? ''}
              oninput={(event) =>
                updateSlotWhy(activeSlot, (event.currentTarget as HTMLInputElement).value)}
            />
          </div>
          {#if activeSlotData.supportCardId !== null}
            <Button
              variant="ghost"
              size="sm"
              onclick={() => clearSlot(activeSlot)}
            >
              Clear slot
            </Button>
          {/if}
        </div>
      {/if}
    </section>

    <section class="setup-deck__section">
      <div class="setup-deck__picker-bar">
        <div class="setup-deck__picker-search">
          <TextField
            id="setup-card-search"
            label="Search support cards"
            hideLabel
            type="search"
            prefixIcon="search"
            placeholder="Search support cards or characters"
            value={cardQuery}
            oninput={(event) => {
              cardQuery = (event.currentTarget as HTMLInputElement).value;
              visibleCount = PAGE_STEP;
            }}
          />
        </div>

        <div
          class="setup-deck__type-filters"
          role="group"
          aria-label="Filter support cards by type"
        >
          {#each TYPE_FILTERS as filter (filter.value)}
            <button
              type="button"
              class="setup-deck__type-btn"
              class:is-selected={typeFilter === filter.value}
              aria-pressed={typeFilter === filter.value}
              title={filter.label}
              onclick={() => setTypeFilter(filter.value)}
            >
              {#if filter.icon}
                <img
                  src={filter.icon}
                  alt={filter.label}
                  width="16"
                  height="16"
                />
              {:else}
                <span>{filter.label}</span>
              {/if}
            </button>
          {/each}
        </div>

        <SegmentedControl
          compact
          label="Card rarity"
          options={RARITY_SEGMENTS}
          value={rarityFilter}
          onchange={setRarityFilter}
        />

        {#if roster.length > 0}
          <Checkbox
            id="setup-deck-owned-only"
            label="Owned only"
            checked={ownedOnly}
            onchange={(checked) => {
              ownedOnly = checked;
              visibleCount = PAGE_STEP;
            }}
          />
        {/if}

        <span class="setup-deck__picker-count">{filteredCards.length} cards</span>
      </div>

      {#if visibleCards.length > 0}
        <div class="setup-deck__catalog">
          {#each visibleCards as card (card.id)}
            {@const cardId = Number(card.id)}
            {@const owned = rosterById.get(cardId)}
            {@const inDeckSlot = slotForCard(cardId)}
            {@const cardTypeIcon = statIconByName(card.type)}
            <button
              type="button"
              class="setup-deck__card-option"
              class:is-in-deck={inDeckSlot >= 0}
              aria-pressed={inDeckSlot >= 0}
              title={card.title}
              onclick={() => assignCardToActiveSlot(card)}
            >
              <div class="setup-deck__card-art">
                <img
                  src={card.image ?? supportCardHalf(card.id)}
                  alt=""
                  loading="lazy"
                />
                {#if cardTypeIcon}
                  <img
                    class="setup-deck__card-type"
                    src={cardTypeIcon}
                    alt={card.type}
                    width="16"
                    height="16"
                  />
                {/if}
                {#if inDeckSlot >= 0}
                  <span class="setup-deck__card-slot-tag">
                    {inDeckSlot === 5 ? 'Borrow' : `#${inDeckSlot + 1}`}
                  </span>
                {/if}
              </div>
              <span class="setup-deck__card-title">{optionShortName(card)}</span>
              {#if owned}
                <span class="setup-deck__card-lb">
                  <LimitBreak value={owned.limit_break} />
                </span>
              {/if}
            </button>
          {/each}
        </div>
        {#if filteredCards.length > visibleCards.length}
          <div class="setup-deck__catalog-more">
            <Button
              variant="secondary"
              size="sm"
              onclick={() => (visibleCount += PAGE_STEP)}
            >
              Show more ({filteredCards.length - visibleCards.length} remaining)
            </Button>
          </div>
        {/if}
      {:else}
        <p class="setup-deck__catalog-empty">
          {supportCards.length === 0
            ? 'Loading support cards...'
            : 'No support cards match the active filters.'}
        </p>
      {/if}
    </section>

    <section class="setup-deck__section">
      <div class="setup-deck__head">
        <h3>Minimum Stat Targets</h3>
      </div>

      <div class="setup-deck__stats">
        {#each STAT_SPECS as spec (spec.key)}
          {@const numericValue = parseStatTarget(planDraft.targets[spec.key])}
          {@const rank = getStatRankInfo(numericValue)}
          <div class="setup-deck__stat">
            <TextField
              id={`setup-stat-${spec.key}`}
              label={spec.shortLabel}
              type="number"
              min={0}
              max={2000}
              step={50}
              labelImage={statIcon(spec.id)}
              prefixImage={statusRankIcon(rank.iconIndex)}
              value={planDraft.targets[spec.key]}
              oninput={(event) =>
                updateStatTarget(spec.key, (event.currentTarget as HTMLInputElement).value)}
            />
            <span class="sr-only">{spec.label} rank {rank.label}</span>
          </div>
        {/each}
      </div>
    </section>

    <section class="setup-deck__section">
      <div class="setup-deck__head">
        <h3>Plan Details</h3>
      </div>

      <div class="setup-deck__details">
        <TextField
          id="setup-plan-name"
          label="Plan Name"
          maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
          placeholder="default"
          value={planDraft.name}
          oninput={(event) => updateName((event.currentTarget as HTMLInputElement).value)}
        />
        <SelectField
          id="setup-plan-style"
          label="Style"
          options={STYLE_OPTIONS}
          value={planDraft.style}
          onchange={(next) => updateStyle(next as CareerPlanStyle)}
        />
        <TextField
          id="setup-plan-note"
          label="Note"
          maxlength={500}
          placeholder="Deck priorities, borrow guidance, stat pacing"
          value={planDraft.note}
          oninput={(event) => updateNote((event.currentTarget as HTMLInputElement).value)}
        />
      </div>
    </section>
  </div>

  {#if error}
    <Banner
      title={error}
      tone="danger"
      reportable={false}
    />
  {/if}
  {#if notice}
    <Banner
      title={notice}
      tone="success"
      reportable={false}
    />
  {/if}

  <RunBar
    label="Save deck and stat targets"
    tone={planDraft.dirty.deck ? 'warn' : undefined}
    busy={saving}
  >
    {#snippet summary()}
      <strong>{planDraft.name.trim() || 'default'}</strong>
      {#if planDraft.dirty.deck}
        <span class="blocked">Unsaved changes</span>
      {:else}
        <span>{filledCount}/6 cards set</span>
      {/if}
    {/snippet}

    <Button
      variant="secondary"
      size="sm"
      disabled={saving}
      onclick={() => onSave('private')}
    >
      Save private
    </Button>
    <Button
      variant="primary"
      size="sm"
      disabled={saving}
      loading={saving}
      onclick={() => onSave('public')}
    >
      Save &amp; share
    </Button>
  </RunBar>
</div>

<style>
  @import './career-setup-deck-stats.css';
</style>
