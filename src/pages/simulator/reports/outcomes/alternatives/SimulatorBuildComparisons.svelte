<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import SkillPoints, { LEARNED_SKILL_POINTS_NOTE } from '@/components/game/SkillPoints.svelte';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import { formatRaceTime } from '@/lib/race/replay/race-display';
  import RaceSkill from '@/pages/competitive/runners/RaceSkill.svelte';
  import SimulatorUmaEditor from '../../../setup/runner/editor/SimulatorUmaEditor.svelte';
  import RunnerRaceAptitudes from '../../RunnerRaceAptitudes.svelte';
  import RunnerStatline from '../../RunnerStatline.svelte';
  import SimulatorDistributionRow, {
    type DistributionTile
  } from '../../SimulatorDistributionRow.svelte';
  import SimulatorRunnerFace from '../../SimulatorRunnerFace.svelte';
  import { buildFieldRunners, type MonteCarloInput } from '../../../requests/race-sim-request';
  import { MAX_COMPARISON_RACES } from '../../../requests/run-limits';
  import { simulatorRepository, type MonteCarloResult } from '../../../simulator-repository';
  import { compareOutcomes, reportNumber as n, runnerColor } from '../../simulation-report';
  import {
    finishSecondsToLengths,
    finishTimeAxis,
    histogramCounts,
    marginValuesAxis,
    runnerOutcome,
    signedLengths,
    signedSeconds,
    type MarginUnit
  } from '../../simulation-comparison';
  import { finishTimeBinTitle, finishTimeDigits, racesLabel } from '../run-comparison';
  import { buildChanges, isSameBuild } from './build-changes';
  import type { SimulatorUma } from '../../../simulator-uma';

  type Outcome = ReturnType<typeof compareOutcomes>;
  type Verdict = 'faster' | 'slower' | 'unclear';

  interface Alternative {
    /** The runner whose build this replaces. */
    source: number;
    uma: SimulatorUma;
    outcome?: Outcome;
  }

  /**
   * The followed runner's builds, one row each with the same parts: the build, its key figures and a histogram. The
   * current build shows how it finishes; each alternative is raced over the batch's own races and read as a matchup
   * against it, with its lead in every race drawn as the report draws any other margin.
   */
  let {
    input,
    result,
    umas,
    runner: active,
    course,
    distance,
    unit = 'lengths'
  }: {
    input: MonteCarloInput;
    result: MonteCarloResult;
    umas: SimulatorUma[];
    /** The runner whose build is tried; alternatives entered for another runner wait until she is followed again. */
    runner: number;
    /** The course the batch ran on: it decides which aptitudes count. */
    course?: RaceCourse;
    distance: number;
    unit?: MarginUnit;
  } = $props();

  const MAX_ALTERNATIVES = 3;
  const CURRENT_BUILD = 'the current build';

  /** How an alternative stands against the current build, worded as the matchups word a pair of runners. */
  const VERDICT_PHRASES: Record<Verdict, string> = {
    faster: 'beats',
    slower: 'loses to',
    unclear: 'is level with'
  };

  let alternatives = $state<Alternative[]>([]),
    editing = $state<SimulatorUma>(),
    editingIndex = $state(-1),
    editingSource = 0,
    open = $state(false),
    busy = $state(false),
    error = $state('');

  let catalog = $state.raw(new Map<number, SkillData>());
  let request: AbortController | undefined;

  onMount(() => {
    void loadSkills()
      .then((skills) => (catalog = skills))
      .catch(() => {});
  });

  onDestroy(() => request?.abort());

  const current = $derived(umas[active]!);
  const baseline = $derived(runnerOutcome(result, active));
  const rows = $derived(alternatives.filter((row) => row.source === active));
  const uncompared = $derived(rows.filter((row) => !row.outcome).length);

  /** An alternative reruns the batch's first races, as many as one comparison may race. */
  const comparedRaces = $derived(Math.min(result.runs, MAX_COMPARISON_RACES));
  const inSeconds = $derived(unit === 'seconds');

  const person = $derived({
    name: current.name,
    cardId: current.cardId,
    color: runnerColor(active)
  });

  const averagePlace = $derived.by(() => {
    const places = result.finish_order.map((order) => order.indexOf(active) + 1);
    return places.length
      ? places.reduce((sum, place) => sum + place, 0) / places.length
      : undefined;
  });

  /** What a build's learned skills cost; null until the skills can be priced. */
  const skillPoints = (uma: SimulatorUma) =>
    skillPointTotal(
      catalog,
      uma.skills.map((skill) => skill.skillId)
    );

  const currentSkillPoints = $derived(skillPoints(current));

  const finishTimes = $derived(
    result.finish_times.map((row) => row[active]!).filter(Number.isFinite)
  );

  const timeAxis = $derived(finishTimeAxis(finishTimes));
  const timeCounts = $derived(histogramCounts(finishTimes, timeAxis));
  const timeDigits = $derived(finishTimeDigits(timeAxis));

  // Only a build that beats the current one earns the tag, and a single compared build has nothing to rank against.
  const best = $derived.by(() => {
    const compared = rows.flatMap((row) => (row.outcome ? [{ row, outcome: row.outcome }] : []));
    if (compared.length < 2) return undefined;

    const top = compared.reduce((a, b) => (b.outcome.mean > a.outcome.mean ? b : a));
    return verdict(top.outcome) === 'faster' ? top.row : undefined;
  });

  /** Lengths one second at the finish is worth at her finishing speed. */
  const lengthsPerSecond = $derived(finishSecondsToLengths(result, active, 1, distance));

  /** Under this many seconds apart, a race finished the same with both builds. */
  const SAME_FINISH_SECONDS = 1e-6;

  /**
   * A build's lead over the current build in the races it changes, in the report's leading unit: positive where it is
   * ahead. Most changes leave many races untouched, and those would bury the rest under one bar at zero.
   */
  const leads = (outcome: Outcome) =>
    outcome.gains
      .filter((gain) => Math.abs(gain) > SAME_FINISH_SECONDS)
      .map((gain) => (inSeconds ? gain : gain * lengthsPerSecond));

  // Every compared alternative shares one axis, so their histograms read against each other.
  const axis = $derived(
    marginValuesAxis(
      rows.flatMap((row) => (row.outcome ? leads(row.outcome) : [])),
      unit
    )
  );

  const pct = (value: number | null | undefined) =>
    value == null ? '-' : n(value, value >= 10 || value === 0 ? 0 : 1) + '%';

  /** A percentage-point change; ± marks no change, as the report's margins do. */
  function points(value: number) {
    const rounded = Number(value.toFixed(1));
    if (rounded === 0) return '±0 pp';
    return (rounded > 0 ? '+' : '−') + Math.abs(rounded).toFixed(1) + ' pp';
  }

  const ahead = (value: number | undefined) =>
    value !== undefined && value >= 0.05 ? ('ahead' as const) : ('' as const);

  /** Whether the alternative is faster or slower beyond the batch's noise: its whole 95% range lies on one side. */
  function verdict(outcome: Outcome): Verdict | undefined {
    if (!outcome.interval) return undefined;

    const [slowest, fastest] = outcome.interval;
    if (slowest > 0) return 'faster';
    if (fastest < 0) return 'slower';
    return 'unclear';
  }

  /** Time gained against the current build, in the report's leading unit. */
  function gained(seconds: number, digits = 2) {
    if (inSeconds) return signedSeconds(-seconds, digits);
    return signedLengths(seconds * lengthsPerSecond, digits);
  }

  /** A range of gains with the unit written once, short enough for a tile. */
  function gainedRange([low, high]: [number, number]) {
    return gained(low).replace(/ [Ls]$/, '') + ' to ' + gained(high);
  }

  const signedPoints = (change: number) =>
    (change > 0 ? '+' : '−') + Math.abs(change).toLocaleString('en-US');

  const currentTiles = $derived<DistributionTile[]>([
    {
      label: 'Typical finish',
      value: baseline.finish.count > 0 ? formatRaceTime(baseline.finish.median, 2) : '-',
      main: true,
      marked: true
    },
    {
      label: 'Avg place',
      value: averagePlace === undefined ? '-' : '#' + averagePlace.toFixed(1)
    },
    { label: 'Wins', value: pct(baseline.winRate) },
    ...(baseline.fullSpurtRate === null
      ? []
      : [{ label: 'Full spurt', value: pct(baseline.fullSpurtRate) }])
  ]);

  function alternativeTiles(outcome: Outcome): DistributionTile[] {
    const aheadRate = outcome.count ? (outcome.ahead / outcome.count) * 100 : 0;

    return [
      {
        label: 'Gain',
        value: gained(outcome.mean),
        detail: outcome.interval ? gainedRange(outcome.interval) : undefined,
        tone: ahead(outcome.mean),
        main: true
      },
      {
        label: 'Ahead in',
        value: pct(aheadRate),
        detail: 'behind in ' + pct(outcome.count ? (behind(outcome) / outcome.count) * 100 : 0),
        tone: outcome.ahead > behind(outcome) ? 'ahead' : ''
      },
      {
        label: 'Wins',
        value: pct(outcome.wins.after),
        detail: points(outcome.winChange),
        tone: ahead(outcome.winChange)
      },
      ...(outcome.fullSpurt && outcome.spurtChange !== undefined
        ? [
            {
              label: 'Full spurt',
              value: pct(outcome.fullSpurt.after),
              detail: points(outcome.spurtChange),
              tone: ahead(outcome.spurtChange)
            }
          ]
        : [])
    ];
  }

  const behind = (outcome: Outcome) =>
    outcome.gains.filter((gain) => gain < -SAME_FINISH_SECONDS).length;

  /** What the lead axis says at zero: the races the build leaves as they were, which its bars leave out. */
  function unchangedLabel(outcome: Outcome, changed: number) {
    const same = outcome.count - changed;
    if (same === 0) return undefined;

    return same.toLocaleString('en-US') + ' unchanged';
  }

  const amount = (value: number) =>
    inSeconds ? Math.abs(value).toFixed(2) + ' s' : Number(Math.abs(value).toFixed(2)) + ' L';

  function binTitle(name: string, counts: number[], races: number, bin: number) {
    const from = axis.min + bin * axis.width,
      to = from + axis.width;

    const leader = from + to > 0 ? name : 'Current build';
    const near = Math.min(Math.abs(from), Math.abs(to)),
      far = Math.max(Math.abs(from), Math.abs(to));

    return (
      leader +
      ' ahead by ' +
      amount(near).replace(/ [Ls]$/, '') +
      ' to ' +
      amount(far) +
      ': ' +
      racesLabel(counts[bin]!, races)
    );
  }

  function tick(value: number) {
    if (Math.abs(value) < 1e-9) return '0';

    if (inSeconds) {
      const fine = axis.ticks.some((mark) => Math.abs(mark * 10 - Math.round(mark * 10)) > 1e-6);
      return signedSeconds(-value, fine ? 2 : 1);
    }

    return signedLengths(value, axis.ticks.some((mark) => !Number.isInteger(mark)) ? 1 : 0);
  }

  function add() {
    editingSource = active;
    editing = structuredClone($state.snapshot(current));
    editing.name = nextAlternativeName();
    editingIndex = -1;
    open = true;
  }

  // The runner's tab already names her, so alternatives only need telling apart.
  function nextAlternativeName() {
    const names = new Set(rows.map((row) => row.uma.name));
    let number = rows.length + 1;
    while (names.has('Alternative ' + number)) number++;
    return 'Alternative ' + number;
  }

  function edit(row: Alternative, index: number) {
    editing = row.uma;
    editingIndex = index;
    editingSource = row.source;
    open = true;
  }

  function save(uma: SimulatorUma) {
    if (editingIndex < 0) alternatives = [...alternatives, { source: editingSource, uma }];
    else
      alternatives = alternatives.map((row, i) =>
        i === editingIndex ? { ...row, uma, outcome: undefined } : row
      );
  }

  async function run() {
    if (!rows.length || busy) return;
    busy = true;
    error = '';
    const snapshot = active,
      variants = [...rows];

    request?.abort();
    request = new AbortController();
    try {
      const response = await simulatorRepository.comparison({
        body: {
          input,
          seeds: result.seeds.slice(0, comparedRaces),
          source_input_index: snapshot,
          alternatives: variants.map(({ uma }) => ({
            name: uma.name,
            runner: buildFieldRunners(umas.map((u, i) => (i === snapshot ? uma : u)))[snapshot]
          }))
        },
        signal: request.signal
      });

      const measured = response.result.alternatives.map(([, value]) =>
        compareOutcomes(result, value, snapshot)
      );

      alternatives = alternatives.map((row) => {
        const at = variants.indexOf(row);
        return at < 0 ? row : { ...row, outcome: measured[at] };
      });
    } catch (reason) {
      if (!request.signal.aborted)
        error = reason instanceof Error ? reason.message : 'Could not compare builds.';
    } finally {
      busy = false;
    }
  }
