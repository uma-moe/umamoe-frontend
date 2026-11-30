<script lang="ts">
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import { portrait } from '@/pages/competitive/analysis-view';
  import SessionUmaBehaviourCard from '@/pages/competitive/sessions/umas/SessionUmaBehaviourCard.svelte';
  import SessionUmaHpCard from '@/pages/competitive/sessions/umas/SessionUmaHpCard.svelte';
  import SessionUmaPlacementsCard from '@/pages/competitive/sessions/umas/SessionUmaPlacementsCard.svelte';
  import type { UmaRun } from '@/pages/competitive/sessions/umas/session-uma-records';
  import { staminaReport, type StaminaRunner } from '../outcomes/stamina-report';
  import { staminaInput } from '../outcomes/stamina/stamina-view';
  import { formatShare, type FieldRow } from '../overview/field-overview';
  import { runnerStyle } from '../runner-profile';
  import SimulatorRunnerFace from '../SimulatorRunnerFace.svelte';
  import type { MonteCarloInput } from '../../requests/race-sim-request';
  import type { MonteCarloResult } from '../../simulator-repository';
  import type { SimulatorUma } from '../../simulator-uma';
  import ReportRunnerProfile from './ReportRunnerProfile.svelte';
  import RunnerHpBudget from './RunnerHpBudget.svelte';
  import { runnerHpChart, type RunnerSheet } from './runner-records';

  /**
   * Everything about the followed runner, drawn with the multi-race analysis's Uma cards: who she is, her HP and last
   * spurt, where she finishes and how her races play out. A compared runner gets the same cards beside hers.
   */
  let {
    result,
    input,
    umas,
    course,
    rows,
    sheets,
    distance,
    onfocus,
    oncompare
  }: {
    result: MonteCarloResult;
    input?: MonteCarloInput;
    umas: SimulatorUma[];
    course?: RaceCourse;
    /** The field, most wins first: the order the runner switcher steps through. */
    rows: FieldRow[];
    /** The followed runner's races as session records, then the compared runner's when there is one. */
    sheets: RunnerSheet[];
    distance: number;
    onfocus: (source: number) => void;
    /** Picks the runner shown beside the followed one, or none. */
    oncompare: (source: number | undefined) => void;
  } = $props();

  interface Entry {
    source: number;
    uma: SimulatorUma;
    row?: FieldRow;
    sheet: RunnerSheet;
    stamina: StaminaRunner;
  }

  const NO_COMPARISON = '';

  /** A batch of a thousand races can hold dozens of recovery scenarios; the commonest show and the rest scroll. */
  const SCENARIO_ROWS = 6;

  const id = $props.id();
  const runnerSelectId = id + '-runner';
  const compareSelectId = id + '-compare';
  const toleranceId = id + '-tolerance';

  let survivalTolerance = $state(0);

  const entries = $derived(
    sheets.map((sheet): Entry => {
      const source = Number(sheet.record.key);

      return {
        source,
        uma: umas[source]!,
        row: rows.find((row) => row.source === source),
        sheet,
        stamina: staminaReport(result, source, staminaInput(input, umas, source), distance)
      };
    })
  );

  const followed = $derived(entries[0]!);
  const comparedSource = $derived(entries[1]?.source);
  const comparing = $derived(entries.length > 1);
  const focusIndex = $derived(rows.findIndex((row) => row.source === followed.source));

  /** The win rate every runner would have if the field were even. */
  const evenWinRate = $derived(100 / Math.max(1, umas.length));

  const describe = (row: FieldRow) =>
    runnerStyle(umas[row.source]!) + ', wins ' + formatShare(row.winRate);

  const runnerChoices = $derived(
    rows.map((row) => ({
      value: String(row.source),
      label: umas[row.source]!.name,
      image: portrait(umas[row.source]!.cardId),
      description: describe(row)
    }))
  );

  const compareChoices = $derived([
    { value: NO_COMPARISON, label: 'No comparison' },
    ...runnerChoices.filter((choice) => choice.value !== String(followed.source))
  ]);

  const hpChartFor = (entry: Entry) => (shownRuns: UmaRun[]) =>
    runnerHpChart({
      result,
      source: entry.source,
      runs: shownRuns,
      maxHp: entry.sheet.maxHp,
      distance
    });

  function step(direction: number) {
    const next = rows[focusIndex + direction];
    if (next) onfocus(next.source);
  }

  function setTolerance(next: string) {
    const metres = Number(next);
    survivalTolerance = Number.isFinite(metres) && metres >= 0 ? Math.min(1000, metres) : 0;
  }
