<script lang="ts">
  import SessionKpis from '@/pages/competitive/sessions/SessionKpis.svelte';
  import { simulatorTeamColor, simulatorTeamLabel } from '../../simulator-roster.svelte';
  import type { MonteCarloResult } from '../../simulator-repository';
  import type { SimulatorUma } from '../../simulator-uma';
  import { fieldKpis, type FieldRow } from './field-overview';
  import ReportFieldTable from './ReportFieldTable.svelte';

  /** The batch's answer first: who wins, then every runner on one line. */
  let {
    result,
    umas,
    rows,
    focus,
    oninspect
  }: {
    result: MonteCarloResult;
    umas: SimulatorUma[];
    rows: FieldRow[];
    focus: number;
    oninspect: (source: number) => void;
  } = $props();

  const kpis = $derived(
    fieldKpis({
      rows,
      result,
      umas,
      teamLabel: simulatorTeamLabel,
      teamColor: simulatorTeamColor
    })
  );
</script>

<div class="overview">
  <SessionKpis
    label="The batch at a glance"
    {kpis}
  />
  <ReportFieldTable
    {rows}
    {umas}
    runs={result.runs}
    {focus}
    {oninspect}
  />
</div>

<style>
  .overview {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    min-width: 0;
  }
</style>
