<script lang="ts">
  import { onMount } from 'svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { trackName, type RaceCourse } from '@/lib/game-data/racing/courses';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import {
    loadSkills,
    resolveEncodedSkill,
    skillRarity,
    type SkillData
  } from '@/lib/game-data/skills/skills';
  import { runningStyleName } from '@/lib/race/replay/race-display';
  import { portrait, styleColors } from '@/pages/competitive/analysis-view';
  import { RUNNING_STYLES } from '../../setup/trainee';
  import TeamDiffChips from '../../setup/teams/TeamDiffChips.svelte';
  import { diffTeams } from '../../setup/teams/team-diff';
  import type { SimulatorUma } from '../../simulator-uma';
  import type { ComparedMember, TeamComparison } from '../../simulator-repository';
  import {
    differenceAgainst,
    differenceRangeText,
    differenceText,
    differenceVerdict,
    leadingTeams,
    percent,
    type DifferenceVerdict
  } from './team-comparison';

  /** A finished comparison: each team's wins, how it does against the chosen baseline, and its runners. */
  let {
    comparison,
    teams,
    course,
    track,
    courseLabel,
    stale = false
  }: {
    comparison: TeamComparison;
    /** The teams as they were sent, for the runners' portraits and names. */
    teams: Array<{ name: string; umas: SimulatorUma[] }>;
    course: RaceCourse;
    track: string;
    courseLabel: (courseId: number) => string;
    /** The setup changed after this run. */
    stale?: boolean;
  } = $props();

  const VERDICTS: Record<DifferenceVerdict, string> = {
    better: 'Wins more',
    worse: 'Wins less',
    unclear: 'Too close to call'
  };

  let baseline = $state('0'),
    skills = $state.raw(new Map<number, SkillData>());

  const baselineIndex = $derived(Number(baseline));
  const leaders = $derived(leadingTeams(comparison));
  const source = $derived(comparison.source);

  onMount(() => {
    let active = true;
    void loadSkills()
      .then((value) => {
        if (active) skills = value;
      })
      .catch(() => {
        /* Without skill data the proc list shows skill numbers. */
      });

    return () => {
      active = false;
    };
  });

  /** Her running style's name and color, as the race field shows them. */
  function runningStyle(uma?: SimulatorUma): { name: string; color?: string } {
    const style = RUNNING_STYLES.indexOf(
      (uma?.trainee.runningStyle ?? '') as (typeof RUNNING_STYLES)[number]
    );
    if (style < 0) return { name: '' };

    return { name: runningStyleName(style + 1), color: styleColors[style + 1] };
  }

  function procs(member: ComparedMember) {
    return [...member.skills]
      .sort((a, b) => b.proc_rate - a.proc_rate)
      .map((skill) => ({ ...skill, ...resolveEncodedSkill(skills, skill.skill_id * 10 + 1) }));
  }
</script>

<section
  class="team-result"
  aria-label="Team comparison"
