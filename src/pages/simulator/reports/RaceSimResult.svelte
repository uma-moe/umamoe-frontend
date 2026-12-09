<script lang="ts">
  import { onDestroy, untrack, type Snippet } from 'svelte';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import { resolveEncodedSkill } from '@/lib/game-data/skills/skills';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import SessionRaceHistory from '@/pages/competitive/sessions/races/SessionRaceHistory.svelte';
  import SessionKpis from '@/pages/competitive/sessions/SessionKpis.svelte';
  import SessionUmaSkillsCard from '@/pages/competitive/sessions/umas/SessionUmaSkillsCard.svelte';
  import { detailBatch } from './detail-batch';
  import SimulatorBuildComparisons from './outcomes/alternatives/SimulatorBuildComparisons.svelte';
  import ReportMatchups from './outcomes/ReportMatchups.svelte';
  import { fieldRows } from './overview/field-overview';
  import ReportOverview from './overview/ReportOverview.svelte';
  import { RACE_HISTORY_LIMIT, simulatorRaceHistory } from './replay/race-history';
  import { raceReplayKpis } from './replay/representative-races';
  import ReportReplays from './replay/ReportReplays.svelte';
  import { ReportSample } from './replay/report-sample.svelte';
  import SimulatorMeanReplay from './replay/SimulatorMeanReplay.svelte';
  import ReportData from './ReportData.svelte';
  import ReportHeader from './ReportHeader.svelte';
  import { REPORT_SECTIONS, SECTION_ATTRIBUTE, type ReportSectionId } from './report-sections';
  import ReportRunnerDetails from './runner/ReportRunnerDetails.svelte';
  import { runnerSheet, runnerSkillRows, type RunnerSheet } from './runner/runner-records';
  import SimulatorRunnerFace from './SimulatorRunnerFace.svelte';
  import type { MarginUnit } from './simulation-comparison';
  import { SkillImpactStore } from './skills/impact/skill-impact.svelte';
  import SimulatorSkillImpact from './skills/impact/SimulatorSkillImpact.svelte';
  import { ReportSkillCatalog } from './skills/report-skill-catalog.svelte';
  import type { MonteCarloInput } from '../requests/race-sim-request';
  import { simulatorTeamColor } from '../simulator-roster.svelte';
  import type { MonteCarloResult } from '../simulator-repository';
  import type { SimulatorUma } from '../simulator-uma';
  import './simulation-report.css';

  let {
    result,
    input,
    umas,
    course,
    track = {},
    busy = false,
    suspended = false,
    heading = $bindable(),
    headerActions
  }: {
    result?: MonteCarloResult;
    input?: MonteCarloInput;
    umas: SimulatorUma[];
    course?: RaceCourse;
    track?: ParsedRaceCapture['track'];
    busy?: boolean;
    suspended?: boolean;
    /** The results' title element, which the page focuses when they open. */
    heading?: HTMLElement;
    /** Actions on the whole batch, shown beside the title. */
    headerActions?: Snippet;
  } = $props();

  /** How far below the viewport's top a section has to reach before its tab is marked. */
  const SECTION_LINE = 140;

  const distance = $derived(course?.distance ?? result?.report?.distance_m.at(-1) ?? 2000);
  const rows = $derived(result ? fieldRows(result, umas.length) : []);

  // Results count every race; the views that read per-race detail take the races that carry it.
  const detail = $derived(result ? detailBatch(result) : undefined);

  // The report opens on the runner the user entered, or on the favourite when the whole field was filled in.
  let focus = $state(untrack(() => initialFocus()));

  /** A second runner shown beside the followed one, card for card. */
  let compared = $state<number>();

  /** Margins and gains always show lengths and seconds; this picks which one leads. */
  let marginUnit = $state<MarginUnit>('lengths');

  let report = $state<HTMLElement>();
  let currentSection = $state<ReportSectionId>('results');

  /** A batch's races stay folded away behind the three that stand for it; a single race is its own list. */
  let racesOpen = $state(false);

  const sample = new ReportSample(() => ({ result, input, umas, course, track }));
  onDestroy(() => sample.abort());

  // The report is keyed by run, so one store lives exactly as long as this batch.
  const impacts = untrack(() => (detail ? new SkillImpactStore(detail, input) : undefined));

  const catalog = new ReportSkillCatalog('Skill names could not be loaded.');
  const skillName = (skillId: number) =>
    resolveEncodedSkill(catalog.lookup, skillId).skill?.name ?? 'Skill ' + skillId;

  const sheets = $derived.by((): RunnerSheet[] => {
    if (!detail) return [];

    const options = { result: detail, input, umas, course, distance, skillName };
    const shown = compared === undefined ? [focus] : [focus, compared];
    return shown.map((source) => runnerSheet(options, source));
  });

  const skillCards = $derived(
    detail
      ? sheets.map((sheet) => {
          const source = Number(sheet.record.key);

          return {
            source,
            rows: runnerSkillRows({
              result: detail,
              source,
              runner: sheet.record.representative,
              skillName,
              skillCatalog: catalog.lookup
            })
          };
        })
      : []
  );

  const isBatch = $derived((result?.runs ?? 0) > 1);

  // The list is only built once it is on screen: a batch's hundred races are nine hundred portraits.
  const history = $derived(
    result && (racesOpen || !isBatch)
      ? simulatorRaceHistory({
          result,
          umas,
          course,
          track,
          followed: focus,
          teamColor: simulatorTeamColor
        })
      : []
  );

  const replayKpis = $derived(
    result && isBatch
      ? raceReplayKpis({
          result,
          umas,
          followed: focus,
          onwatch: (race) => void sample.replay(race)
        })
      : []
  );

  const listedRaces = $derived(Math.min(result?.runs ?? 0, RACE_HISTORY_LIMIT));

  const sections = $derived(
    REPORT_SECTIONS.filter((section) => section.id !== 'replay' || sample.open)
  );

  function initialFocus(): number {
    const filledIn = umas.some((uma) => Boolean(uma.drawnFrom));
    const own = filledIn ? rows.find((row) => !umas[row.source]!.drawnFrom) : undefined;

    return (own ?? rows[0])?.source ?? 0;
  }

  function sectionElement(section: ReportSectionId) {
    return report?.querySelector<HTMLElement>(`[${SECTION_ATTRIBUTE}="${section}"]`);
  }

  function jump(section: string) {
    const target = sectionElement(section as ReportSectionId);
    if (!target) return;

    currentSection = section as ReportSectionId;
    target.scrollIntoView({ block: 'start', behavior: 'instant' });
  }

  /** Following the compared runner swaps the two, so the same pair stays on screen. */
  function follow(source: number) {
    if (!umas[source] || source === focus) return;

    if (source === compared) compared = focus;
    focus = source;
  }

  function compare(source: number | undefined) {
    compared = source === focus ? undefined : source;
  }

  function inspect(source: number) {
    follow(source);
    jump('runner');
  }

  // The tab of the section in view is marked as the page scrolls.
  $effect(() => {
    if (!result) return;

    let frame = 0;
    const markSectionInView = () => {
      frame = 0;
      const atPageEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      let inView = sections[0]!.id;
      for (const section of sections) {
        const top = sectionElement(section.id)?.getBoundingClientRect().top;
        if (top !== undefined && top <= SECTION_LINE) inView = section.id;
      }

      currentSection = atPageEnd ? sections.at(-1)!.id : inView;
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(markSectionInView);
    };

    addEventListener('scroll', schedule, { passive: true });
    addEventListener('resize', schedule);
    return () => {
      removeEventListener('scroll', schedule);
      removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  });
</script>

{#snippet raceList()}
  <SessionRaceHistory
    races={history}
    activeRaceIndex={sample.open ? sample.index : undefined}
    focusLabel="Followed"
    skillCatalog={catalog.lookup}
    compact
    onselectrace={(race) => void sample.replay(race)}
    onbuild={(runner) => inspect(runner.sourceIndex ?? runner.index)}
  />
{/snippet}

{#snippet owner(source: number)}
  <span class="owner">
    <SimulatorRunnerFace
      cardId={umas[source]?.cardId}
      size={16}
    />
    {umas[source]?.name}
  </span>
{/snippet}

<div
  class="simulation-report"
  aria-busy={busy}
  bind:this={report}
>
  {#if result && detail}
    <ReportHeader
      {course}
      {track}
      runs={result.runs}
      detailedRuns={detail.runs}
      runners={umas.length}
      {sections}
      current={currentSection}
      bind:heading
      actions={headerActions}
      onjump={jump}
    >
      {#snippet tools()}
        <SegmentedControl
          compact
          label="Margin unit"
          options={[
            { value: 'lengths', label: 'Lengths', short: 'L', title: 'Margins in lengths first' },
            { value: 'seconds', label: 'Seconds', short: 's', title: 'Margins in seconds first' }
          ]}
          bind:value={marginUnit}
        />
      {/snippet}
    </ReportHeader>

    <div
      class="report-section"
      data-report-section="results"
    >
      <ReportOverview
        {result}
        {umas}
        {rows}
        {focus}
        oninspect={inspect}
      />
      {#if isBatch}
        <SessionKpis
          label="Race replays"
          kpis={replayKpis}
        />
        <Disclosure
          id="report-all-races"
          title="All races"
          description={listedRaces < result.runs
            ? 'the first ' + listedRaces + ' of ' + result.runs.toLocaleString('en-US')
            : listedRaces + ' races'}
          icon="flag"
          bind:open={racesOpen}
        >
          {@render raceList()}
        </Disclosure>
      {:else}
        {@render raceList()}
      {/if}
    </div>

    {#if sheets.length > 0}
      <div data-report-section="runner">
        <ReportRunnerDetails
          result={detail}
          {input}
          {umas}
          {course}
          {rows}
          {sheets}
          {distance}
          onfocus={follow}
          oncompare={compare}
        />
      </div>
    {/if}

    <div data-report-section="race">
      <SimulatorMeanReplay
        result={detail}
        {umas}
        {course}
        {track}
        picked={compared === undefined ? [focus] : [focus, compared]}
        {suspended}
        bind:source={() => focus, (next) => follow(next ?? focus)}
      />
    </div>

    <section
      class="report-panel"
      data-report-section="skills"
      aria-label="Skills"
    >
      <header class="panel-heading">
        <h2>Skills</h2>
        <small>{umas[focus]?.name}</small>
      </header>
      {#if skillCards.length > 1}
        <div class="compare-grid">
          {#each skillCards as card (card.source)}
            <div class="compare-cell">
              {@render owner(card.source)}
              <SessionUmaSkillsCard
                umaName={umas[card.source]?.name ?? ''}
                skills={card.rows}
                witNormalized={false}
              />
            </div>
          {/each}
          {#if impacts}
            {#each skillCards as card (card.source)}
              <div class="compare-cell">
                {@render owner(card.source)}
                <SimulatorSkillImpact
                  result={detail}
                  {umas}
                  runner={card.source}
                  {distance}
                  {impacts}
                  unit={marginUnit}
                />
              </div>
            {/each}
          {/if}
        </div>
      {:else if skillCards[0]}
        <SessionUmaSkillsCard
          umaName={umas[focus]?.name ?? ''}
          skills={skillCards[0].rows}
          witNormalized={false}
        />
        {#if impacts}
          <SimulatorSkillImpact
            result={detail}
            {umas}
            runner={focus}
            {distance}
            {impacts}
            unit={marginUnit}
          />
        {/if}
      {/if}
      {#if input}
        <div
          role="region"
          aria-label="Alternative builds"
        >
          <SimulatorBuildComparisons
            {input}
            result={detail}
            {umas}
            runner={focus}
            {course}
            {distance}
            unit={marginUnit}
          />
        </div>
      {/if}
    </section>

    <section
      class="report-panel"
      data-report-section="matchups"
      aria-label="Matchups"
    >
      <header class="panel-heading">
        <h2>Matchups</h2>
      </header>
      <ReportMatchups
        result={detail}
        {umas}
        {rows}
        {distance}
        unit={marginUnit}
        oninspect={inspect}
      />
    </section>

    {#if sample.open}
      <div data-report-section="replay">
        <ReportReplays
          {result}
          {suspended}
          {sample}
        />
      </div>
    {/if}

    <ReportData
      {result}
      {input}
      {umas}
      {course}
    />
  {:else}
    <p>Run a simulation to compare outcomes.</p>
  {/if}
</div>
