<script lang="ts">
  import { createTextMeasure } from '@/components/navigation/phone-tab-strip';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { skillChipRarity } from '../career-setup-state';
  import { visibleNames } from './library-items';

  interface Props {
    names: string[];
    catalog?: ReadonlyMap<number, SkillData> | null;
  }

  let { names, catalog = null }: Props = $props();

  let root = $state<HTMLSpanElement>();
  let width = $state(0);
  const measure = $derived(root && createTextMeasure(root));

  function normalize(value: string): string {
    return value.normalize('NFKC').trim().toLowerCase();
  }

  const rarityByName = $derived.by(() => {
    const map = new Map<string, string>();
    if (!catalog) return map;
    for (const skill of catalog.values()) {
      if (!skill.name) continue;
      map.set(normalize(skill.name), skillChipRarity(skill));
    }
    return map;
  });

  const fitting = $derived.by(() => {
    if (!root || !width) return { items: names, remaining: 0 };

    const fontSize = parseFloat(getComputedStyle(root).fontSize);
    const result = visibleNames(names, width, (text) => {
      const count = text.split(', ').length;
      const measured = measure?.(text, fontSize) ?? text.length * fontSize * 0.56;
      return measured + count * 10;
    });
    const shownCount = Math.max(1, names.length - result.remaining);
    return { items: names.slice(0, shownCount), remaining: result.remaining };
  });

  function rarityOf(label: string): string {
    const clean = label.includes(' / ') ? label.slice(label.indexOf(' / ') + 3) : label;
    return rarityByName.get(normalize(clean)) ?? 'normal';
  }
</script>

<span
  class="sample"
  bind:this={root}
  bind:clientWidth={width}
  title={names.join(', ')}
>
  {#each fitting.items as name (name)}
    <span class={'pill pill--' + rarityOf(name)}>{name}</span>
  {/each}
  {#if fitting.remaining}
    <span class="more">+{fitting.remaining}</span>
  {/if}
</span>

<style>
  .sample {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 2px;
    overflow: hidden;
  }
  .pill {
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: var(--bg-tertiary);
    color: var(--text-secondary);
    font-size: var(--font-xs);
    font-weight: 500;
    line-height: 1.25;
  }
  .pill--gold {
    background: color-mix(in srgb, var(--accent-warning) 16%, transparent);
    color: var(--accent-warning);
  }
  .pill--evolved {
    background: color-mix(in srgb, var(--accent-pink) 16%, transparent);
    color: var(--accent-pink);
  }
  .pill--unique-inherited,
  .pill--unique-main {
    background: color-mix(in srgb, var(--accent-purple) 16%, transparent);
    color: var(--accent-purple);
  }
  .more {
    flex: none;
    color: var(--color-accent);
    font-size: var(--font-xs);
    font-weight: 600;
  }
</style>
