<script lang="ts">
  import type { Snippet } from 'svelte';
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import type { MarginUnit } from '../simulation-comparison';
  import RunComparisonMargins from './RunComparisonMargins.svelte';
  import RunComparisonPlaces from './RunComparisonPlaces.svelte';
  import RunComparisonTimes from './RunComparisonTimes.svelte';
  import type { MonteCarloResult } from '../../simulator-repository';
  import type { SimulatorUma } from '../../simulator-uma';

  type FinishView = 'place' | 'time' | 'lengths';

  /** How the shown runners finish over every race: their places, their times, or their margins to the baseline. */
  let {
    id,
    title,
    result,
    umas,
    sources,
    reference,
    distance,
    compact = false,
    unit = 'lengths',
    initialView = 'place',
    tools,
    onselect
  }: {
    id: string;
    title: string;
    result: MonteCarloResult;
    umas: SimulatorUma[];
    sources: number[];
    /** The baseline every margin is measured from. */
    reference: number;
    distance: number;
    /** One table line per runner instead of a full row of figures. */
    compact?: boolean;
    /** Leading unit for margins; the other unit follows in brackets. */
    unit?: MarginUnit;
    initialView?: FinishView;
    /** Controls shown before the view switch, such as a baseline picker. */
    tools?: Snippet;
    onselect?: (source: number) => void;
  } = $props();

  const baselineName = $derived(umas[reference]!.name);
  const hasMargins = $derived(sources.some((source) => source !== reference));

  // A margin needs a second runner, so that view only shows while there is one.
  const views = $derived(
    [
      { value: 'place', label: 'Place', title: 'Finishing position' },
      { value: 'time', label: 'Time', title: 'Finish time' },
      { value: 'lengths', label: 'Margin', title: 'Margin to ' + baselineName }
    ].filter((option) => option.value !== 'lengths' || hasMargins)
  );

  // svelte-ignore state_referenced_locally (The view the card opens on; the reader switches it from there.)
  let chosenView = $state<FinishView>(initialView);
  const view = $derived(chosenView === 'lengths' && !hasMargins ? 'place' : chosenView);

  const unitNote = $derived(
    unit === 'seconds'
      ? 'in seconds as a finish-time difference (negative = earlier)'
      : 'in lengths (1 L = 2.5 m)'
  );

  const description = $derived.by(() => {
    if (view === 'lengths') {
      return (
        'Each runner against ' +
        baselineName +
        ' over the same races, ' +
        unitNote +
        '. ' +
        (compact
          ? 'Ahead in is how often she finishes ahead. Median is the typical margin.'
          : 'The tiles give her worst and best race, the average and the typical (median) race, and how often she finishes ahead.') +
        ' Each bar counts the races that ended with that margin. Bars right of zero are races she finished ahead, in her colour, and bars left of zero are races ' +
        baselineName +
        ' finished ahead, in grey. The dashed line marks the median. Hover a bar for its races.'
      );
    }

    if (view === 'time') {
      return (
        'Each runner’s own finish times over every race, on one shared clock where left is faster. ' +
        (compact
          ? 'Median is the typical race. Vs best is how far her median is behind the fastest median shown.'
          : 'The tiles give her fastest and slowest race, the average, the typical (median) race and the spread, which is how many seconds the middle 80% of her races cover.') +
        ' The dashed line marks the median. Hover a bar for its races.'
      );
    }

    return (
      'How often each runner finishes in each position, 1st on the left. ' +
      (compact
        ? ''
        : 'The tiles give her wins, top-three finishes, average and typical (median) position and her worst finish. ') +
      'Wins are drawn strongest, the other top-three places in her colour and the rest in grey. Hover a bar for its races.'
    );
  });

  const select = (source: number) => onselect?.(source);
</script>

<div
  class="finish-card"
  aria-label="Finish comparison"
  role="region"
>
  <ChartFrame
    {id}
    {title}
    {description}
  >
    {#snippet actions()}
      {@render tools?.()}
      <SegmentedControl
        compact
        label="Finish comparison view"
        options={views}
        bind:value={() => view, (next) => (chosenView = next as FinishView)}
      />
    {/snippet}
    <div
      class="rows"
      class:compact
    >
      {#if view === 'lengths'}
        <RunComparisonMargins
          {result}
          {umas}
          {sources}
          {compact}
          onselect={select}
          {reference}
          {distance}
          {unit}
        />
      {:else if view === 'time'}
        <RunComparisonTimes
          {result}
          {umas}
          {sources}
          {compact}
          onselect={select}
        />
      {:else}
        <RunComparisonPlaces
          {result}
          {umas}
          {sources}
          {compact}
          onselect={select}
        />
      {/if}
    </div>
  </ChartFrame>
</div>

<style>
  .finish-card {
    min-width: 0;
  }
  .rows {
    display: grid;
    min-width: 0;
  }
</style>
