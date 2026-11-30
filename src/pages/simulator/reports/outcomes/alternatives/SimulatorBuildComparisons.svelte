<script lang="ts">
  import { onDestroy } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import AptitudeGrade from '@/components/game/AptitudeGrade.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import { formatRaceTime } from '@/lib/race/replay/race-display';
  import RaceSkill from '@/pages/competitive/runners/RaceSkill.svelte';
  import SimulatorUmaEditor from '../../../setup/runner/editor/SimulatorUmaEditor.svelte';
  import RunnerStatline from '../../RunnerStatline.svelte';
  import RunnerRaceAptitudes from '../../RunnerRaceAptitudes.svelte';
  import SimulatorRunnerFace from '../../SimulatorRunnerFace.svelte';
  import { buildFieldRunners, type MonteCarloInput } from '../../../requests/race-sim-request';
  import { simulatorRepository, type MonteCarloResult } from '../../../simulator-repository';
  import { compareOutcomes, reportNumber as n } from '../../simulation-report';
  import {
    finishSecondsToLengths,
    runnerOutcome,
    signedLengths,
    signedSeconds,
    type MarginUnit
  } from '../../simulation-comparison';
  import { buildChanges, isSameBuild, type StatKey } from './build-changes';
  import type { SimulatorUma } from '../../../simulator-uma';

  type Outcome = ReturnType<typeof compareOutcomes>;
  type Verdict = 'faster' | 'slower' | 'unclear';

  interface Alternative {
    /** The runner whose build this replaces. */
    source: number;
    uma: SimulatorUma;
    outcome?: Outcome;
  }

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

  const STAT_ICONS: Record<StatKey, Parameters<typeof statIcon>[0]> = {
    speed: 'speed',
    stamina: 'stamina',
    power: 'power',
    guts: 'guts',
    wisdom: 'wit'
  };

  const VERDICT_LABELS: Record<Verdict, string> = {
    faster: 'Faster',
    slower: 'Slower',
    unclear: 'Within noise'
  };

  let alternatives = $state<Alternative[]>([]),
    editing = $state<SimulatorUma>(),
    editingIndex = $state(-1),
    editingSource = 0,
    open = $state(false),
    busy = $state(false),
    error = $state('');

  let request: AbortController | undefined;
  onDestroy(() => request?.abort());

  const current = $derived(umas[active]!);
  const baseline = $derived(runnerOutcome(result, active));
  const rows = $derived(alternatives.filter((row) => row.source === active));
  const uncompared = $derived(rows.filter((row) => !row.outcome).length);

  // Only a clear gain earns the tag: with a single compared build there is nothing to rank.
  const best = $derived.by(() => {
    const compared = rows.flatMap((row) => (row.outcome ? [{ row, mean: row.outcome.mean }] : []));
    if (compared.length < 2) return undefined;

    const top = compared.reduce((a, b) => (b.mean > a.mean ? b : a));
    return top.mean > 0 ? top.row : undefined;
  });

  const pct = (value: number | null | undefined) =>
    value == null ? '-' : n(value, value >= 10 || value === 0 ? 0 : 1) + '%';

  /** A percentage-point change; ± marks no change, as the report's margins do. */
  function points(value: number) {
    const rounded = Number(value.toFixed(1));
    if (rounded === 0) return '±0 pp';
    return (rounded > 0 ? '+' : '−') + Math.abs(rounded).toFixed(1) + ' pp';
  }

  const tone = (value: number | undefined) => {
    if (value === undefined || Math.abs(value) < 0.05) return '';
    return value > 0 ? 'good' : 'bad';
  };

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
    if (unit === 'seconds') return signedSeconds(seconds, digits + 1);
    return signedLengths(finishSecondsToLengths(result, active, seconds, distance), digits);
  }

  const signedStat = (change: number) => (change > 0 ? '+' : '−') + Math.abs(change);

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
          seeds: result.seeds,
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