</script>

{#snippet profile(entry: Entry)}
  {#if entry.row}
    <ReportRunnerProfile
      uma={entry.uma}
      row={entry.row}
      runs={result.runs}
      {course}
      stamina={entry.stamina}
    />
  {/if}
{/snippet}

{#snippet hpCard(entry: Entry)}
  <SessionUmaHpCard
    umaName={entry.uma.name}
    runs={entry.sheet.record.runs}
    neutralWin={evenWinRate}
    courseDistance={distance}
    {survivalTolerance}
    chartFor={hpChartFor(entry)}
    scenariosCountDebuffs={false}
    scenarioRows={SCENARIO_ROWS}
    scenarioNaming="count"
  />
{/snippet}

{#snippet placements(entry: Entry)}
  <SessionUmaPlacementsCard
    runs={entry.sheet.record.runs}
    neutralWin={evenWinRate}
    fieldSize={umas.length}
  />
{/snippet}

{#snippet behaviour(entry: Entry)}
  <SessionUmaBehaviourCard
    umaName={entry.uma.name}
    runs={entry.sheet.record.runs}
    learnedDodgingDanger={entry.sheet.record.learnedDodgingDanger}
    neutralWin={evenWinRate}
  />
{/snippet}

{#snippet budget(entry: Entry)}
  <RunnerHpBudget stamina={entry.stamina} />
{/snippet}

<!-- Beside another runner, each card says whose it is: the columns stack on a narrow screen. -->
{#snippet owned(entry: Entry, card: typeof hpCard)}
  <div class="compare-cell">
    <span class="owner">
      <SimulatorRunnerFace
        cardId={entry.uma.cardId}
        size={16}
      />
      {entry.uma.name}
    </span>
    {@render card(entry)}
  </div>
{/snippet}

<div class="uma-details-panel">
  <header class="report-heading">
    <h2>Uma details</h2>
    <div class="runner-switcher">
      <Button
        variant="secondary"
        size="sm"
        icon="arrow-left"
        ariaLabel="Previous Uma"
        disabled={focusIndex <= 0}
        onclick={() => step(-1)}
      />
      <div class="runner-select">
        <SelectField
          id={runnerSelectId}
          label="Uma"
          hideLabel
          options={runnerChoices}
          bind:value={() => String(followed.source), (next) => onfocus(Number(next))}
        />
      </div>
      <Button
        variant="secondary"
        size="sm"
        icon="arrow-right"
        ariaLabel="Next Uma"
        disabled={focusIndex < 0 || focusIndex >= rows.length - 1}
        onclick={() => step(1)}
      />
    </div>
    <div class="compare-with">
      <span>vs</span>
      <div class="runner-select">
        <SelectField
          id={compareSelectId}
          label="Compare with"
          hideLabel
          options={compareChoices}
          bind:value={
            () => (comparedSource === undefined ? NO_COMPARISON : String(comparedSource)),
            (next) => oncompare(next === NO_COMPARISON ? undefined : Number(next))
          }
        />
      </div>
    </div>
    <div class="heading-tools">
      <div
        class="tolerance-field"
        title="Count races that ran out of HP within this many metres of the finish as survived"
      >
        <span>Full survival within</span>
        <span class="tolerance-input">
          <TextField
            id={toleranceId}
            label="Full survival within (m)"
            hideLabel
            type="number"
            inputmode="numeric"
            min={0}
            max={1000}
            step={10}
            bind:value={() => String(survivalTolerance), setTolerance}
          />
        </span>
        <span aria-hidden="true">m</span>
      </div>
    </div>
  </header>

  <div class="uma-report">
    {#if comparing}
      <div class="compare-grid">
        {#each entries as entry (entry.source)}
          {@render profile(entry)}
        {/each}
        {#each [hpCard, placements, behaviour, budget] as card}
          {#each entries as entry (entry.source)}
            {@render owned(entry, card)}
          {/each}
        {/each}
      </div>
    {:else}
      {@render profile(followed)}
      <div class="report-grid">
        {@render hpCard(followed)}
        <div class="secondary-column">
          {@render placements(followed)}
          {@render behaviour(followed)}
          {@render budget(followed)}
        </div>
      </div>
    {/if}
  </div>
</div>

<style>
  @import '../../../competitive/sessions/umas/session-uma-details.css';
  @import './report-runner-compare.css';
</style>
