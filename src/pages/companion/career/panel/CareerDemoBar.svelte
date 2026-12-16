<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import type { CareerDemoPage, CareerDemoSparkStage } from '../career-demo';

  interface Props {
    page: CareerDemoPage;
    rerollStage?: CareerDemoSparkStage;
    showPreRace?: boolean;
    showEvent?: boolean;
    showPreRaceControl?: boolean;
    showEventControl?: boolean;
    showStageControl?: boolean;
    sparkDemo?: boolean;
    onpagechange: (page: CareerDemoPage) => void;
    onstagechange?: (stage: CareerDemoSparkStage) => void;
    ontoggleprerace?: () => void;
    ontoggleevent?: () => void;
    onexit: () => void;
  }

  let {
    page,
    rerollStage = 'reroll2',
    showPreRace = false,
    showEvent = false,
    showPreRaceControl = false,
    showEventControl = false,
    showStageControl = false,
    sparkDemo = false,
    onpagechange,
    onstagechange,
    ontoggleprerace,
    ontoggleevent,
    onexit
  }: Props = $props();

  const sparkPreviewModeOptions = [
    { value: 'initial', label: 'Roll 0' },
    { value: 'reroll1', label: 'Reroll 1/3' },
    { value: 'reroll2', label: 'Reroll 2/3' }
  ];

  const samplePageOptions = [
    { value: 'turn', label: 'Mid-Career', short: 'Run' },
    { value: 'finish', label: '1. Career Finish', short: 'Finish' },
    { value: 'sparks', label: '2. Spark Reroll', short: 'Sparks' }
  ];
</script>

<div
  class="career-sample-bar"
  class:spark-demo={sparkDemo}
>
  <span>Demo Mode</span>
  <div class="career-sample-actions">
    <div class="sample-mode-swap">
      <SegmentedControl
        label="Companion demo page"
        compact
        options={samplePageOptions}
        value={page}
        onchange={(next) => onpagechange(next as CareerDemoPage)}
      />
    </div>
    {#if showStageControl}
      <div class="sample-mode-swap">
        <SegmentedControl
          label="Spark preview stage"
          compact
          options={sparkPreviewModeOptions}
          value={rerollStage}
          onchange={(next) => onstagechange?.(next as CareerDemoSparkStage)}
        />
      </div>
    {/if}
    {#if showPreRaceControl}
      <Button
        variant={showPreRace ? 'primary' : 'secondary'}
        size="sm"
        onclick={() => ontoggleprerace?.()}
      >
        {showPreRace ? 'Hide Pre-Race' : 'Preview Pre-Race'}
      </Button>
    {/if}
    {#if showEventControl}
      <Button
        variant={showEvent ? 'primary' : 'secondary'}
        size="sm"
        onclick={() => ontoggleevent?.()}
      >
        {showEvent ? 'Hide Event' : 'Preview Event'}
      </Button>
    {/if}
    <Button
      variant="secondary"
      size="sm"
      onclick={onexit}
    >
      Exit Demo
    </Button>
  </div>
</div>

<style>
  @import './career-demo-bar.css';
</style>
