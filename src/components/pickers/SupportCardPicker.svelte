<script lang="ts">
  import type { Snippet } from 'svelte';
  import {
    statIcon,
    statIconByName,
    supportRarityIcon,
    type SupportRarity
  } from '@/lib/game-assets/art-links';
  import Icon from '../Icon.svelte';
  import Dialog from '../overlays/Dialog.svelte';
  import Artwork from '../game/Artwork.svelte';
  import SelectField, { type SelectOption } from '../controls/SelectField.svelte';
  import Banner from '../feedback/Banner.svelte';
  import Button from '../controls/Button.svelte';
  import Spinner from '../feedback/Spinner.svelte';
  import { matchesSupportSearch } from '@/lib/game-data/support-cards/support-card-details';
  import type { SupportCardPickerOption } from './picker-types';
  import { virtualScroll, type VirtualRange } from '@/lib/virtual-scroll';

  interface Props {
    id?: string;
    label?: string;
    options: SupportCardPickerOption[];
    selectedOption?: SupportCardPickerOption;
    value?: string;
    maxVisible?: number;
    compact?: boolean;
    dense?: boolean;
    loading?: boolean;
    error?: string;
    cached?: boolean;
    toolbar?: Snippet;
    filterExtra?: Snippet;
    cardBadge?: Snippet<[SupportCardPickerOption]>;
    cardMeta?: Snippet<[SupportCardPickerOption]>;
    cardTrailing?: Snippet<[SupportCardPickerOption]>;
    cardOverlay?: Snippet<[SupportCardPickerOption]>;
    optionClass?: (option: SupportCardPickerOption) => string;
    optionAriaLabel?: (option: SupportCardPickerOption) => string;
    onclear?: () => void;
    onopen?: () => void;
    onretry?: () => void;
    onselect?: (id: string) => void;
  }

  let {
    id = 'support-card-picker',
    label = 'Select support card',
    options,
    selectedOption,
    value = $bindable(''),
    maxVisible = 8,
    compact = false,
    dense = false,
    loading = false,
    error = '',
    cached = false,
    toolbar,
    filterExtra,
    cardBadge,
    cardMeta,
    cardTrailing,
    cardOverlay,
    optionClass,
    optionAriaLabel,
    onclear,
    onopen,
    onretry,
    onselect
  }: Props = $props();

  let query = $state('');
  let type = $state('All');
  let rarity = $state('All');
  let virtualRange = $state<VirtualRange>({ start: 0, end: 0 });
  let open = $state(false);

  const types: SelectOption[] = [
    'All',
    'Speed',
    'Stamina',
    'Power',
    'Guts',
    'Wit',
    'Friend',
    'Group'
  ].map((entry) => {
    if (entry === 'All') return { value: entry, label: 'All types' };

    return {
      value: entry,
      label: entry,
      image: statIconByName(entry)
    };
  });

  const rarityChoices: SupportRarity[] = ['R', 'SR', 'SSR'];
  const rarities = [
    { value: 'All', label: 'All rarities' },
    ...rarityChoices.map((entry) => ({
      value: entry,
      label: entry,
      image: supportRarityIcon(entry)
    }))
  ];

  const filtered = $derived(
    options.filter((option) => {
      return (
        matchesSupportSearch(
          option.searchText ?? `${option.id} ${option.title} ${option.character ?? ''}`,
          query
        ) &&
        (type === 'All' || option.type === type) &&
        (rarity === 'All' || option.rarity === rarity)
      );
    })
  );

  const selected = $derived(
    options.find((option) => option.id === value) ??
      (selectedOption?.id === value ? selectedOption : undefined)
  );

  function subtitleFor(option: SupportCardPickerOption): string {
    if (!option.character) return '';
    const trimmed = option.title.trim();
    const bracketed = /^\[([^\]]+)\]/.exec(trimmed);
    const cleanTitle = bracketed?.[1]
      ? bracketed[1].trim()
      : trimmed.replace(/^\[|\]$/g, '').trim();
    if (!cleanTitle || option.character.trim().toLowerCase() === cleanTitle.toLowerCase()) {
      return '';
    }
    return cleanTitle;
  }

  function select(cardId: string) {
    value = cardId;
    onselect?.(cardId);
    if (compact) open = false;
  }

  function show() {
    query = '';
    type = 'All';
    rarity = 'All';
    open = true;
    onopen?.();
  }
</script>

