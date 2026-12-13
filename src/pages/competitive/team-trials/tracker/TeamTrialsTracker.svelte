<script lang="ts">
  import { tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import type { SkillEffectAlternative } from '@/lib/game-data/skills/skill-effects';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Menu from '@/components/navigation/Menu.svelte';
  import { theme } from '@/stores/theme';
  import type { CourseData } from '../../race-analysis/replay/replay-course';
  import SessionKpis from '../../sessions/SessionKpis.svelte';
  import type { SessionKpi } from '../../sessions/session-kpis';
  import {
    buildSessionTeamContext,
    scopeToTeamFocus
  } from '../../sessions/team/session-team-focus';
  import { buildUmaRecords } from '../../sessions/umas/session-uma-records';
  import {
    buildTeamTrialLeaderboard,
    DISTANCE_CATEGORIES,
    filterAndSortTeamTrialUmas,
    type TeamTrialDistanceCategory,
    type TeamTrialRosterFilter,
    type TeamTrialSortKey
  } from './team-trial-leaderboard';
  import { teamTrialPoints } from './team-trial-points';
  import type { TtVeteranCandidate } from '../optimizer/tt-veterans';
  import TeamTrialsCategoryBreakdown from './TeamTrialsCategoryBreakdown.svelte';
  import TeamTrialsOverviewChart from './TeamTrialsOverviewChart.svelte';
  import TeamTrialsRosterTable from './TeamTrialsRosterTable.svelte';
  import TeamTrialsTrendChart from './TeamTrialsTrendChart.svelte';

  let {
    captures,
    skillCatalog,
    skillNames = new Map<number, string>(),
    skillEffects,
    courses,
    veterans = [],
    onwatchreplay
  }: {
    captures: ParsedRaceCapture[];
    skillCatalog?: Map<number, SkillData>;
    skillNames?: Map<number, string>;
    skillEffects?: Map<number, SkillEffectAlternative[]>;
    courses?: CourseData;
    veterans?: readonly TtVeteranCandidate[];
    onwatchreplay?: (raceIndex: number, runnerIndex?: number) => void;
  } = $props();

  const sectionId = $props.id();
  const phoneQuery = new MediaQuery('max-width: 767px');

  let width = $state(0);
  let roster = $state<TeamTrialRosterFilter>('all');
  let distance = $state<'' | TeamTrialDistanceCategory>('');
  let scenario = $state('');
  let sort = $state<TeamTrialSortKey>('avg_score');
  let query = $state('');
  let viewMode = $state<'table' | 'grid'>('table');
  let expandedKey = $state<string>();
  let flashedKey = $state<string>();
  let survivalTolerance = $state(0);
  let rosterHost = $state<HTMLElement>();

  const dark = $derived($theme === 'dark');
  const compact = $derived(width > 0 && width < 560);

  const leaderboard = $derived(buildTeamTrialLeaderboard(captures, { skillCatalog, skillNames }));
  const pointsData = $derived(teamTrialPoints(captures));

  const sessionTeamContext = $derived(buildSessionTeamContext(captures));
  const sessionScope = $derived(
    scopeToTeamFocus(sessionTeamContext, sessionTeamContext.defaultSelection)
  );
  const umaRecords = $derived(
    buildUmaRecords(sessionScope.playerRaces, {
      skillNames,
      skillCatalog,
      skillEffects
    })
  );

  const availableDistances = $derived.by(() => {
    if (!leaderboard) return [];
    const seen = new Set<TeamTrialDistanceCategory>();
    for (const uma of leaderboard.umas) {
      for (const cat of DISTANCE_CATEGORIES) {
        if (uma.distanceStats[cat]) seen.add(cat);
      }
    }
    return DISTANCE_CATEGORIES.filter((cat) => seen.has(cat));
  });

  const availableScenarios = $derived.by(() => {
    if (!leaderboard) return [];
    return [
      ...new Set(leaderboard.umas.map((u) => u.scenario).filter((s): s is string => Boolean(s)))
    ].sort();
  });

  const hasBench = $derived(Boolean(leaderboard?.umas.some((u) => !u.inCurrentTeam)));
  const hasSwitches = $derived(Boolean(leaderboard?.umas.some((u) => u.switchesDistance)));
  const showRosterFilter = $derived(hasBench || hasSwitches);

  const rosterOptions = $derived([
    { value: 'all', label: 'All Umas', short: 'All' },
    { value: 'current', label: 'Current team', short: 'Team' },
    ...(hasBench ? [{ value: 'bench', label: 'Bench', short: 'Bench' }] : []),
    ...(hasSwitches ? [{ value: 'switches', label: 'Distance switch', short: 'Switch' }] : [])
  ]);

  $effect(() => {
    if (!showRosterFilter && roster !== 'all') {
      roster = 'all';
    }
  });

  const sortOptions: { value: TeamTrialSortKey; label: string }[] = [
    { value: 'avg_score', label: 'Avg score' },
    { value: 'median', label: 'Median score' },
    { value: 'consistency', label: 'Consistency (CV%)' },
    { value: 'top1_rate', label: 'Top-1 rate' },
    { value: 'top3_rate', label: 'Top-3 rate' },
    { value: 'win_rate', label: 'Team win rate' },
    { value: 'full_spurt_rate', label: 'Full spurt rate' },
    { value: 'finish_order', label: 'Avg finish order' },
    { value: 'races', label: 'Races' }
  ];

  const filteredUmas = $derived.by(() => {
    if (!leaderboard) return [];
    return filterAndSortTeamTrialUmas(leaderboard.umas, {
      roster,
      distance,
      scenario,
      sort,
      query
    });
  });

  const filtersDirty = $derived(
    roster !== 'all' || distance !== '' || scenario !== '' || sort !== 'avg_score' || query !== ''
  );

  const summaryKpis = $derived.by((): SessionKpi[] => {
    if (!leaderboard || leaderboard.raceCount === 0) return [];
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    const validRounds = captures.filter(
      (capture) => capture.teamTrial !== undefined && !capture.teamTrial.unmatchedTeam
    );
    const roundCount = validRounds.length;
    const roundWins = validRounds.filter((capture) => capture.teamTrial?.winType === 1).length;
    const teamWinRate =
      roundCount > 0 ? roundWins / roundCount : leaderboard.winCount / leaderboard.raceCount;
    const teamAvgValue = pointsData?.teamAverage;
    const teamAvg =
      teamAvgValue !== undefined ? Math.round(teamAvgValue).toLocaleString('en-US') : '-';
    const matchEstimate =
      teamAvgValue !== undefined ? Math.round(teamAvgValue * 5).toLocaleString('en-US') : null;
    const latestDetailBase = leaderboard.currentTeamDate
      ? `${leaderboard.currentTeamSize} active on ${leaderboard.currentTeamDate}`
      : `${leaderboard.currentTeamSize} active on team`;
    const latestDetail = matchEstimate
      ? `~${matchEstimate} / match · ${latestDetailBase}`
      : latestDetailBase;
    return [
      {
        id: 'tt-matches-races',
        label: 'Matches & Races',
        value: `${leaderboard.matchCount} / ${roundCount}`,
        detail: `${leaderboard.umas.length} Umas tracked`
      },
      {
        id: 'tt-win-rate',
        label: 'Team Win Rate',
        value: pct(teamWinRate),
        detail: `${roundWins} of ${roundCount} rounds`
      },
      {
        id: 'tt-top-rates',
        label: 'Individual Top-1 / Top-3',
        value: `${pct(leaderboard.top1Count / leaderboard.raceCount)} / ${pct(leaderboard.top3Count / leaderboard.raceCount)}`,
        detail: `${leaderboard.top1Count} top-1, ${leaderboard.top3Count} top-3 (${leaderboard.raceCount} runs)`
      },
      {
        id: 'tt-latest-team',
        label: 'Latest Match & Current Team Avg',
        value: teamAvg,
        detail: latestDetail
      }
    ];
  });

  function resetFilters() {
    roster = 'all';
    distance = '';
    scenario = '';
    sort = 'avg_score';
    query = '';
  }

  async function jumpToUma(umaKey: string) {
    roster = 'all';
    distance = '';
    scenario = '';
    query = '';
    expandedKey = umaKey;
    await tick();
    const target = rosterHost?.querySelector<HTMLElement>(
      `[data-tt-uma-key="${CSS.escape(umaKey)}"]`
    );
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    flashedKey = umaKey;
    setTimeout(() => {
      if (flashedKey === umaKey) flashedKey = undefined;
    }, 1600);
  }
</script>

<div
  class="tt-tracker"
  bind:clientWidth={width}
>
  {#if leaderboard?.warnings.length}
    <Banner
      title="Replay notices"
      tone="warning"
      reportable={false}
    >
      <ul class="tt-warning-list">
        {#each leaderboard.warnings as warning (warning)}
          <li>{warning}</li>
        {/each}
      </ul>
    </Banner>
  {/if}

  {#if summaryKpis.length}
    <SessionKpis
      label="Team Trials summary"
      kpis={summaryKpis}
    />
  {/if}

  {#if leaderboard}
    <section
      class="tt-diagnostics"
      aria-label="Team score diagnostics"
    >
      <TeamTrialsOverviewChart
        {leaderboard}
        {pointsData}
        {dark}
        {compact}
        oninspectuma={(key) => void jumpToUma(key)}
      />
      <TeamTrialsCategoryBreakdown
        {captures}
        {leaderboard}
        activeDistance={distance}
        onselectdistance={(cat) => {
          distance = cat;
        }}
        oninspectuma={(key) => void jumpToUma(key)}
      />
    </section>

    <TeamTrialsTrendChart
      {leaderboard}
      {dark}
      {compact}
      oninspectuma={(key) => void jumpToUma(key)}
    />

    <section
      class="tt-roster-panel"
      aria-label="Roster performance"
      bind:this={rosterHost}
    >
      <header class="tt-roster-toolbar">
        <div class="tt-roster-title">
          <h2>Roster performance</h2>
          <span class="tt-count">
            {filteredUmas.length === leaderboard.umas.length
              ? `${leaderboard.umas.length} Umas`
              : `${filteredUmas.length} of ${leaderboard.umas.length} Umas`}
          </span>
        </div>

        <div
          class="tt-filter-controls"
          class:has-roster-filter={showRosterFilter}
        >
          {#if showRosterFilter}
            <div class="tt-roster-filter-wrap">
              <SegmentedControl
                compact
                label="Roster filter"
                options={rosterOptions}
                bind:value={roster}
              />
            </div>
          {/if}
          {#if availableDistances.length > 1}
            <div class="tt-filter-select">
              <SelectFieldSlim
                id={`${sectionId}-distance`}
                label="Distance"
                hideLabel
                options={[
                  { value: '', label: 'All distances' },
                  ...availableDistances.map((cat) => ({ value: cat, label: cat }))
                ]}
                bind:value={distance}
              />
            </div>
          {/if}
          {#if availableScenarios.length > 1}
            <div class="tt-filter-select">
              <SelectFieldSlim
                id={`${sectionId}-scenario`}
                label="Scenario"
                hideLabel
                options={[
                  { value: '', label: 'All scenarios' },
                  ...availableScenarios.map((item) => ({ value: item, label: item }))
                ]}
                bind:value={scenario}
              />
            </div>
          {/if}
          <div class="tt-filter-select">
            <SelectFieldSlim
              id={`${sectionId}-sort`}
              label="Sort"
              hideLabel
              options={sortOptions}
              bind:value={sort}
            />
          </div>
          <div class="tt-filter-search">
            <TextField
              id={`${sectionId}-query`}
              label="Search"
              hideLabel
              type="search"
              placeholder="Search Uma or skill..."
              bind:value={query}
            />
          </div>
        </div>

        <div class="tt-roster-actions">
          <SegmentedControl
            compact
            label="Roster view mode"
            options={[
              { value: 'table', label: 'Table' },
              { value: 'grid', label: 'Detailed Grid', short: 'Grid' }
            ]}
            bind:value={viewMode}
          />
          {#if filtersDirty && !phoneQuery.current}
            <Button
              size="sm"
              variant="secondary"
              onclick={resetFilters}
            >
              Reset
            </Button>
          {:else if phoneQuery.current && filtersDirty}
            <Menu
              label="Filter actions"
              icon="more"
              iconOnly
              items={[{ id: 'reset', label: 'Reset filters', icon: 'refresh' }]}
              onselect={(id) => {
                if (id === 'reset') resetFilters();
              }}
            />
          {/if}
        </div>
      </header>

      <TeamTrialsRosterTable
        umas={filteredUmas}
        {viewMode}
        sortKey={sort}
        distanceFilter={distance}
        strongStartBaseline={leaderboard.strongStartBaseline}
        bind:expandedKey
        {flashedKey}
        {dark}
        {compact}
        {umaRecords}
        playerRaces={sessionScope.playerRaces}
        neutral={{ win: sessionScope.neutralUmaWinRate, top3: sessionScope.neutralTop3Rate }}
        {captures}
        {courses}
        {skillNames}
        {skillCatalog}
        {skillEffects}
        {veterans}
        bind:survivalTolerance
        {onwatchreplay}
      />
    </section>
  {/if}
</div>

<style>
  @import './team-trials-tracker.css';
</style>
