<script lang="ts">
  import SelectField from '@/components/controls/SelectField.svelte';
  import { portrait } from '@/pages/competitive/analysis-view';
  import type { FieldRow } from '../overview/field-overview';
  import type { MarginUnit } from '../simulation-comparison';
  import type { MonteCarloResult } from '../../simulator-repository';
  import type { SimulatorUma } from '../../simulator-uma';
  import FinishDistributions from './FinishDistributions.svelte';
  import SimulatorFieldMatchups from './SimulatorFieldMatchups.svelte';

  /** The whole field against itself: who beats whom, and by how much against a chosen baseline. */
  let {
    result,
    umas,
    rows,
    distance,
    unit = 'lengths',
    oninspect
  }: {
    result: MonteCarloResult;
    umas: SimulatorUma[];
    /** The field, most wins first. */
    rows: FieldRow[];
    distance: number;
    unit?: MarginUnit;
    oninspect: (source: number) => void;
  } = $props();

  const id = $props.id();
  const baselineId = id + '-baseline';

  // Margins start from the favourite; any runner can be the baseline.
  let chosenBaseline = $state<number>();
  const baseline = $derived(
    chosenBaseline !== undefined && umas[chosenBaseline] ? chosenBaseline : (rows[0]?.source ?? 0)
  );

  const field = $derived([
    baseline,
    ...rows.map((row) => row.source).filter((source) => source !== baseline)
  ]);

  const baselineChoices = $derived(
    rows.map((row) => ({
      value: String(row.source),
      label: umas[row.source]!.name,
      image: portrait(umas[row.source]!.cardId)
    }))
  );
</script>

<div class="matchups">
  <div id="simulation-outcome">
    <SimulatorFieldMatchups
      {result}
      {umas}
    />
  </div>
  <FinishDistributions
    id="simulation-field-finishes"
    title="Who finishes ahead"
    {result}
    {umas}
    sources={field}
    reference={baseline}
    {distance}
    compact
    {unit}
    initialView="lengths"
    onselect={oninspect}
  >
    {#snippet tools()}
      <div class="baseline">
        <SelectField
          id={baselineId}
          label="Baseline"
          hideLabel
          options={baselineChoices}
          bind:value={() => String(baseline), (next) => (chosenBaseline = Number(next))}
        />
      </div>
    {/snippet}
  </FinishDistributions>
</div>

<style>
  .matchups {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }
  .baseline {
    width: 200px;
    min-width: 0;
  }
  @media (max-width: 600px) {
    .baseline {
      width: 150px;
    }
  }
</style>