</script>

{#snippet buildFacts(uma: SimulatorUma, against?: SimulatorUma)}
  {@const cost = skillPoints(uma)}
  {@const costChange =
    against && cost !== null && currentSkillPoints !== null ? cost - currentSkillPoints : 0}
  {@const changes = against ? buildChanges(against, uma, course) : undefined}
  <dl class="facts">
    <div>
      <dt>Stats</dt>
      <dd>
        <RunnerStatline
          {uma}
          baseline={against}
          aligned
        />
      </dd>
    </div>
    <div>
      <dt>Aptitude</dt>
      <dd>
        <RunnerRaceAptitudes
          {uma}
          {course}
          baseline={against}
        />
      </dd>
    </div>
    <div>
      <dt>Skills</dt>
      <dd class="learned">
        <span>{uma.skills.length} learned</span>
        <span class="cost">
          <SkillPoints
            value={cost}
            note={LEARNED_SKILL_POINTS_NOTE}
          />
          {#if costChange !== 0}
            <small>{signedPoints(costChange)}</small>
          {/if}
        </span>
      </dd>
    </div>
    {#if changes && changes.added.length > 0}
      <div>
        <dt title="Skills it adds or learns at another level">Adds</dt>
        <dd>
          {#each changes.added as skill (skill.skillId)}
            <RaceSkill id={skill.skillId} />
          {/each}
        </dd>
      </div>
    {/if}
    {#if changes && changes.removed.length > 0}
      <div class="dropped">
        <dt>Drops</dt>
        <dd>
          {#each changes.removed as skill (skill.skillId)}
            <RaceSkill id={skill.skillId} />
          {/each}
        </dd>
      </div>
    {/if}
    {#if changes && isSameBuild(changes)}
      <div>
        <dt>Changes</dt>
        <dd class="unchanged">Same build</dd>
      </div>
    {/if}
  </dl>
{/snippet}

{#snippet rowActions(row: Alternative, index: number)}
  <span class="row-actions">
    <IconButton
      size="sm"
      icon="edit"
      label={'Edit ' + row.uma.name}
      disabled={busy}
      onclick={() => edit(row, index)}
    />
    <IconButton
      size="sm"
      icon="trash"
      label={'Remove ' + row.uma.name}
      disabled={busy}
      onclick={() => (alternatives = alternatives.filter((_, at) => at !== index))}
    />
  </span>
{/snippet}

<ChartFrame
  id="simulation-build-comparison"
  title="Try a different build"
  description={'Copy ' +
    current.name +
    '’s build, change its stats, aptitudes, style or skills, and rerun the exact same races (the first ' +
    MAX_COMPARISON_RACES.toLocaleString('en-US') +
    ' of a larger batch). Opponents, gates, conditions and seeds stay fixed, so the difference comes from the build. Every build is listed the same way: its stats, its aptitudes for this race, and how many skills it learned with the skill points they cost, with what an alternative changes marked. The current build shows how its finish times spread, with a dashed line at its typical finish. An alternative is read like a matchup against it. Gain is how far ahead of the current build it finishes on average, with its 95% range under it: it beats or loses to the current build when the whole range lies on one side, and is level with it otherwise. The histogram is its lead in every race it changes, with the races it finishes ahead in on the left. The races that finish the same with both builds are counted at zero on the axis and left out of the bars. Wins and full spurt show the new rate with the change in percentage points. Native random draws can diverge once a build changes, so small differences are noise.'}
>
  {#snippet actions()}
    <Button
      size="sm"
      variant="secondary"
      icon="add"
      disabled={rows.length >= MAX_ALTERNATIVES || busy}
      onclick={add}
    >
      Add alternative
    </Button>
    {#if rows.length}
      <Button
        size="sm"
        variant={uncompared ? 'primary' : 'secondary'}
        icon="chart"
        loading={busy}
        onclick={run}
      >
        Run comparison
      </Button>
    {/if}
    {#if busy}
      <Button
        size="sm"
        variant="ghost"
        onclick={() => request?.abort()}
      >
        Cancel
      </Button>
    {/if}
  {/snippet}
  {#if error}
    <p
      role="alert"
      class="note"
    >
      {error}
    </p>
  {/if}
  <div
    class="builds"
    role="list"
    aria-label={'Builds of ' + current.name}
  >
    <div role="listitem">
      <SimulatorDistributionRow
        runner={person}
        tiles={currentTiles}
        counts={timeCounts}
        axis={timeAxis}
        tick={(value) => formatRaceTime(value, timeDigits)}
        binTitle={(bin) => finishTimeBinTitle(timeAxis, timeCounts, bin, finishTimes.length)}
        marker={baseline.finish.count > 0
          ? {
              value: baseline.finish.median,
              label: 'Median ' + formatRaceTime(baseline.finish.median, 2)
            }
          : undefined}
        chartLabel="Finish time in every race"
      >
        {#snippet heading()}
          <SimulatorRunnerFace
            cardId={current.cardId}
            size={18}
          />
          <strong>Current build</strong>
        {/snippet}
        {#snippet detail()}
          {@render buildFacts(current)}
        {/snippet}
      </SimulatorDistributionRow>
    </div>
    {#each alternatives as row, index (row.uma.id + ':' + index)}
      {#if row.source === active}
        {@const outcome = row.outcome}
        {@const call = outcome ? verdict(outcome) : undefined}
        <div
          role="listitem"
          class="alternative"
          aria-label={row.uma.name}
        >
          {#if outcome}
            {@const samples = leads(outcome)}
            {@const counts = histogramCounts(samples, axis)}
            <SimulatorDistributionRow
              runner={{ ...person, name: row.uma.name }}
              tiles={alternativeTiles(outcome)}
              {counts}
              {axis}
              {tick}
              zero
              reversed
              binTitle={(bin) => binTitle(row.uma.name, counts, outcome.count, bin)}
              binTone={(bin) => (axis.min + (bin + 0.5) * axis.width > 0 ? 'runner' : 'muted')}
              sides={{
                left: { text: row.uma.name + ' ahead', short: 'ahead' },
                right: { text: 'Current build ahead', short: 'behind' }
              }}
              zeroLabel={unchangedLabel(outcome, samples.length)}
              chartLabel={'Lead over ' + CURRENT_BUILD + ' in every race'}
            >
              {#snippet heading()}
                <strong>{row.uma.name}</strong>
                {#if call}
                  <span class={'call ' + call}>{VERDICT_PHRASES[call]}</span>
                  <span>{CURRENT_BUILD}</span>
                {/if}
                {#if row === best}
                  <Badge tone="success">Best</Badge>
                {/if}
                {@render rowActions(row, index)}
              {/snippet}
              {#snippet detail()}
                {@render buildFacts(row.uma, current)}
              {/snippet}
            </SimulatorDistributionRow>
          {:else}
            <SimulatorDistributionRow
              runner={{ ...person, name: row.uma.name }}
              tiles={[]}
            >
              {#snippet heading()}
                <strong>{row.uma.name}</strong>
                {@render rowActions(row, index)}
              {/snippet}
              {#snippet detail()}
                {@render buildFacts(row.uma, current)}
              {/snippet}
              {#snippet aside()}
                <p class="pending">Not compared yet</p>
              {/snippet}
            </SimulatorDistributionRow>
          {/if}
        </div>
      {/if}
    {/each}
  </div>
  {#if !rows.length}
    <p class="note">
      Add an alternative to copy {current.name}’s build, change it, and compare it on
      {comparedRaces < result.runs ? 'the first' : 'the same'}
      {comparedRaces.toLocaleString('en-US')} races.
    </p>
  {/if}
</ChartFrame>
{#if editing}
  <SimulatorUmaEditor
    uma={editing}
    {course}
    bind:open
    onsave={save}
  />
{/if}

<style>
  @import './build-comparisons.css';
</style>
