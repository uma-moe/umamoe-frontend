<script lang="ts">
  import { onMount } from 'svelte';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import { wantedSkillIds } from './career-draft-pricing';
  import type { CareerPlanSkillTargets } from './career-plan-repository';

  type SkillBucket = keyof CareerPlanSkillTargets;

  interface Props {
    skills: CareerPlanSkillTargets;
    wizTarget: number;
  }

  let { skills = $bindable(), wizTarget }: Props = $props();

  const BUCKETS: Array<{ id: SkillBucket; label: string }> = [
    { id: 'needed', label: 'Needed' },
    { id: 'nice', label: 'Nice to have' },
    { id: 'avoid', label: 'Avoid' }
  ];
  const MAX_RESULTS = 8;

  let catalog = $state.raw<Map<number, SkillData> | null>(null);
  let catalogError = $state('');
  let query = $state('');

  const pickedIds = $derived(new Set([...skills.needed, ...skills.nice, ...skills.avoid]));

  const results = $derived.by(() => {
    const needle = query.trim().toLowerCase();
    if (!catalog || needle.length < 2) return [];

    const matches: SkillData[] = [];
    for (const skill of catalog.values()) {
      if (pickedIds.has(skill.skill_id)) continue;
      if (!skill.name.toLowerCase().includes(needle)) continue;
      matches.push(skill);
      if (matches.length >= MAX_RESULTS) break;
    }
    return matches;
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
          catalogError = reason instanceof Error ? reason.message : 'Could not load the skills.';
        }
      });
    return () => {
      active = false;
    };
  });
</script>

<fieldset class="skill-picker">
  <legend>Skills</legend>

  <p class="skill-picker__total">
    Wanted skills cost
    <strong>{wantedSkillPoints === null ? '-' : wantedSkillPoints} SP</strong>
    against a Wit target of
    <strong>{wizTarget}</strong>
  </p>

  {#each BUCKETS as bucket (bucket.id)}
    <div class="skill-picker__bucket">
      <span class="skill-picker__bucket-label">{bucket.label}</span>
      <div class="skill-picker__chips">
        {#each skills[bucket.id] as skillId (skillId)}
          <button
            type="button"
            class="skill-picker__chip"
            class:skill-picker__chip--avoid={bucket.id === 'avoid'}
            aria-label={`Remove ${skillName(skillId)} from ${bucket.label}`}
            onclick={() => (skills = withoutSkill(skillId))}
          >
            {skillName(skillId)}
          </button>
        {:else}
          <span class="skill-picker__empty">-</span>
        {/each}
      </div>
    </div>
  {/each}

  <label>
    Add a skill
    <input
      type="search"
      placeholder={catalog ? 'Search skills by name' : 'Loading skills...'}
      disabled={!catalog}
      bind:value={query}
    />
  </label>

  {#if catalogError}
    <p class="skill-picker__error">{catalogError}</p>
  {/if}

  {#if results.length > 0}
    <ul class="skill-picker__results">
      {#each results as skill (skill.skill_id)}
        <li>
          <span class="skill-picker__result-name">{skill.name}</span>
          <span class="skill-picker__result-cost">
            {skill.baseCost === undefined ? '-' : skill.baseCost} SP
          </span>
          {#each BUCKETS as bucket (bucket.id)}
            <button
              type="button"
              class="skill-picker__add"
              onclick={() => addSkill(bucket.id, skill.skill_id)}
            >
              {bucket.label}
            </button>
          {/each}
        </li>
      {/each}
    </ul>
  {/if}
</fieldset>

<style>
  @import './career-plan-skill-picker.css';
</style>
