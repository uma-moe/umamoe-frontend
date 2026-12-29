<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import type { CareerSkillBadgeData } from '@/pages/companion/career/career-helper';
  import SkillChip from './SkillChip.svelte';

  interface Props {
    skills: CareerSkillBadgeData[];
    tag?: Snippet<[number, string]>;
  }

  let { skills, tag }: Props = $props();

  let open = $state(true);
</script>

<section
  data-part="learned"
  class="sp-learned-panel"
  aria-label="Learned skills"
>
  <button
    type="button"
    class="sp-learned-head"
    aria-expanded={open}
    onclick={() => (open = !open)}
  >
    <span class="sp-learned-label">Learned ({skills.length})</span>
    <span
      class="hint-chevron"
      class:is-open={open}
    >
      <Icon
        name="chevron"
        size={11}
      />
    </span>
  </button>
  {#if open}
    <div class="sp-learned-grid">
      {#each skills as skill, idx (`learned-${skill.skillId}-${idx}`)}
        <span class="sp-learned-item">
          <SkillChip
            name={skill.name}
            icon={skill.icon}
            level={skill.level > 1 ? `Lv.${skill.level}` : undefined}
            rarity={skill.rarity}
            compact
          />
          {@render tag?.(skill.skillId, skill.name)}
        </span>
      {/each}
    </div>
  {/if}
</section>

<style>
  .sp-learned-panel {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--border-subtle);
    background: color-mix(in srgb, var(--surface-2) 45%, transparent);
    min-width: 0;
    flex: none;
  }

  .sp-learned-head {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 3px 6px;
    min-height: 20px;
    border: 0;
    background: color-mix(in srgb, var(--surface-2) 70%, transparent);
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background var(--duration-fast);
  }

  .sp-learned-head:hover {
    background: color-mix(in srgb, var(--surface-3) 75%, transparent);
  }

  .sp-learned-label {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-muted);
    white-space: nowrap;
    flex: none;
  }

  .sp-learned-grid {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 4px;
    padding: 4px 6px 5px;
    max-height: 92px;
    overflow-y: auto;
    scrollbar-width: thin;
    min-width: 0;
  }

  .sp-learned-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    min-width: 0;
  }

  .sp-learned-item :global(.skill-chip) {
    font-size: var(--font-xs);
    min-width: 0;
    min-height: var(--learned-icon-size, 24px);
    align-items: center;
  }

  .sp-learned-item :global(.skill-chip img) {
    width: var(--learned-icon-size, 24px);
    height: var(--learned-icon-size, 24px);
  }

  .sp-learned-item :global(.skill-body) {
    align-items: center;
    min-height: var(--learned-icon-size, 24px);
    padding-block: 0;
  }

  .hint-chevron {
    display: inline-flex;
    align-items: center;
    color: var(--color-text-subtle);
    transform: rotate(-90deg);
    transition: transform var(--duration-fast);
  }

  .hint-chevron.is-open {
    transform: rotate(0deg);
  }
</style>
