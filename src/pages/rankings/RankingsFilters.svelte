<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import type { RankingTab } from '@/pages/clubs/community-types';
  import type { CharacterData } from '@/lib/game-data/characters';
  import RankingsUmaSelect from './RankingsUmaSelect.svelte';
  import { months, umaSortOptions } from './rankings-options';

  interface Props {
    tab: RankingTab;
    search: string;
    month: string;
    year: string;
    alltimeSort: string;
    gainsSort: string;
    umaSort: string;
    cardId: number | undefined;
    characters: Map<number, CharacterData>;
    charactersError: string;
    oncharactersretry: () => void;
    years: { value: string; label: string }[];
    onsearch: () => void;
    onfilterchange: () => void;
    onclear: () => void;
  }

  let {
    tab,
    search = $bindable(),
    month = $bindable(),
    year = $bindable(),
    alltimeSort = $bindable(),
    gainsSort = $bindable(),
    umaSort = $bindable(),
    cardId = $bindable(),
    characters,
    charactersError,
    oncharactersretry,
    years,
    onsearch,
    onfilterchange,
    onclear
  }: Props = $props();
</script>

<section class="filters">
  <div class="search">
    <TextField
      id="ranking-search"
      label="Search trainers or clubs"
      hideLabel
      type="search"
      prefixIcon="search"
      placeholder="Name or club"
      bind:value={search}
      oninput={onsearch}
    />
    {#if search}
      <Button
        variant="toolbar"
        size="sm"
        icon="close"
        title="Clear search"
        ariaLabel="Clear"
        onclick={onclear}
      />
    {/if}
  </div>
  <div class="period-filters">
    {#if tab === 'monthly'}
      <SelectField
        id="ranking-month"
        label="Month"
        hideLabel
        prefixIcon="calendar"
        options={months}
        bind:value={month}
        onchange={onfilterchange}
      />
      <SelectField
        id="ranking-year"
        label="Year"
        hideLabel
        options={years}
        bind:value={year}
        onchange={onfilterchange}
      />
    {:else if tab === 'alltime'}
      <SelectField
        id="ranking-alltime-sort"
        label="Rank by"
        hideLabel
        prefixIcon="sort"
        options={[
          { value: 'avg_month', label: 'Avg/Month' },
          { value: 'total_fans', label: 'Total Fans' },
          { value: 'total_gain', label: 'Total Gain' },
          { value: 'avg_day', label: 'Avg/Day' },
          { value: 'avg_week', label: 'Avg/Week' }
        ]}
        bind:value={alltimeSort}
        onchange={onfilterchange}
      />
    {:else if tab === 'umas'}
      <RankingsUmaSelect
        bind:cardId
        {characters}
        error={charactersError}
        onretry={oncharactersretry}
        onchange={onfilterchange}
      />
      <SelectField
        id="ranking-uma-sort"
        label="Rank by"
        hideLabel
        prefixIcon="sort"
        options={umaSortOptions}
        bind:value={umaSort}
        onchange={onfilterchange}
      />
    {:else}
      <SelectField
        id="ranking-gains-sort"
        label="Rank by"
        hideLabel
        prefixIcon="sort"
        options={[
          { value: 'gain_3d', label: '3-Day Gain' },
          { value: 'gain_7d', label: '7-Day Gain' },
          { value: 'gain_30d', label: '30-Day Gain' }
        ]}
        bind:value={gainsSort}
        onchange={onfilterchange}
      />
    {/if}
  </div>
</section>

<style>
  .filters,
  .search,
  .period-filters {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }
  .search,
  .search :global(.field) {
    flex: 1;
  }
  .search :global(input) {
    text-overflow: ellipsis;
  }
  .period-filters {
    flex-shrink: 0;
  }
  .period-filters :global(.field) {
    width: 164px;
  }
  .period-filters :global(.field + .field) {
    width: 104px;
  }
  @media (max-width: 768px) {
    .filters {
      flex-direction: column;
      align-items: stretch;
      gap: var(--space-1);
    }
    .period-filters {
      display: grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      gap: var(--space-1);
    }
    .period-filters :global(.field),
    .period-filters :global(.field + .field) {
      width: 100%;
    }
  }
</style>
