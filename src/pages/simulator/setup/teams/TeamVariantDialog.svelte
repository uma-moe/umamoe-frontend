<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SkillChangeChip from '@/components/game/SkillChangeChip.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import Icon from '@/components/Icon.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import {
    loadReleasedSkillIds,
    resolveEncodedSkill,
    skillPointTotal,
    skillRarity,
    skillSearchKeywords,
    type SkillData
  } from '@/lib/game-data/skills/skills';
  import { resourceCache } from '@/services/resources/resource-cache';
  import { learnedSkillChip } from '../../learned-skill-chip';
  import { MAX_TEAMS, MAX_TEAM_NAME } from '../../requests/teams-request';
  import type { SimulatorUma } from '../../simulator-uma';
  import { selectableOwnedSkill } from '../runner/editor/uma-draft';
  import { planSkillVariants } from './team-diff';
  import { buildVariantTeam, type TeamLineup } from './team-lineups.svelte';

  let {
    team,
    uma,
    course,
    skills,
    usedNames,
    slotsLeft,
    open = $bindable(false),
    oncreate,
    oneditfull
  }: {
    team: TeamLineup;
    uma: SimulatorUma;
    course?: RaceCourse;
    skills: Map<number, SkillData>;
    usedNames: string[];
    slotsLeft: number;
    open?: boolean;
    oncreate: (variants: TeamLineup[]) => void;
    oneditfull: (team: TeamLineup, uma: SimulatorUma) => void;
  } = $props();

  const uid = $props.id();

  let addedSkillIds = $state<number[]>([]);
  let removedSkillIds = $state<number[]>([]);
  let splitBySkill = $state(false);
  let customName = $state('');
  let query = $state('');
  let searchAnchor = $state<HTMLDivElement>();
  let releasedIds = $state<ReadonlySet<number>>(new Set());

  $effect(() => {
    let active = true;
    const refreshReleased = () => {
      void loadReleasedSkillIds()
        .then((loaded) => {
          if (active) releasedIds = loaded;
        })
        .catch(() => {
          // Keep the dialog usable if simulator_skills is unavailable.
        });
    };

    refreshReleased();
    const stopUpdates = resourceCache.onUpdate((name) => {
      if (name === 'simulator_skills') refreshReleased();
    });

    return () => {
      active = false;
      stopUpdates();
    };
  });

  $effect(() => {
    if (!open) return;

    addedSkillIds = [];
    removedSkillIds = [];
    splitBySkill = false;
    customName = '';
    query = '';
  });

  const ownedSkillIds = $derived(new Set(uma.skills.map((skill) => skill.skillId)));

  const sortedOwnedSkills = $derived(
    uma.skills
      .map((picked) => {
        const encoded = picked.skillId * 10 + (picked.level ?? 1);
        const resolved = resolveEncodedSkill(skills, encoded);
        const rarity = skillRarity(resolved.skill, resolved.inherited);
        return {
          picked,
          resolved,
          rarity,
          name: resolved.skill?.name ?? 'Skill ' + picked.skillId,
          unique: rarity === 'unique-main',
          cost: skillPointTotal(skills, [encoded]) ?? -1
        };
      })
      .sort(
        (a, b) =>
          Number(b.unique) - Number(a.unique) ||
          b.cost - a.cost ||
          a.picked.skillId - b.picked.skillId
      )
  );

  const skillOptions = $derived(
    [...skills.values()]
      .filter(
        (skill) =>
          (releasedIds.size === 0 || releasedIds.has(skill.skill_id)) &&
          selectableOwnedSkill(skill, uma.cardId) &&
          !ownedSkillIds.has(skill.skill_id) &&
          !addedSkillIds.includes(skill.skill_id)
      )
      .map((skill) => ({
        value: String(skill.skill_id),
        label: skill.name,
        keywords: skillSearchKeywords(skill, skills),
        image: skillIcon(skill.icon)
      }))
  );

  const singleSuggestion = $derived(
    planSkillVariants({
      team: $state.snapshot(team),
      uma: $state.snapshot(uma),
      addedSkillIds,
      removedSkillIds,
      splitBySkill: false,
      skills,
      usedNames,
      course
    })[0]?.name ?? ''
  );

  const plannedVariants = $derived(
    planSkillVariants({
      team: $state.snapshot(team),
      uma: $state.snapshot(uma),
      addedSkillIds,
      removedSkillIds,
      splitBySkill,
      customName,
      skills,
      usedNames,
      course
    })
  );

  const tooMany = $derived(plannedVariants.length > slotsLeft);
  const canCreate = $derived(plannedVariants.length > 0 && !tooMany);

  function addSkill(value: string): void {
    const skillId = Number(value);
    if (!Number.isInteger(skillId) || skillId <= 0) return;
    if (ownedSkillIds.has(skillId) || addedSkillIds.includes(skillId)) return;

    addedSkillIds = [...addedSkillIds, skillId];
  }

  function removeAddedSkill(skillId: number): void {
    addedSkillIds = addedSkillIds.filter((id) => id !== skillId);
  }

  function toggleRemovedSkill(skillId: number): void {
    if (removedSkillIds.includes(skillId)) {
      removedSkillIds = removedSkillIds.filter((id) => id !== skillId);
    } else {
      removedSkillIds = [...removedSkillIds, skillId];
    }
  }

  function submit(): void {
    if (!canCreate) return;

    oncreate(plannedVariants.map((item) => buildVariantTeam(team, uma.id, item.uma, item.name)));
    open = false;
  }

  function openFullEditor(): void {
    open = false;
    oneditfull(team, uma);
  }
