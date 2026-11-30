<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import SkillChip from './SkillChip.svelte';

  type SkillChipProps = ComponentProps<typeof SkillChip>;

  interface Props {
    /** Whether a build gains the skill, loses it, or keeps it at another level. */
    change: 'added' | 'removed' | 'changed';
    name: string;
    icon?: string;
    rarity?: SkillChipProps['rarity'];
    level?: SkillChipProps['level'];
    /** Said after the skill, such as how often it fired. */
    note?: string;
  }

  let { change, name, icon, rarity, level, note }: Props = $props();

  const CHANGES = {
    added: { sign: '+', word: 'Added' },
    removed: { sign: '−', word: 'Removed' },
    changed: { sign: '', word: 'Changed' }
  } as const;
</script>

<span
  class="skill-change {change}"
  title={CHANGES[change].word + ' ' + name}
>
  {#if CHANGES[change].sign}
    <b aria-hidden="true">{CHANGES[change].sign}</b>
  {/if}
  <span class="sr-only">{CHANGES[change].word}</span>
  <SkillChip
    {name}
    {icon}
    {rarity}
    {level}
    variant="row"
  />
  {#if note}
    <small>{note}</small>
  {/if}
</span>

<style>
  .skill-change {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    min-height: 22px;
    padding: 1px 7px 1px 5px;
    border-radius: var(--radius-sm);
    font-size: 11px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
    white-space: nowrap;
  }
  .added {
    background: rgb(var(--accent-success-rgb) / 0.12);
    color: var(--accent-success);
  }
  .removed {
    background: var(--color-danger-soft);
    color: var(--color-danger);
  }
  .changed {
    background: color-mix(in srgb, var(--accent-primary) 11%, transparent);
    color: var(--text-primary);
  }
  b {
    flex: none;
    font-size: 12px;
    line-height: 1;
  }
  small {
    flex: none;
    color: var(--text-secondary);
    font-size: 10px;
    font-weight: 500;
  }
  .skill-change :global(.skill-chip.row) {
    min-width: 0;
    min-height: 18px;
    font-size: 11px;
  }
  .skill-change :global(.skill-chip.row img) {
    width: 18px;
    height: 18px;
  }
  .skill-change :global(.skill-chip.row .skill-body),
  .skill-change :global(.skill-chip.row.with-icon .skill-body) {
    padding: 0 0 0 4px;
  }
  .removed :global(.skill-chip.row img) {
    opacity: 0.55;
  }
  .removed :global(.skill-chip.row .skill-name) {
    color: var(--text-secondary);
    text-decoration: line-through;
  }
</style>
