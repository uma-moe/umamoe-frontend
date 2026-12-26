<script lang="ts">
  import SelectField from '@/components/controls/SelectField.svelte';
  import CourseButtons from '../../shell/CourseButtons.svelte';
  import RaceBar from '../../shell/RaceBar.svelte';
  import SimSection from '../../shell/SimSection.svelte';
  import ToggleField from '../../shell/ToggleField.svelte';
  import { RACE_TYPE_OPTIONS } from '../../simulator-race-types';
  import { GROUND_OPTIONS, simulatorSession } from '../../simulator-session.svelte';
  import { hpCalculator } from './hp-calculator.svelte';
</script>

<SimSection
  number={2}
  title="Race"
>
  {#snippet actions()}<CourseButtons />{/snippet}
  <div class="race-row">
    <RaceBar
      bare
      courseOnly
    />
    <ToggleField
      id="hp-ground"
      label="Ground"
      options={GROUND_OPTIONS}
      bind:value={simulatorSession.ground}
    />
    <SelectField
      id="hp-race-type"
      label="Race format"
      options={RACE_TYPE_OPTIONS}
      bind:value={hpCalculator.raceType}
    />
  </div>
</SimSection>

<style>
  /* Track, course, ground and race format: one row. */
  .race-row {
    --control-height: var(--setup-control-height);
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px 12px;
    align-items: start;
  }
  .race-row :global(.field) {
    gap: 4px;
  }
  .race-row :global(label) {
    font-size: 12px;
  }
  .race-row :global(input),
  .race-row :global(.select-control) {
    font-size: 13px;
  }
  /* Narrower, where the ground's four words no longer fit a quarter of the form: two by two. */
  @container sim-form (max-width: 859px) {
    .race-row {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  /* A phone: a row each. */
  @container sim-form (max-width: 560px) {
    .race-row {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
