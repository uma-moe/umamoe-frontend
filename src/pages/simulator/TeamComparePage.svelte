<script lang="ts">
  import { onMount, tick } from 'svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField, { type SelectOption } from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import { trackName, type RaceCourse } from '@/lib/game-data/racing/courses';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { HttpError } from '@/services/http/http-client';
  import SimulatorShell from './shell/SimulatorShell.svelte';
  import RaceBar from './shell/RaceBar.svelte';
  import CourseButtons from './shell/CourseButtons.svelte';
  import RunBar from './shell/RunBar.svelte';
  import SimSection from './shell/SimSection.svelte';
  import SimulatorCourseProfile from './courses/SimulatorCourseProfile.svelte';
  import TeamLineups from './setup/teams/TeamLineups.svelte';
  import TeamComparisonResult from './reports/teams/TeamComparisonResult.svelte';
  import {
    closestCmDataset,
    courseName,
    loadCmDatasets,
    meetingName,
    newestCmPerCourse,
    type CmDataset
  } from './setup/cm-room/cm-room';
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
    resultPanel = $state<HTMLElement>(),
    cmDatasets = $state.raw<CmDataset[]>();

  let run = $state.raw<{
    result: TeamComparison;
    teams: TeamLineup[];
    course: RaceCourse;
    setup: RaceSetupInput;
    seed: number;
    track: string;
    trackMeta: ParsedRaceCapture['track'];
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
    if (!teamCompare.teams.length) return 'Add at least one team first.';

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
      teamCompare.source,
      setup,
      simulatorSession.seed,
      teamCompare.rooms,
      teamCompare.teams
    ])
  );

  const sourceDatasets = $derived(newestCmPerCourse(cmDatasets ?? []));
  const closestDataset = $derived(
    course && cmDatasets ? closestCmDataset(cmDatasets, course) : undefined
  );

  const sourceOptions = $derived.by((): SelectOption[] => {
    const closest = {
      value: '',
      label: 'Closest matching CM' + fitNote(closestDataset?.course.course_id),
      description: closestDataset
        ? meetingName(closestDataset.snapshot) + ', ' + courseName(closestDataset.course)
        : undefined
    };

    const listed = sourceDatasets.map((dataset) => ({
      value: String(dataset.course.course_id),
      label: meetingName(dataset.snapshot) + fitNote(dataset.course.course_id),
      description: courseName(dataset.course)
    }));
    // Until the CM list loads, or when it fails to, a saved pick shows by its course.
    const savedCourseId = Number(teamCompare.source);
    const saved =
      !cmDatasets && teamCompare.source
        ? [
            {
              value: teamCompare.source,
              label: courseLabel(savedCourseId) + fitNote(savedCourseId)
            }
          ]
        : [];

    return [closest, ...saved, ...listed];
  });

  onMount(() => {
    const controller = new AbortController();
    loadCmDatasets(controller.signal)
      .then((datasets) => {
        if (controller.signal.aborted) return;

        cmDatasets = datasets;
        const listed = newestCmPerCourse(datasets).some(
          (dataset) => String(dataset.course.course_id) === teamCompare.source
        );
        if (!listed) teamCompare.source = '';
      })
      .catch(() => {
        /* Without the CM list the closest CM's rooms still work, and the simulator checks a saved pick. */
      });

    return () => controller.abort();
  });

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

  /** The simulator fits the stamina of opponents whose rooms come from another course. */
  function fitNote(sourceCourseId: number | undefined): string {
    const borrowed =
      course !== undefined && sourceCourseId !== undefined && sourceCourseId !== course.course_id;

    return borrowed ? ' (adjusted)' : '';
  }

  /** The CM whose rooms the teams raced, by its course: "CM20 on Nakayama Turf 2,500 m". */
  function sourceLabel(courseId: number): string {
    const dataset = sourceDatasets.find((item) => item.course.course_id === courseId);

    return dataset
      ? meetingName(dataset.snapshot) + ' on ' + courseName(dataset.course)
      : courseLabel(courseId);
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
    const raceSetup = $state.snapshot(setup);
    const raceSeed = Number(simulatorSession.seed);
    const key = inputKey;
    const trackMeta: ParsedRaceCapture['track'] = {
      condition: optionLabel(GROUND_OPTIONS, simulatorSession.ground),
      weather: optionLabel(WEATHER_OPTIONS, simulatorSession.weather),
      season: optionLabel(SEASON_OPTIONS, simulatorSession.season)
    };
    const track = [trackMeta.condition, trackMeta.weather, trackMeta.season]
      .filter(Boolean)
      .join(', ');

    busy = true;
    error = '';
    try {
      const body = buildTeamsRequest({
        courseId: target.course_id,
        sourceCourseId: teamCompare.source ? Number(teamCompare.source) : undefined,
        seed: raceSeed,
        rooms: Number(teamCompare.rooms),
        setup: raceSetup,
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
      run = {
        result: response.result,
        teams,
        course: target,
        setup: raceSetup,
        seed: raceSeed,
        track,
        trackMeta,
        key
      };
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
              <div class="run-field source">
                <SelectField
                  id="teams-source"
                  label="Opponents from"
                  options={sourceOptions}
                  bind:value={teamCompare.source}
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
            setup={run.setup}
            seed={run.seed}
            track={run.track}
            trackMeta={run.trackMeta}
            {sourceLabel}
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
