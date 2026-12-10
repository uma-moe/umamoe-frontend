<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Combobox, { type ComboboxOption } from '@/components/controls/Combobox.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import { skillIcon, supportCardHalf } from '@/lib/game-assets/art-links';
  import {
    skillPointTotal,
    skillSearchKeywords,
    type SkillData
  } from '@/lib/game-data/skills/skills';
  import RunBar from '@/pages/simulator/shell/RunBar.svelte';
  import { wantedSkillIds } from '../career-draft-pricing';
  import type { CareerPlanSkillTargets } from '../career-plan-repository';
  import type { SparkSkillPreset } from '../spark-presets';
  import {
    deckHintPoolSkills,
    deckSkillHintCarriers,
    loadSetupSkillPresets,
    skillBucketPointTotal,
    skillChipRarity,
    type SetupPlanDraft
  } from './career-setup-state';

  type SkillBucket = keyof CareerPlanSkillTargets;

  interface Props {
    planDraft: SetupPlanDraft;
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    supportCardHintSkills?: ReadonlyMap<number, number[]> | null;
    supportCardName?: (supportCardId: number) => string;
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
    supportCardHintSkills = null,
    supportCardName = (id: number) => `Support ${id}`,
    saving = false,
    pricingBusy = false,
    error = '',
    notice = '',
    onUpdatePlanDraft,
    onSave,
    onPriceInSimulator
  }: Props = $props();

  const BUCKETS: ReadonlyArray<{ id: SkillBucket; label: string; short: string }> = [
    { id: 'needed', label: 'Needed', short: 'Need' },
    { id: 'nice', label: 'Nice', short: 'Nice' },
    { id: 'avoid', label: 'Avoid', short: 'Avoid' }
  ];

  const TIER_SEGMENTS: Segment[] = [
    { value: 'needed', label: 'Needed' },
    { value: 'nice', label: 'Nice' },
    { value: 'avoid', label: 'Avoid' }
  ];

  const presets = loadSetupSkillPresets();

  const presetOptions = [
    { value: '', label: 'Load preset...' },
    ...presets.map((preset) => ({
      value: preset.id,
      label: `${preset.name} (${preset.skill_ids.length} needed, ${preset.nice_skill_ids.length} nice)`
    }))
  ];

  const quickPresets = presets.filter((preset) => preset.group === 'loop').slice(0, 4);

  let targetTier = $state<SkillBucket>('needed');
  let selectedPresetId = $state('');
  let query = $state('');
  let comboAnchor = $state<HTMLDivElement>();

  const pickedIds = $derived(
    new Set([...planDraft.skills.needed, ...planDraft.skills.nice, ...planDraft.skills.avoid])
  );

  const totalPickedCount = $derived(
    planDraft.skills.needed.length + planDraft.skills.nice.length + planDraft.skills.avoid.length
  );

  const wantedSkillPoints = $derived(
    skillCatalog ? skillPointTotal(skillCatalog, wantedSkillIds(planDraft.skills)) : null
  );

  const hintCarriers = $derived(deckSkillHintCarriers(planDraft.slots, supportCardHintSkills));

  const deckHintPool = $derived(
    deckHintPoolSkills(planDraft.slots, supportCardHintSkills, skillCatalog, pickedIds)
  );

  const coveredWantedCount = $derived.by(() => {
    const wanted = [...planDraft.skills.needed, ...planDraft.skills.nice];
    return wanted.filter((id) => hintCarriers.has(id)).length;
  });

  const skillOptions = $derived.by<ComboboxOption[]>(() => {
    if (!skillCatalog) return [];
    return [...skillCatalog.values()]
      .filter((skill) => skill.name && !pickedIds.has(skill.skill_id))
      .sort((left, right) => {
        const leftDeck = hintCarriers.has(left.skill_id) ? 0 : 1;
        const rightDeck = hintCarriers.has(right.skill_id) ? 0 : 1;
        if (leftDeck !== rightDeck) return leftDeck - rightDeck;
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
    moveSkill(skillId, targetTier);
  }

  function moveSkill(skillId: number, bucket: SkillBucket): void {
    onUpdatePlanDraft((current) => {
      const next = withoutSkill(current.skills, skillId);
      next[bucket] = [...next[bucket], skillId];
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

  function applyPreset(preset: SparkSkillPreset): void {
    const filterKnown = (ids: readonly number[]) =>
      skillCatalog && skillCatalog.size > 0 ? ids.filter((id) => skillCatalog.has(id)) : [...ids];
    const needed = [...new Set(filterKnown(preset.skill_ids))];
    const neededSet = new Set(needed);
    const nice = [
      ...new Set(filterKnown(preset.nice_skill_ids).filter((id) => !neededSet.has(id)))
    ];
    const takenSet = new Set([...needed, ...nice]);
    const avoid = [
      ...new Set(filterKnown(preset.avoid_skill_ids).filter((id) => !takenSet.has(id)))
    ];
    onUpdatePlanDraft((current) => ({
      ...current,
      skills: { needed, nice, avoid },
      dirty: { ...current.dirty, skills: true }
    }));
    selectedPresetId = preset.id;
  }

  function handlePresetSelect(presetId: string): void {
    selectedPresetId = presetId;
    const found = presets.find((preset) => preset.id === presetId);
    if (found) applyPreset(found);
  }

  function clearAllSkills(): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      skills: { needed: [], nice: [], avoid: [] },
      dirty: { ...current.dirty, skills: true }
    }));
    selectedPresetId = '';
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
        {#if hintCarriers.size > 0 && planDraft.skills.needed.length + planDraft.skills.nice.length > 0}
          <Badge tone="accent">
            {coveredWantedCount}/{planDraft.skills.needed.length + planDraft.skills.nice.length} from
            deck
          </Badge>
        {/if}
      </div>

      <div class="setup-skills__header-actions">
        {#if quickPresets.length > 0}
          <div
            class="setup-skills__quick-presets"
            aria-label="Quick style presets"
          >
            {#each quickPresets as preset (preset.id)}
              <Button
                variant={selectedPresetId === preset.id ? 'primary' : 'secondary'}
                size="sm"
                onclick={() => applyPreset(preset)}
              >
                {preset.name}
              </Button>
            {/each}
          </div>
        {/if}
        <div class="setup-skills__preset-select">
          <SelectField
            id="setup-skill-preset"
            label="Skill preset"
            hideLabel
            options={presetOptions}
            value={selectedPresetId}
            onchange={handlePresetSelect}
          />
        </div>
        {#if totalPickedCount > 0}
          <Button
            variant="ghost"
            size="sm"
            onclick={clearAllSkills}
          >
            Clear all
          </Button>
        {/if}
      </div>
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

    <div class="setup-skills__board">
      {#each BUCKETS.slice(0, 2) as bucket (bucket.id)}
        {@const ids = planDraft.skills[bucket.id]}
        {@const bucketSp = skillBucketPointTotal(skillCatalog, ids)}
        {@const otherBuckets = BUCKETS.filter((candidate) => candidate.id !== bucket.id)}
        <section class="setup-skills__column">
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
            <ul class="setup-skills__list">
              {#each ids as skillId (skillId)}
                {@const skill = skillCatalog?.get(skillId)}
                {@const carriers = hintCarriers.get(skillId) ?? []}
                <li class="setup-skills__item">
                  <div class="setup-skills__item-chip">
                    <SkillChip
                      name={skill?.name ?? `Skill ${skillId}`}
                      icon={skillIcon(skill?.icon)}
                      level={skill?.baseCost !== undefined ? `${skill.baseCost} SP` : undefined}
                      rarity={skillChipRarity(skill)}
                      compact
                      onremove={() => removeSkill(skillId)}
                    />
                  </div>
                  <div class="setup-skills__item-meta">
                    {#if carriers.length > 0}
                      <span
                        class="setup-skills__carriers"
                        title={`Hinted by ${carriers.map((id) => supportCardName(id)).join(', ')}`}
                      >
                        {#each carriers.slice(0, 3) as cardId (cardId)}
                          <img
                            src={supportCardHalf(cardId)}
                            alt={supportCardName(cardId)}
                            width="18"
                            height="18"
                          />
                        {/each}
                      </span>
                    {/if}
                    <div class="setup-skills__move-group">
                      {#each otherBuckets as dest (dest.id)}
                        <button
                          type="button"
                          class="setup-skills__move-btn"
                          title={`Move to ${dest.label}`}
                          onclick={() => moveSkill(skillId, dest.id)}
                        >
                          {dest.short}
                        </button>
                      {/each}
                    </div>
                  </div>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="setup-skills__empty">-</p>
          {/if}
        </section>
      {/each}
    </div>

    <section class="setup-skills__avoid-strip">
      <div class="setup-skills__tier-head">
        <span class="setup-skills__tier-label">Avoid</span>
        <span class="setup-skills__tier-meta">{planDraft.skills.avoid.length}</span>
      </div>
      {#if planDraft.skills.avoid.length > 0}
        <div class="setup-skills__avoid-chips">
          {#each planDraft.skills.avoid as skillId (skillId)}
            {@const skill = skillCatalog?.get(skillId)}
            <div class="setup-skills__avoid-item">
              <SkillChip
                name={skill?.name ?? `Skill ${skillId}`}
                icon={skillIcon(skill?.icon)}
                rarity="normal"
                compact
                onremove={() => removeSkill(skillId)}
              />
              <button
                type="button"
                class="setup-skills__move-btn"
                title="Move to Needed"
                onclick={() => moveSkill(skillId, 'needed')}
              >
                Need
              </button>
              <button
                type="button"
                class="setup-skills__move-btn"
                title="Move to Nice"
                onclick={() => moveSkill(skillId, 'nice')}
              >
                Nice
              </button>
            </div>
          {/each}
        </div>
      {:else}
        <p class="setup-skills__empty">-</p>
      {/if}
    </section>

    {#if deckHintPool.length > 0}
      <section class="setup-skills__deck-pool">
        <div class="setup-skills__tier-head">
          <span class="setup-skills__tier-label">From Your Deck Hint Pool</span>
          <span class="setup-skills__tier-meta">
            Click to add to {BUCKETS.find((b) => b.id === targetTier)?.label}
          </span>
        </div>
        <div class="setup-skills__pool-chips">
          {#each deckHintPool.slice(0, 24) as item (item.skillId)}
            {@const skill = skillCatalog?.get(item.skillId)}
            <button
              type="button"
              class="setup-skills__pool-btn"
              title={`Add ${item.name} to ${targetTier} (hinted by ${item.carrierIds.map((id) => supportCardName(id)).join(', ')})`}
              onclick={() => moveSkill(item.skillId, targetTier)}
            >
              {#if skillIcon(skill?.icon)}
                <img
                  class="setup-skills__pool-icon"
                  src={skillIcon(skill?.icon)}
                  alt=""
                  width="16"
                  height="16"
                />
              {/if}
              <span class="setup-skills__pool-name">{item.name}</span>
              {#if item.carrierIds.length > 0}
                <span class="setup-skills__pool-carriers">
                  {#each item.carrierIds.slice(0, 2) as cardId (cardId)}
                    <img
                      src={supportCardHalf(cardId)}
                      alt=""
                      width="14"
                      height="14"
                    />
                  {/each}
                </span>
              {/if}
            </button>
          {/each}
        </div>
      </section>
    {/if}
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
