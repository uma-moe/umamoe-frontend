<script lang="ts">
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import { theme } from '@/stores/theme';
  import {
    HP_MEDIAN_COLOR,
    HP_NEED_COLOR,
    HP_SHORT_COLOR,
    hpCalculatorChartOption,
    type HpBand,
    type HpChartView,
    type HpCourseEvent,
    type HpDecisionMark
  } from './hp-chart';

  let {
    distance,
    events = [],
    band,
    max,
    decision,
    exhaustedAt,
    view = 'full',
    stale = false,
    height = 200,
    onaxisclick
  }: {
    distance: number;
    events?: HpCourseEvent[];
    band?: HpBand;
    max?: number;
    decision?: HpDecisionMark;
    exhaustedAt?: number;
    view?: HpChartView;
    stale?: boolean;
    height?: number;
    onaxisclick?: (distance: number) => void;
  } = $props();

  const option = $derived(
    band
      ? hpCalculatorChartOption({
          distance,
          band,
          maxHp: max,
          decision,
          exhaustedAt,
          events,
          view,
          dark: $theme === 'dark'
        })
      : undefined
  );

  const hasSpread = $derived(
    Boolean(band && band.p90.some((high, i) => high - (band.p10[i] ?? high) >= 5))
  );
  const hasRecoveryPin = $derived(
    events.some((event) => event.source === 'owned' && event.kind === 'recovery')
  );
  const hasDebuffPin = $derived(
    events.some((event) => event.source === 'owned' && event.kind === 'debuff')
  );
  const hasExhausted = $derived(exhaustedAt !== undefined && exhaustedAt < distance - 1);

  const hp = (value: number) => Math.round(value).toLocaleString('en-US');

  const chartLabel = $derived(
    band && max
      ? 'HP across the race: ' +
          hp(max) +
          ' at the start' +
          (decision
            ? ', ' +
              hp(decision.check) +
              ' at the spurt check with ' +
              hp(decision.need) +
              ' needed'
            : '') +
          ', ' +
          hp(band.p50.at(-1) ?? 0) +
          ' left at the finish' +
          (hasSpread
            ? ' in the median race and ' + hp(band.p10.at(-1) ?? 0) + ' in the lowest tenth'
            : '')
      : 'HP across the course'
  );
</script>

<div
  class="hp-chart"
  class:stale={stale && Boolean(band)}
>
  {#if option}
    <div class="echarts-wrap">
      <LazyEChartsSurface
        {option}
        label={chartLabel}
        {height}
        zoomable
        {onaxisclick}
      />
    </div>

    <div class="key">
      <span class="k-item">
        <i
          class="k-line"
          style:background={HP_MEDIAN_COLOR}
        ></i>
        HP
      </span>
      {#if hasSpread}
        <span class="k-item">
          <i
            class="k-band"
            style:background={HP_MEDIAN_COLOR}
          ></i>
          80% range
        </span>
      {/if}
      {#if decision}
        <span class="k-item">
          <i
            class="k-dash"
            style:border-color={HP_NEED_COLOR}
          ></i>
          Full-spurt need
        </span>
      {/if}
      {#if hasRecoveryPin}
        <span class="k-item">
          <i
            class="k-pin"
            style:background={HP_MEDIAN_COLOR}
          ></i>
          Recovery
        </span>
      {/if}
      {#if hasDebuffPin}
        <span class="k-item">
          <i
            class="k-pin"
            style:background={HP_SHORT_COLOR}
          ></i>
          HP debuff
        </span>
      {/if}
      {#if hasExhausted}
        <span class="k-item">
          <i
            class="k-pin"
            style:background={HP_SHORT_COLOR}
          ></i>
          Ran out ({Math.round(exhaustedAt!).toLocaleString('en-US')} m)
        </span>
      {/if}
    </div>
  {/if}
</div>

<style>
  @import './hp-chart.css';
</style>
