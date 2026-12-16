<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import FilterChip from '@/components/filters/FilterChip.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import { SHOP_FILTER_GROUPS, type ShopFilters } from './shop-skill-filters';
  import type { ShopSkillEntry } from './shop-skill-picker';

  let {
    catalog,
    filters,
    onchange
  }: {
    catalog: ShopSkillEntry[];
    filters: ShopFilters;
    onchange: (filters: ShopFilters) => void;
  } = $props();

  const iconFamilies = $derived(new Set(catalog.map((entry) => entry.tags.icon)));

  function toggle(key: keyof ShopFilters, value: string) {
    const selected = new Set(filters[key]);
    if (selected.has(value)) selected.delete(value);
    else selected.add(value);

    onchange({ ...filters, [key]: selected });
  }
</script>

<div class="groups">
  {#each SHOP_FILTER_GROUPS as group (group.key)}
    <div
      class="group"
      class:icons={group.key === 'icon'}
      role="group"
      aria-label={'Filter by ' + group.label.toLowerCase()}
    >
      <span class="label">{group.label}</span>
      <div class="choices">
        {#each group.options as option (option.value)}
          {@const selected = filters[group.key]?.has(option.value) ?? false}
          {#if group.key !== 'icon' || iconFamilies.has(option.value) || selected}
            {#if option.icon}
              <Button
                variant="secondary"
                size="sm"
                ariaPressed={selected}
                ariaLabel={option.label}
                title={option.label}
                onclick={() => toggle(group.key, option.value)}
              >
                <img
                  src={skillIcon(option.icon)}
                  alt=""
                  width="22"
                  height="22"
                />
              </Button>
            {:else}
              <FilterChip
                label={option.label}
                {selected}
                onclick={() => toggle(group.key, option.value)}
              />
            {/if}
          {/if}
        {/each}
      </div>
    </div>
  {/each}
</div>

<style>
  @import './shop-skill-filters.css';
</style>
