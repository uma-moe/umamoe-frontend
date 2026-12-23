<script lang="ts">
  import { fitScenarioLogo } from '@/lib/game-assets/fit-scenario-logo';
  import Card from '@/components/cards/Card.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import Artwork from '@/components/game/Artwork.svelte';
  import type { Measure } from '../benchmarks';
  import {
    distribution,
    metric,
    number,
    sortOptions,
    percent,
    distributionScale,
    type Distribution,
    reportQuery,
    signed,
    type Cohort
  } from './cohorts';

  interface Props {
    groups: Cohort[];
    scenarios: Cohort[];
    selected: Cohort;
    measure: Measure;
    scoped: boolean;
    region: string;
    mode: string;
    inspect: (group: Cohort) => void;
  }

  let { groups, scenarios, selected, measure, scoped, region, mode, inspect }: Props = $props();
  let query = $state('');
  let minimum = $state('0');
  let sorting = $state('runs');
  const orders = $derived(sortOptions(measure));
  const order = $derived(orders.some((item) => item.value === sorting) ? sorting : 'runs');
  const ratings = $derived(measure === 'Rating');
  const samples = $derived(
    groups.map((group) => distribution(group, measure)).filter((row) => row !== null)
  );
  let limit = $state(15);
  let detail = $state('');
  const initialFilter = $derived.by(() => {
    if (!scoped) return '';

    const scenario = selected.scenario;
    const available = samples.some(
      ({ group }) => group.card !== null && group.scenario === scenario
    );
    return available ? String(scenario) : '';
  });

  let tab = $derived(initialFilter ? 'trainees' : 'scenarios');
  let filter = $derived(initialFilter);
  const trainees = $derived(tab === 'trainees');
  const current = $derived(orders.find((sort) => sort.value === order));
  const baseline = $derived(
    new Map(
      samples
        .filter(({ group }) => group.card === null)
        .map((sample) => [sample.group.scenario, sample])
    )
  );
  const hasTrainees = $derived(samples.some(({ group }) => group.card !== null));
  const matching = $derived.by(() => {
    const term = query.trim().toLowerCase();
    const rows = samples.filter(({ group: row, runs }) => {
      if ((row.card !== null) !== trainees || runs < Number(minimum)) return false;
      if (trainees && filter && String(row.scenario) !== filter) return false;

      return row.label.toLowerCase().includes(term);
    });

    return rows.sort((a, b) => (metric(b, order) ?? -1) - (metric(a, order) ?? -1));
  });

  const position = $derived(distributionScale(matching));

  function reset() {
    limit = 15;
    detail = '';
  }

  function showTab(next: string) {
    tab = next;
    filter = '';
    query = '';
    reset();
  }

  function displayMetric(row: Distribution) {
    const value = metric(row, order);
    if (value === null) return '-';
    if (order === 'volume') return value.toFixed(1);
    return number(value);
  }
</script>

