<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import { getParseTier } from '@/pages/training/training-analysis';
  import { chanceLabel } from '@/pages/training/report/rolls';
  import { careerPath, type CollectionViewer } from '../collection-access';
  import { fewerIsBetter } from '../career-luck';
  import {
    scoreStretches,
    scoreText,
    stretchSize,
    thresholds,
    type RunRolls,
    type Stretch
  } from './stretches';

  let {
    points,
    account,
    viewer,
    date,
    metric
  }: {
    points: RunRolls[];
    account: string;
    viewer: CollectionViewer;
    date: (id: string, short?: boolean) => string;
    metric: string;
  } = $props();

  const pageSize = 48;
  let showMilestones = $state(false);
  let picked = $state.raw<Stretch>();
  const history = $derived(scoreStretches(points, fewerIsBetter(metric)));
  const { complete, pending, best, worst } = $derived(history);
  const progress = $derived(history.count % stretchSize);
  const selected = $derived.by(() => {
    if (picked) {
      const index = complete.indexOf(picked);
      if (index >= 0) return index;
    }

    return complete.length - 1;
  });
  const active = $derived(complete[selected]);
  const end = $derived(
    complete.length - Math.floor((complete.length - 1 - selected) / pageSize) * pageSize
  );
  const first = $derived(Math.max(0, end - pageSize));
  const visible = $derived(complete.slice(first, end));
  const limit = $derived(complete.reduce((max, s) => Math.max(max, Math.abs(s.score)), 3.5));
  const milestones = $derived(
    [1, -1].map((direction) =>
      thresholds.map((level) => {
        const matches = complete.filter((s) => direction * s.score >= level);
        return { level: direction * level, count: matches.length, latest: matches.at(-1) };
      })
    )
  );
  const earned = $derived(milestones.flat().filter((m) => m.count).length);

  function turnLink(ref: Stretch['first']) {
    return careerPath(viewer, account, ref.id) + '#t=' + ref.turn;
  }

  function describe(s: Stretch) {
    return `Rolls ${s.start} to ${s.end}, P${Math.round(s.percentile * 100)}, z ${scoreText(s.score)}, ${s.hits} of ${stretchSize}, ${s.expected.toFixed(1)} expected`;
  }

  function dates(s: Stretch) {
    const from = date(s.first.id, true);
    const to = date(s.last.id, true);
    return from === to ? from : from + ' to ' + to;
  }

  function chooseMilestone(target: Stretch | undefined) {
    if (!target) return;

    picked = target;
    showMilestones = false;
  }

  function navigate(event: KeyboardEvent) {
    if (complete.length < 2) return;

    const positions: Record<string, number> = {
      ArrowLeft: selected - 1,
      ArrowDown: selected - 1,
      ArrowRight: selected + 1,
      ArrowUp: selected + 1,
      Home: 0,
      End: complete.length - 1,
      PageUp: selected + pageSize,
      PageDown: selected - pageSize
    };
    const index = positions[event.key];
    if (index === undefined) return;

    event.preventDefault();
    picked = complete[Math.max(0, Math.min(index, complete.length - 1))];
  }

  function inspect(event: PointerEvent & { currentTarget: HTMLDivElement }) {
    if (complete.length < 2 || (event.type === 'pointermove' && !event.buttons)) return;

    const rect = event.currentTarget.getBoundingClientRect();
    const index = Math.floor(((event.clientX - rect.left) * visible.length) / rect.width);
    picked = visible[Math.max(0, Math.min(index, visible.length - 1))];
  }
</script>

