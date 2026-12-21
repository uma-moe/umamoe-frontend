<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import { dayOptions, scoreOptions, sortOptions, type ActivityQuery } from './activity-query';

  interface Props {
    search: string;
    query: ActivityQuery;
    onsearch: () => void;
    onapply: () => void;
    onclear: () => void;
    children: Snippet;
  }

  let {
    search = $bindable(),
    query = $bindable(),
    onsearch,
    onapply,
    onclear,
    children
  }: Props = $props();

  const hasThresholds = $derived(query.minDays !== '1' || query.minScore !== '0');
  const hasFilters = $derived(
    Boolean(search) ||
      query.sortBy !== 'score' ||
      hasThresholds ||
      query.includeBanned ||
      query.includeAbandoned
  );
</script>

<section
  class="filters"
  aria-label="Activity filters"
>
  <TextField
    id="activity-search"
    label="Search by trainer or club name or ID"
    hideLabel
    prefixIcon="search"
    type="search"
    placeholder="Trainer, club or ID"
    bind:value={search}
    oninput={onsearch}
  />
  <SelectField
    id="activity-sort"
    label="Sort by"
    prefixIcon="sort"
    hideLabel
    options={sortOptions}
    bind:value={query.sortBy}
    onchange={onapply}
  />
  <SelectField
    id="activity-days"
    label="Minimum observed"
    prefixIcon="calendar"
    hideLabel
    options={dayOptions}
    bind:value={query.minDays}
    onchange={onapply}
  />
  <SelectField
    id="activity-score"
    label="Minimum score"
    prefixIcon="gauge"
    hideLabel
    options={scoreOptions}
    bind:value={query.minScore}
    onchange={onapply}
  />

  <div class="filter-footer">
    <div class="statuses">
      <span>Include</span>
      <Checkbox
        id="activity-banned"
        label="Banned/deleted"
        ariaLabel="Include banned or deleted accounts"
        bind:checked={query.includeBanned}
        onchange={onapply}
      />
      <Checkbox
        id="activity-abandoned"
        label="Inactive 14d+"
        ariaLabel="Include accounts inactive for 14 days or more"
        bind:checked={query.includeAbandoned}
        onchange={onapply}
      />
      {#if hasFilters}
        <Button
          size="sm"
          variant="ghost"
          icon="close"
          ariaLabel="Clear filters"
          onclick={onclear}
        >
          Clear
        </Button>
      {/if}
    </div>

    <div
      class="list-meta"
      role="status"
    >
      {@render children()}
    </div>
  </div>
</section>

<style>
  @import './activity-filters.css';
</style>
