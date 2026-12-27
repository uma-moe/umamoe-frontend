<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import type { ComponentProps } from 'svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import {
    runningStyleBadge,
    skillIcon,
    statIconByName,
    type RunningStyleBadge
  } from '@/lib/game-assets/art-links';
  import { factorImage } from '@/lib/game-data/factors/factors';
  import { resolveFactorLabel } from '../../career-plan-factors';
  import PreCareerDeckCheck from '../../PreCareerDeckCheck.svelte';
  import { scheduleEntryWhen } from '@/lib/game-data/racing/race-schedule-import';
  import { STAT_SPECS, skillChipRarity } from '../career-setup-state';
  import { skillListLabel } from '../run-priorities';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { resolveSlot, type SetupLibraryState, type SetupSkillListRecord } from '../setup-library';
  import SkillInspection from '../SkillInspection.svelte';
  import SkillPreview from '../SkillPreview.svelte';
  import type { LibraryItem } from './library-items';

  interface Props {
    item: LibraryItem;
    library: SetupLibraryState;
    lists: SetupSkillListRecord[];
    catalog: ReadonlyMap<number, SkillData> | null;
    deckOptions: Pick<
      ComponentProps<typeof PreCareerDeckCheck>,
      'supportCards' | 'roster' | 'supportCardName' | 'supportCardEffects' | 'supportCardLevels'
    >;
  }

  let { item, library, lists, catalog, deckOptions }: Props = $props();

  const plan = $derived(item.kind === 'umas' ? item.record : null);
  const skills = $derived(plan ? resolveSlot(plan.skills, lists) : null);
  const deck = $derived(plan ? resolveSlot(plan.deck, library.decks) : null);
  const parents = $derived(plan ? resolveSlot(plan.parents, library.parents) : null);
  const schedule = $derived(plan ? resolveSlot(plan.schedule, library.schedules) : null);
  const list = $derived(lists.find((row) => row.id === skills?.refId));
  const parts = $derived(
    [
      { label: 'Skill list', value: list ? skillListLabel(list) : skills?.label },
      { label: 'Deck', value: deck?.label },
      { label: 'Sparks', value: parents?.label },
      { label: 'Schedule', value: schedule?.label }
    ].filter((part) => part.value)
  );

  const PINK_STYLE_MAP: Record<string, RunningStyleBadge> = {
    'Front Runner': 'front',
    'Pace Chaser': 'pace',
    'Late Surger': 'late',
    'End Closer': 'end'
  };

  function normalizeSkillName(name: string): string {
    return name.normalize('NFKC').trim().toLowerCase();
  }

  const skillByName = $derived.by(() => {
    const map = new Map<string, SkillData>();
    if (!catalog) return map;
    for (const skill of catalog.values()) {
      if (!skill.name) continue;
      const key = normalizeSkillName(skill.name);
      if (!map.has(key)) map.set(key, skill);
    }
    return map;
  });

  function whiteSparkInfo(id: number): {
    label: string;
    skill: SkillData | undefined;
    icon: string | undefined;
  } {
    const label = resolveFactorLabel(id, catalog);
    const skill = skillByName.get(normalizeSkillName(label));
    const icon = skill ? skillIcon(skill.icon) : factorImage(id);
    return { label, skill, icon };
  }
</script>

