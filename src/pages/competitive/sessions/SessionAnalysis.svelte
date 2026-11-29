<script lang="ts">
  import { onMount, tick } from 'svelte';
  import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import { analyzeMultiRace } from '@/lib/race/multi-race-analysis';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import {
    loadSkillEffects,
    type SkillEffectAlternative
  } from '@/lib/game-data/skills/skill-effects';
  import { formatRaceTime, ordinalPlace } from '@/lib/race/replay/race-display';
  import Button from '@/components/controls/Button.svelte';
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import RunnerBuildDetails from '../runners/RunnerBuildDetails.svelte';
  import type { RaceContext } from '../runners/race-aptitudes';
  import SessionTeamPicker from './team/SessionTeamPicker.svelte';
  import SessionYourUmas from './umas/SessionYourUmas.svelte';
  import SessionUmaDetails from './umas/SessionUmaDetails.svelte';
  import SessionField from './field/SessionField.svelte';
  import SessionSkills from './skills/SessionSkills.svelte';
  import SessionTeamTrialPoints from './points/SessionTeamTrialPoints.svelte';
  import { teamTrialPoints } from './points/team-trial-points';
  import { styleColors } from '../analysis-view';
  import {
    ALL_UPLOADED_TEAMS,
    buildSessionTeamContext,
    scopeToTeamFocus
  } from './team/session-team-focus';
  import { buildUmaRecords } from './umas/session-uma-records';

  type SessionView = 'umas' | 'uma-details' | 'points' | 'field' | 'skills';

  let {
    captures,
    activeRaceIndex,
    raceContext,
    skillNames = new Map<number, string>(),
    skillCatalog: providedSkillCatalog,
    pending = false,
    onselectrace,
    onreplay
  }: {
    captures: ParsedRaceCapture[];
    activeRaceIndex?: number;
    raceContext?: RaceContext;
    skillNames?: Map<number, string>;
    skillCatalog?: Map<number, SkillData>;
    pending?: boolean;
    onselectrace?: (index: number, runner?: number) => void;
    onreplay?: (index: number, runner?: number, time?: number) => void;
  } = $props();

  const allViews: (TabItem & { id: SessionView })[] = [
    { id: 'umas', label: 'Your Umas', icon: 'users' },
    { id: 'uma-details', label: 'Uma details', icon: 'user' },
    { id: 'points', label: 'Points', icon: 'trophy' },
    { id: 'field', label: 'Field', icon: 'chart' },
    { id: 'skills', label: 'Skills', icon: 'star' }
  ];

  const sessionId = $props.id();
  const panelId = sessionId + '-panel';

  let view = $state<SessionView>('umas');
  let visited = $state<SessionView[]>(['umas']);
  let navigation = $state<HTMLElement>();
  let panels = $state<HTMLElement>();
  let reservedHeight = $state<number>();

  let selectedTeamId = $state(ALL_UPLOADED_TEAMS);
  let selectedUmaKey = $state<string>();
  let survivalTolerance = $state(0);
  let skillRunners = $state('all');
  let skillStyle = $state('all');
  let selectedSkillUma = $state('all');

  let loadedSkillCatalog = $state.raw<Map<number, SkillData>>();
  let skillEffects = $state.raw<Map<number, SkillEffectAlternative[]>>();

  const skillCatalog = $derived(providedSkillCatalog ?? loadedSkillCatalog);

  let detail = $state<RaceRunner>();
  let detailRace = $state(0);

  const teamContext = $derived(buildSessionTeamContext(captures));
  const activeTeamId = $derived(
    selectedTeamId === ALL_UPLOADED_TEAMS ||
      teamContext.teams.some((team) => team.id === selectedTeamId)
      ? selectedTeamId
      : ALL_UPLOADED_TEAMS
  );
  const scope = $derived(scopeToTeamFocus(teamContext, activeTeamId));
  const analysis = $derived(analyzeMultiRace(scope.captures));
  const points = $derived(teamTrialPoints(scope.captures));
  const records = $derived(
    buildUmaRecords(scope.playerRaces, { skillNames, skillCatalog, skillEffects })
  );
  const views = $derived(
    allViews.filter(
      (item) =>
        (item.id !== 'points' || points !== undefined) &&
        (item.id !== 'uma-details' || records.length > 0)
    )
  );
  const activeUmaKey = $derived(
    selectedUmaKey && records.some((record) => record.key === selectedUmaKey)
      ? selectedUmaKey
      : records[0]?.key
  );

  const resimulated = $derived(captures.filter((capture) => capture.detailed).length);
  const showsResimulation = $derived(
    captures.some((capture) => capture.detailed || capture.original !== undefined)
  );

  $effect(() => {
    captures;
    detail = undefined;
  });

  $effect(() => {
    if (view === 'points' && points === undefined) view = 'umas';
    if (view === 'uma-details' && records.length === 0) view = 'umas';
  });

  async function select(next: SessionView) {
    if (next === view) return;

    reservedHeight = panels?.offsetHeight;
    if (!visited.includes(next)) visited = [...visited, next];
    view = next;

    await tick();
    releaseReservedHeight();
  }

  function releaseReservedHeight() {
    if (reservedHeight === undefined) return;

    const page = document.documentElement;
    const roomBelowViewport = Math.max(0, page.scrollHeight - window.scrollY - window.innerHeight);
    const remaining = reservedHeight - roomBelowViewport;
    const viewHeight =
      panels?.querySelector<HTMLElement>(':scope > :not([hidden])')?.offsetHeight ?? 0;

    reservedHeight = remaining > viewHeight ? remaining : undefined;
  }

  async function show(next: SessionView) {
    await select(next);
    if ((navigation?.getBoundingClientRect().top ?? 0) < 0) {
      navigation?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }

  function inspectBuild(runner: RaceRunner, raceIndex: number) {
    detail = runner;
    detailRace = raceIndex;
  }

  function inspectUma(umaKey: string) {
    selectedUmaKey = umaKey;
    void show('uma-details');
  }

  function filterSkillsForOwnUma(umaKey: string) {
    skillRunners = 'own';
    skillStyle = 'all';
    selectedSkillUma = umaKey;
    void show('skills');
  }

  function filterSkillsForFieldUma(charaKey: string) {
    skillRunners = 'all';
    skillStyle = 'all';
    selectedSkillUma = charaKey;
    void show('skills');
  }

  function filterSkillsForStyle(styleId: string) {
    skillRunners = 'all';
    skillStyle = styleId;
    selectedSkillUma = 'all';
    void show('skills');
  }

  function replayInspected() {
    const runner = detail?.index;
    detail = undefined;
    onreplay?.(detailRace, runner);
  }

  onMount(() => {
    if (!providedSkillCatalog) {
      void loadSkills()
        .then((catalog) => (loadedSkillCatalog = catalog))
        .catch(() => {});
    }

    void loadSkillEffects()
      .then((effects) => (skillEffects = effects))
      .catch(() => {});
  });
</script>

<svelte:window
  onscroll={releaseReservedHeight}
  onresize={releaseReservedHeight}
/>
<div class="session-analysis">
  <div
    class="session-navigation"
    bind:this={navigation}
  >
    <Tabs
      compact
      variant="pills"
      label="Session analysis views"
      items={views}
      controls={panelId}
      bind:value={() => view, (next) => void select(next as SessionView)}
    />
    <div class="session-controls">
      {#if teamContext.teams.length > 0}
        <SessionTeamPicker
          context={teamContext}
          value={activeTeamId}
          onchange={(next) => {
            selectedTeamId = next;
            selectedUmaKey = undefined;
            selectedSkillUma = 'all';
          }}
        />
      {/if}
      <dl
        class="session-totals"
        aria-label="Session totals"
      >
        <div>
          <dt>races</dt>
          <dd>
            {scope.races.length.toLocaleString()}
            {#if !scope.isAllTeams}
              <small>/ {captures.length.toLocaleString()}</small>
            {/if}
          </dd>
        </div>
        <div>
          <dt>your Umas</dt>
          <dd>{records.length.toLocaleString()}</dd>
        </div>
        {#if showsResimulation}
          <div class="resimulated">
            <dt>resimulated</dt>
            <dd>
              {resimulated}
              <small>/ {captures.length}</small>
              {#if pending}
                <span
                  class="pending"
                  role="status"
                >
                  Running
                </span>
              {/if}
            </dd>
            {#if pending}
              <span
                class="simulation-progress"
                aria-hidden="true"
              >
                <i style:width={(resimulated / Math.max(1, captures.length)) * 100 + '%'}></i>
              </span>
            {/if}
          </div>
        {/if}
      </dl>
    </div>
  </div>

  <div
    id={panelId}
    class="session-panels"
    role="tabpanel"
    aria-label={views.find((item) => item.id === view)?.label}
    style:min-height={reservedHeight === undefined ? undefined : reservedHeight + 'px'}
    bind:this={panels}
  >
    {#if visited.includes('umas')}
      <div hidden={view !== 'umas'}>
        <SessionYourUmas
          {scope}
          {records}
          selectedUmaKey={activeUmaKey}
          {activeRaceIndex}
          bind:survivalTolerance
          {skillCatalog}
          {pending}
          onbuild={inspectBuild}
          oninspectuma={inspectUma}
          {onselectrace}
        />
      </div>
    {/if}
    {#if records.length > 0 && visited.includes('uma-details')}
      <div hidden={view !== 'uma-details'}>
        <SessionUmaDetails
          {records}
          selectedKey={activeUmaKey}
          playerRaces={scope.playerRaces}
          neutral={{ win: scope.neutralUmaWinRate, top3: scope.neutralTop3Rate }}
          {raceContext}
          bind:survivalTolerance
          {skillNames}
          {skillCatalog}
          {skillEffects}
          onselectuma={(key) => (selectedUmaKey = key)}
          onbuild={inspectBuild}
          onskills={filterSkillsForOwnUma}
        />
      </div>
    {/if}
    {#if points && visited.includes('points')}
      <div hidden={view !== 'points'}>
        <SessionTeamTrialPoints data={points} />
      </div>
    {/if}
    {#if visited.includes('field')}
      <div hidden={view !== 'field'}>
        <SessionField
          {analysis}
          captures={scope.captures}
          onstyle={filterSkillsForStyle}
          onuma={filterSkillsForFieldUma}
        />
      </div>
    {/if}
    {#if visited.includes('skills')}
      <div hidden={view !== 'skills'}>
        <SessionSkills
          {analysis}
          playerRaces={scope.playerRaces}
          umas={records}
          bind:runners={skillRunners}
          bind:style={skillStyle}
          bind:selectedUma={selectedSkillUma}
          {skillNames}
          courseId={scope.captures[0]?.courseId}
          raceInstanceId={scope.captures[0]?.raceInstanceId}
        />
      </div>
    {/if}
  </div>
</div>

<div class="runner-build-dialog">
  <Dialog
    open={Boolean(detail)}
    title="Runner build"
    maxWidth="600px"
    maxHeight="94dvh"
    mobileMaxHeight="94dvh"
    contentPadding="16px"
    mobileContentPadding="12px"
    onclose={() => (detail = undefined)}
  >
    {#if detail}
      {@const buildRunner = detail}
      <RunnerBuildDetails
        runner={buildRunner}
        {skillNames}
        framed
        inlineMetrics
        showOwnSparks={false}
        color={styleColors[buildRunner.result?.runningStyle ?? 0]}
        raceContext={{
          surface: raceContext?.surface,
          distance: captures[detailRace]?.raceDistance ?? raceContext?.distance
        }}
      >
        {#snippet metrics()}
          {#if buildRunner.result}
            <dl class="runner-results">
              <div>
                <dt>finish</dt>
                <dd>{ordinalPlace(buildRunner.result.finishOrder)}</dd>
              </div>
              <div>
                <dt>time</dt>
                <dd>{formatRaceTime(buildRunner.result.finishTime)}</dd>
              </div>
            </dl>
          {/if}
        {/snippet}
      </RunnerBuildDetails>
    {/if}
    {#snippet actions()}
      {#if onreplay}
        <Button
          variant="secondary"
          size="sm"
          icon="race"
          onclick={replayInspected}
        >
          View race replay
        </Button>
      {/if}
    {/snippet}
  </Dialog>
</div>

<style>
  @import '../runners/runner-results.css';
  @import '../race-analysis/replay/runner/replay-build-dialog.css';
  @import './session-analysis.css';
</style>
