<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import type {
    CharacterPickerOption,
    SupportCardPickerOption
  } from '@/components/pickers/picker-types';
  import { factorOptions } from '@/lib/game-data/factors/factors';
  import type {
    InheritanceFilterMode,
    InheritanceSearchFilters
  } from '@/lib/inheritance/search/inheritance-search';
  import type { UqlValidation } from '@/lib/inheritance/uql/uql';
  import { buildActiveDatabaseFilters } from './database-active-filters';

  interface Props {
    filters: InheritanceSearchFilters;
    filterMode: InheritanceFilterMode;
    uqlState: UqlValidation['state'];
    characterOptions: Pick<CharacterPickerOption, 'id' | 'name'>[];
    supportOptions: SupportCardPickerOption[];
    legacyName?: string;
    sharedLegacyLabel?: string;
    includeMaxFollowers: boolean;
    onclear: () => void;
    onclearlegacy: () => void;
    onchange: () => void;
  }

  let {
    filters = $bindable(),
    filterMode,
    uqlState,
    characterOptions,
    supportOptions,
    legacyName,
    sharedLegacyLabel,
    includeMaxFollowers = $bindable(),
    onclear,
    onclearlegacy,
    onchange
  }: Props = $props();

  const factorLabels = $derived(new Map(factorOptions().map((factor) => [factor.id, factor.text])));

  const activeFilterViews = $derived(
    buildActiveDatabaseFilters({
      filters,
      filterMode,
      uqlState,
      characterOptions,
      supportOptions,
      factorLabels,
      legacyName,
      sharedLegacyLabel,
      includeMaxFollowers,
      onclear,
      onclearlegacy,
      onclearmaxfollowers: () => {
        includeMaxFollowers = false;
        filters.maxFollowerNum = 999;
      }
    })
  );
</script>

{#if activeFilterViews.length}
  <section
    class="active-filters"
    aria-label="Active filters"
  >
    <div class="active-filters-inner">
      <strong>Active Filters:</strong>
      <div class="active-filter-chips">
        {#each activeFilterViews as chip (chip.id)}
          <button
            type="button"
            data-tone={chip.tone}
            onclick={() => {
              chip.remove();
              onchange();
            }}
          >
            <span>{chip.label}</span>
            <Icon
              name="close"
              size={15}
            />
          </button>
        {/each}
      </div>
      <button
        class="clear-current"
        type="button"
        onclick={onclear}
      >
        <Icon
          name="filter"
          size={15}
        />
        <span>Clear current</span>
      </button>
    </div>
  </section>
{/if}

<style>
  .active-filters {
    margin-top: 8px;
    padding: 10px 14px;
    border: 1.5px solid var(--border-primary);
    border-radius: var(--radius-sm);
    background: var(--surface-1);
  }
  .active-filters-inner {
    min-width: 0;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: 8px 10px;
  }
  .active-filters-inner > strong {
    padding-top: 5px;
    color: var(--text-secondary);
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
  }
  .active-filter-chips {
    min-width: 0;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    overflow: hidden;
  }
  .active-filter-chips button {
    max-width: 100%;
    min-width: 0;
    min-height: 28px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border: 1px solid transparent;
    border-radius: 14px;
    background: rgb(158 158 158/0.15);
    color: var(--text-secondary);
    cursor: pointer;
    font-size: 13px;
    font-weight: 500;
  }
  .active-filter-chips button:hover {
    filter: brightness(1.15);
  }
  .active-filter-chips button span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .active-filter-chips button :global(svg) {
    flex: 0 0 auto;
    opacity: 0.7;
  }
  .active-filter-chips button[data-tone='blue'] {
    border-color: rgb(33 150 243/0.3);
    background: rgb(33 150 243/0.15);
    color: var(--accent-primary);
  }
  .active-filter-chips button[data-tone='pink'] {
    border-color: rgb(233 30 99/0.3);
    background: rgb(233 30 99/0.15);
    color: var(--color-pink);
  }
  .active-filter-chips button[data-tone='green'] {
    border-color: rgb(76 175 80/0.3);
    background: rgb(76 175 80/0.15);
    color: var(--accent-secondary);
  }
  .active-filter-chips button[data-tone='white'] {
    border-color: var(--border-secondary);
    background: var(--surface-3);
    color: var(--text-primary);
  }
  .active-filter-chips button[data-tone='optional'] {
    border-color: var(--border-secondary);
    background: var(--surface-2);
    color: var(--text-secondary);
  }
  .active-filter-chips button[data-tone='character'] {
    border-color: rgb(255 193 7/0.3);
    background: rgb(255 193 7/0.15);
    color: var(--accent-warning);
  }
  .active-filter-chips button[data-tone='exclude'] {
    border-color: rgb(244 67 54/0.3);
    background: rgb(244 67 54/0.15);
    color: var(--accent-error);
  }
  .active-filter-chips button[data-tone='support'] {
    border-color: rgb(156 39 176/0.3);
    background: rgb(156 39 176/0.15);
    color: var(--accent-purple);
  }
  .clear-current {
    height: 28px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 0 9px;
    border: 1px solid rgb(239 83 80/0.28);
    border-radius: var(--radius-xs);
    background: rgb(244 67 54/0.08);
    color: var(--accent-error);
    cursor: pointer;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
  }
  @media (max-width: 600px) {
    .active-filters {
      padding: 10px;
    }
    .active-filters-inner {
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
    }
    .active-filters-inner > strong {
      grid-column: 1;
    }
    .active-filter-chips {
      grid-column: 1/-1;
    }
    .clear-current {
      grid-column: 2;
      grid-row: 1;
    }
    .active-filter-chips button {
      min-height: 32px;
      padding-inline: 8px;
      font-size: 11px;
    }
  }
</style>
