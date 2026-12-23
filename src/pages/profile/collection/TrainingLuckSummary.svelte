<script lang="ts">
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import { axisTicks } from '@/components/charts/plot-zoom.svelte';
  import Card from '@/components/cards/Card.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Button from '@/components/controls/Button.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Icon from '@/components/Icon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { umaOutfitIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import type { TrainingRunRow } from '@/pages/companion/companion-repository';
  import { getParseTier } from '@/pages/training/training-analysis';
  import { focusAdjacentPoint } from '@/pages/training/report/chart-navigation';
  import type { aggregateTrainingLuck } from './career-luck';

  let {
    overall,
    runById,
    name,
    date,
    report
  }: {
    overall: NonNullable<ReturnType<typeof aggregateTrainingLuck>>;
    runById: ReadonlyMap<string, TrainingRunRow>;
    name: (id: string) => string;
    date: (id: string, short?: boolean) => string;
    report: (id: string) => string;
  } = $props();

  let scale = $state('fit');
  let inspectedId = $state<string>();

  const inspectedIndex = $derived.by(() => {
    const index = overall.scores.findIndex((run) => run.id === inspectedId);
    return index < 0 ? overall.scores.length - 1 : index;
  });
  const inspected = $derived(overall.scores[inspectedIndex]);
  const average = $derived(overall.average.toFixed(1));
  const comparison = $derived.by(() => {
    const score = Number(average);
    if (score === 50) return 'Average';

    return score < 50 ? 'Below average' : 'Above average';
  });
  const hasRange = $derived(overall.best.value !== overall.worst.value);

  const range = $derived.by(() => {
    const low = overall.worst.value;
    const high = overall.best.value;

    const full = { bottom: 0, top: 100 };
    if (scale === 'full') return full;

    const midpoint = (low + high) / 2;
    const center = Math.round(midpoint / 5) * 5;

    // Keep at least 20 points in view so small changes don't fill the whole chart.
    for (const span of [20, 40, 60, 80]) {
      const bottom = Math.max(0, Math.min(100 - span, center - span / 2));
      const top = bottom + span;
      if (low >= bottom && high <= top) return { bottom, top };
    }

    return full;
  });
  const ticks = $derived(axisTicks(range.bottom, range.top));
  const points = $derived(
    overall.scores.map((point, index) => ({
      ...point,
      x: ((index + 0.5) * 1000) / overall.scores.length,
      y: heightPercent(point.value)
    }))
  );
  const line = $derived(points.map(({ x, y }) => `${x},${y}`).join(' '));

  function heightPercent(score: number) {
    return (100 * (range.top - score)) / (range.top - range.bottom);
  }

  function axisLabel(index: number) {
    const run = overall.scores[index];
    const day = run ? date(run.id, true) : '-';
    return day === '-' ? 'Run ' + (index + 1) : day;
  }
</script>

