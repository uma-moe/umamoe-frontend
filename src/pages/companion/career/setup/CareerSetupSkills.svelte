<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Combobox, { type ComboboxOption } from '@/components/controls/Combobox.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import {
    skillPointTotal,
    skillSearchKeywords,
    type SkillData
  } from '@/lib/game-data/skills/skills';
  import RunBar from '@/pages/simulator/shell/RunBar.svelte';
  import { wantedSkillIds } from '../career-draft-pricing';
  import type { CareerPlanSkillTargets } from '../career-plan-repository';
  import {
    skillBucketPointTotal,
    skillChipRarity,
    type SetupPlanDraft
  } from './career-setup-state';

  type SkillBucket = keyof CareerPlanSkillTargets;

  interface Props {
    planDraft: SetupPlanDraft;
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    saving?: boolean;
    pricingBusy?: boolean;
    error?: string;
    notice?: string;
    onUpdatePlanDraft: (updater: (current: SetupPlanDraft) => SetupPlanDraft) => void;
    onSave: () => void;
    onPriceInSimulator: () => void;
  }

  let {
    planDraft,
    skillCatalog,
    saving = false,
    pricingBusy = false,
    error = '',
    notice = '',
    onUpdatePlanDraft,
    onSave,
    onPriceInSimulator
  }: Props = $props();

  const BUCKETS: ReadonlyArray<{ id: SkillBucket; label: string }> = [
    { id: 'needed', label: 'Needed' },
    { id: 'nice', label: 'Nice' },
    { id: 'avoid', label: 'Avoid' }
  ];

  const TIER_SEGMENTS: Segment[] = [
    { value: 'needed', label: 'Needed' },
    { value: 'nice', label: 'Nice' },
    { value: 'avoid', label: 'Avoid' }
  ];

  let targetTier = $state<SkillBucket>('needed');
  let query = $state('');
  let comboAnchor = $state<HTMLDivElement>();

  const pickedIds = $derived(
    new Set([...planDraft.skills.needed, ...planDraft.skills.nice, ...planDraft.skills.avoid])
  );

  const wantedSkillPoints = $derived(
    skillCatalog ? skillPointTotal(skillCatalog, wantedSkillIds(planDraft.skills)) : null
  );

  const skillOptions = $derived.by<ComboboxOption[]>(() => {
    if (!skillCatalog) return [];
    return [...skillCatalog.values()]
      .filter((skill) => skill.name && !pickedIds.has(skill.skill_id))
      .sort((left, right) => {
        const leftUnique = left.unique ? 1 : 0;
        const rightUnique = right.unique ? 1 : 0;
        if (leftUnique !== rightUnique) return leftUnique - rightUnique;
        return left.name.localeCompare(right.name);
      })
      .map((skill) => ({
        value: String(skill.skill_id),
        label: skill.name,
        keywords: skillSearchKeywords(skill, skillCatalog),
        image: skillIcon(skill.icon)
      }));
  });

  function withoutSkill(skills: CareerPlanSkillTargets, skillId: number): CareerPlanSkillTargets {
    return {
      needed: skills.needed.filter((id) => id !== skillId),
      nice: skills.nice.filter((id) => id !== skillId),
      avoid: skills.avoid.filter((id) => id !== skillId)
    };
  }

  function addSkill(value: string): void {
    const skillId = Number(value);
    if (!Number.isInteger(skillId) || skillId <= 0) return;
    onUpdatePlanDraft((current) => {
      const next = withoutSkill(current.skills, skillId);
      next[targetTier] = [...next[targetTier], skillId];
      return {
        ...current,
        skills: next,
        dirty: { ...current.dirty, skills: true }
      };
    });
  }

  function removeSkill(skillId: number): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      skills: withoutSkill(current.skills, skillId),
      dirty: { ...current.dirty, skills: true }
    }));
  }
</script>

<div class="setup-skills">
  <div class="setup-panel">
    <div class="setup-skills__header">
      <div class="setup-skills__title-row">
        <h3>Skill Targets</h3>
        <SkillPoints
          value={wantedSkillPoints}
          emphasis
        />
      </div>
      <span class="setup-skills__counts">
        Needed {planDraft.skills.needed.length}, Nice {planDraft.skills.nice.length}, Avoid {planDraft
          .skills.avoid.length}
      </span>
    </div>

    <div
      class="setup-skills__input-bar"
      bind:this={comboAnchor}
    >
      <Combobox
        id="setup-skill-search"
        label="Add a skill"
        hideLabel
        placeholder={skillCatalog ? 'Search skills to add' : 'Loading skills...'}
        disabled={!skillCatalog}
        prefixIcon="search"
        options={skillOptions}
        bind:query
        action
        popupAnchor={comboAnchor}
        maxResults={16}
        emptyText={skillCatalog ? 'No matching skills found.' : 'Loading skills...'}
        onchange={addSkill}
      />
      <SegmentedControl
        compact
        label="Target tier"
        options={TIER_SEGMENTS}
        value={targetTier}
        onchange={(next) => (targetTier = next as SkillBucket)}
      />
    </div>

    <div class="setup-skills__tiers">
      {#each BUCKETS as bucket (bucket.id)}
        {@const ids = planDraft.skills[bucket.id]}
        {@const bucketSp = bucket.id === 'avoid' ? null : skillBucketPointTotal(skillCatalog, ids)}
        <section class="setup-skills__tier">
          <div class="setup-skills__tier-head">
            <span class="setup-skills__tier-label">{bucket.label}</span>
            <span class="setup-skills__tier-meta">
              {ids.length}
              {#if bucketSp !== null}
                ({bucketSp} SP)
              {/if}
            </span>
          </div>

          {#if ids.length > 0}
            <div class="setup-skills__chips">
              {#each ids as skillId (skillId)}
                {@const skill = skillCatalog?.get(skillId)}
                <SkillChip
                  name={skill?.name ?? `Skill ${skillId}`}
                  icon={skillIcon(skill?.icon)}
                  level={skill?.baseCost !== undefined ? `${skill.baseCost} SP` : undefined}
                  rarity={bucket.id === 'avoid' ? 'normal' : skillChipRarity(skill)}
                  compact
                  onremove={() => removeSkill(skillId)}
                />
              {/each}
            </div>
          {:else}
            <p class="setup-skills__empty">-</p>
          {/if}
        </section>
      {/each}
    </div>
  </div>

  {#if error}
    <Banner
      title={error}
      tone="danger"
      reportable={false}
    />
  {/if}
  {#if notice}
    <Banner
      title={notice}
      tone="success"
      reportable={false}
    />
  {/if}

  <RunBar
    label="Save skill targets"
    tone={planDraft.dirty.skills ? 'warn' : undefined}
    busy={saving || pricingBusy}
  >
    {#snippet summary()}
      <strong>{wantedSkillPoints === null ? '-' : `${wantedSkillPoints} SP`}</strong>
      {#if planDraft.dirty.skills}
        <span class="blocked">Unsaved skill changes</span>
      {:else}
        <span>Needed {planDraft.skills.needed.length}, Nice {planDraft.skills.nice.length}</span>
      {/if}
    {/snippet}

    <Button
      variant="secondary"
      size="sm"
      disabled={pricingBusy}
      loading={pricingBusy}
      onclick={onPriceInSimulator}
    >
      Price in simulator
    </Button>
    <Button
      variant="primary"
      size="sm"
      disabled={saving}
      loading={saving}
      onclick={onSave}
    >
      Save skills
    </Button>
  </RunBar>
</div>

<style>
  @import './career-setup-skills.css';
</style>
