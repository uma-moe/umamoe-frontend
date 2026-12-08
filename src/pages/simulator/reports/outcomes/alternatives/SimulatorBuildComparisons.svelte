<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import SkillChangeChip from '@/components/game/SkillChangeChip.svelte';
  import SkillPoints, { LEARNED_SKILL_POINTS_NOTE } from '@/components/game/SkillPoints.svelte';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import { formatRaceTime } from '@/lib/race/replay/race-display';
  import { learnedSkillChip } from '../../../learned-skill-chip';
  import SimulatorUmaEditor from '../../../setup/runner/editor/SimulatorUmaEditor.svelte';
  import RunnerRaceAptitudes from '../../RunnerRaceAptitudes.svelte';
  import RunnerStatline from '../../RunnerStatline.svelte';
  import SimulatorDistributionRow, {
    type ChangeTone,
    type DistributionTile
  } from '../../SimulatorDistributionRow.svelte';
  import SimulatorRunnerFace from '../../SimulatorRunnerFace.svelte';
  import {
    buildFieldRunners,
    type MonteCarloInput,
    type MonteCarloSkillInput
  } from '../../../requests/race-sim-request';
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
  import OnDemandEnsembleReplay from '../../replay/OnDemandEnsembleReplay.svelte';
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
   * current build shows how it finishes; each alternative is raced over the batch's own races and read against it,
   * with what it does better in green and what it does worse in red.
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

  /** How an alternative stands against the current build, once its whole 95% range lies on one side. */
  const VERDICTS: Record<Verdict, { label: string; tone: 'better' | 'worse' | 'unclear' }> = {
    faster: { label: 'Faster', tone: 'better' },
    slower: { label: 'Slower', tone: 'worse' },
    unclear: { label: 'Too close to call', tone: 'unclear' }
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

  /** Builds head-to-head field placing current build + alternatives alongside field opponents. */
  const buildWatchUmas = $derived.by(() => {
    if (!rows.length) return [];
    const currentLabeled: SimulatorUma = {
      ...current,
      name: `${current.name} (Current)`,
      teamId: 1
    };
    const altLabeled = rows.map((row, idx): SimulatorUma => ({
      ...row.uma,
      name: row.uma.name,
      teamId: idx + 2
    }));
    const others = umas.filter((_, index) => index !== active);
    return [currentLabeled, ...altLabeled, ...others].slice(0, 18);
  });

  const buildWatchPicked = $derived(Array.from({ length: rows.length + 1 }, (_, index) => index));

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

  /** Better or worse once a change is large enough to show at `digits` decimals; nothing while it rounds away. */
  function changeTone(value: number | undefined, digits: number): ChangeTone {
    const shown = value === undefined ? 0 : Number(value.toFixed(digits));
    if (shown > 0) return 'good';
    if (shown < 0) return 'bad';
    return '';
  }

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

  const behind = (outcome: Outcome) =>
    outcome.gains.filter((gain) => gain < -SAME_FINISH_SECONDS).length;

  /** The share of races on the side she is on more often, over the other side's share. */
  function standingTile(outcome: Outcome): DistributionTile {
    const share = (races: number) => pct(outcome.count ? (races / outcome.count) * 100 : 0);
    const aheadIn = outcome.ahead,
      behindIn = behind(outcome);

    if (behindIn > aheadIn)
      return {
        label: 'Behind in',
        value: share(behindIn),
        detail: 'ahead in ' + share(aheadIn),
        tone: 'bad'
      };

    return {
      label: 'Ahead in',
      value: share(aheadIn),
      detail: 'behind in ' + share(behindIn),
      tone: aheadIn > behindIn ? 'good' : ''
    };
  }

  function alternativeTiles(outcome: Outcome): DistributionTile[] {
    // The gain is shown to two decimals in either unit, so its sign is read from the figure as it is written.
    const gain = inSeconds ? outcome.mean : outcome.mean * lengthsPerSecond;

    return [
      {
        label: 'Gain',
        value: gained(outcome.mean),
        detail: outcome.interval ? gainedRange(outcome.interval) : undefined,
        tone: changeTone(gain, 2),
        main: true
      },
      standingTile(outcome),
      {
        label: 'Wins',
        value: pct(outcome.wins.after),
        detail: points(outcome.winChange),
        detailTone: changeTone(outcome.winChange, 1)
      },
      ...(outcome.fullSpurt && outcome.spurtChange !== undefined
        ? [
            {
              label: 'Full spurt',
              value: pct(outcome.fullSpurt.after),
              detail: points(outcome.spurtChange),
              detailTone: changeTone(outcome.spurtChange, 1)
            }
          ]
        : [])
    ];
  }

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

    const side = from + to > 0 ? ' ahead by ' : ' behind by ';
    const near = Math.min(Math.abs(from), Math.abs(to)),
      far = Math.max(Math.abs(from), Math.abs(to));

    return (
      name +
      side +
      amount(near).replace(/ [Ls]$/, '') +
      ' to ' +
      amount(far) +
      ': ' +
      racesLabel(counts[bin]!, races)
    );
  }

  /** A skill an alternative learns at another level reads as changed, with both levels. */
  function skillChange(skill: MonteCarloSkillInput, before: MonteCarloSkillInput | undefined) {
    const level = skill.level ?? 1;
    if (before)
      return { change: 'changed', level: 'Lv ' + (before.level ?? 1) + '→' + level } as const;

    return { change: 'added', level: level > 1 ? 'Lv ' + level : undefined } as const;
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
    {#if against && changes && (changes.added.length > 0 || changes.removed.length > 0)}
      <div class="changes">
        <dt>Changes</dt>
        <dd>
          {#each changes.added as skill (skill.skillId)}
            {@const before = against.skills.find((old) => old.skillId === skill.skillId)}
            <SkillChangeChip
              {...learnedSkillChip(catalog, skill)}
              {...skillChange(skill, before)}
            />
          {/each}
          {#each changes.removed as skill (skill.skillId)}
            <SkillChangeChip
              change="removed"
              {...learnedSkillChip(catalog, skill)}
            />
          {/each}
        </dd>
      </div>
    {:else if changes && isSameBuild(changes)}
      <div>
        <dt>Changes</dt>
        <dd class="unchanged">Same build</dd>
      </div>
    {/if}
  </dl>
{/snippet}

<!-- Every build is the followed runner's, so each row opens on her face. -->
{#snippet buildName(name: string)}
  <SimulatorRunnerFace
    cardId={current.cardId}
    size={18}
  />
  <strong>{name}</strong>
{/snippet}

{#snippet rowActions(row: Alternative, index: number)}
  <span class="row-actions">
    <Button
      size="sm"
      variant="secondary"
      icon="edit"
      ariaLabel={'Edit ' + row.uma.name}
      disabled={busy}
      onclick={() => edit(row, index)}
    />
    <Button
      size="sm"
      variant="secondary"
      icon="trash"
      ariaLabel={'Remove ' + row.uma.name}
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
    ' of a larger batch). Opponents, gates, conditions and seeds stay fixed, so the difference comes from the build. Every build is listed the same way: its stats, its aptitudes for this race, and how many skills it learned with the skill points they cost, with what an alternative changes marked. The current build shows how its finish times spread, with a dashed line at its typical finish. An alternative is read against it, with what it does better in green and what it does worse in red. Gain is how far ahead of the current build it finishes on average, with its 95% range under it: the build is called faster or slower when the whole range lies on one side, and too close to call otherwise. The histogram is its lead in every race it changes: the races it finishes ahead in on the left, the ones it finishes behind in on the right. The races that finish the same with both builds are counted at zero on the axis and left out of the bars. Wins and full spurt show the new rate with the change in percentage points. Native random draws can diverge once a build changes, so small differences are noise.'}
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
          {@render buildName('Current build')}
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
              binTone={(bin) => (axis.min + (bin + 0.5) * axis.width > 0 ? 'good' : 'bad')}
              sides={{
                left: { text: row.uma.name + ' ahead', short: 'ahead', tone: 'good' },
                right: { text: row.uma.name + ' behind', short: 'behind', tone: 'bad' }
              }}
              zeroLabel={unchangedLabel(outcome, samples.length)}
              chartLabel={'Lead over ' + CURRENT_BUILD + ' in every race'}
            >
              {#snippet heading()}
                {@render buildName(row.uma.name)}
                {#if call}
                  <span
                    class="verdict {VERDICTS[call].tone}"
                    title={'Against ' + CURRENT_BUILD}
                  >
                    {VERDICTS[call].label}
                  </span>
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
                {@render buildName(row.uma.name)}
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
{#if course && rows.length > 0 && buildWatchUmas.length >= 2}
  <div class="build-watch-display">
    <OnDemandEnsembleReplay
      id="build-alternatives-race-display"
      title="Compare builds on the track"
      description="Races the current build and each alternative together in this field with randomized gates. Use Picked to isolate the compared builds as colored dots, bell curves, and active skills."
      actionLabel="Watch builds race"
      emptyTitle="Watch these builds race head to head"
      emptyDetail="Simulate the current build alongside your alternatives on this course to see where skill and stat differences separate them."
      umas={buildWatchUmas}
      picked={buildWatchPicked}
      {course}
      setup={input.setup}
      seed={result.seeds[0] ?? input.seed}
    />
  </div>
{/if}
{#if editing}
  <SimulatorUmaEditor
    uma={editing}
    {course}
    bind:open
    onsave={save}
  />
{/if}

<style>
  @import '../../verdict-chip.css';
  @import './build-comparisons.css';
  .build-watch-display {
    margin-top: 8px;
  }
</style>