>
  <header>
    <div class="heading">
      <h2>
        {trackName(course.race_track_id)}
        {course.distance.toLocaleString('en-US')} m
        <small>{track}, same {comparison.rooms.toLocaleString('en-US')} rooms</small>
      </h2>
      <p class="source">
        Every team raced the same {comparison.rooms.toLocaleString('en-US')} rooms, drawn from {source.distinct_rooms.toLocaleString(
          'en-US'
        )} real CM rooms{source.from_course_id === undefined
          ? ''
          : ' of ' +
            courseLabel(source.from_course_id) +
            ' (their teams keep the builds they ran there)'}, on the same seeds and gates.
      </p>
    </div>
    {#if comparison.teams.length > 1}
      <div class="baseline-picker">
        <SelectField
          id="team-result-baseline"
          label="Compare with"
          value={baseline}
          onchange={(value) => (baseline = value)}
          options={comparison.teams.map((team, index) => ({
            value: String(index),
            label: team.name
          }))}
        />
      </div>
    {/if}
  </header>
  {#if stale}
    <p class="stale">The race or the teams changed after this run. Compare again to see them.</p>
  {/if}
  {#if comparison.warnings?.length}
    <Banner
      title="Some runners were raced with changes"
      tone="warning"
      reportable={false}
    >
      <ul class="warnings">
        {#each comparison.warnings as warning}
          <li>
            {#if warning.race !== undefined && comparison.teams[warning.race]}
              <strong>{comparison.teams[warning.race]!.name}:</strong>
            {/if}
            {warning.message}
          </li>
        {/each}
      </ul>
    </Banner>
  {/if}
  <ol class="teams">
    {#each comparison.teams as team, index}
      {@const difference =
        index === baselineIndex ? undefined : differenceAgainst(comparison, index, baselineIndex)}
      {@const verdict = difference ? differenceVerdict(difference) : undefined}
      {@const baselineTeam = teams[baselineIndex]}
      {@const currentTeam = teams[index]}
      {@const teamDiff =
        index !== baselineIndex && baselineTeam && currentTeam
          ? diffTeams(baselineTeam, currentTeam, course)
          : undefined}
      <li
        class="team"
        class:baseline={index === baselineIndex}
      >
        <div class="team-head">
          <strong class="name">{team.name}</strong>
          {#if leaders.includes(index)}
            <span class="leader">Most wins</span>
          {/if}
          <span class="rate">
            <strong>{percent(team.win_rate.mean)}</strong>
            <span>of rooms won</span>
          </span>
          <span class="range">
            likely {percent(team.win_rate.ci[0])} to {percent(team.win_rate.ci[1])}
          </span>
        </div>
        <div
          class="bar"
          aria-hidden="true"
        >
          <span
            class="whisker"
            style:left={team.win_rate.ci[0] * 100 + '%'}
            style:width={(team.win_rate.ci[1] - team.win_rate.ci[0]) * 100 + '%'}
          ></span>
          <span
            class="fill"
            style:width={team.win_rate.mean * 100 + '%'}
          ></span>
        </div>
        <p class="versus">
          {#if index === baselineIndex}
            <span class="verdict base">Baseline</span>
            {comparison.teams.length > 1 ? 'The other teams are compared with this one.' : ''}
          {:else if difference && verdict}
            <span class="verdict {verdict}">{VERDICTS[verdict]}</span>
            {differenceText(difference)} than {comparison.teams[baselineIndex]?.name},
            <span class="range">{differenceRangeText(difference)}</span>
          {/if}
        </p>
        {#if teamDiff && baselineTeam}
          <div class="team-diff-row">
            <TeamDiffChips
              diff={teamDiff}
              baselineName={comparison.teams[baselineIndex]?.name ?? baselineTeam.name}
              {skills}
            />
          </div>
        {/if}
        <ul class="members">
          {#each team.members as member, place}
            {@const uma = teams[index]?.umas[place]}
            {@const style = runningStyle(uma)}
            <li class="member">
              <Artwork
                src={portrait(uma?.cardId)}
                alt=""
                size="sm"
              />
              <span class="member-name">
                <strong>{uma?.name ?? 'Runner ' + (place + 1)}</strong>
                <small style:color={style.color}>{style.name}</small>
              </span>
              <span class="member-stats">
                <span>
                  <strong>{percent(member.win_rate.mean)}</strong>
                  <span>won</span>
                </span>
                <span>place {member.place.mean.toFixed(1)}</span>
                <span>{member.seconds_behind.mean.toFixed(2)} s behind the winner</span>
              </span>
              <span class="procs">
                <InspectPopover
                  label={'Skill activations for ' + (uma?.name ?? 'runner ' + (place + 1))}
                  align="end"
                >
                  {#snippet trigger()}
                    <span class="procs-trigger">Skills</span>
                  {/snippet}
                  <p class="procs-heading">Rooms in which each skill activated</p>
                  <ul class="proc-list">
                    {#each procs(member) as skill (skill.skill_id)}
                      <li>
                        <SkillChip
                          name={skill.skill?.name ?? 'Skill ' + skill.skill_id}
                          icon={skillIcon(skill.skill?.icon)}
                          rarity={skillRarity(skill.skill, skill.inherited)}
                          compact
                          fill
                        />
                        <span>{percent(skill.proc_rate)}</span>
                      </li>
                    {:else}
                      <li class="empty">No skills.</li>
                    {/each}
                  </ul>
                </InspectPopover>
              </span>
            </li>
          {/each}
        </ul>
      </li>
    {/each}
  </ol>
</section>

<style>
  @import './team-comparison-result.css';
</style>
