<script lang="ts">
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import Button from '@/components/controls/Button.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import SimulatorCourseProfile from '../courses/SimulatorCourseProfile.svelte';
  import type { MonteCarloInput } from '../requests/race-sim-request';
  import type { MonteCarloResult } from '../simulator-repository';
  import type { SimulatorUma } from '../simulator-uma';

  /** What the batch ran on and with, for reproducing it: the engine, the exact request and the full results to download. */
  let {
    result,
    input,
    umas,
    course
  }: {
    result: MonteCarloResult;
    input?: MonteCarloInput;
    umas: SimulatorUma[];
    course?: RaceCourse;
  } = $props();

  function download() {
    const typedArraysAsLists = (_: string, value: unknown) =>
      value instanceof Float32Array || value instanceof Float64Array ? Array.from(value) : value;

    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ input, umas, course, result }, typedArraysAsLists)], {
        type: 'application/json'
      })
    );

    const link = document.createElement('a');
    link.href = url;
    link.download = 'simulation-' + result.seeds[0] + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<Disclosure
  id="simulation-engine"
  title="Setup, clocks and engine"
  description="Engine build, the exact request and the full results"
  icon="info"
>
  <p class="report-note">
    {result.engine_build}, response schema {result.schema_version}, report {result.report
      ?.version ?? 'not collected'}, {result.runs} races. Simulation traces use elapsed simulation seconds,
    and finish comparisons use official seconds. Rates describe this field and seed population. Changing
    a build can change later random draws even with matched seeds.
  </p>
  <Button
    variant="secondary"
    size="sm"
    icon="download"
    onclick={download}
  >
    Download data
  </Button>
  {#if course}
    <SimulatorCourseProfile
      {course}
      compact
    />
  {/if}
  <pre>{JSON.stringify(input, null, 2)}</pre>
</Disclosure>
