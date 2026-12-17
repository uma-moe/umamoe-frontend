<script lang="ts">
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import {
    matchesVeteranFactor,
    veteranFactorTotals,
    veteranFactors,
    type FactorScope,
    type ResolvedVeteranFactor,
    type VeteranFactorFilter
  } from '@/lib/profile/veterans/profile-veterans';
  import type { VeteranQueryMatch } from '@/lib/profile/veterans/profile-veteran-query';
  import type { ProfileVeteran } from '../profile-repository';
  import { sparkScopeLabel } from './roster/roster-options';

  let {
    veteran,
    items,
    id,
    source = 'family',
    expanded = false,
    layout = 'wrap',
    selectedFactors = [],
    queryMatches = [],
    onfactor,
    onmore
  }: {
    veteran: ProfileVeteran;
    items: Array<ResolvedVeteranFactor & { ownStars?: number }>;
    id?: string;
    source?: 'family' | 'parent' | 'p1' | 'p2';
    expanded?: boolean;
    /** `rows` lines the sparks up in equal columns, like the card's learned skills. */
    layout?: 'wrap' | 'rows';
    selectedFactors?: VeteranFactorFilter[];
    queryMatches?: VeteranQueryMatch[];
    onfactor?: (filter: VeteranFactorFilter) => void;
    onmore?: () => void;
  } = $props();

  const sourceLabel = $derived(
    { family: 'family total', parent: 'Own', p1: 'P1', p2: 'P2' }[source]
  );

  const white = $derived(items.filter((factor) => factor.tone === 'white'));

  const otherMatches = $derived.by(() => {
    const groups: { scope: FactorScope; total: boolean; filters: VeteranFactorFilter[] }[] = [];

    for (const filter of selectedFactors) {
      if (matchesSource(filter)) continue;

      const { scope } = filter;
      const total = filter.mode === 'total';
      const group = groups.find((item) => item.scope === scope && item.total === total);
      if (group) group.filters.push(filter);
      else groups.push({ scope, total, filters: [filter] });
    }

    return groups.map(({ scope, total, filters }) => {
      const items = total ? veteranFactorTotals(veteran, scope) : veteranFactors(veteran, scope);

      return {
        label: sparkScopeLabel(scope, total ? 'total' : 'minimum'),
        factors: items.filter((factor) =>
          filters.some((filter) => matchesVeteranFactor(filter, factor))
        )
      };
    });
  });

  function matchesSource(filter: VeteranFactorFilter) {
    if (filter.scope !== source) return false;

    return source !== 'family' || filter.mode === 'total';
  }

  function matched(factor: ResolvedVeteranFactor) {
    return (
      selectedFactors.some(
        (filter) => matchesSource(filter) && matchesVeteranFactor(filter, factor)
      ) || queryMatches.some((match) => match.factor?.id === factor.id && match.factor.level > 0)
    );
  }
</script>

<div
  class="spark-groups"
  class:rows={layout === 'rows'}
  {id}
>
  {#each ['blue', 'pink', 'green', 'white'] as tone}
    {@const group = items.filter(
      (factor) =>
        factor.tone === tone &&
        (expanded || tone !== 'white' || white.length <= 3 || matched(factor))
    )}
    {#if group.length}
      <div
        class="spark-group"
        data-tone={tone}
      >
        {#each group as factor}
          {@const isMatch = matched(factor)}
          {#snippet spark()}
            <SparkItem
              matched={isMatch}
              name={factor.name}
              level={factor.level}
              tone={factor.tone}
              mainStars={factor.ownStars ?? 0}
              compact
            />
          {/snippet}
          {#if onfactor}
            <button
              class="spark-filter"
              class:matched={isMatch}
              aria-label={`Filter by ${factor.name}: ${factor.level} stars (${sourceLabel})`}
              onclick={() =>
                onfactor?.({
                  factorId: factor.id,
                  minLevel: factor.level,
                  scope: source,
                  mode: 'total'
                })}
            >
              {@render spark()}
            </button>
          {:else}
            <span class="spark-filter">{@render spark()}</span>
          {/if}
        {/each}
      </div>
    {/if}
  {/each}
  {#if white.length > 3 && !expanded}
    {#snippet count()}
      <span class="white-count">
        <span aria-hidden="true">★</span>
        <strong>{white.length}</strong>
        white
      </span>
    {/snippet}
    {#if onmore}
      <button
        class="spark-filter white-more"
        aria-label={`View all ${white.length} white sparks`}
        onclick={onmore}
      >
        {@render count()}
      </button>
    {:else}
      {@render count()}
    {/if}
  {/if}
</div>

{#each otherMatches as { label, factors }}
  {#if factors.length}
    <div
      class="scope-matches"
      role="group"
      aria-label={label}
    >
      <span>{label}</span>
      {#each factors as factor}
        <SparkItem
          name={factor.name}
          level={factor.level}
          tone={factor.tone}
          matched
          compact
        />
      {/each}
    </div>
  {/if}
{/each}

<style>
  .spark-groups,
  .spark-group,
  .scope-matches {
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .scope-matches {
    align-items: center;
    color: var(--color-text-muted);
    font-size: 11px;
  }
  .spark-group[data-tone='white'] {
    flex-basis: 100%;
  }
  /* One grid for every tone keeps the columns full instead of leaving a gap after each colour. */
  .rows {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 3px 4px;
  }
  /* Same column breakpoint as the veteran card's learned skills, so both lists line up. */
  @container veteran-card (min-width: 544px) {
    .rows {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }
  .rows .spark-group {
    display: contents;
  }
  .rows .spark-filter {
    min-width: 0;
    align-items: stretch;
  }
  .rows .spark-filter :global(.spark) {
    width: 100%;
    min-height: 24px;
    padding-block: 3px;
    border-radius: 6px;
  }
  /* A wrapped name would make its row taller than its neighbours; the chip's title keeps the full name. */
  .rows .spark-filter :global(.name) {
    flex: 1;
    overflow: hidden;
    white-space: nowrap;
  }
  .rows > .white-count,
  .rows > .white-more {
    grid-column: 1 / -1;
    justify-self: start;
  }
  .spark-filter {
    max-width: 100%;
    display: flex;
    align-items: center;
    min-height: 24px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
  }
  .spark-filter:not(button) {
    cursor: default;
  }
  .spark-filter :global(.name) {
    white-space: normal;
    overflow: visible;
    overflow-wrap: anywhere;
    line-height: 1.2;
  }
  .spark-filter:hover :global(.spark) {
    border-color: var(--spark-border-color, currentColor);
  }
  .white-count {
    display: inline-flex;
    align-items: center;
    align-self: center;
    gap: 3px;
    padding: 2px 4px;
    border: 1px solid rgb(158 158 158 / 0.5);
    border-radius: var(--radius-xs);
    color: var(--spark-white-text);
    background: rgb(158 158 158 / 0.15);
    font-size: 11px;
    font-weight: 500;
    line-height: 1.2;
    white-space: nowrap;
  }
  .white-count strong {
    font-weight: 600;
  }
  button.spark-filter:hover .white-count {
    border-color: currentColor;
  }
  button:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 1px;
  }
</style>