<Card padding="sm">
  <section
    class="overall"
    class:tied={!hasRange}
    aria-label="Overall training luck"
  >
    <div class="score">
      <div class="score-heading">
        <h3>Overall training luck</h3>
        <InspectPopover label="Overall training luck calculation">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <div class="explanation">
            <strong>How the average works</strong>
            <p>
              Each run averages the available percentiles for friendship, on-specialty placement,
              avoiding failures and double Wit shards. Each scored run counts equally.
            </p>
            <p>
              For example, a run with just P20 for friendship and P60 for avoiding failures scores
              40/100. The score measures luck against the expected odds. It doesn’t rank you against
              other players.
            </p>
            <p>
              We skip guaranteed outcomes, rolls with unknown odds and repeated measures of the same
              roll. Sparks and rewards have separate scores.
            </p>
          </div>
        </InspectPopover>
      </div>
      <div class="score-line">
        <strong style:color={getParseTier(overall.average).color}>{average}</strong>
        <span>/ 100</span>
        <div class="comparison">
          <b>{comparison}</b>
          <span>50 is typical</span>
        </div>
      </div>
      <span>
        {#if points.length === 1}
          Average of this run’s luck percentiles
        {:else}
          Average of your luck percentiles across {points.length} runs
        {/if}
      </span>
    </div>

    <div class="trend">
      <div class="toolbar">
        <h3>Score per run</h3>
        <span class="average">Avg. {average}</span>
        <SegmentedControl
          compact
          label="Training luck scale"
          options={[
            { label: 'Fit', value: 'fit', title: 'Fit scores' },
            { label: '0-100', value: 'full', title: 'Full scale, 0 to 100' }
          ]}
          bind:value={scale}
        />
      </div>
      <div class="plot">
        {#each ticks as tick}
          <div
            class="tick"
            style:top={heightPercent(tick) + '%'}
          >
            <span>{tick}</span>
          </div>
        {/each}
        {#if range.bottom < 50 && range.top > 50}
          <div
            class="baseline"
            style:top={heightPercent(50) + '%'}
          ></div>
        {/if}
        <div
          class="mean"
          style:top={heightPercent(overall.average) + '%'}
        ></div>
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points={line}
            fill="none"
            stroke="var(--color-accent)"
            stroke-width="2"
            vector-effect="non-scaling-stroke"
          />
        </svg>
        {#each points as point (point.id)}
          {@const title =
            name(point.id) +
            ' / ' +
            date(point.id) +
            ' / Training luck score ' +
            point.value.toFixed(1) +
            ' of 100'}
          <a
            href={report(point.id)}
            title={'Open run for ' + title}
            class:inspected={point.id === inspected?.id}
            tabindex={point.id === inspected?.id ? 0 : -1}
            onkeydown={focusAdjacentPoint}
            aria-label={title}
            style:--y={point.y + '%'}
            style:--score-color={getParseTier(point.value).color}
            onfocus={() => (inspectedId = point.id)}
            onmouseenter={() => (inspectedId = point.id)}
          >
            <i></i>
            <span class:below={point.y < 21 || (point.y < 79 && point.value < overall.average)}>
              {point.value.toFixed(1)}
            </span>
          </a>
        {/each}
      </div>
      <div class="axis">
        <span>{axisLabel(0)}</span>
        {#if points.length > 1}
          <span>{overall.above} of {points.length} runs above 50</span>
        {/if}
        {#if points.length > 1}<span>{axisLabel(points.length - 1)}</span>{/if}
      </div>
    </div>

    {#if hasRange}
      <div class="outliers">
        {#each [overall.best, overall.worst] as point}
          {@const best = point === overall.best}
          {@const pointRun = runById.get(point.id)}
          {@const card = pointRun?.card_id}
          <Button
            size="sm"
            variant="secondary"
            href={report(point.id)}
            title={'Open ' +
              name(point.id) +
              ' / ' +
              date(point.id) +
              ' / Score ' +
              point.value.toFixed(1) +
              '/100'}
          >
            <span class="outlier">
              <Artwork
                src={card
                  ? umaOutfitIcon(card, outfitFrame(pointRun?.summary_metrics?.talent_level))
                  : undefined}
                unframed
                fallbackSrc={card ? umaPortrait(card) : undefined}
                size="xs"
                alt=""
              />
              <span class="name">{name(point.id)}</span>
              <span class="when">{date(point.id, true)}</span>
              <span class="result">
                {best ? 'Best' : 'Worst'}
                <strong style:color={getParseTier(point.value).color}>
                  {point.value.toFixed(1)}
                  <span class="sr-only">out of 100</span>
                </strong>
              </span>
              <Icon
                name="enter"
                size={14}
              />
            </span>
          </Button>
        {/each}
      </div>
    {/if}
    {#if inspected}
      {@const run = runById.get(inspected.id)}
      {@const trainee = name(inspected.id)}
      {@const day = date(inspected.id, true)}
      <div
        class="detail"
        role="group"
        aria-label="Run score breakdown"
      >
        <div class="run">
          {#if points.length > 1}
            <div class="step">
              <Button
                variant="secondary"
                size="sm"
                icon="arrow-left"
                title="Previous scored run"
                ariaLabel="Previous scored run"
                disabled={inspectedIndex === 0}
                onclick={() => (inspectedId = overall.scores[inspectedIndex - 1]?.id)}
              />
              <Button
                variant="secondary"
                size="sm"
                icon="arrow-right"
                title="Next scored run"
                ariaLabel="Next scored run"
                disabled={inspectedIndex === points.length - 1}
                onclick={() => (inspectedId = overall.scores[inspectedIndex + 1]?.id)}
              />
            </div>
          {/if}
          <Artwork
            src={run?.card_id
              ? umaOutfitIcon(run.card_id, outfitFrame(run.summary_metrics?.talent_level))
              : undefined}
            unframed
            fallbackSrc={run?.card_id ? umaPortrait(run.card_id) : undefined}
            size="sm"
            alt=""
          />
          <div
            class="identity"
            aria-live="polite"
            aria-atomic="true"
          >
            <b
              class="name"
              title={trainee}
            >
              {trainee}
            </b>
            <span>
              {#if day !== '-'}{day} /
              {/if}
              Run {inspectedIndex + 1} of {points.length}
            </span>
          </div>
          <div class="run-score">
            Score
            <strong style:color={getParseTier(inspected.value).color}>
              {inspected.value.toFixed(1)}
            </strong>
          </div>
        </div>
        <div class="breakdown">
          {#each inspected.breakdown as measure}
            <div
              class="measure"
              title={measure.hits + ' seen / ' + measure.expected.toFixed(1) + ' expected'}
            >
              <span>
                {#if measure.name === 'Double Wit shards'}
                  Double Wit <span class="suffix">shards</span>
                {:else}
                  {measure.name}
                {/if}
              </span>
              <b style:color={getParseTier(measure.percentile * 100).color}>
                P{Math.round(measure.percentile * 100)}
              </b>
              <span class="observed">{measure.hits} vs {measure.expected.toFixed(1)} expected</span>
            </div>
          {/each}
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon="enter"
          href={report(inspected.id)}
          ariaLabel={'Open run for ' + trainee + ' / ' + date(inspected.id)}
          title={'Open run for ' + trainee + ' / ' + date(inspected.id)}
        />
      </div>
    {/if}
  </section>
</Card>

<style>
  @import './training-luck-summary.css';
</style>
