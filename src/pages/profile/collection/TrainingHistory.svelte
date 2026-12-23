<script lang="ts">
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { umaOutfitIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import Artwork from '@/components/game/Artwork.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { getParseTier } from '@/pages/training/training-analysis';
  import RollPercentile from '@/pages/training/report/RollPercentile.svelte';
  import TrainingLuckSummary from './TrainingLuckSummary.svelte';
  import { tick } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { statNames } from '@/pages/training/logs/compare';
  import { careerPath, type CollectionViewer } from './collection-access';
  import type { TrainingRunRow } from '@/pages/companion/companion-repository';
  import { recordDate, percent } from '../records/records-data';
  import { stretchSize } from './stretches/stretches';
  import LuckStretches from './stretches/LuckStretches.svelte';
  import {
    aggregateTrainingLuck,
    fewerIsBetter,
    summarizeRuns,
    type CareerLuck
  } from './career-luck';
  import type { RaceReceipt } from '@/pages/training/report/rewards/receipts';
  import { collectLuck } from './history-logs';

  let {
    runs,
    characters,
    account,
    viewer,
    races
  }: {
    characters: ReadonlyMap<number, CharacterData>;
    races: Map<string, RaceReceipt[]>;
    runs: TrainingRunRow[];
    account: string;
    viewer: CollectionViewer;
  } = $props();
  const chartId = $props.id();
  let chart = $state<HTMLDivElement>();
  let preferred = $state('auto');
  let section = $state('training');
  let trainingMeasure = $state('Friendship');
  let scenarioMeasure = $state('');
  let chartMode = $state('stretches');
  let highlightedRun = $state<string>();
  let retry = $state(0);
  let busy = $state(false);
  let failed = $state(false);
  let revision = $state(0);
  const cache = new Map<string, CareerLuck>();
  const ids = $derived(runs.map((r) => r.run_id));
  const runById = $derived(new Map(runs.map((run) => [run.run_id, run])));
  const allGroups = $derived.by(() => {
    revision;
    return summarizeRuns(cache, ids, preferred);
  });
  const overall = $derived.by(() => {
    revision;
    return aggregateTrainingLuck(cache, ids);
  });
  const hasScenario = $derived(allGroups.some((g) => !g.training));
  const training = $derived(
    !hasScenario || (section === 'training' && allGroups.some((g) => g.training))
  );
  const groups = $derived(allGroups.filter((g) => g.training === training));
  const canChooseStat = $derived(
    training && (preferred !== 'auto' || groups.some((row) => row.metric.startsWith('Preferred')))
  );
  const coverage = $derived.by(() => {
    revision;
    return ids.filter((id) => cache.has(id)).length;
  });
  const selected = $derived.by(() => {
    const metric = training ? trainingMeasure : scenarioMeasure;
    const match = groups.find((row) =>
      metric.startsWith('Preferred') ? row.metric.startsWith('Preferred') : row.metric === metric
    );
    if (match) return match;

    let fallback = groups[0];
    for (const row of groups) {
      if (row.expected === null) continue;
      if (!fallback || fallback.expected === null || row.attempts > fallback.attempts)
        fallback = row;
    }

    return fallback;
  });

  function shortMeasure(name: string) {
    return name
      .replace('Double Wit shards', 'Double Wit')
      .replace('Godolphin Barb shards', 'Barb shards')
      .replace('Stacked friendship', 'Stacked')
      .replace('Darley Arabian', 'Darley')
      .replace('Godolphin Barb', 'Godolphin')
      .replace('Byerley Turk', 'Byerley');
  }

  async function selectMeasure(name: string) {
    if (training) trainingMeasure = name;
    else scenarioMeasure = name;

    await tick();
    chart?.scrollIntoView({ block: 'nearest' });
  }

  function date(id: string, short = false) {
    const row = runById.get(id);
    const value = row?.completed_at ?? row?.created_at ?? '';
    return recordDate(value, short ? 'short' : 'full');
  }

  function chartTitle(metric: string, count: number) {
    return 'Show ' + metric + ' chart / ' + count + (count === 1 ? ' run' : ' runs');
  }

  function label(value: number, actual: boolean) {
    return actual ? Math.round(value * 100) + '%' : 'P' + Math.round(value * 100);
  }

  function runName(id: string) {
    const run = runById.get(id);
    if (!run) return 'Career';

    return characters.get(run.card_id ?? 0)?.name ?? scenarioLabel(run.scenario_id) ?? 'Career';
  }

  function report(id: string, section: 'rng' | 'scenario' = 'rng') {
    return careerPath(viewer, account, id) + '#' + section;
  }

  $effect(() => {
    retry;
    const controller = new AbortController();
    const signal = controller.signal;
    const batch = runs;
    const source = { account, viewer };
    failed = false;
    busy = true;
    const timer = setTimeout(async () => {
      try {
        await collectLuck(
          source,
          batch,
          cache,
          signal,
          () => {
            revision++;
          },
          races
        );
      } catch {
        if (!signal.aborted) failed = true;
      } finally {
        if (!signal.aborted) busy = false;
      }
    }, 160);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });
</script>

<div
  class="career-history"
  aria-label="Rolling training outcomes"
  role="region"
>
  {#snippet loadStatus()}
    <div class="status">
      <span>{coverage} of {runs.length} logs measured</span>
      {#if busy}<p role="status">Reading training logs...</p>
      {:else if failed || coverage < runs.length}
        <p>
          {failed
            ? 'Some training logs could not be loaded.'
            : 'Only careers with usable turn logs are included.'}
          {#if failed || runs.filter((r) => r.has_turn_log).length > coverage}
            <Button
              size="sm"
              variant="ghost"
              onclick={() => retry++}
            >
              Retry
            </Button>
          {/if}
        </p>
      {/if}

      {#if training && preferred !== 'auto' && !groups.some((g) => g.metric === 'Preferred ' + preferred) && !busy}<p
        >
          No eligible {preferred} friendship rolls in this window.
        </p>{/if}
    </div>
  {/snippet}
  {#if overall}
    <TrainingLuckSummary
      {overall}
      {runById}
      name={runName}
      {date}
      {report}
    />
  {/if}
  {#if selected}
    {@const actual = selected.expected === null}
    {@const destination = selected.training ? 'rng' : 'scenario'}
    {@const firstStretch = !actual && selected.attempts < stretchSize}
    {#snippet reading(value: number)}
      <b style:color={actual ? undefined : getParseTier(value * 100).color}>
        {label(value, actual)}
      </b>
    {/snippet}
    {#snippet runBars()}
      {@const first = selected.points[0]}
      {@const last = selected.points.at(-1)}
      {@const active = selected.points.find((point) => point.id === highlightedRun)}
      <div class="plot">
        <div class="scale">
          <span>{actual ? '100%' : 'P100'}</span>
          <span>{actual ? '50%' : 'P50'}</span>
          <span>{actual ? '0%' : 'P0'}</span>
        </div>
        <div
          class="bars"
          class:actual
        >
          {#each selected.points as point}
            {@const title =
              runName(point.id) +
              ' / ' +
              date(point.id) +
              ' / ' +
              selected.metric +
              ' ' +
              point.hits +
              ' of ' +
              point.attempts +
              ' / ' +
              label(point.value, actual)}
            <a
              href={report(point.id, destination)}
              {title}
              onmouseenter={() => (highlightedRun = point.id)}
              onmouseleave={() => (highlightedRun = undefined)}
              onfocus={() => (highlightedRun = point.id)}
              onblur={() => (highlightedRun = undefined)}
              aria-label={title}
              class:low={!actual && point.value < 0.5}
              style:--rank-color={actual ? undefined : getParseTier(point.value * 100).color}
              style:--height={Math.max(
                2,
                100 * (actual ? point.value : Math.abs(point.value - 0.5))
              ) + '%'}
            ></a>
          {/each}
        </div>
      </div>
      <div class="run-dates">
        {#if active}
          <strong>{runName(active.id)}</strong>
          <span>{date(active.id, true)}</span>
          <span>{active.hits} / {active.attempts}</span>
          {@render reading(active.value)}
        {:else if first && last}
          <span>{date(first.id, true)}</span>
          {#if first !== last}<span>{date(last.id, true)}</span>{/if}
        {/if}
      </div>
    {/snippet}
    {#snippet extreme(point: { id: string; value: number }, caption: string)}
      {@const pointRun = runById.get(point.id)}
      {@const card = pointRun?.card_id}
      {@const title =
        caption +
        ' ' +
        label(point.value, actual) +
        ' / ' +
        runName(point.id) +
        ' / ' +
        date(point.id)}
      <Button
        variant="secondary"
        size="sm"
        href={report(point.id, destination)}
        ariaLabel={title}
        {title}
      >
        <span class="extreme">
          <Artwork
            src={card
              ? umaOutfitIcon(card, outfitFrame(pointRun?.summary_metrics?.talent_level))
              : undefined}
            unframed
            fallbackSrc={card ? umaPortrait(card) : undefined}
            size="xs"
            alt=""
          />
          <span>{caption} {@render reading(point.value)}</span>
          <span class="day">{date(point.id, true)}</span>
          <Icon
            name="enter"
            size={14}
          />
        </span>
      </Button>
    {/snippet}
    <div
      class="analysis"
      class:short={groups.length < 4}
    >
      <Card padding="sm">
        <div class="measures">
          <div class="head">
            {#if hasScenario && allGroups.some((g) => g.training)}
              <SegmentedControl
                compact
                label="Training luck breakdown"
                options={[
                  { label: 'Training', value: 'training' },
                  { label: 'Scenario', value: 'scenario' }
                ]}
                bind:value={section}
              />
            {:else}<h3>{training ? 'Training' : 'Scenario'}</h3>{/if}
            {#if canChooseStat}
              <SelectField
                id="preferred-stat"
                label="Preferred stat"
                hideLabel
                options={[
                  { value: 'auto', label: 'Preferred by deck' },
                  ...statNames.map((name) => ({ label: 'Preferred / ' + name, value: name }))
                ]}
                bind:value={preferred}
              />
            {/if}
          </div>

          <div class="row table-heading">
            <span>Measure</span>
            <span class="log-count">Logs</span>
            <span>Seen / rolls</span>
            <span>Expected</span>
            <span class="difference">Diff / %</span>
            <span
              class="median"
              title="Median luck percentile across these runs. P50 is typical."
            >
              <span class="median-label">Median luck</span>
              <span class="compact-label">Luck</span>
            </span>
            <span class="sr-only">Show chart</span>
          </div>
          {#each groups as row}
            {@const difference = row.expected === null ? null : row.hits - row.expected}
            {@const shortName = shortMeasure(row.metric)}
            {@const better = fewerIsBetter(row.metric) ? -1 : 1}
            <button
              class="row"
              aria-controls={chartId}
              title={chartTitle(row.metric, row.points.length)}
              type="button"
              aria-pressed={row === selected}
              onclick={() => selectMeasure(row.metric)}
            >
              <strong title={row.metric}>
                {#if shortName !== row.metric}
                  <span class="sr-only">{row.metric}</span>
                  <span
                    class="long-name"
                    aria-hidden="true"
                  >
                    {row.metric}
                  </span>
                  <span
                    class="short-name"
                    aria-hidden="true"
                  >
                    {shortName}
                  </span>
                {:else}{row.metric}{/if}
              </strong>
              <span class="log-count">{row.points.length}</span>
              <span>{row.hits} / {row.attempts}</span>
              <span>{row.expected?.toFixed(1) ?? '-'}</span>
              <b
                class="difference"
                class:up={difference !== null && better * difference > 0.05}
                class:down={difference !== null && better * difference < -0.05}
              >
                {#if difference === null}{percent(row.hits, row.attempts)}{:else}{difference > 0
                    ? '+'
                    : ''}{difference.toFixed(1)}{/if}
              </b>
              <span class="median">
                {#if row.expected !== null}
                  <span class="sr-only">Median luck</span>
                  <RollPercentile value={row.median} />
                {:else}
                  <span title="Observed rate only, no modeled odds">-</span>
                {/if}
              </span>
              <span
                class="plot-link"
                aria-hidden="true"
              >
                <Icon
                  name={row === selected ? 'chart' : 'chevron'}
                  size={14}
                />
              </span>
            </button>
          {/each}
          {@render loadStatus()}
        </div>
      </Card>
      <Card padding="sm">
        <div
          class="chart"
          bind:this={chart}
          id={chartId}
        >
          <div class="caption">
            <h3 title={selected.metric}>{selected.metric}</h3>
            <InspectPopover label="What counts as luck?">
              {#snippet trigger()}<InfoIcon />{/snippet}
              <div class="explanation">
                <strong>What counts as luck?</strong>
                <p>
                  Each stretch covers {stretchSize} consecutive chances for the selected measure, starting
                  with the oldest log in this window. Each chance counts once. Guaranteed outcomes and
                  missing data are excluded. Changing the window regroups the rolls and recalculates the
                  records.
                </p>
                <p>
                  Best and Worst compare the percentiles of complete stretches. Each percentile uses
                  the odds of those rolls and counts ties halfway. Fewer failures and off-specialty
                  placements rank higher.
                </p>
                <p>
                  Bar height and milestones use z-scores, the number of standard deviations above or
                  below expected. The percentage shows the chance of a result at least this extreme
                  in that direction, assuming independent rolls.
                </p>
                <p>
                  Friendship counts turns offering at least one eligible friendship. Stacks need two
                  on the same stat. Preferred uses the most common support specialty in each deck
                  unless you pick a stat. Forced yellow Wisdom turns are excluded from friendship
                  rolls.
                </p>
                <p>
                  Median luck is the middle percentile across runs with this measure. P50 is
                  typical. P5 is near the bottom 5% and P95 is near the top 5%. Higher is luckier,
                  even when fewer hits are better.
                </p>
                <p>
                  Failures count confirmed attempts with a risk above 0% and below 100%. Fewer
                  failures rank higher. Hint rates count complete boards with recorded hint data and
                  exclude forced blue Wisdom turns. On-stat hints compare the placement of a card
                  offering a hint to its specialty odds when present. Hint frequency alone has no
                  modeled baseline.
                </p>
                <p>
                  Grandmasters ties use resolved 50/50 rolls only. Shard and double Wit estimates
                  use the same facility survey as the career report. In the per-run chart, select a
                  bar to open that run. P50 is typical for its opportunities.
                </p>
              </div>
            </InspectPopover>
            {#if actual}<span>Observed rate</span>
            {:else if firstStretch}<span>Per run</span>
            {:else}
              <SegmentedControl
                compact
                label="Training luck chart"
                options={[
                  { label: stretchSize + ' rolls', value: 'stretches' },
                  { label: 'Per run', value: 'runs' }
                ]}
                bind:value={chartMode}
              />
            {/if}
          </div>
          {#if !actual && (chartMode === 'stretches' || firstStretch)}
            {#if firstStretch}{@render runBars()}{/if}
            {#key selected.metric}
              <LuckStretches
                points={selected.points}
                {account}
                {viewer}
                {date}
                metric={selected.metric}
              />
            {/key}
          {:else}
            {@render runBars()}
            {#if selected.best && selected.worst && selected.best.value !== selected.worst.value}
              <div class="extremes">
                {@render extreme(selected.best, actual ? 'Highest' : 'Best')}
                {@render extreme(selected.worst, actual ? 'Lowest' : 'Worst')}
              </div>
            {/if}
            <p>
              Median {@render reading(selected.median)}
              across {selected.points.length}
              {selected.points.length === 1 ? 'log' : 'logs'}, oldest first. {#if actual}Observed on {percent(
                  selected.hits,
                  selected.attempts
                )} of {selected.attempts.toLocaleString()}
                recorded opportunities.{:else}{selected.hits.toLocaleString()} recorded, {selected.expected?.toFixed(
                  1
                )} expected. P50 is typical.{/if}
            </p>
          {/if}
        </div>
      </Card>
    </div>
  {:else}
    <Card padding="sm">{@render loadStatus()}</Card>
  {/if}
</div>

<style>
  @import './training-history.css';
  @import '@/components/data/table-heading.css';
</style>
