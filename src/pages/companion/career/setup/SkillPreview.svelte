<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import Button from '@/components/controls/Button.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { skillChipRarity } from './career-setup-state';
  import SkillInspection from './SkillInspection.svelte';

  interface Props {
    label: string;
    showAll?: boolean;
    points?: number | null;
    onremove?: (id: number) => void;
    overview?: boolean;
    ids: readonly number[];
    catalog: ReadonlyMap<number, SkillData> | null;
  }

  let {
    label,
    ids,
    catalog,
    points,
    onremove,
    showAll = false,
    overview = false
  }: Props = $props();

  let width = $state(0);
  let expanded = $state(false);

  const limit = $derived(Math.max(3, 2 * Math.floor(width / 144)));
  const collapsible = $derived(!showAll && !onremove && ids.length > limit);
  const expansionLabel = $derived(expanded ? 'Show less' : 'Show all ' + ids.length);
  const visible = $derived(collapsible && !expanded ? ids.slice(0, limit) : ids);
</script>

{#if ids.length}
  <section
    aria-label={label}
    class:plain={!onremove && !overview}
    class:overview
  >
    <header
      class:core={label.startsWith(skillTier.core)}
      class:good={label === skillTier.bonus}
      class:skip={label === skillTier.block}
    >
      <strong>{!overview && label === `${skillTier.core} skills` ? skillTier.core : label}</strong>
      <span>{ids.length}</span>
      {#if points != null}
        <SkillPoints value={points} />
      {/if}
      {#if collapsible}
        <Button
          variant="ghost"
          size="sm"
          ariaExpanded={expanded}
          onclick={() => (expanded = !expanded)}
        >
          {expansionLabel}
        </Button>
      {/if}
    </header>
    <div
      class="skills"
      bind:clientWidth={width}
    >
      {#each visible as id (id)}
        {@const skill = catalog?.get(id)}
        {@const name = skill?.name ?? 'Skill ' + id}
        <div
          class="entry"
          class:editable={Boolean(onremove)}
          title={name}
        >
          {#if skill}
            <InspectPopover label={'Inspect ' + name}>
              {#snippet trigger()}
                <span class="sr-only">{name}</span>
              {/snippet}
              {#snippet children()}
                <SkillInspection
                  {skill}
                  {catalog}
                />
              {/snippet}
            </InspectPopover>
          {/if}
          <SkillChip
            {name}
            icon={skill ? skillIcon(skill.icon) : undefined}
            rarity={skill ? skillChipRarity(skill) : 'normal'}
            compact
            onremove={onremove ? () => onremove?.(id) : undefined}
          />
        </div>
      {/each}
    </div>
  </section>
{/if}

<style>
  @import './skill-preview.css';
</style>
