<script lang="ts">
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import type { StaminaResult } from '../../../simulator-repository';
  import { finishHistogram, spareHistogram } from './hp-result';

  interface Props {
    result?: StaminaResult;
  }

  let { result }: Props = $props();

  let mode = $state<'spare' | 'finish'>('spare');

  const spareHist = $derived(spareHistogram(result));
  const finishHist = $derived(finishHistogram(result));
  const activeMode = $derived(mode === 'spare' && spareHist ? 'spare' : 'finish');
  const histogram = $derived(activeMode === 'spare' ? spareHist : finishHist);

  const pos = (value: number, start: number, end: number) =>
    Math.max(0, Math.min(100, ((value - start) / Math.max(1, end - start)) * 100));
</script>

{#if histogram}
  <figure class="histogram-card">
    <figcaption class="hist-head">
      <span class="hist-title">
        {activeMode === 'spare' ? 'HP to spare' : 'Finish HP'}
        <small>{histogram.races} races</small>
      </span>
      {#if spareHist && finishHist}
        <SegmentedControl
          compact
          label="HP distribution metric"
          options={[
            { value: 'spare', label: 'HP to spare', short: 'Spare' },
            { value: 'finish', label: 'Finish HP', short: 'Finish' }
          ]}
          bind:value={mode}
        />
      {/if}
    </figcaption>
    <div
      class="bars"
      role="img"
      aria-label={(activeMode === 'spare'
        ? 'HP to spare for a full spurt: '
        : 'HP at the finish: ') +
        histogram.counts.map((bin) => bin.count + ' races from ' + bin.from).join(', ')}
    >
      {#if histogram.start < 0 && histogram.end > 0}
        <i
          class="zero-line"
          style:left={pos(0, histogram.start, histogram.end) + '%'}
          aria-hidden="true"
        ></i>
      {/if}
      <i
        class="median-line"
        style:left={pos(histogram.median, histogram.start, histogram.end) + '%'}
        title={'Median: ' + Math.round(histogram.median).toLocaleString('en-US') + ' HP'}
        aria-hidden="true"
      ></i>
      {#each histogram.counts as bin}
        <i
          class="bin"
          class:short={bin.from + histogram.step <= 0}
          style:height={(bin.count / histogram.top) * 100 + '%'}
          title={bin.count +
            (bin.count === 1 ? ' race: ' : ' races: ') +
            (histogram.step === 1
              ? bin.from.toLocaleString('en-US')
              : bin.from.toLocaleString('en-US') +
                ' to ' +
                (bin.from + histogram.step - 1).toLocaleString('en-US')) +
            ' HP'}
        ></i>
      {/each}
    </div>
    <div class="ends">
      <span>{histogram.low.toLocaleString('en-US')}</span>
      {#each histogram.ticks as tick}
        <span
          class="tick"
          style:left={pos(tick, histogram.start, histogram.end) + '%'}
        >
          {tick.toLocaleString('en-US')}
        </span>
      {/each}
      <span>{histogram.high.toLocaleString('en-US')} HP</span>
    </div>
  </figure>
{/if}

<style>
  .histogram-card {
    display: grid;
    grid-template-rows: auto minmax(48px, 1fr) auto;
    gap: 5px;
    height: 100%;
    box-sizing: border-box;
    margin: 0;
    padding: 8px 10px;
    border-radius: var(--radius-md);
    background: var(--surface-2, transparent);
    border: 1px solid var(--border-subtle);
  }

  .hist-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
  }

  .hist-title {
    font-size: 12px;
    font-weight: 650;
    color: var(--text-primary);
  }

  .hist-title small {
    margin-left: 6px;
    font-size: 10px;
    font-weight: 500;
    color: var(--text-secondary);
  }

  .bars {
    position: relative;
    display: flex;
    align-items: flex-end;
    gap: 1px;
    height: 100%;
    min-height: 48px;
    border-bottom: 1px solid var(--border-primary);
  }

  .bin {
    flex: 1;
    min-height: 1px;
    border-radius: 2px 2px 0 0;
    background: var(--accent-success);
    opacity: 0.78;
  }

  .bin.short {
    background: var(--accent-error);
  }

  .zero-line {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--text-secondary);
    opacity: 0.7;
    pointer-events: none;
  }

  .median-line {
    position: absolute;
    top: -2px;
    bottom: 0;
    width: 0;
    border-left: 1.5px dashed var(--text-primary);
    opacity: 0.8;
    pointer-events: none;
  }

  .ends {
    position: relative;
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .ends .tick {
    position: absolute;
    transform: translateX(-50%);
  }

  @media (max-width: 600px) {
    .histogram-card {
      padding: 8px;
    }
  }
</style>
