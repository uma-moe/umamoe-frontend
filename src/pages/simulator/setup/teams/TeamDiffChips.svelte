<script lang="ts">
  import SkillChangeChip from '@/components/game/SkillChangeChip.svelte';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { learnedSkillChip } from '../../learned-skill-chip';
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
          {@const fired = firedShare?.(change.uma, skill.skillId)}
          <SkillChangeChip
            change="added"
            {...learnedSkillChip(skills, skill)}
            level={(skill.level ?? 1) > 1 ? 'Lv ' + skill.level : undefined}
            note={fired === undefined ? undefined : 'fired ' + Math.round(fired * 100) + '%'}
          />
        {/each}
        {#each change.removedSkills as skill (skill.skillId)}
          <SkillChangeChip
            change="removed"
            {...learnedSkillChip(skills, skill)}
          />
        {/each}
        {#each change.levelChanges as level (level.skillId)}
          <SkillChangeChip
            change="changed"
            {...learnedSkillChip(skills, { skillId: level.skillId, level: level.to })}
            level={'Lv ' + level.from + '→' + level.to}
          />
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
