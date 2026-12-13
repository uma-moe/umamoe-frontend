<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import { trackName } from '@/lib/game-data/racing/courses';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import {
    loadSkillEffects,
    type SkillEffectAlternative
  } from '@/lib/game-data/skills/skill-effects';
  import SkillFacts from '@/pages/tools/skill-explorer/skill-card/SkillFacts.svelte';
  import { skillEffectDetails } from '@/pages/tools/skill-explorer/skill-card/skill-effects';
  import { describeRequirements } from '@/pages/tools/skill-explorer/skill-card/skill-requirements';
  import { skillPurchaseCost } from '@/pages/tools/skill-explorer/skill-explorer-view';

  interface Props {
    skill: SkillData;
    catalog: ReadonlyMap<number, SkillData> | null;
    metrics?: Snippet;
    children?: Snippet;
  }

  let { skill, catalog, metrics, children }: Props = $props();

  let mechanics = $state.raw<ReadonlyMap<number, SkillEffectAlternative[]>>();

  const requirements = $derived.by(() => {
    const condition = skill.conditions?.trim();
    if (!condition) return [];

    return /[=<>!]/.test(condition) ? describeRequirements(condition, trackName) : [[condition]];
  });

  const effects = $derived.by(() => {
    const details = skillEffectDetails(mechanics?.get(skill.skill_id));
    if (details.length || !skill.effect) return details;

    return [{ effects: [skill.effect], duration: '' }];
  });

  onMount(() => {
    let active = true;
    void loadSkillEffects()
      .then((catalog) => {
        if (active) mechanics = catalog;
      })
      .catch(() => {
        // Offline users can still inspect the effect in the text catalog.
        if (active) mechanics = new Map();
      });

    return () => {
      active = false;
    };
  });
</script>

<div class="inspection">
  <SkillFacts
    name={skill.name}
    image={skillIcon(skill.icon)}
    description={skill.description}
    spCost={catalog ? skillPurchaseCost(skill, catalog) : undefined}
    {effects}
    {requirements}
    {metrics}
  />
  {@render children?.()}
</div>

<style>
  .inspection {
    display: grid;
    gap: var(--space-2);
    white-space: normal;
    text-align: left;
    font-weight: 400;
  }
</style>
