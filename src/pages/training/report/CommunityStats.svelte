<script lang="ts">
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import DistributionComparison from './DistributionComparison.svelte';
  import ScenarioTrends from './ScenarioTrends.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import { getParseTier } from '../training-analysis';
  import { router } from '@/routes/router';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { fetchBenchmarks, ranks, type Benchmark } from './benchmarks';
  import type { CharacterData } from '@/lib/game-data/characters';
  let { characters }: { characters: ReadonlyMap<number, CharacterData> } = $props();
  let region = $state(router.route.search.region === 'jp' ? 'jp' : 'global');
  let mode = $state(router.route.search.mode === 'independent' ? 'independent' : 'manual');
  let scenario = $state(Number(router.route.search.scenario) || 0);
  let view = $state('summary');
  let minimum = $state('0');
  let order = $state('runs');
  let limit = $state(10);
  const sorts = [
    { label: 'Most runs', value: 'runs' },
    { label: 'Median rating', value: 'median' },
    { label: 'P90 rating', value: 'high' },
    { label: 'P99 rating', value: 'peak' },
    { label: 'P90 above median', value: 'spread' },
    { label: 'Runs per trainer', value: 'volume' },
    { label: 'Stat total', value: 'stats' },
    { label: 'Blue 3★ rate', value: 'blue' },
    { label: 'Pink 3★ rate', value: 'pink' }
  ];
  let query = $state('');
  let retry = $state(0);
  let request = $state<ReturnType<typeof fetchBenchmarks>>();
  const metricLabel = $derived(sorts.find((option) => option.value === order)?.label ?? 'Runs');
  const reference = $derived(Number(router.route.search.rating));
  const samePool = $derived(
    region === (router.route.search.region ?? 'global') &&
      mode === (router.route.search.mode ?? 'manual') &&
      scenario === Number(router.route.search.scenario)
  );

  function formatValue(row: Benchmark) {
    const metric = value(row);
    if (metric < 0) return '-';
    if (order === 'volume') return metric.toFixed(1);
    if (order === 'blue' || order === 'pink') return (100 * metric).toFixed(1) + '%';
    return num(metric);
  }

  function value(row: Benchmark) {
    if (order === 'blue' || order === 'pink') {
      const sample = row[order];
      return sample.total ? sample.value / sample.total : -1;
    }
    if (order === 'spread') return (row.scores[4] ?? 0) - (row.scores[2] ?? 0);
    if (order === 'volume') return row.runs / row.trainers;
    if (order === 'stats') return row.stats ?? -1;
    if (order === 'median') return row.scores[2] ?? 0;
    if (order === 'high') return row.scores[4] ?? 0;
    if (order === 'peak') return row.scores[5] ?? 0;
    return row.runs;
  }

  function title(row: Benchmark) {
    return row.card
      ? (characters.get(row.card)?.name ?? 'Trainee #' + row.card)
      : (scenarioLabel(row.scenario) ?? 'Scenario ' + row.scenario);
  }
  function breakdown(row: Benchmark) {
    const search = new URLSearchParams({ scenario: String(row.scenario), region, mode });
    if (row.card) search.set('card', String(row.card));
    return search.toString();
  }
  function baseline(row: Benchmark, cohort: Benchmark | undefined) {
    if (!cohort) return null;
    if (order === 'runs') return (row.scores[2] ?? 0) - (cohort.scores[2] ?? 0);
    if (value(row) < 0 || value(cohort) < 0) return null;
    return value(row) - value(cohort);
  }

  function difference(delta: number | null) {
    if (delta === null) return '-';
    const prefix = delta > 0 ? '+' : '';
    if (order === 'blue' || order === 'pink') return prefix + (100 * delta).toFixed(1) + ' pp';
    if (order === 'volume') return prefix + delta.toFixed(1);
    return prefix + num(delta);
  }

  function openTrainee(row: Benchmark) {
    choose(row.scenario);
    query = title(row);
  }

  function choose(id: number) {
    scenario = id;
    query = '';
    limit = 10;
  }
  function num(n: number) {
    return n.toLocaleString('en-US');
  }
  $effect(() => {
    retry;
    if (view === 'turns') return;
    const controller = new AbortController();
    request = fetchBenchmarks(region, mode, controller.signal);
    return () => controller.abort();
  });
</script>

