<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import type {
    ActiveCareerSetupSnapshot,
    ActiveSetupStatTargetProgress
  } from '../setup/setup-library';

  interface Props {
    setup: ActiveCareerSetupSnapshot;
    statProgress: { items: ActiveSetupStatTargetProgress[] } | null;
    plannedRaceCount: number;
    canEdit: boolean;
    onedit: () => void;
    onclear: () => void;
  }

  let { setup, statProgress, plannedRaceCount, canEdit, onedit, onclear }: Props = $props();

  function plannedRaceLabel(count: number): string {
    return `${count} planned ${count === 1 ? 'race' : 'races'}`;
  }
</script>

<div
  class="career-active-setup-strip"
  aria-label="Active Career Setup"
>
  <div class="active-setup-identity">
    <span class="active-setup-tag">Setup</span>
    <strong class="active-setup-name">{setup.name}</strong>
  </div>
  <div class="active-setup-progress">
    {#if statProgress}
      {#each statProgress.items as stat (stat.key)}
        <span
          class="active-setup-stat"
          class:is-met={stat.met}
          title={`${stat.label}: ${stat.current} / ${stat.target}`}
        >
          <span class="active-setup-stat-key">{stat.label}</span>
          <span class="active-setup-stat-val">{stat.current}/{stat.target}</span>
        </span>
      {/each}
    {/if}
    {#if plannedRaceCount > 0}
      <span class="active-setup-meta">
        {plannedRaceLabel(plannedRaceCount)}
      </span>
    {:else if setup.skillsLabel}
      <span class="active-setup-meta">{setup.skillsLabel}</span>
    {:else if setup.parentsLabel}
      <span class="active-setup-meta">{setup.parentsLabel}</span>
    {/if}
  </div>
  <div class="active-setup-actions">
    {#if canEdit}
      <Button
        variant="ghost"
        size="sm"
        onclick={onedit}
      >
        Edit
      </Button>
    {/if}
    <Button
      variant="ghost"
      size="sm"
      onclick={onclear}
    >
      Clear
    </Button>
  </div>
</div>

<style>
  @import './career-active-setup-strip.css';
</style>