<ChartFrame
  id="simulation-build-comparison"
  title={'Try a different build for ' + current.name}
  description={'Copy ' +
    current.name +
    '’s build, change its stats, aptitudes, style or skills, and rerun the exact same races. Opponents, gates, conditions and seeds stay fixed, so the difference comes from the build. Each alternative lists only what it changes. Finish is how far ahead of her current build it finishes on average, with its 95% range under it: Faster or Slower means the whole range lies on one side, Within noise means it does not. Wins and full spurt show the change in percentage points with the current and the new rate. Native random draws can diverge once a build changes, so small differences are noise.'}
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
  <table aria-label={'Alternative builds for ' + current.name}>
    <thead>
      <tr>
        <th
          scope="col"
          class="name"
        >
          Build
        </th>
        <th
          scope="col"
          class="changes"
        >
          What changes
        </th>
        <th
          scope="col"
          class="metric"
          title="Typical finish of the current build, and how far ahead of it an alternative finishes on average"
        >
          Finish
        </th>
        <th
          scope="col"
          class="metric"
        >
          Wins
        </th>
        <th
          scope="col"
          class="metric"
        >
          Full spurt
        </th>
        <th
          scope="col"
          class="row-actions"
        >
          <span class="sr-only">Actions</span>
        </th>
      </tr>
    </thead>
    <tbody>
      <tr class="current">
        <th
          scope="row"
          class="name"
        >
          <span class="label">
            <SimulatorRunnerFace
              cardId={current.cardId}
              size={22}
            />
            Current build
          </span>
        </th>
        <td class="changes">
          <span class="current-build">
            <RunnerStatline
              uma={current}
              aligned
            />
            <RunnerRaceAptitudes
              uma={current}
              {course}
            />
            <span class="muted">{current.skills.length} skills</span>
          </span>
        </td>
        <td
          class="metric"
          data-label="Finish"
        >
          <strong>
            {baseline.finish.count > 0 ? formatRaceTime(baseline.finish.median, 2) : '-'}
          </strong>
          <small>typical</small>
        </td>
        <td
          class="metric"
          data-label="Wins"
        >
          <strong>{pct(baseline.winRate)}</strong>
        </td>
        <td
          class="metric"
          data-label="Full spurt"
        >
          <strong>{pct(baseline.fullSpurtRate)}</strong>
        </td>
        <td class="row-actions"></td>
      </tr>
      {#each alternatives as row, index (row.uma.id + ':' + index)}
        {#if row.source === active}
          {@const changes = buildChanges(current, row.uma, course)}
          {@const call = row.outcome ? verdict(row.outcome) : undefined}
          <tr class="alternative">
            <th
              scope="row"
              class="name"
            >
              <span class="label">
                {row.uma.name}
                {#if call}
                  <span class={'verdict ' + call}>{VERDICT_LABELS[call]}</span>
                {/if}
                {#if row === best}
                  <span class="verdict best">Best</span>
                {/if}
              </span>
            </th>
            <td class="changes">
              {#if isSameBuild(changes)}
                <span class="muted">Same build</span>
              {:else}
                <span class="change-list">
                  {#each changes.stats as stat (stat.key)}
                    <span
                      class="change stat"
                      class:up={stat.after > stat.before}
                      class:down={stat.after < stat.before}
                      title={stat.label + ' ' + stat.before + ' to ' + stat.after}
                    >
                      <img
                        src={statIcon(STAT_ICONS[stat.key])}
                        alt=""
                        decoding="async"
                      />
                      <span class="sr-only">{stat.label}</span>
                      {signedStat(stat.after - stat.before)}
                    </span>
                  {/each}
                  {#each changes.aptitudes as aptitude (aptitude.key)}
                    <span
                      class="change aptitude"
                      title={aptitude.before.label +
                        ' ' +
                        aptitude.before.grade +
                        ' to ' +
                        aptitude.after.label +
                        ' ' +
                        aptitude.after.grade}
                    >
                      {aptitude.before.label}
                      <AptitudeGrade
                        grade={aptitude.before.grade}
                        label={aptitude.before.label}
                        size="xs"
                      />
                      <span aria-hidden="true">→</span>
                      {#if aptitude.after.label !== aptitude.before.label}
                        {aptitude.after.label}
                      {/if}
                      <AptitudeGrade
                        grade={aptitude.after.grade}
                        label={aptitude.after.label}
                        size="xs"
                      />
                    </span>
                  {/each}
                  {#each changes.added as skill (skill.skillId)}
                    <span
                      class="change skill added"
                      title="Added or changed"
                    >
                      <b>+</b>
                      <RaceSkill id={skill.skillId} />
                    </span>
                  {/each}
                  {#each changes.removed as skill (skill.skillId)}
                    <span
                      class="change skill removed"
                      title="Removed"
                    >
                      <b>−</b>
                      <RaceSkill id={skill.skillId} />
                    </span>
                  {/each}
                </span>
              {/if}
            </td>
            {#if row.outcome}
              {@const outcome = row.outcome}
              <td
                class={'metric ' + tone(outcome.mean)}
                data-label="Finish"
              >
                <strong>{gained(outcome.mean)}</strong>
                <small>
                  {outcome.interval
                    ? gained(outcome.interval[0]) + ' to ' + gained(outcome.interval[1])
                    : outcome.count + ' races'}
                </small>
              </td>
              <td
                class={'metric ' + tone(outcome.winChange)}
                data-label="Wins"
              >
                <strong>{points(outcome.winChange)}</strong>
                <small>{pct(outcome.wins.before)} → {pct(outcome.wins.after)}</small>
              </td>
              <td
                class={'metric ' + tone(outcome.spurtChange)}
                data-label="Full spurt"
              >
                {#if outcome.fullSpurt && outcome.spurtChange !== undefined}
                  <strong>{points(outcome.spurtChange)}</strong>
                  <small>{pct(outcome.fullSpurt.before)} → {pct(outcome.fullSpurt.after)}</small>
                {:else}
                  <span class="muted">-</span>
                {/if}
              </td>
            {:else}
              <td
                class="metric pending"
                colspan="3"
              >
                <span class="muted">Not compared yet</span>
              </td>
            {/if}
            <td class="row-actions">
              <div class="actions">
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
              </div>
            </td>
          </tr>
        {/if}
      {/each}
    </tbody>
  </table>
  {#if !rows.length}
    <p class="note">
      Add an alternative to copy {current.name}’s build, change it, and compare it on the same {result.runs}
      races.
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
