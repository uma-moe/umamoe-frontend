<script lang="ts">
  import { onMount } from 'svelte';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
  import type { Card, DetailFilter, Requirement } from '../../../hakuraku-types';
  import { queryText, hasRequirement } from '../../../hakuraku-query';
  import {
    matcherLabel,
    matcherValue,
    runnerChoices,
    selectionMatcher,
    styleChoices
  } from './archetype-matchers';
  import { formatDetailFilter, type SlotDetailsTuple } from './slot-details';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import Icon from '@/components/Icon.svelte';
  import CmArchetypeRules from './CmArchetypeRules.svelte';
  import CmSlotDetailsDialog from './CmSlotDetailsDialog.svelte';

  interface Props {
    cards: Record<number, Card>;
    colors: Record<number, string>;
    parsed: { slots: Requirement[]; error: string };
    slotDetails: SlotDetailsTuple;
    detailExclusions: Requirement[];
    activeFilters: number;
    hasResettableState: boolean;
    query: string;
    skillCatalog?: Map<number, SkillData>;
    releasedSkillIds?: ReadonlySet<number>;
    supportCards?: readonly SupportCardData[];
    skillCatalogError?: string;
    supportCatalogError?: string;
    onensurecatalogs?: () => void;
    onreset: () => void;
  }

  let {
    cards,
    colors,
    parsed,
    slotDetails = $bindable(),
    detailExclusions = $bindable(),
    activeFilters,
    hasResettableState,
    query = $bindable(),
    skillCatalog,
    releasedSkillIds,
    supportCards,
    skillCatalogError = '',
    supportCatalogError = '',
    onensurecatalogs,
    onreset
  }: Props = $props();

  let filtersOpen = $state(true);
  let editingSlot = $state<0 | 1 | 2 | null>(null);
  let dialogOpen = $state(false);

  const umaChoices = $derived(runnerChoices(cards));
  const supportMap = $derived(new Map((supportCards ?? []).map((card) => [card.id, card])));
  const detailLookups = $derived({ skills: skillCatalog, supports: supportMap });

  const editingSubtitle = $derived.by(() => {
    if (editingSlot === null) return undefined;
    const slot = parsed.slots[editingSlot];
    if (!slot) return undefined;
    const options = (slot.anyOf ?? [slot]).filter(hasRequirement);
    if (!options.length) return undefined;
    return options.map((option) => matcherLabel(cards, option)).join(' or ');
  });

  function applySlots(slots: Requirement[]) {
    query = slots.some(hasRequirement) ? queryText(slots, cards) : '';
  }

  function filterSlot(index: number, key: 'card' | 'style', value: string) {
    const slots: Requirement[] = parsed.error ? [{}, {}, {}] : parsed.slots.map((s) => ({ ...s }));
    const slot = slots[index] ?? {},
      first = slot.anyOf?.[0] ?? slot;

    const matcher =
      key === 'card'
        ? selectionMatcher(cards, value, String(first.style ?? ''))
        : { ...first, style: value ? Number(value) : undefined };

    const choices = [matcher, ...(slot.anyOf?.slice(1) ?? [])].filter(hasRequirement);
    slots[index] = choices.length > 1 ? { anyOf: choices } : (choices[0] ?? {});
    applySlots(slots);
  }

  function openSlotDetails(index: 0 | 1 | 2) {
    onensurecatalogs?.();
    editingSlot = index;
    dialogOpen = true;
  }

  function applySlotDetails(next: DetailFilter[]) {
    if (editingSlot === null) return;
    const updated: SlotDetailsTuple = [slotDetails[0], slotDetails[1], slotDetails[2]];
    updated[editingSlot] = next;
    slotDetails = updated;
  }

  function removeSlotDetail(slotIndex: 0 | 1 | 2, detailIndex: number) {
    const updated: SlotDetailsTuple = [slotDetails[0], slotDetails[1], slotDetails[2]];
    updated[slotIndex] = updated[slotIndex].filter((_, index) => index !== detailIndex);
    slotDetails = updated;
  }

  onMount(() => {
    const narrow = matchMedia('(max-width:1050px)');
    const adapt = () => (filtersOpen = !narrow.matches || hasResettableState);
    adapt();
    narrow.addEventListener('change', adapt);
    return () => narrow.removeEventListener('change', adapt);
  });

  $effect(() => {
    if (query || slotDetails.some((list) => list.length > 0) || detailExclusions.length > 0) {
      filtersOpen = true;
    }
  });
</script>