{#if plan}
  {#if plan.statTargets}
    {@const targets = plan.statTargets}
    <dl
      class="stats"
      aria-label="Stat targets"
    >
      {#each STAT_SPECS as stat (stat.key)}
        <div>
          <dt>
            <img
              src={stat.icon}
              width="14"
              height="14"
              alt={stat.shortLabel}
              title={stat.shortLabel}
            />
          </dt>
          <dd>{targets[stat.key] || '-'}</dd>
        </div>
      {/each}
    </dl>
  {/if}
  {#if parts.length}
    <dl
      class="parts"
      class:hasSkills={Boolean(skills?.data?.core.length)}
    >
      {#each parts as part (part.label)}
        <div>
          <dt>{part.label}</dt>
          <dd title={part.value}>
            {part.value}
          </dd>
        </div>
      {/each}
    </dl>
  {/if}
  {#if skills?.data?.core.length}
    <SkillPreview
      showAll
      label={skillTier.core}
      ids={skills.data.core}
      {catalog}
    />
  {/if}
{:else if item.kind === 'skills'}
  {@const { core, bonus, block } = item.record}
  {#if core.length || bonus.length || block.length}
    {@const tiers = [
      { label: skillTier.core, ids: core },
      { label: skillTier.bonus, ids: bonus },
      { label: skillTier.block, ids: block }
    ]}
    {#each tiers as tier (tier.label)}
      <SkillPreview
        showAll
        label={tier.label}
        ids={tier.ids}
        {catalog}
      />
    {/each}
  {:else}
    <p>No skills selected</p>
  {/if}
{:else if item.kind === 'decks'}
  <PreCareerDeckCheck
    deckData={item.record}
    {...deckOptions}
    library
  />
{:else if item.kind === 'parents'}
  {@const { blue, pink, green, white } = item.record}
  {@const types = [
    { label: 'Blue', ids: blue },
    { label: 'Pink', ids: pink },
    { label: 'Green', ids: green ?? [] },
    { label: 'White', ids: white }
  ]}
  {#if types.some((group) => group.ids.length)}
    <dl class="factors">
      {#each types as group (group.label)}
        {#if group.ids.length}
          <div class={'factor-group factor-' + group.label.toLowerCase()}>
            <dt>{group.label}</dt>
            <dd>
              {#if group.label === 'Blue'}
                {#each group.ids as id (id)}
                  {@const label = resolveFactorLabel(id, catalog)}
                  {@const icon = statIconByName(label)}
                  <span class="spark-pill spark-pill--blue">
                    {#if icon}
                      <img
                        src={icon}
                        alt=""
                        width="14"
                        height="14"
                      />
                    {/if}
                    <span>{label}</span>
                  </span>
                {/each}
              {:else if group.label === 'Pink'}
                {#each group.ids as id (id)}
                  {@const label = resolveFactorLabel(id, catalog)}
                  {@const styleBadge = PINK_STYLE_MAP[label]}
                  <span class="spark-pill spark-pill--pink">
                    {#if styleBadge}
                      <img
                        src={runningStyleBadge(styleBadge)}
                        alt=""
                        width="14"
                        height="14"
                      />
                    {/if}
                    <span>{label}</span>
                  </span>
                {/each}
              {:else}
                {#each group.ids as id (id)}
                  {@const info = whiteSparkInfo(id)}
                  {@const skill = info.skill}
                  {@const rarity = skill ? skillChipRarity(skill) : 'normal'}
                  {#if skill}
                    <InspectPopover label={'Inspect ' + info.label}>
                      {#snippet trigger()}
                        <SkillChip
                          name={info.label}
                          icon={info.icon}
                          {rarity}
                          compact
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
                      name={info.label}
                      icon={info.icon}
                      {rarity}
                      compact
                    />
                  {/if}
                {/each}
              {/if}
            </dd>
          </div>
        {/if}
      {/each}
    </dl>
  {:else}
    <p>No spark targets selected</p>
  {/if}
{:else if item.kind === 'schedules'}
  <ol>
    {#each item.record.entries as race}
      {@const name = race.name || 'Race ' + race.program_id}
      <li>
        <span>{scheduleEntryWhen(race)}</span>
        <strong title={name}>{name}</strong>
      </li>
    {:else}
      <li>No races selected</li>
    {/each}
  </ol>
{/if}

{#if item.kind !== 'skills' && item.record.note}
  <p class="note">{item.record.note}</p>
{/if}

<style>
  @import './library-details.css';
</style>