{#snippet range(row: Distribution)}
  {@const lower = row.scores[1] ?? 0}
  {@const median = row.scores[2] ?? 0}
  {@const upper = row.scores[3] ?? 0}
  <div
    class="range"
    title={'P25 to P75, median ' + number(median)}
  >
    <span>{number(lower)} to {number(upper)}</span>
    <div
      class="track"
      aria-hidden="true"
    >
      <i
        style:left={position(lower) + '%'}
        style:right={100 - position(upper) + '%'}
      ></i>
      <b style:left={position(median) + '%'}></b>
    </div>
  </div>
{/snippet}

{#snippet links(row: Cohort)}
  {@const params = reportQuery(row, region, mode)}
  <div class="links">
    <Button
      size="sm"
      variant="ghost"
      href={'/training?view=best&' + params}
    >
      Best per trainer
    </Button>
    {#if mode === 'manual'}
      <Button
        size="sm"
        variant="secondary"
        href={'/training?' + params + '&order=best'}
      >
        Logs
      </Button>
    {/if}
  </div>
{/snippet}

{#if samples.length}
  <Card padding="sm">
    <div class="toolbar">
      <h3>{ratings ? 'Community results' : measure + ' results'}</h3>
      {#if hasTrainees}
        <SegmentedControl
          compact
          label="Group results by"
          value={tab}
          onchange={showTab}
          options={[
            { value: 'scenarios', label: 'Scenarios' },
            { value: 'trainees', label: 'Trainees' }
          ]}
        />
      {/if}
      <div
        class="filters"
        onloadcapture={fitScenarioLogo}
        class:trainees
      >
        {#if trainees}
          <TextField
            id="analytics-filter"
            label="Find a trainee"
            hideLabel
            prefixIcon="search"
            placeholder="Find a trainee"
            type="search"
            bind:value={query}
            oninput={reset}
          />
          <SelectField
            id="table-scenario"
            label="Filter scenarios"
            hideLabel
            bind:value={filter}
            onchange={reset}
            options={[
              { label: 'All scenarios', value: '' },
              ...scenarios
                .filter((row) => baseline.has(row.scenario))
                .map((row) => ({
                  value: String(row.scenario),
                  label: row.name,
                  image: row.image
                }))
            ]}
          />
        {/if}
        <SelectField
          id="report-samples"
          label="Minimum sample"
          hideLabel
          bind:value={minimum}
          onchange={reset}
          options={[
            { label: 'Any sample', value: '0' },
            ...['50', '100', '250', '500'].map((n) => ({ label: n + '+ runs', value: n }))
          ]}
        />
        <SelectField
          id="report-order"
          label="Sort analytics"
          hideLabel
          value={order}
          options={orders}
          onchange={(next) => {
            sorting = next;
            reset();
          }}
        />
      </div>
    </div>
    <div class="results">
      <table aria-label={trainees ? 'Trainee benchmarks' : 'Scenario benchmarks'}>
        <thead class="table-heading">
          <tr>
            <th>{trainees ? 'Trainee' : 'Scenario'}</th>
            <th class="wide">{ratings ? 'Trainers' : 'P10'}</th>
            <th class="desktop">Runs</th>
            <th class="desktop">Median</th>
            <th
              class="desktop"
              title="P25 to P75. The marker shows the median."
            >
              Middle 50%
            </th>
            <th class="desktop">P90</th>
            <th class="wide">P99</th>
            <th class="wide">{ratings ? 'Stats P50' : 'Rating P50'}</th>

            {#if ['volume', 'spread'].includes(order)}
              <th class="desktop">{order === 'volume' ? 'Runs / trainer' : 'P90 gap'}</th>
            {:else if trainees}
              <th
                class="desktop"
                title="Median difference from all eligible runs in this scenario"
              >
                vs scenario
              </th>
            {/if}
            <th class="compact">{order === 'runs' ? 'Runs' : current?.label}</th>

            <th class="compact">{order === 'median' ? 'Runs' : 'Median'}</th>

            <th class="desktop">Explore</th>
            <th class="compact"><span class="sr-only">Details</span></th>
          </tr>
        </thead>
        <tbody>
          {#each matching.slice(0, limit) as sample (sample.group.key)}
            {@const row = sample.group}
            {@const parent = baseline.get(row.scenario)}
            {@const delta = parent ? (sample.scores[2] ?? 0) - (parent.scores[2] ?? 0) : null}
            <tr class:highlight={row.key === selected.key}>
              <th scope="row">
                <button
                  type="button"
                  class="identify"
                  title={'View distribution for ' + row.label}
                  aria-label={row.label}
                  onclick={() => inspect(row)}
                >
                  {#if row.card !== null}
                    <Artwork
                      src={row.image}
                      alt=""
                      size="sm"
                      unframed
                      fallbackSrc={umaPortrait(row.card)}
                    />
                  {:else}
                    <img
                      onload={fitScenarioLogo}
                      src={row.image}
                      width="44"
                      height="32"
                      alt=""
                    />
                  {/if}
                  <span>
                    <strong>{row.name}</strong>
                    {#if trainees}
                      <small>{row.scenarioName}{row.outfit ? ' / ' + row.outfit : ''}</small>
                    {:else if ratings}
                      <small>{(row.runs / row.trainers).toFixed(1)} runs / trainer</small>
                    {:else}
                      <small>{percent(sample.runs / row.runs)} of rated runs</small>
                    {/if}
                  </span>
                </button>
              </th>
              <td class="wide">{number(ratings ? row.trainers : (sample.scores[0] ?? 0))}</td>
              <td class="desktop">
                {number(sample.runs)}
                {#if trainees && parent}
                  <small>{percent(sample.runs / parent.runs)} of runs</small>
                {/if}
              </td>
              <td class="desktop"><b>{number(sample.scores[2] ?? 0)}</b></td>
              <td class="desktop">{@render range(sample)}</td>
              <td class="desktop high">{number(sample.scores[4] ?? 0)}</td>
              <td class="wide peak">{number(sample.scores[5] ?? 0)}</td>
              <td class="wide">
                {#if ratings}
                  {row.stats === null ? '-' : number(row.stats)}
                  {#if row.stats !== null}
                    <small>{number(row.statSamples)} runs</small>
                  {/if}
                {:else}
                  {number(row.scores[2] ?? 0)}
                  <small>{number(row.runs)} runs</small>
                {/if}
              </td>

              {#if ['volume', 'spread'].includes(order)}
                <td class="desktop">{displayMetric(sample)}</td>
              {:else if trainees}
                <td
                  class="desktop"
                  class:positive={delta !== null && delta > 0}
                  class:negative={delta !== null && delta < 0}
                >
                  {delta === null ? '-' : signed(delta)}
                </td>
              {/if}
              <td class="compact">{displayMetric(sample)}</td>

              <td class="compact">
                {number(order === 'median' ? sample.runs : (sample.scores[2] ?? 0))}
              </td>

              <td class="desktop">{@render links(row)}</td>
              <td class="compact">
                <div class="links">
                  {#if mode === 'manual'}
                    <Button
                      size="sm"
                      variant="secondary"
                      href={'/training?' + reportQuery(row, region, mode) + '&order=best'}
                    >
                      Logs
                    </Button>
                  {/if}
                  <Button
                    variant="ghost"
                    size="sm"
                    ariaLabel={(detail === row.key ? 'Hide' : 'Show') + ' details for ' + row.label}
                    icon="chevron"
                    ariaExpanded={detail === row.key}
                    onclick={() => (detail = detail === row.key ? '' : row.key)}
                  />
                </div>
              </td>
            </tr>
            {#if detail === row.key}
              <tr class="compact">
                <td colspan="4">
                  <div class="details">
                    <strong>{row.label}</strong>
                    <span>
                      {number(sample.runs)} runs{ratings
                        ? ' from ' + number(row.trainers) + ' trainers'
                        : ' with ' + measure}
                    </span>
                    <div class="mobile-range">Middle 50% {@render range(sample)}</div>
                    <span>
                      Median <b>{number(sample.scores[2] ?? 0)}</b>
                    </span>
                    <span>
                      P90 <b>{number(sample.scores[4] ?? 0)}</b>
                    </span>
                    <span>
                      P99 <b>{number(sample.scores[5] ?? 0)}</b>
                    </span>
                    {#if ratings}
                      <span>
                        Stats P50 <b>{row.stats === null ? '-' : number(row.stats)}</b>
                      </span>
                    {:else}
                      <span>
                        P10 <b>{number(sample.scores[0] ?? 0)}</b>
                      </span>
                    {/if}
                    {@render links(row)}
                  </div>
                </td>
              </tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>
    {#if !matching.length}
      <div class="empty">
        No matching results.
        <Button
          size="sm"
          variant="secondary"
          onclick={() => {
            minimum = '0';
            showTab('scenarios');
          }}
        >
          Clear filters
        </Button>
      </div>
    {:else if matching.length > limit}
      <div class="more">
        <Button
          size="sm"
          variant="secondary"
          onclick={() => (limit += 20)}
        >
          Show {Math.min(20, matching.length - limit)} more
        </Button>
        <span>{number(limit)} of {number(matching.length)}</span>
      </div>
    {/if}
  </Card>
{/if}

<style>
  @import './community-table.css';
  @import '@/components/data/table-heading.css';
</style>