{#snippet rank(s: Stretch)}
  {@const percentile = Math.round(s.percentile * 100)}
  <strong style:color={getParseTier(percentile).color}>P{percentile}</strong>
{/snippet}

{#snippet link(ref: Stretch['first'])}
  <Button
    size="sm"
    variant="ghost"
    href={turnLink(ref)}
    title={date(ref.id) + ' / Turn ' + ref.turn}
  >
    {date(ref.id, true)} / T{ref.turn}
  </Button>
{/snippet}
<div
  class="stretches"
  class:pending={!active}
>
  {#if active}
    <div class="records">
      {#if best && worst && Math.round(best.percentile * 100) !== Math.round(worst.percentile * 100)}
        <Button
          size="sm"
          variant="secondary"
          title={describe(best)}
          onclick={() => (picked = best)}
        >
          Best {@render rank(best)}
          <small>{dates(best)}</small>
        </Button>
        <Button
          size="sm"
          variant="secondary"
          title={describe(worst)}
          onclick={() => (picked = worst)}
        >
          Worst {@render rank(worst)}
          <small>{dates(worst)}</small>
        </Button>
      {/if}
      <Button
        size="sm"
        variant="secondary"
        icon="trophy"
        ariaExpanded={showMilestones}
        ariaLabel="Milestones in this window"
        onclick={() => (showMilestones = !showMilestones)}
      >
        <span class="milestones-name">Milestones</span>
        {earned}/{thresholds.length * 2}
      </Button>
    </div>
    {#if showMilestones}
      <div class="milestones">
        <b>
          Milestones in {complete.length.toLocaleString()}
          {complete.length === 1 ? 'stretch' : 'stretches'}
        </b>
        {#each milestones as row}
          <div class="levels">
            {#each row as m}
              <Button
                size="sm"
                variant="secondary"
                disabled={!m.latest}
                onclick={() => chooseMilestone(m.latest)}
              >
                <span
                  class:up={m.count > 0 && m.level > 0}
                  class:down={m.count > 0 && m.level < 0}
                >
                  z {m.level > 0 ? '≥ +' : '≤ '}{m.level}
                </span>
                <b>{m.count}×</b>
              </Button>
            {/each}
          </div>
        {/each}
        <p>
          Each total includes every full stretch that reached that score or went further. Select one
          to see the latest match.
        </p>
      </div>
    {/if}
    <div class="plot">
      <div
        class="axis"
        aria-hidden="true"
      >
        {#each limit > 4.5 ? [3, 0, -3] : [3, 2, 0, -2, -3] as tick}
          <span style:top={50 - (50 * tick) / limit + '%'}>{tick > 0 ? '+' : ''}{tick}</span>
        {/each}
      </div>
      <div
        class="bars"
        class:single={complete.length === 1}
        role="slider"
        aria-disabled={complete.length === 1}
        tabindex={complete.length > 1 ? 0 : -1}
        aria-label={metric + ' stretch'}
        aria-valuemin={1}
        aria-valuemax={complete.length}
        aria-valuenow={selected + 1}
        aria-valuetext={describe(active)}
        onkeydown={navigate}
        onpointerdown={inspect}
        onpointermove={inspect}
      >
        {#each thresholds as level}
          <span
            class="band up"
            style:height={50 * (1 - level / limit) + '%'}
          ></span>
          <span
            class="band down"
            style:height={50 * (1 - level / limit) + '%'}
          ></span>
        {/each}
        {#each visible as s}
          <span
            class="bar"
            class:current={s === active}
            title={describe(s)}
            class:down={s.score < 0}
            class:up={s.score > 0}
            style:--height={(50 * Math.abs(s.score)) / limit + '%'}
          ></span>
        {/each}
      </div>
    </div>
    <div class="range">
      {#if complete.length > pageSize}
        <IconButton
          variant="toolbar"
          label="Older stretches"
          icon="arrow-left"
          size="sm"
          disabled={first === 0}
          onclick={() => (picked = complete[first - 1])}
        />
      {/if}
      <span>{visible[0]?.start.toLocaleString()}</span>
      <b>Rolls {active.start.toLocaleString()} to {active.end.toLocaleString()}</b>
      <span>{visible.at(-1)?.end.toLocaleString()}</span>
      {#if complete.length > pageSize}
        <IconButton
          variant="toolbar"
          label="Newer stretches"
          icon="arrow-right"
          size="sm"
          disabled={end >= complete.length}
          onclick={() => (picked = complete[end])}
        />
      {/if}
    </div>

    <div class="readout">
      <div class="measure">
        <span>Luck</span>
        {@render rank(active)}
      </div>
      <div class="measure">
        <span>Seen / expected</span>
        <b>{active.hits} / {active.expected.toFixed(1)}</b>
      </div>
      <div class="measure">
        <span>{active.hits} or {active.high ? 'more' : 'fewer'}</span>
        <b>{chanceLabel(active.tail)}</b>
      </div>
      <div class="turns">
        {@render link(active.first)}
        {#if active.first.id !== active.last.id || active.first.turn !== active.last.turn}
          <span>to</span>
          {#if active.first.id === active.last.id}
            <Button
              size="sm"
              variant="ghost"
              href={turnLink(active.last)}
              title={date(active.last.id) + ' / Turn ' + active.last.turn}
            >
              T{active.last.turn}
            </Button>
          {:else}
            {@render link(active.last)}
          {/if}
        {/if}
      </div>
    </div>
  {:else}
    <p>
      The first stretch needs {stretchSize - progress} more {stretchSize - progress === 1
        ? 'roll'
        : 'rolls'}.
    </p>
  {/if}
  <div class="progress">
    {#if active}<span class="stretch-total">
        {complete.length.toLocaleString()}
        {complete.length === 1 ? 'stretch' : 'stretches'}
      </span>{/if}
    <b>Current</b>
    <span
      class="ticks"
      aria-hidden="true"
    >
      {#each Array(stretchSize) as _, i}
        <span class:filled={i < progress}></span>
      {/each}
    </span>
    <span>{progress}/{stretchSize}</span>
    {#if pending}
      {@render rank(pending)}
    {/if}
  </div>
  {#if pending && !active}
    <div class="partial-result">
      <span>{pending.hits} vs {pending.expected.toFixed(1)} expected so far</span>
      {@render link(pending.last)}
    </div>
  {/if}
</div>

<style>
  @import './luck-stretches.css';
</style>
