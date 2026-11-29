<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import AptitudeGrade from '@/components/game/AptitudeGrade.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import StatStrip from '@/components/game/StatStrip.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { trackName, type RaceCourse } from '@/lib/game-data/racing/courses';
  import { formatRaceTime } from '@/lib/race/replay/race-display';
  import {
    loadSkillEffects,
    type SkillEffectAlternative
  } from '@/lib/game-data/skills/skill-effects';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import {
    identity,
    portrait,
    skillPointsStat,
    stats,
    styleColors
  } from '@/pages/competitive/analysis-view';
  import { raceAptitudes } from '@/pages/competitive/runners/race-aptitudes';
  import TeamDiffChips from '../../setup/teams/TeamDiffChips.svelte';
  import { diffTeams } from '../../setup/teams/team-diff';
  import { simulatorUmaSummary, type SimulatorUma } from '../../simulator-uma';
  import TeamRunnerDetails from './TeamRunnerDetails.svelte';
  import type {
    ComparedMember,
    RangedRoomEstimate,
    TeamComparison
  } from '../../simulator-repository';
  import {
    differenceAgainst,
    differenceRangeText,
    differenceText,
    differenceVerdict,
    leadingTeams,
    lengthsAgainst,
    percent,
    signedLengthsText,
    survivalShare,
    teamColor,
    type DifferenceVerdict
  } from './team-comparison';

  /** A finished comparison laid out like the replay's win rates: a column of each team's runners in its colour. */
  let {
    comparison,
    teams,
    course,
    track,
    courseLabel,
    stale = false
  }: {
    comparison: TeamComparison;
    /** The teams as they were sent, for the runners' portraits, names and builds. */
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

  const headingId = $props.id();
  // The page mounts a result per run, so the opening runners are picked once: a rival beside the baseline's.
  const hasRival = untrack(() => comparison.teams.length > 1);

  let baseline = $state('0'),
    shownRunner = $state(hasRival ? '1:0' : '0:0'),
    comparedRunner = $state<string | undefined>(hasRival ? '0:0' : undefined),
    details = $state<HTMLElement>(),
    skills = $state.raw(new Map<number, SkillData>()),
    skillEffects = $state.raw(new Map<number, SkillEffectAlternative[]>());

  const baselineIndex = $derived(Number(baseline));
  const leaders = $derived(leadingTeams(comparison));
  const source = $derived(comparison.source);
  const raceContext = $derived({ surface: course.surface, distance: course.distance });

  onMount(() => {
    let active = true;
    void loadSkills()
      .then((value) => {
        if (active) skills = value;
      })
      .catch(() => {
        /* Without skill data the skill points read as a dash and the skill cards show skill numbers. */
      });
    void loadSkillEffects()
      .then((value) => {
        if (active) skillEffects = value;
      })
      .catch(() => {
        /* Without effects the Wit-normalised rates assume every skill takes a Wit check. */
      });

    return () => {
      active = false;
    };
  });

  function buildStats(uma: SimulatorUma, summary: ReturnType<typeof simulatorUmaSummary>) {
    const encoded = uma.skills.map((skill) => skill.skillId * 10 + (skill.level ?? 1));

    return [...stats(summary), skillPointsStat(skillPointTotal(skills, encoded))];
  }

  function lengthsTitle(lengths: RangedRoomEstimate, baselineName: string) {
    const range = signedLengthsText(lengths.ci[0]) + ' to ' + signedLengthsText(lengths.ci[1]);

    return 'Lengths ahead of the same runner on ' + baselineName + ', likely ' + range;
  }

  /** Shows her details beside the same runner on the baseline team, which is what a team copy changes. */
  async function showRunner(team: number, place: number) {
    shownRunner = team + ':' + place;
    comparedRunner = team === baselineIndex ? undefined : baselineIndex + ':' + place;
    await tick();
    details?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
</script>

{#snippet runnerTile(
  member: ComparedMember,
  uma: SimulatorUma | undefined,
  place: number,
  team: number
)}
  {@const summary = uma ? simulatorUmaSummary(uma, place, course) : undefined}
  {@const name = uma?.name ?? 'Runner ' + (place + 1)}
  {@const lengths =
    team === baselineIndex ? undefined : lengthsAgainst(comparison, team, baselineIndex, place)}
  {@const lengthsVerdict = lengths ? differenceVerdict(lengths) : undefined}
  <li class="result-runner">
    <span class="portrait">
      <Artwork
        src={portrait(uma?.cardId)}
        alt=""
        size="sm"
      />
    </span>
    <span class="runner-name">
      <strong>{name}</strong>
      {#if summary}
        <small style:--style={styleColors[Number(summary.raw.runningStyle)]}>
          {identity(summary).detail}
        </small>
      {/if}
    </span>
    {#if uma && summary}
      <span class="runner-stats">
        <StatStrip
          items={buildStats(uma, summary)}
          label={name + ' build stats'}
          presentation="values"
          compact
        />
      </span>
      <span
        class="aptitudes"
        aria-label={name + '’s aptitudes for this race'}
      >
        {#each raceAptitudes(summary, raceContext) as aptitude (aptitude.group)}
          <span class="aptitude">
            <small>{aptitude.label ?? aptitude.group}</small>
            {#if aptitude.grade}
              <AptitudeGrade
                grade={aptitude.grade}
                label={aptitude.group + ', ' + (aptitude.label ?? 'not detected')}
                size="xs"
              />
            {:else}
              <b class="no-grade">-</b>
            {/if}
          </span>
        {/each}
      </span>
    {/if}
    <span
      class="race-figures"
      aria-label={name + '’s races'}
    >
      <span class="figure">
        <small>Time</small>
        <b>{formatRaceTime(member.finish_time.mean, 2)}</b>
      </span>
      <span class="figure">
        <small>Behind</small>
        <b>{member.lengths_behind.mean.toFixed(1)} L</b>
      </span>
      <span class="figure">
        <small>Survived</small>
        <b>{Math.round(survivalShare(member.races) * 100)}%</b>
      </span>
    </span>
    <span class="runner-odds">
      <strong>{percent(member.win_rate.mean)}</strong>
      <small>Place {member.place.mean.toFixed(1)}</small>
      {#if lengths && lengthsVerdict}
        <small
          class="lengths-against {lengthsVerdict}"
          title={lengthsTitle(lengths, comparison.teams[baselineIndex]?.name ?? 'the baseline')}
        >
          {signedLengthsText(lengths.mean)} vs base
        </small>
      {/if}
    </span>
    <span class="runner-actions">
      <Button
        variant="secondary"
        size="sm"
        icon="chart"
        ariaLabel={'Details for ' + name + ' on ' + comparison.teams[team]?.name}
        onclick={() => showRunner(team, place)}
      />
    </span>
  </li>
{/snippet}

<section
  class="team-result"
  aria-labelledby={headingId}
>
  <header class="result-head">
    <div class="result-title">
      <h2 id={headingId}>
        {trackName(course.race_track_id)}
        {course.distance.toLocaleString('en-US')} m
      </h2>
      <InspectPopover label="Where the rooms came from">
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        <p class="source">
          Every team raced the same {comparison.rooms.toLocaleString('en-US')} rooms, drawn from {source.distinct_rooms.toLocaleString(
            'en-US'
          )} real CM rooms{source.from_course_id === undefined
            ? ''
            : ' of ' +
              courseLabel(source.from_course_id) +
              ' (their teams keep the builds they ran there)'}, on the same seeds and gates.
        </p>
      </InspectPopover>
    </div>
    <p class="facts">
      <span>{track}</span>
      <span>{comparison.rooms.toLocaleString('en-US')} rooms</span>
      {#if source.from_course_id !== undefined}
        <span>from {courseLabel(source.from_course_id)}</span>
      {/if}
    </p>
    {#if comparison.teams.length > 1}
      <div class="baseline-picker">
        <span aria-hidden="true">Compare with</span>
        <SelectField
          id="team-result-baseline"
          label="Compare with"
          hideLabel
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
  <div class="result-teams">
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
      <section
        class="result-team"
        style:--team={teamColor(index)}
        aria-label={team.name}
      >
        <header class="group-head">
          <span class="team-dot"></span>
          <h3>{team.name}</h3>
          {#if leaders.includes(index)}
            <span class="tag">Most wins</span>
          {/if}
          <span class="team-rate">
            <strong>{percent(team.win_rate.mean)}</strong>
            <small>likely {percent(team.win_rate.ci[0])} to {percent(team.win_rate.ci[1])}</small>
          </span>
        </header>
        <div class="versus">
          {#if comparison.teams.length > 1 && index === baselineIndex}
            <span class="tag">Baseline</span>
          {:else if difference && verdict}
            <p>
              <span class="verdict {verdict}">{VERDICTS[verdict]}</span>
              {differenceText(difference)} than {comparison.teams[baselineIndex]?.name},
              <span class="range">{differenceRangeText(difference)}</span>
            </p>
            {#if teamDiff && baselineTeam}
              <TeamDiffChips
                diff={teamDiff}
                baselineName={comparison.teams[baselineIndex]?.name ?? baselineTeam.name}
                {skills}
              />
            {/if}
          {/if}
        </div>
        <ul class="result-runners">
          {#each team.members as member, place}
            {@render runnerTile(member, teams[index]?.umas[place], place, index)}
          {/each}
        </ul>
      </section>
    {/each}
  </div>
  <div
    class="details-anchor"
    bind:this={details}
  >
    <TeamRunnerDetails
      {comparison}
      {teams}
      {course}
      {skills}
      {skillEffects}
      {baselineIndex}
      shown={shownRunner}
      compared={comparedRunner}
      onshow={(key) => (shownRunner = key)}
      oncompare={(key) => (comparedRunner = key)}
    />
  </div>
</section>

<style>
  @import './team-comparison-result.css';
</style>
