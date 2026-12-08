<script lang="ts">
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import {
    OPTIMIZE_MODES,
    type OptimizeMode,
    type OptimizeTtGoal
  } from '../../requests/optimize-request';
  import CourseButtons from '../../shell/CourseButtons.svelte';
  import RaceBar from '../../shell/RaceBar.svelte';
  import SimSection from '../../shell/SimSection.svelte';
  import ToggleField from '../../shell/ToggleField.svelte';
  import {
    GROUND_OPTIONS,
    SEASON_OPTIONS,
    simulatorCourseData,
    simulatorSession,
    TIME_OPTIONS,
    WEATHER_OPTIONS
  } from '../../simulator-session.svelte';
  import BuildBudget from './BuildBudget.svelte';
  import TrackPool from './TrackPool.svelte';
  import type { TeamTrialsMode } from './track-pool';
  import { buildSearch } from './build-search.svelte';

  /**
   * The setup: what the build is for, where she races, the course (or, in Team Trials, the pool of tracks) and its
   * conditions; then, when the row has room, her SP, fans and Fast Learner, followed by the HP she loses to debuffs.
   * The search's seed and how many builds it tries are not the reader's to set.
   */
  interface Props {
    teamTrials: boolean;
    /** Her SP, fans and Fast Learner are in the second row here; narrower, they stay above the skills on offer. */
    budgetHere?: boolean;
  }

  let { teamTrials, budgetHere = $bindable(false) }: Props = $props();

  /** From this width the grid is ten columns (build-goal.css), with room for her SP and fans in the second row. */
  const TEN_COLUMNS = 1300;

  let width = $state(0);

  $effect(() => {
    budgetHere = width >= TEN_COLUMNS;
  });

  const MODE_LABELS: Record<OptimizeMode, string> = {
    cm: 'Champions Meeting',
    tt_sprint: 'Team Trials (Sprint)',
    tt_mile: 'Team Trials (Mile)',
    tt_medium: 'Team Trials (Medium)',
    tt_long: 'Team Trials (Long)',
    tt_dirt: 'Team Trials (Dirt)'
  };

  const MODE_OPTIONS = OPTIMIZE_MODES.map((mode) => ({ value: mode, label: MODE_LABELS[mode] }));

  const TT_GOAL_OPTIONS: Array<{ value: OptimizeTtGoal; label: string; title: string }> = [
    {
      value: 'points',
      label: 'TT Points',
      title:
        'Optimize raw Team Trials points per race including placement and good positioning alongside skill activations, strong start, target time and rushing'
    },
    {
      value: 'procs',
      label: 'Skill Procs',
      title:
        'Optimize own raw Team Trials points only: skill activations, strong start, target time and rushing, ignoring placement'
    },
    {
      value: 'rating',
      label: 'Uma Rating',
      title:
        'Maximize career Uma skill rating (evaluation score scaled by her aptitudes across all offered skills)'
    }
  ];
</script>

<SimSection
  number={2}
  title="Setup"
  note="The race, her SP and the search"
>
  {#snippet actions()}{#if !teamTrials}<CourseButtons />{/if}{/snippet}
  <!-- One grid: what the search plans for and the race first, then her SP and the debuffs she takes. -->
  <div
    class="goal"
    class:team-trials={teamTrials}
    bind:clientWidth={width}
  >
    <SelectField
      id="build-mode"
      label="Plan for"
      options={MODE_OPTIONS}
      bind:value={buildSearch.mode}
    />
    {#if teamTrials}
      <ToggleField
        id="build-tt-goal"
        label="Optimize for"
        options={TT_GOAL_OPTIONS}
        bind:value={buildSearch.ttGoal}
      />
    {:else}
      <RaceBar
        bare
        courseOnly
      />
      <ToggleField
        id="build-ground"
        label="Ground"
        options={GROUND_OPTIONS}
        bind:value={simulatorSession.ground}
      />
      <ToggleField
        id="build-weather"
        label="Weather"
        options={WEATHER_OPTIONS}
        bind:value={simulatorSession.weather}
      />
      <ToggleField
        id="build-season"
        label="Season"
        options={SEASON_OPTIONS}
        bind:value={simulatorSession.season}
      />
      <ToggleField
        id="build-time"
        label="Time of day"
        options={TIME_OPTIONS}
        bind:value={simulatorSession.startTime}
      />
    {/if}
    {#if budgetHere}<BuildBudget />{/if}
    <div class="pair">
      <TextField
        id="build-debuffs"
        label="HP debuffs"
        type="number"
        min={0}
        max={256}
        bind:value={buildSearch.debuffs.count}
      />
      <TextField
        id="build-debuff-percent"
        label="% HP each"
        type="number"
        min={0.1}
        max={100}
        step={0.5}
        bind:value={buildSearch.debuffs.percent}
      />
    </div>
    {#if teamTrials}
      <p class="tt-conditions">
        {#if buildSearch.ttGoal === 'rating'}
          Career skill rating counts every offered skill scaled by her aptitudes; validation races
          still draw Team Trials courses, seasons, weather and track conditions.
        {:else}
          Season, weather and going are drawn per race: Spring 40%, Summer/Autumn/Winter 20% · Sunny
          59%, Cloudy 30%, Rainy 10%, Snowy 1% · Firm 77%, Good 12%, Soft 6%, Heavy 5%.
        {/if}
      </p>
      <div class="pool">
        <TrackPool
          mode={buildSearch.mode as TeamTrialsMode}
          courseLookup={simulatorCourseData.courses}
          bind:picked={
            () => buildSearch.tracks[buildSearch.mode as TeamTrialsMode],
            (value) => (buildSearch.tracks[buildSearch.mode as TeamTrialsMode] = value)
          }
        />
      </div>
    {/if}
  </div>
</SimSection>

<style>
  @import './build-goal.css';
</style>