{#snippet browser()}
  <div class="tools">
    {#if toolbar}
      {@render toolbar()}
    {/if}
    <div class="tools-row">
      <div class="search">
        <Icon
          name="search"
          size={15}
        />
        <input
          type="text"
          role="searchbox"
          aria-label="Search support cards"
          bind:value={query}
          placeholder="Search support cards..."
        />
        {#if query}
          <button
            type="button"
            aria-label="Clear support search"
            onclick={() => (query = '')}
          >
            <Icon
              name="close"
              size={14}
            />
          </button>
        {/if}
      </div>
      <div class="quick-filters">
        <SelectField
          id={`${id}-type`}
          label="Type"
          hideLabel
          options={types}
          bind:value={type}
        /><SelectField
          id={`${id}-rarity`}
          label="Rarity"
          hideLabel
          options={rarities}
          bind:value={rarity}
        />
      </div>
      {#if filterExtra}
        <div class="tools-extra">
          {@render filterExtra()}
        </div>
      {/if}
    </div>
    {#if loading}
      <div
        class="resource-status"
        role="status"
      >
        <Spinner size={15} />
        <span>
          {cached ? 'Using cached resources while refreshing...' : 'Still fetching resources...'}
        </span>
      </div>
    {/if}
    {#if error}
      <Banner
        tone="danger"
        title={cached ? 'Resource refresh failed' : 'Resource fetch failed'}
      >
        <p class="resource-error">{error}</p>
        {#if onretry}
          <Button
            variant="secondary"
            onclick={onretry}
          >
            Retry support data
          </Button>
        {/if}
      </Banner>
    {/if}
  </div>
  <div
    class="cards"
    class:dense
    role="radiogroup"
    aria-label={label}
    use:virtualScroll={{
      items: filtered,
      key: (option) => option.id,
      root: 'closest',
      estimate: 74,
      onrange: (range) => (virtualRange = range)
    }}
  >
    {#each filtered.slice(virtualRange.start, virtualRange.end) as option, index (option.id)}
      {@const subtitle = subtitleFor(option)}
      {@const extraClass = optionClass?.(option) ?? ''}
      <div
        data-virtual-index={virtualRange.start + index}
        class="card-item {extraClass}"
        class:has-overlay={Boolean(cardOverlay)}
      >
        <button
          type="button"
          role="radio"
          aria-checked={value === option.id}
          aria-label={optionAriaLabel?.(option)}
          class:selected={value === option.id}
          disabled={option.disabled}
          onclick={() => select(option.id)}
        >
          <Artwork
            src={option.image}
            alt=""
            kind="card"
          />
          <span class="card-copy">
            <span class="card-head">
              <strong class="card-name">{option.character || option.title}</strong>
              {#if cardBadge}
                <span class="card-badge">{@render cardBadge(option)}</span>
              {/if}
            </span>
            {#if subtitle}
              <span
                class="card-title"
                title={option.title}
              >
                {subtitle}
              </span>
            {/if}
            <span class="meta">
              <img
                src={supportRarityIcon(option.rarity)}
                alt={option.rarity}
                title={option.rarity}
                width="19"
                height="19"
              />
              <img
                src={statIcon(option.type)}
                alt={`${option.type} support`}
                title={`${option.type} support`}
                width="16"
                height="16"
              />
              {#if cardMeta}
                <span class="card-extra-meta">{@render cardMeta(option)}</span>
              {/if}
              {#if cardTrailing}
                <span class="card-trailing">{@render cardTrailing(option)}</span>
              {:else if value === option.id}
                <span
                  class="selection-check"
                  aria-label="Selected"
                >
                  <Icon
                    name="check"
                    size={13}
                  />
                </span>
              {/if}
            </span>
          </span>
        </button>
        {#if cardOverlay}
          <div class="card-overlay">
            {@render cardOverlay(option)}
          </div>
        {/if}
      </div>
    {:else}
      {#if !loading && !error}
        <p class="empty">No support cards match these filters.</p>
      {/if}
    {/each}
  </div>
{/snippet}

<section
  class="support-picker"
  class:compact
  class:dense
  class:has-selection={Boolean(selected)}
  aria-label={label}
>
  {#if compact}
    <button
      class="compact-trigger"
      class:selected={Boolean(selected)}
      type="button"
      aria-label={selected ? `Change support card ${selected.title}` : label}
      onclick={show}
    >
      <span class="compact-visual">
        {#if selected?.image}
          <img
            src={selected.image}
            alt=""
          />
        {:else}
          <Icon
            name="search"
            size={22}
          />
        {/if}
      </span>
      {#if !selected}
        <span class="compact-copy">
          <strong>Select card</strong>
          <small>Borrow support</small>
        </span>
      {/if}
    </button>
    {#if selected}
      <div class="card-actions">
        <Button
          variant="secondary"
          size="sm"
          ariaLabel="Change support card"
          onclick={show}
        >
          Change
        </Button>{#if onclear}
          <Button
            variant="secondary"
            icon="trash"
            ariaLabel="Clear support"
            size="sm"
            onclick={onclear}
          />
        {/if}
      </div>
    {/if}
    <Dialog
      mobileFill
      id={`${id}-dialog`}
      title="Select Support Card"
      icon="cards"
      bind:open
      maxWidth="900px"
      mobileMaxHeight="calc(100dvh - 32px)"
      contentPadding="12px"
      mobileContentPadding="8px"
    >
      {#if open}
        <div class="dialog-browser">{@render browser()}</div>
      {/if}
    </Dialog>
  {:else}
    {@render browser()}
  {/if}
</section>

<style>
  @import './support-card-picker.css';
</style>
