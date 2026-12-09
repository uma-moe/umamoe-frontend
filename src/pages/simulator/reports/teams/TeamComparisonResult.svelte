<script lang="ts">
  import { onMount } from 'svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { trackName, type RaceCourse } from '@/lib/game-data/racing/courses';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import { portrait, styleColors } from '@/pages/competitive/analysis-view';
  import TeamDiffChips from '../../setup/teams/TeamDiffChips.svelte';
  import TeamRaceDisplay from './TeamRaceDisplay.svelte';
  import TeamRoomsWon from './TeamRoomsWon.svelte';
  import TeamRunnerHp from './TeamRunnerHp.svelte';
  import TeamRunnerLeads from './TeamRunnerLeads.svelte';
  import { diffTeams } from '../../setup/teams/team-diff';
  import type { RaceSetupInput } from '../../requests/stamina-request';
  import type { SimulatorUma } from '../../simulator-uma';
  import type { TeamComparison } from '../../simulator-repository';
  import { runnerStyle, runnerStyleId } from '../runner-profile';
  import {
    differenceAgainst,
    differenceRangeText,
    differenceText,
    differenceVerdict,
    leadingTeams,
    percent,
    teamColor,
    type DifferenceVerdict
  } from './team-comparison';
  import {
    RUNNER_FIGURES,
    figureDifferenceText,
    figureLabel,
    figureRangeText,
    figureText,
    figureVerdict,
    isEvenDifference,
    pairedDifference,
    roomAverage,
    runnerRooms
  } from './team-runner-figures';

  /**
   * A finished comparison. The teams lead, a column each, with every runner read by how her races and her HP ended
   * against the baseline's. Under them, the same rooms as charts: where the wins come from, each runner's finish
   * against her counterpart, and the HP her full spurts hang on.
   */
  let {
    comparison,
    teams,
    course,
    setup,
    seed,
    track,
    trackMeta = {},
    sourceLabel,
    stale = false
  }: {
    comparison: TeamComparison;
    /** The teams as they were sent, for the runners' portraits, names and builds. */
    teams: Array<{ name: string; umas: SimulatorUma[] }>;
    course: RaceCourse;
    setup?: RaceSetupInput;
    seed?: number;
    track: string;
    trackMeta?: ParsedRaceCapture['track'];
    /** The CM and course of the rooms raced, by the course's id. */
    sourceLabel: (courseId: number) => string;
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
  const baselineName = $derived(comparison.teams[baselineIndex]?.name ?? 'the baseline');
  const hasRivals = $derived(comparison.teams.length > 1);
  const leaders = $derived(leadingTeams(comparison));
  const source = $derived(comparison.source);

  // Read once a run: switching the baseline only pairs these anew.
  const rooms = $derived(
    comparison.teams.map((team) => team.members.map((member) => runnerRooms(member.races)))
  );

  onMount(() => {
    let active = true;
    void loadSkills()
      .then((value) => {
        if (active) skills = value;
      })
      .catch(() => {
        /* Without skill data the changed skills show their skill numbers. */
      });

    return () => {
      active = false;
    };
  });

  /** Her figures over the rooms, each beside its difference to the baseline team's runner in the same place. */
  function runnerFigures(team: number, place: number) {
    const own = rooms[team]?.[place];
    const against = team === baselineIndex ? undefined : rooms[baselineIndex]?.[place];

    return RUNNER_FIGURES.map((figure) => ({
      figure,
      value: own ? roomAverage(own[figure]) : undefined,
      difference: own && against ? pairedDifference(own[figure], against[figure]) : undefined
    }));
  }

  /** How often a skill fired for a runner of `team`, for the skills its change chips list as added. */
  function firedShareOn(team: number) {
    return (uma: SimulatorUma, skillId: number) => {
      const place = teams[team]?.umas.findIndex((runner) => runner.id === uma.id) ?? -1;
      const fired = comparison.teams[team]?.members[place]?.skills.find(
        (skill) => skill.skill_id === skillId
      );

      return fired?.proc_rate;
    };
  }
</script>

{#snippet runnerRow(team: number, place: number)}
  {@const uma = teams[team]?.umas[place]}
  {@const name = uma?.name ?? 'Runner ' + (place + 1)}
  <tr>
    <th scope="row">
      <span class="runner">
        <Artwork
          src={portrait(uma?.cardId)}
          alt=""
          size="xs"
        />
        <span class="runner-name">
          <strong title={name}>{name}</strong>
          {#if uma}
            <small style:--style={styleColors[runnerStyleId(uma)]}>{runnerStyle(uma)}</small>
          {/if}
        </span>
      </span>
    </th>
    {#each runnerFigures(team, place) as cell (cell.figure)}
      <td>
        <b>{cell.value === undefined ? '-' : figureText(cell.figure, cell.value)}</b>
        {#if cell.difference}
          <small
            class="difference {figureVerdict(cell.figure, cell.difference)}"
            class:even={isEvenDifference(cell.figure, cell.difference.mean)}
            title={figureRangeText(cell.figure, cell.difference) + ' against ' + baselineName}
          >
            {figureDifferenceText(cell.figure, cell.difference.mean)}
            <span class="sr-only">against {baselineName}</span>
          </small>
        {/if}
      </td>
    {/each}
  </tr>
{/snippet}

<div class="team-report">
  <section
    class="team-result"
    aria-label="Team comparison"
  >
    <header class="result-head">
      <div class="result-title">
        <h2>
          {trackName(course.race_track_id)}
          {course.distance.toLocaleString('en-US')} m
        </h2>
        <InspectPopover label="About this comparison">
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <div class="about">
            <p>
              Every team raced the same {comparison.rooms.toLocaleString('en-US')} rooms, drawn from {source.distinct_rooms.toLocaleString(
                'en-US'
              )} real CM rooms{source.from_course_id === undefined
                ? ''
                : ' of ' + sourceLabel(source.from_course_id)}, on the same seeds and gates.
            </p>
            {#if source.fit}
              <p>
                Opponents from that course got the stamina to cover a full spurt here about as well
                as they did there, the points taken from or given back to their speed. They keep
                their skills. {source.fit.stamina.toLocaleString('en-US')} of {source.fit.runners.toLocaleString(
                  'en-US'
                )} builds needed the change.
              </p>
            {/if}
            {#if hasRivals}
              <p>
                Under each figure is its difference to the same runner on the baseline team, room by
                room. It is coloured once its 95% range is clear of zero.
              </p>
            {/if}
            <dl>
              <div>
                <dt>Place</dt>
                <dd>Her average finishing place of the nine in a room.</dd>
              </div>
              <div>
                <dt>Time</dt>
                <dd>Her average finish time.</dd>
              </div>
              <div>
                <dt>Full spurt</dt>
                <dd>Rooms she spurted in at full speed from the first check.</dd>
              </div>
              <div>
                <dt>Survived</dt>
                <dd>Rooms she finished with HP left.</dd>
              </div>
              <div>
                <dt>Finish HP</dt>
                <dd>Her average HP at the finish.</dd>
              </div>
            </dl>
          </div>
        </InspectPopover>
      </div>
      <p class="facts">
        <span>{track}</span>
        <span>{comparison.rooms.toLocaleString('en-US')} rooms</span>
        {#if source.from_course_id !== undefined}
          <span>
            opponents from {sourceLabel(source.from_course_id)}{source.fit ? ' (adjusted)' : ''}
          </span>
        {/if}
      </p>
      {#if hasRivals}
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
              <small>likely {percent(team.win_rate.ci[0])} to {percent(team.win_rate.ci[1])}</small>
              <strong>{percent(team.win_rate.mean)}</strong>
            </span>
          </header>
          <div class="versus">
            {#if hasRivals && index === baselineIndex}
              <span class="tag">Baseline</span>
            {:else if difference && verdict}
              <p>
                <span
                  class="verdict {verdict}"
                  title={'Against ' + baselineName}
                >
                  {VERDICTS[verdict]}
                </span>
                {differenceText(difference)},
                <span class="range">{differenceRangeText(difference)}</span>
              </p>
              {#if teamDiff}
                <TeamDiffChips
                  diff={teamDiff}
                  {baselineName}
                  {skills}
                  firedShare={firedShareOn(index)}
                />
              {/if}
            {/if}
          </div>
          <div class="runner-table">
            <table class="runners">
              <caption class="sr-only">{team.name}, runner by runner</caption>
              <thead>
                <tr>
                  <th scope="col"><span class="sr-only">Runner</span></th>
                  {#each RUNNER_FIGURES as figure (figure)}
                    <th scope="col">{figureLabel(figure)}</th>
                  {/each}
                </tr>
              </thead>
              <tbody>
                {#each team.members as _, place}
                  {@render runnerRow(index, place)}
                {/each}
              </tbody>
            </table>
          </div>
        </section>
      {/each}
    </div>
  </section>
  {#if setup}
    <TeamRaceDisplay
      {teams}
      {baselineIndex}
      {course}
      {setup}
      seed={seed ?? comparison.seed}
      track={trackMeta}
    />
  {/if}
  <TeamRoomsWon
    {comparison}
    {teams}
    {baselineIndex}
  />
  {#if hasRivals}
    <TeamRunnerLeads
      {comparison}
      {teams}
      {baselineIndex}
    />
  {/if}
  <TeamRunnerHp
    {comparison}
    {teams}
    {baselineIndex}
  />
</div>

<style>
  @import '../verdict-chip.css';
  @import './team-comparison-result.css';
</style>
