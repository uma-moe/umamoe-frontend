<script lang="ts">
  import { tick } from 'svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import { trackName, type RaceCourse } from '@/lib/game-data/racing/courses';
  import { HttpError } from '@/services/http/http-client';
  import SimulatorShell from './shell/SimulatorShell.svelte';
  import RaceBar from './shell/RaceBar.svelte';
  import CourseButtons from './shell/CourseButtons.svelte';
  import RunBar from './shell/RunBar.svelte';
  import SimSection from './shell/SimSection.svelte';
  import SimulatorCourseProfile from './courses/SimulatorCourseProfile.svelte';
  import TeamLineups from './setup/teams/TeamLineups.svelte';
  import TeamComparisonResult from './reports/teams/TeamComparisonResult.svelte';
  import { buildTeamsRequest, maxTeamRooms } from './requests/teams-request';
  import type { RaceSetupInput } from './requests/stamina-request';
  import { simulatorRepository, type TeamComparison } from './simulator-repository';
  import {
    GROUND_OPTIONS,
    SEASON_OPTIONS,
    WEATHER_OPTIONS,
    optionLabel,
    selectedCourse,
    selectedRaceInstanceId,
    simulatorCourseData,
    simulatorSession
  } from './simulator-session.svelte';
  import {
    saveTeamCompare,
    teamCompare,
    teamProblem,
    type TeamLineup
  } from './setup/teams/team-lineups.svelte';

  let busy = $state(false),
    error = $state(''),
    resultPanel = $state<HTMLElement>();

  let run = $state.raw<{
    result: TeamComparison;
    teams: TeamLineup[];
    course: RaceCourse;
    track: string;
    key: string;
  } | null>(null);

  // Keep the teams in this browser as they change.
  $effect(saveTeamCompare);

  const course = $derived(selectedCourse());
  const roomLimit = $derived(maxTeamRooms(teamCompare.teams.length));
  const roomsInvalid = $derived(
    !/^\d+$/.test(String(teamCompare.rooms)) ||
      Number(teamCompare.rooms) < 1 ||
      Number(teamCompare.rooms) > roomLimit
  );

  const seedInvalid = $derived(
    !/^-?\d+$/.test(String(simulatorSession.seed)) ||
      Number(simulatorSession.seed) < -2147483648 ||
      Number(simulatorSession.seed) > 2147483647
  );

  // Champions Meeting: the rooms are CM rooms, so the format is not a choice.
  const setup = $derived<RaceSetupInput>({
    raceInstanceId: selectedRaceInstanceId(),
    raceType: 0,
    season: Number(simulatorSession.season),
    weather: Number(simulatorSession.weather),
    ground: Number(simulatorSession.ground),
    startTimeType: Number(simulatorSession.startTime)
  });

  const blocked = $derived.by(() => {
    if (!course) return 'Pick a track and course first.';
    if (seedInvalid) return 'Fix the seed first.';
    if (roomsInvalid) return 'Shared rooms must be 1 to ' + roomLimit.toLocaleString('en-US') + '.';

    for (const team of teamCompare.teams) {
      const problem = teamProblem(team);
      if (problem) return problem;
    }

    return '';
  });

  const races = $derived(roomsInvalid ? 0 : Number(teamCompare.rooms) * teamCompare.teams.length);
  // Everything a run depends on, so a result can say it no longer matches the form.
  const inputKey = $derived(
    JSON.stringify([
      course?.course_id,
      setup,
      simulatorSession.seed,
      teamCompare.rooms,
      teamCompare.teams
    ])
  );

  /** A non-negative seed the simulator's signed 32-bit field accepts. */
  const randomSeed = (): number => Math.floor(Math.random() * 2 ** 31);

  function courseLabel(courseId: number): string {
    const raceCourse = simulatorCourseData.courses.get(courseId);
    return raceCourse
      ? trackName(raceCourse.race_track_id) +
          ' ' +
          raceCourse.distance.toLocaleString('en-US') +
          ' m'
      : 'course ' + courseId;
  }

  /** Why a comparison failed, in words: a simulator without CM data or a busy one needs explaining. */
  function errorText(reason: unknown): string {
    if (reason instanceof HttpError && reason.status === 503)
      return 'Team compare races real CM rooms, and the simulator has no CM data loaded right now. Try again later.';
    if (reason instanceof HttpError && reason.status === 429)
      return 'The simulator is busy. Try again in a moment.';

    return reason instanceof Error ? reason.message : 'The teams could not be compared.';
  }

  function showResult() {
    resultPanel?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  async function compare(): Promise<void> {
    if (busy || blocked || !course) return;

    const target = structuredClone($state.snapshot(course));
    const teams = structuredClone($state.snapshot(teamCompare.teams));
    const key = inputKey;
    const track = [
      optionLabel(GROUND_OPTIONS, simulatorSession.ground),
      optionLabel(WEATHER_OPTIONS, simulatorSession.weather),
      optionLabel(SEASON_OPTIONS, simulatorSession.season)
    ]
      .filter(Boolean)
      .join(', ');

    busy = true;
    error = '';
    try {
      const body = buildTeamsRequest({
        courseId: target.course_id,
        seed: Number(simulatorSession.seed),
        rooms: Number(teamCompare.rooms),
        setup: $state.snapshot(setup),
        teams: teams.map((team) => ({
          name: team.name,
          runners: team.umas.map((uma) => ({
            trainee: uma.trainee,
            skills: uma.skills,
            fanCount: uma.fanCount
          }))
        }))
      });

      const response = await simulatorRepository.teams({ body: { ...body } });
      run = { result: response.result, teams, course: target, track, key };
      await tick();
      showResult();
    } catch (reason) {
      error = errorText(reason);
    } finally {
      busy = false;
    }
  }
</script>

{#if error}
  {#key error}
    <Banner
      title="Could not compare the teams"
      tone="danger"
      reportable={false}
      dismissible
      ondismiss={() => (error = '')}
    >
      {error}
    </Banner>
  {/key}
{/if}
<SimulatorShell
  mode="teams"
  showUma={false}
>
  <div class="teams-workspace">
    <div
      class="teams-form"
      role="group"
      aria-label="Team compare setup"
    >
      <SimSection
        number={1}
        title="Race"
        note="Every team races the exact same real CM rooms, seeds, and gates"
      >
        {#snippet actions()}<CourseButtons details={false} />{/snippet}
        <RaceBar bare>
          {#snippet extra()}
            <div class="run-fields">
              <div class="run-field samples">
                <TextField
                  id="teams-rooms"
                  type="number"
                  min={1}
                  max={roomLimit}
                  label="Shared rooms"
                  error={roomsInvalid
                    ? 'Enter 1–' + roomLimit.toLocaleString('en-US') + '.'
                    : undefined}
                  bind:value={teamCompare.rooms}
                />
              </div>
              <div class="run-field seed-setting">
                <TextField
                  id="teams-seed"
                  label="Seed"
                  type="number"
                  min={-2147483648}
                  max={2147483647}
                  error={seedInvalid
                    ? 'Enter a whole number from −2,147,483,648 to 2,147,483,647.'
                    : undefined}
                  bind:value={simulatorSession.seed}
                />
                <Button
                  variant="secondary"
                  size="sm"
                  icon="dice"
                  ariaLabel="Random seed"
                  onclick={() => (simulatorSession.seed = String(randomSeed()))}
                />
              </div>
            </div>
          {/snippet}
        </RaceBar>
        <SimulatorCourseProfile
          {course}
          compact
          showHeader={false}
        />
      </SimSection>
      <TeamLineups
        number={2}
        {course}
      />
    </div>
    <!-- Comparing stays in reach while the form scrolls. -->
    <RunBar
      label="Compare teams"
      {busy}
    >
      {#snippet summary()}
        {#if busy}
          <strong>Racing the teams…</strong>
          <span>{races.toLocaleString('en-US')} races</span>
        {:else if blocked}
          <span class="blocked">{blocked}</span>
        {:else}
          <strong>
            {teamCompare.teams.length}
            {teamCompare.teams.length === 1 ? 'team' : 'teams'} on the same {Number(
              teamCompare.rooms
            ).toLocaleString('en-US')} rooms
          </strong>
          <span>
            {races.toLocaleString('en-US')} total races{course
              ? ', ' + courseLabel(course.course_id)
              : ''}
          </span>
        {/if}
      {/snippet}
      {#if run}
        <Button
          variant="ghost"
          size="sm"
          icon="chart"
          disabled={busy}
          onclick={showResult}
        >
          See result
        </Button>
      {/if}
      <Button
        size="sm"
        icon="chart"
        loading={busy}
        disabled={busy || Boolean(blocked)}
        onclick={compare}
      >
        Compare teams
      </Button>
    </RunBar>
    {#if run}
      <div
        class="team-result-panel"
        bind:this={resultPanel}
      >
        {#key run}
          <TeamComparisonResult
            comparison={run.result}
            teams={run.teams}
            course={run.course}
            track={run.track}
            {courseLabel}
            stale={run.key !== inputKey}
          />
        {/key}
      </div>
    {/if}
  </div>
</SimulatorShell>

<style>
  @import './team-compare-page.css';
</style>