<section class="filter-panel">
  <div class="filter-heading">
    <button
      type="button"
      class="filter-toggle"
      aria-label="Lineup filters"
      aria-expanded={filtersOpen}
      aria-controls="cm-lineup-filters"
      onclick={() => (filtersOpen = !filtersOpen)}
    >
      <Icon
        name="tune"
        size={16}
      />
      <strong>Lineup filters</strong>
      {#if activeFilters}
        <span class="filter-count">{activeFilters} active</span>
      {/if}
      <span
        class="filter-chevron"
        class:open={filtersOpen}
      >
        <Icon
          name="chevron"
          size={14}
        />
      </span>
    </button>
    <span class="filter-note">Match runners in any order</span>
    <Button
      variant="secondary"
      size="sm"
      disabled={!hasResettableState}
      onclick={onreset}
    >
      Reset
    </Button>
  </div>
  <div
    id="cm-lineup-filters"
    hidden={!filtersOpen}
  >
    <div
      class="filter-columns"
      aria-hidden="true"
    >
      <span></span>
      <div>
        <span>Runner / outfit</span>
        <span>Running style</span>
        <span>Build</span>
      </div>
    </div>
    <div class="filters">
      {#each [0, 1, 2] as const as index}
        {@const first = parsed.slots[index]?.anyOf?.[0] ?? parsed.slots[index] ?? {}}
        {@const details = slotDetails[index]}
        {@const slotActive = hasRequirement(parsed.slots[index] ?? {}) || details.length > 0}
        <div
          class="filter-slot-wrap"
          class:active={slotActive}
        >
          <div
            class="filter-slot"
            role="group"
            aria-label={'Runner ' + (index + 1) + ' filter'}
            class:active={slotActive}
          >
            <span class="slot-number">Runner {index + 1}</span>
            <div class="slot-controls">
              <Combobox
                id={'cm-filter-card-' + index}
                label={'Runner ' + (index + 1) + ' Uma'}
                hideLabel
                placeholder="Any Uma"
                prefixIcon="search"
                emptyValue=""
                value={matcherValue(first)}
                options={umaChoices}
                onchange={(v) => filterSlot(index, 'card', v)}
              />
              <SelectField
                id={'cm-filter-style-' + index}
                label={'Teammate ' + (index + 1) + ' style'}
                hideLabel
                value={String(first.style ?? '')}
                onchange={(v) => filterSlot(index, 'style', v)}
                options={styleChoices}
              />
              <Button
                size="sm"
                icon="tune"
                variant={details.length ? 'primary' : 'secondary'}
                ariaLabel={details.length
                  ? `Runner ${index + 1} details (${details.length} active)`
                  : `Runner ${index + 1} details`}
                onclick={() => openSlotDetails(index)}
              >
                <span class="details-button-label">
                  Details{#if details.length}
                    {' (' + details.length + ')'}
                  {/if}
                </span>
                {#if details.length}
                  <span
                    class="details-button-count"
                    aria-hidden="true"
                  >
                    {details.length}
                  </span>
                {/if}
              </Button>
            </div>
          </div>
          {#if details.length}
            <ul
              class="slot-detail-chips"
              aria-label={'Runner ' + (index + 1) + ' build filters'}
            >
              {#each details as filter, detailIndex}
                {@const text = formatDetailFilter(filter, detailLookups)}
                <li>
                  <button
                    type="button"
                    class="detail-chip-edit"
                    onclick={() => openSlotDetails(index)}
                  >
                    {text}
                  </button>
                  <IconButton
                    icon="close"
                    size="sm"
                    label={`Remove Runner ${index + 1} filter ${text}`}
                    onclick={() => removeSlotDetail(index, detailIndex)}
                  />
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {/each}
    </div>
    <CmArchetypeRules
      {cards}
      {colors}
      {parsed}
      runnerChoices={umaChoices}
      bind:detailExclusions
      {skillCatalog}
      {releasedSkillIds}
      {supportCards}
      {skillCatalogError}
      {supportCatalogError}
      {onensurecatalogs}
      onapply={applySlots}
    />
    {#if parsed.error}
      <p role="alert">{parsed.error}</p>
    {/if}
  </div>
</section>

<CmSlotDetailsDialog
  bind:open={dialogOpen}
  title={editingSlot === null ? 'Runner details' : `Runner ${editingSlot + 1} details`}
  subtitle={editingSubtitle}
  details={editingSlot === null ? [] : slotDetails[editingSlot]}
  {skillCatalog}
  {releasedSkillIds}
  {supportCards}
  {skillCatalogError}
  {supportCatalogError}
  onapply={applySlotDetails}
  onclose={() => (editingSlot = null)}
/>

<style>
  @import '../archetype-text.css';
  @import './cm-archetype-filters.css';
</style>
