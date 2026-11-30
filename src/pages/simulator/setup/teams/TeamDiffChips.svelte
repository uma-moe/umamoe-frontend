<script lang="ts">
  import SkillChip from '@/components/game/SkillChip.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import { resolveEncodedSkill, skillRarity, type SkillData } from '@/lib/game-data/skills/skills';
  import type { SimulatorUma } from '../../simulator-uma';
  import type { TeamDiff } from './team-diff';

  let {
    diff,
    baselineName,
    skills,
    firedShare
  }: {
    diff: TeamDiff;
    baselineName: string;
    skills: Map<number, SkillData>;
    /** Once the teams have raced: the share of rooms a runner's added skill fired in. */
    firedShare?: (uma: SimulatorUma, skillId: number) => number | undefined;
  } = $props();

  function formatFans(value: number | undefined): string {
    return value === undefined ? 'auto' : value.toLocaleString('en-US');
  }
</script>

<div
  class="team-diff"
  aria-label={'Changes compared with ' + baselineName}
>
  {#if diff.identical}
    <span class="diff-same">Same as {baselineName}</span>
  {:else}
    {#each diff.swapped as swap (swap.from.id + ':' + swap.to.id)}
      <span
        class="diff-chip swap"
        title={'Replaced ' + swap.from.name + ' with ' + swap.to.name}
      >
        <b>⇄</b>
        {swap.from.name} → {swap.to.name}
      </span>
    {/each}
    {#each diff.addedRunners as runner (runner.id)}
      <span class="diff-chip added">
        <b>+</b>
        {runner.name}
      </span>
    {/each}
    {#each diff.removedRunners as runner (runner.id)}
      <span class="diff-chip removed">
        <b>−</b>
        {runner.name}
      </span>
    {/each}
    {#each diff.runnerChanges as change (change.uma.id)}
      <span class="runner-diff">
        <span class="runner-tag">{change.uma.name}</span>
        {#each change.addedSkills as skill (skill.skillId)}
          {@const resolved = resolveEncodedSkill(skills, skill.skillId * 10 + (skill.level ?? 1))}
          {@const name = resolved.skill?.name ?? 'Skill ' + skill.skillId}
          {@const fired = firedShare?.(change.uma, skill.skillId)}
          <span
            class="skill-diff added"
            title={'Added ' + name}
          >
            <b>+</b>
            <SkillChip
              {name}
              icon={skillIcon(resolved.skill?.icon)}
              rarity={skillRarity(resolved.skill, resolved.inherited)}
              level={(skill.level ?? 1) > 1 ? 'Lv ' + skill.level : undefined}
              variant="row"
            />
            {#if fired !== undefined}
              <small class="fired">fired {Math.round(fired * 100)}%</small>
            {/if}
          </span>
        {/each}
        {#each change.removedSkills as skill (skill.skillId)}
          {@const resolved = resolveEncodedSkill(skills, skill.skillId * 10 + (skill.level ?? 1))}
          {@const name = resolved.skill?.name ?? 'Skill ' + skill.skillId}
          <span
            class="skill-diff removed"
            title={'Removed ' + name}
          >
            <b>−</b>
            <SkillChip
              {name}
              icon={skillIcon(resolved.skill?.icon)}
              rarity={skillRarity(resolved.skill, resolved.inherited)}
              variant="row"
            />
          </span>
        {/each}
        {#each change.levelChanges as level (level.skillId)}
          {@const resolved = resolveEncodedSkill(skills, level.skillId * 10 + level.to)}
          {@const name = resolved.skill?.name ?? 'Skill ' + level.skillId}
          <span
            class="skill-diff changed"
            title={name + ' Lv ' + level.from + ' → Lv ' + level.to}
          >
            <SkillChip
              {name}
              icon={skillIcon(resolved.skill?.icon)}
              rarity={skillRarity(resolved.skill, resolved.inherited)}
              level={'Lv ' + level.from + '→' + level.to}
              variant="row"
            />
          </span>
        {/each}
        {#each change.statChanges as stat (stat.key)}
          <span
            class="diff-chip {stat.delta > 0 ? 'added' : 'removed'}"
            title={stat.label +
              ' ' +
              stat.from.toLocaleString('en-US') +
              ' → ' +
              stat.to.toLocaleString('en-US')}
          >
            {stat.shortLabel}
            {stat.delta > 0 ? '+' : '−'}{Math.abs(stat.delta)}
          </span>
        {/each}
        {#if change.styleChange}
          <span
            class="diff-chip changed"
            title="Running style"
          >
            {change.styleChange.from} → {change.styleChange.to}
          </span>
        {/if}
        {#each change.aptitudeChanges as aptitude (aptitude.label)}
          <span
            class="diff-chip changed"
            title="Aptitude"
          >
            {aptitude.label}
            {aptitude.from}→{aptitude.to}
          </span>
        {/each}
        {#if change.moodChange}
          <span
            class="diff-chip changed"
            title="Mood"
          >
            Mood {change.moodChange.from} → {change.moodChange.to}
          </span>
        {/if}
        {#if change.fansChange}
          <span
            class="diff-chip changed"
            title="Fans"
          >
            Fans {formatFans(change.fansChange.from)} → {formatFans(change.fansChange.to)}
          </span>
        {/if}
      </span>
    {/each}
  {/if}
</div>

<style>
  @import './team-diff-chips.css';
</style>
