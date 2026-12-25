<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import { factorImage } from '@/lib/game-data/factors/factors';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { skillChipRarity } from './career-setup-state';
  import SkillInspection from './SkillInspection.svelte';
  import type { SetupTargetCoverageItem, SetupTargetCoverageSummary } from './setup-coverage';

  interface Props {
    coverage: SetupTargetCoverageSummary;
    catalog?: ReadonlyMap<number, SkillData> | null;
  }

  let { coverage, catalog = null }: Props = $props();

  const listId = $props.id();
  const previewLimit = 6;
  let expanded = $state(false);
  const missing = $derived(coverage.uncoveredItems);
  const incomplete = $derived(
    coverage.deckDataMissing || coverage.parentDataMissing || coverage.eventDataMissing
  );
  const visible = $derived(expanded ? missing : missing.slice(0, previewLimit));

  function normalizeName(name: string): string {
    return name.normalize('NFKC').trim().toLowerCase();
  }

  const skillByName = $derived.by(() => {
    const map = new Map<string, SkillData>();
    if (!catalog) return map;
    for (const skill of catalog.values()) {
      if (!skill.name) continue;
      const key = normalizeName(skill.name);
      if (!map.has(key)) map.set(key, skill);
    }
    return map;
  });

  function resolveMissingSkill(item: SetupTargetCoverageItem): {
    skill: SkillData | undefined;
    icon: string | undefined;
  } {
    const factorId = item.key.startsWith('factor:') ? Number(item.key.slice(7)) : null;
    const skill =
      (item.skillId !== null ? catalog?.get(item.skillId) : undefined) ??
      skillByName.get(normalizeName(item.label));
    if (skill) return { skill, icon: skillIcon(skill.icon) };

    return { skill, icon: factorId === null ? undefined : factorImage(factorId) };
  }
</script>

<section
  class="coverage"
  aria-label="Target skill coverage"
>
  <header>
    <h4>
      {#if missing.length}
        {incomplete ? 'Unconfirmed sources' : 'Missing sources'}
      {:else if incomplete && coverage.coveredCount < coverage.totalCount}
        Partial source data
      {:else}
        All targets have a source
      {/if}
    </h4>
    {#if missing.length > previewLimit}
      <Button
        variant="ghost"
        size="sm"
        ariaControls={listId}
        ariaLabel={expanded ? 'Show less (skills)' : 'Show all ' + missing.length + ' skills'}
        ariaExpanded={expanded}
        onclick={() => (expanded = !expanded)}
      >
        {expanded ? 'Show less' : 'Show all ' + missing.length}
      </Button>
    {/if}
  </header>
  {#if missing.length}
    <ul
      id={listId}
      class="grid missing"
    >
      {#each visible as item (item.key)}
        {@const resolved = resolveMissingSkill(item)}
        {@const skill = resolved.skill}
        {@const rarity = skill ? skillChipRarity(skill) : 'normal'}
        <li>
          {#if skill}
            <InspectPopover label={'Inspect ' + item.label}>
              {#snippet trigger()}
                <SkillChip
                  name={item.label}
                  icon={resolved.icon}
                  {rarity}
                  compact
                  fill
                />
              {/snippet}
              {#snippet children()}
                <SkillInspection
                  {skill}
                  {catalog}
                />
              {/snippet}
            </InspectPopover>
          {:else}
            <SkillChip
              name={item.label}
              icon={resolved.icon}
              {rarity}
              compact
              fill
            />
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  @import './deck-skill-coverage.css';
</style>