{#snippet rate(sample: Benchmark['blue'])}
  {#if sample.total}<b>{((100 * sample.value) / sample.total).toFixed(1)}%</b>
    <small>{num(sample.value)} / {num(sample.total)}</small>{:else}-{/if}
{/snippet}
<div class="benchmarks parse-colors">
  <SegmentedControl
    compact
    label="Analytics report"
    options={[
      { value: 'summary', label: 'Rating & sparks' },
      { value: 'turns', label: 'Turn progression' }
    ]}
    bind:value={view}
  />
  {#if view === 'turns'}<ScenarioTrends initial={scenario} />{:else}
    <div class="filters">
      <SegmentedControl
        compact
        label="Analytics region"
        options={[
          { value: 'global', label: 'Global' },
          { value: 'jp', label: 'JP' }
        ]}
        bind:value={region}
        onchange={() => choose(0)}
      />
      <SegmentedControl
        compact
        label="Training mode"
        options={[
          { value: 'manual', label: 'Manual' },
          { value: 'independent', label: 'Independent' }
        ]}
        bind:value={mode}
        onchange={() => choose(0)}
      />
      <SelectField
        id="report-order"
        label="Sort analytics"
        hideLabel
        onchange={() => (limit = 10)}
        options={sorts}
        bind:value={order}
      />
      <SelectField
        id="report-samples"
        label="Minimum trainee sample"
        hideLabel
        options={[
          { label: 'All sample sizes', value: '0' },
          ...['50', '100', '250', '500'].map((n) => ({ label: n + '+ runs', value: n }))
        ]}
        bind:value={minimum}
        onchange={() => (limit = 10)}
      />
      {#if scenario}
        <Button
          size="sm"
          variant="ghost"
          icon="arrow-left"
          onclick={() => choose(0)}
        >
          All scenarios
        </Button>
        <TextField
          id="analytics-filter"
          label="Find a trainee"
          hideLabel
          placeholder="Find a trainee"
          type="search"
          bind:value={query}
        />
      {/if}
    </div>

    {#if request}
      {#await request}
        <Spinner
          centered
          label="Loading community statistics"
        />
      {:then data}
        {@const overview = data.filter((r) => !r.card).sort((a, b) => value(b) - value(a))}
        {@const max = Math.max(1, ...overview.map((r) => r.scores[5] ?? 0))}
        {@const group = overview.find((r) => r.scenario === scenario)}
        {@const selected = data
          .filter(
            (r) =>
              (!scenario || r.scenario === scenario) &&
              r.card &&
              r.runs >= Number(minimum) &&
              title(r).toLowerCase().includes(query.trim().toLowerCase())
          )
          .sort((a, b) => value(b) - value(a))}
        {#if group}
          <h2>
            {title(group)}
            <small>{num(group.runs)} runs from {num(group.trainers)} trainers</small>
          </h2>
          <div class="distribution">
            {#each group.scores as score, i}
              <div
                class:passed={samePool && reference >= score}
                style:--tier={getParseTier(ranks[i] ?? 0).color}
              >
                <span>P{ranks[i]}</span>
                <b>{num(score)}</b>
                <small>{i > 0 ? '+' + num(score - (group.scores[i - 1] ?? 0)) : 'Base'}</small>
              </div>
            {/each}
          </div>
          {#if samePool && reference > 0}
            <p>Run rating {num(reference)}. Highlighted cutoffs were reached.</p>
          {:else}<p>
              P90 is the top 10% cutoff. Each gain is measured from the preceding percentile.
            </p>{/if}
        {/if}
        {#if !overview.length || (scenario && !group)}
          <EmptyState
            title="No qualifying careers yet"
            description="Try another scenario, region or mode."
            icon="chart"
          />
        {:else}
          <div class="cohorts">
            <table>
              <thead>
                <tr>
                  <th>{group ? 'Trainee' : 'Scenario'}</th>
                  <th>Trainers</th>
                  <th>Runs</th>
                  <th>Median</th>
                  <th>{group ? 'vs group' : 'P25 to P90'}</th>
                  <th>P90</th>
                  <th>P99</th>
                  <th>Stats P50</th>
                  <th>Blue 3★</th>
                  <th>Pink 3★</th>
                  <th>Explore</th>
                </tr>
              </thead>
              <tbody>
                {#each group ? [group, ...selected.slice(0, limit)] : overview as row}
                  <tr>
                    <th>
                      {#if row.card}<div class="trainee">
                          <img
                            src={umaPortrait(row.card)}
                            width="32"
                            height="32"
                            alt=""
                          />
                          {title(row)}
                        </div>
                      {:else if group}All trainees{:else}<Button
                          variant="secondary"
                          size="sm"
                          onclick={() => choose(row.scenario)}
                        >
                          {title(row)}
                        </Button>{/if}
                    </th>
                    <td data-label="Trainers">{num(row.trainers)}</td>
                    <td data-label="Runs">{num(row.runs)}</td>
                    <td data-label="Median"><strong>{num(row.scores[2] ?? 0)}</strong></td>
                    <td
                      class="range"
                      data-label={group ? 'vs group' : 'P25 to P90'}
                    >
                      {#if group}
                        {@const gap = (row.scores[2] ?? 0) - (group.scores[2] ?? 0)}
                        <span
                          class:above={gap > 0}
                          class:below={gap < 0}
                        >
                          {gap > 0 ? '+' : ''}{row.card ? num(gap) : '-'}
                        </span>
                      {:else}
                        <div
                          class="spread"
                          title={'P25 ' +
                            num(row.scores[1] ?? 0) +
                            ' / P90 ' +
                            num(row.scores[4] ?? 0)}
                        >
                          <span
                            style:left={(100 * (row.scores[1] ?? 0)) / max + '%'}
                            style:width={(100 * ((row.scores[4] ?? 0) - (row.scores[1] ?? 0))) /
                              max +
                              '%'}
                          ></span>
                          <b style:left={(100 * (row.scores[2] ?? 0)) / max + '%'}></b>
                        </div>{/if}
                    </td>
                    <td
                      data-label="P90"
                      style:color="var(--parse-purple)"
                    >
                      {num(row.scores[4] ?? 0)}
                    </td>
                    <td
                      data-label="P99"
                      style:color="var(--parse-pink)"
                    >
                      {num(row.scores[5] ?? 0)}
                    </td>
                    <td data-label="Stats P50">
                      {row.stats !== null ? num(row.stats) : '-'}
                      <small>{num(row.statSamples)} runs</small>
                    </td>
                    <td data-label="Blue 3★">{@render rate(row.blue)}</td>
                    <td data-label="Pink 3★">{@render rate(row.pink)}</td>
                    <td class="explore">
                      <Button
                        variant="ghost"
                        size="sm"
                        href={'/rankings/runs?' + breakdown(row)}
                      >
                        Rankings
                      </Button>
                      {#if mode === 'manual'}<Button
                          variant="ghost"
                          size="sm"
                          href={'/training?' + breakdown(row)}
                        >
                          Logs
                        </Button>{/if}
                    </td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
          {#if data.some((row) => row.card)}
            <div class="compare">
              <Disclosure
                size="sm"
                title="Compare rating distributions"
              >
                <DistributionComparison
                  rows={group ? [group, ...selected] : [...overview, ...selected]}
                  {title}
                />
              </Disclosure>
            </div>
          {/if}
          {#if !group && data.some((row) => row.card)}
            <div class="ranking-head">
              <h2>Trainees by scenario</h2>
              <TextField
                id="all-trainees"
                placeholder="Find a trainee"
                type="search"
                hideLabel
                label="Find a trainee"
                bind:value={query}
              />
            </div>
            {@const peak = Math.max(Number.EPSILON, ...selected.map(value))}
            <div class="ranking labels">
              <span>Trainee</span>
              <span>{metricLabel}</span>
              <span>{order === 'runs' ? 'Trainers' : 'Runs'}</span>
              <span>{order === 'runs' ? 'Median' : 'Difference'} vs scenario</span>
            </div>
            {#each selected.slice(0, limit) as row}
              {@const cohort = overview.find((s) => s.scenario === row.scenario)}
              {@const gap = baseline(row, cohort)}
              <button
                class="ranking entry"
                onclick={() => openTrainee(row)}
              >
                <span class="trainee">
                  {#if row.card}<img
                      src={umaPortrait(row.card)}
                      width="32"
                      height="32"
                      loading="lazy"
                      alt=""
                    />{/if}
                  <span>
                    <strong>{title(row)}</strong>
                    <small>{scenarioLabel(row.scenario)}</small>
                  </span>
                </span>
                <span class="stat">
                  <span class="meter">
                    <span style:width={(100 * Math.max(0, value(row))) / peak + '%'}></span>
                  </span>
                  <b>{formatValue(row)}</b>
                </span>
                <span>{order === 'runs' ? num(row.trainers) : num(row.runs)}</span>
                <span
                  class:above={gap !== null && gap > 0}
                  class:below={gap !== null && gap < 0}
                >
                  {difference(gap)}
                </span>
              </button>
            {:else}<p>No matching trainees with enough runs.</p>{/each}
            {#if selected.length > limit}
              <Button
                variant="secondary"
                size="sm"
                onclick={() => (limit += 20)}
              >
                Show {Math.min(20, selected.length - limit)} more
              </Button>
            {/if}
          {:else if group && selected.length > limit}
            <Button
              size="sm"
              variant="secondary"
              onclick={() => (limit += 20)}
            >
              Show {Math.min(20, selected.length - limit)} more
            </Button>
          {:else if group && !selected.length}
            <p>No matching trainees with enough runs.</p>
          {/if}
        {/if}
      {:catch}
        <p>
          Community statistics are unavailable. <Button
            size="sm"
            variant="secondary"
            onclick={() => retry++}
          >
            Retry
          </Button>
        </p>
      {/await}
    {/if}

    <div class="report-note">
      <Disclosure
        size="sm"
        title="About these statistics"
        icon="info"
      >
        Rated public careers, grouped by scenario and trainee. Groups require 10 trainers. Spark
        rates use recorded stars only. The range shows P25 to P90, with a marker at the median.
        Differences compare the selected measure with the entire scenario. When sorted by run count,
        they compare median ratings. Spark differences use percentage points (pp).
      </Disclosure>
    </div>
  {/if}
</div>

<style>
  @import './parse-colors.css';
  @import './community-stats.css';
</style>
