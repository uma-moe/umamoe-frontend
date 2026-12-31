<script lang="ts">
  import { fuzzySearch } from '@/lib/fuzzy-search';
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import FilterChip from '@/components/filters/FilterChip.svelte';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import { wantedSkillIds } from './career-draft-pricing';
  import type { CareerPlanSkillTargets } from './career-plan-repository';

  type SkillBucket = keyof CareerPlanSkillTargets;

  interface Props {
    skills: CareerPlanSkillTargets;
  }

  let { skills = $bindable() }: Props = $props();

  const BUCKETS: Array<{ id: SkillBucket; label: string }> = [
    { id: 'needed', label: skillTier.needed },
    { id: 'nice', label: skillTier.nice },
    { id: 'avoid', label: skillTier.avoid }
  ];
  const MAX_RESULTS = 8;

  let catalog = $state.raw<Map<number, SkillData> | null>(null);
  let catalogError = $state('');
  let query = $state('');

  const pickedIds = $derived(new Set([...skills.needed, ...skills.nice, ...skills.avoid]));

  const results = $derived.by(() => {
    if (!catalog || query.trim().length < 2) return [];

    return fuzzySearch(catalog.values(), query, (skill) => ({ label: skill.name }))
      .filter((skill) => !pickedIds.has(skill.skill_id))
      .slice(0, MAX_RESULTS);
  });

  const wantedSkillPoints = $derived(
    catalog ? skillPointTotal(catalog, wantedSkillIds(skills)) : null
  );

  function skillName(skillId: number): string {
    return catalog?.get(skillId)?.name ?? `Skill ${skillId}`;
  }

  function withoutSkill(skillId: number): CareerPlanSkillTargets {
    return {
      needed: skills.needed.filter((id) => id !== skillId),
      nice: skills.nice.filter((id) => id !== skillId),
      avoid: skills.avoid.filter((id) => id !== skillId)
    };
  }

  function addSkill(bucket: SkillBucket, skillId: number): void {
    const next = withoutSkill(skillId);
    next[bucket] = [...next[bucket], skillId];
    skills = next;
    query = '';
  }

  onMount(() => {
    let active = true;
    loadSkills()
      .then((loaded) => {
        if (active) catalog = loaded;
      })
      .catch((reason: unknown) => {
        if (active) {
          catalogError = reason instanceof Error ? reason.message : 'Could not load skills.';
        }
      });
    return () => {
      active = false;
    };
  });
</script>

<fieldset class="skill-picker">
  <legend>Skills ({wantedSkillPoints === null ? '-' : `${wantedSkillPoints} SP`})</legend>

  <div class="skill-picker__buckets">
    {#each BUCKETS as bucket (bucket.id)}
      <div class="skill-picker__bucket">
        <span class="skill-picker__bucket-label">{bucket.label}</span>
        <div class="skill-picker__chips">
          {#each skills[bucket.id] as skillId (skillId)}
            <FilterChip
              label={skillName(skillId)}
              selected={bucket.id !== 'avoid'}
              removable
              onremove={() => (skills = withoutSkill(skillId))}
            />
          {:else}
            <span class="skill-picker__empty">-</span>
          {/each}
        </div>
      </div>
    {/each}
  </div>

  <TextField
    id="career-plan-skill-search"
    label="Add a skill"
    type="search"
    prefixIcon="search"
    placeholder={catalog ? 'Search skills by name' : 'Loading skills...'}
    disabled={!catalog}
    bind:value={query}
  />

  {#if catalogError}
    <Banner
      title={catalogError}
      tone="danger"
      reportable={false}
    />
  {/if}

  {#if results.length > 0}
    <ul class="skill-picker__results">
      {#each results as skill (skill.skill_id)}
        <li>
          <span class="skill-picker__result-name">{skill.name}</span>
          <span class="skill-picker__result-cost">
            {skill.baseCost === undefined ? '-' : skill.baseCost} SP
          </span>
          <div class="skill-picker__result-actions">
            {#each BUCKETS as bucket (bucket.id)}
              <Button
                variant="secondary"
                size="sm"
                onclick={() => addSkill(bucket.id, skill.skill_id)}
              >
                {bucket.label}
              </Button>
            {/each}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</fieldset>

<style>
  @import './career-plan-skill-picker.css';
</style>
