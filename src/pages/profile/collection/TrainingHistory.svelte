<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { statNames } from '@/pages/training/logs/compare';
  import { ownerRunPath } from '@/pages/training/run-links';
  import type { TrainingRunRow } from '@/pages/companion/companion-repository';
  import { recordDate, percent } from '../records/records-data';
  import { stretchSize } from './stretches/stretches';
  import LuckStretches from './stretches/LuckStretches.svelte';
  import { fewerIsBetter, summarizeRuns, type CareerLuck } from './career-luck';
  import type { RaceReceipt } from '@/pages/training/report/rewards/receipts';
  import { collectLuck } from './history-logs';

  let {
    runs,
    account,
    races
  }: { races: Map<string, RaceReceipt[]>; runs: TrainingRunRow[]; account: string } = $props();
  let preferred = $state('auto');
  let section = $state('training');
  let trainingMeasure = $state('Friendship');
  let scenarioMeasure = $state('');
  let chartMode = $state('stretches');
  let retry = $state(0);
  let busy = $state(false);
  let failed = $state(false);
  let revision = $state(0);
  const cache = new Map<string, CareerLuck>();
  const ids = $derived(runs.map((r) => r.run_id));
  const allGroups = $derived.by(() => {
    revision;
    return summarizeRuns(cache, ids, preferred);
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
      .replace('Darley Arabian', 'Darley')
      .replace('Godolphin Barb', 'Godolphin')
      .replace('Byerley Turk', 'Byerley');
  }

  function selectMeasure(name: string) {
    if (training) trainingMeasure = name;
    else scenarioMeasure = name;
  }

  function date(id: string, short = false) {
    const row = runs.find((r) => r.run_id === id);
    const value = row?.completed_at ?? row?.created_at ?? '';
    return recordDate(value, short ? 'short' : 'full');
  }

  function label(value: number, actual: boolean) {
    return actual ? Math.round(value * 100) + '%' : 'P' + Math.round(value * 100);
  }

  function report(id: string) {
    return ownerRunPath(account, id) + '#rng';
  }

  $effect(() => {
    retry;
    const controller = new AbortController();
    const signal = controller.signal;
    const batch = runs;
    const trainer = account;
    failed = false;
    busy = true;
    const timer = setTimeout(async () => {
      try {
        await collectLuck(
          trainer,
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
  {#if selected}
    {@const actual = selected.expected === null}
    {@const firstStretch = !actual && selected.attempts < stretchSize}
    {#snippet runBars()}
      {@const first = selected.points[0]}
      {@const last = selected.points.at(-1)}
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
              href={report(point.id)}
              {title}
              aria-label={title}
              class:low={!actual && point.value < 0.5}
              style:--height={Math.max(
                2,
                100 * (actual ? point.value : Math.abs(point.value - 0.5))
              ) + '%'}
            ></a>
          {/each}
        </div>
      </div>
      {#if first && last && date(first.id) !== '-'}
        <div class="run-dates">
          <span>{date(first.id, true)}</span>
          {#if first !== last}<span>{date(last.id, true)}</span>{/if}
        </div>
      {/if}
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

          <div class="row heading">
            <span>Measure</span>
            <span>Logs</span>
            <span>Seen / rolls</span>
            <span>Expected</span>
            <span>Diff / rate</span>
          </div>
          {#each groups as row}
            {@const difference = row.expected === null ? null : row.hits - row.expected}
            {@const better = fewerIsBetter(row.metric) ? -1 : 1}
            <button
              class="row"
              type="button"
              aria-pressed={row === selected}
              onclick={() => selectMeasure(row.metric)}
            >
              <strong title={row.metric}>
                {#if shortMeasure(row.metric) !== row.metric}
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
                    {shortMeasure(row.metric)}
                  </span>
                {:else}{row.metric}{/if}
              </strong>
              <span>{row.points.length}</span>
              <span>{row.hits} / {row.attempts}</span>
              <span>{row.expected?.toFixed(1) ?? '-'}</span>
              <b
                class:up={difference !== null && better * difference > 0.05}
                class:down={difference !== null && better * difference < -0.05}
              >
                {#if difference === null}{percent(row.hits, row.attempts)}{:else}{difference > 0
                    ? '+'
                    : ''}{difference.toFixed(1)}{/if}
              </b>
            </button>
          {/each}
          {@render loadStatus()}
        </div>
      </Card>
      <Card padding="sm">
        <div class="chart">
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
                  The z-score measures how many standard deviations the result was from expected.
                  Positive scores mean more successes or fewer failures and off-specialty
                  placements. The percentage estimates the chance of a result at least this extreme
                  in that direction for one stretch, assuming independent rolls with the recorded or
                  estimated odds.
                </p>
                <p>
                  Friendship counts turns offering at least one eligible friendship. Stacks need two
                  on the same stat. Preferred uses the most common support specialty in each deck
                  unless you pick a stat. Forced yellow Wisdom turns are excluded from friendship
                  rolls.
                </p>
                <p>
                  Failures count confirmed attempts with a risk above 0% and below 100%. Fewer
                  failures rank higher. Hint rates count complete boards with recorded hint data and
                  exclude forced blue Wisdom turns. Rates without a modeled baseline are
                  descriptive.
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
                {date}
                metric={selected.metric}
              />
            {/key}
          {:else}
            {@render runBars()}
            <div class="extremes">
              {#if selected.best && selected.best.value !== selected.worst?.value}<Button
                  variant="secondary"
                  size="sm"
                  href={report(selected.best.id)}
                >
                  {actual ? 'Highest' : 'Best'}
                  {label(selected.best.value, actual)} / {date(selected.best.id, true)}
                </Button>{/if}
              {#if selected.worst && selected.worst.value !== selected.best?.value}<Button
                  variant="secondary"
                  size="sm"
                  href={report(selected.worst.id)}
                >
                  {actual ? 'Lowest' : 'Worst'}
                  {label(selected.worst.value, actual)} / {date(selected.worst.id, true)}
                </Button>{/if}
            </div>
            <p>
              Median <b>{label(selected.median, actual)}</b>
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
</style>