</script>

<Dialog
  bind:open
  title={'What if for ' + uma.name}
  description={'From ' +
    team.name +
    ' (' +
    slotsLeft +
    ' ' +
    (slotsLeft === 1 ? 'slot' : 'slots') +
    ' left)'}
  icon="tune"
  maxWidth="620px"
  compact
>
  <div class="variant-form">
    <div class="variant-block">
      <div class="block-head">
        <strong>Add skills</strong>
        {#if addedSkillIds.length > 0}
          <span class="count added">+{addedSkillIds.length}</span>
        {/if}
      </div>
      <div
        class="skill-search"
        bind:this={searchAnchor}
      >
        <Combobox
          id="{uid}-skill-search"
          label="Add a skill to test"
          hideLabel
          placeholder="Search a skill to add…"
          prefixIcon="search"
          options={skillOptions}
          bind:query
          action
          autofocus
          popupAnchor={searchAnchor}
          maxResults={12}
          emptyText="No matching skills."
          onchange={addSkill}
        />
      </div>
      {#if addedSkillIds.length > 0}
        <ul class="staged-skills">
          {#each addedSkillIds as skillId (skillId)}
            {@const added = learnedSkillChip(skills, { skillId })}
            <li>
              <SkillChangeChip
                change="added"
                {...added}
              />
              <IconButton
                icon="close"
                size="sm"
                label={'Remove ' + added.name}
                onclick={() => removeAddedSkill(skillId)}
              />
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    {#if addedSkillIds.length >= 2}
      <div class="split-option">
        <Checkbox
          id="{uid}-split-skills"
          label="Separate team for each added skill"
          description={'Creates ' +
            addedSkillIds.length +
            ' variants to test each skill individually against ' +
            team.name +
            '.'}
          variant="field"
          bind:checked={splitBySkill}
        />
      </div>
    {/if}

    {#if sortedOwnedSkills.length > 0}
      <div class="variant-block">
        <div class="block-head">
          <strong>Existing skills</strong>
          <span class="count">{sortedOwnedSkills.length}</span>
          {#if removedSkillIds.length > 0}
            <span class="count removed">−{removedSkillIds.length} dropped</span>
          {/if}
          <small>Click any skill to drop or keep it</small>
        </div>
        <ul class="owned-skills">
          {#each sortedOwnedSkills as item (item.picked.skillId)}
            {@const dropped = removedSkillIds.includes(item.picked.skillId)}
            <li>
              <button
                type="button"
                class="skill-row"
                class:dropped
                aria-pressed={dropped}
                title={dropped ? 'Keep ' + item.name : 'Drop ' + item.name + ' in this variant'}
                onclick={() => toggleRemovedSkill(item.picked.skillId)}
              >
                <span class="row-chip">
                  <SkillChip
                    name={item.name}
                    icon={skillIcon(item.resolved.skill?.icon)}
                    rarity={item.rarity}
                    level={item.unique || (item.picked.level ?? 1) > 1
                      ? 'Lv ' + (item.picked.level ?? 1)
                      : undefined}
                    compact
                    fill
                  />
                </span>
                <span
                  class="row-action"
                  aria-hidden="true"
                >
                  {#if dropped}
                    Undo
                  {:else}
                    <Icon
                      name="close"
                      size={12}
                    />
                  {/if}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      </div>
    {/if}

    {#if plannedVariants.length === 1}
      <div class="variant-name">
        <TextField
          id="{uid}-variant-name"
          label="Variant team name"
          placeholder={singleSuggestion}
          maxlength={MAX_TEAM_NAME}
          bind:value={customName}
        />
      </div>
    {:else if plannedVariants.length > 1}
      <div class="variant-preview">
        <strong>Teams to create ({plannedVariants.length})</strong>
        <ul>
          {#each plannedVariants as variant (variant.key)}
            <li>{variant.name}</li>
          {/each}
        </ul>
      </div>
    {/if}

    {#if tooMany}
      <p
        class="limit-error"
        role="alert"
      >
        Only {slotsLeft} team {slotsLeft === 1 ? 'slot' : 'slots'} left (max {MAX_TEAMS} teams). Remove
        a skill or combine them into one team.
      </p>
    {/if}
  </div>

  {#snippet actions()}
    <div class="dialog-footer">
      <Button
        variant="ghost"
        icon="edit"
        onclick={openFullEditor}
      >
        Edit stats / full build…
      </Button>
      <div class="footer-right">
        <Button
          variant="secondary"
          onclick={() => (open = false)}
        >
          Cancel
        </Button>
        <Button
          icon="add"
          disabled={!canCreate}
          onclick={submit}
        >
          {plannedVariants.length > 1
            ? 'Add ' + plannedVariants.length + ' variants'
            : 'Add variant'}
        </Button>
      </div>
    </div>
  {/snippet}
</Dialog>

<style>
  @import './team-variant-dialog.css';
</style>
