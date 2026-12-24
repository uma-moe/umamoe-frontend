<script lang="ts">
  import { fitScenarioLogo } from '@/lib/game-assets/fit-scenario-logo';
  import { browseFilters, browsePath, browseSearch } from './browse-filters';
  import Card from '@/components/cards/Card.svelte';
  import { router } from '@/routes/router';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import ToggleButton from '@/components/controls/ToggleButton.svelte';
  import {
    bestRunSearch,
    boardPage,
    pageSize as rankedSize
  } from '@/pages/rankings/records/record-boards';
  import { listRankedLogs } from './ranked-logs';
  import RunLine from './RunLine.svelte';
  import RunDirectory from './RunDirectory.svelte';
  import RunSelection from './RunSelection.svelte';
  import type { LogScores } from './log-scores.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import { umaOutfitIcon, supportCardHalf } from '@/lib/game-assets/art-links';
  import { scenarios } from '@/lib/game-data/scenarios';
  import {
    describeRun,
    loadLog,
    listLogs,
    pageSize,
    comparisonPath,
    type Log,
    type Catalog,
    type RunSummary,
    type LogSource
  } from './log-repository';

  let {
    scores,
    retryCatalog,
    accounts,
    catalog,
    left,
    right,
    selected
  }: {
    scores: LogScores;
    retryCatalog: () => void;
    accounts: { value: string; label: string }[];
    catalog: Catalog;
    left: string;
    right: string;
    selected: Log | null;
  } = $props();

  let chosenSource = $state<string>();
  const source = $derived(
    chosenSource ?? (selected?.key.startsWith('mine.') ? selected.run.account_id : 'public')
  );
  const initial = $derived(browseFilters(router.route.search));
  let support = $state(browseFilters(router.route.search).support);
  let card = $derived(initial.card);
  let region = $derived(initial.region);
  let scenario = $derived(initial.scenario);
  let trainer = $state('');
  let query = $state('');
  let order = $state(browseFilters(router.route.search).order);
  const filters = $derived({ card, support, scenario, region, order });
  let offset = $state(0);
  let retry = $state(0);
  let request = $state<Promise<RunSummary[]>>();
  const trainees = $derived(
    Array.from(catalog.characters, ([id, uma]) => ({
      label: uma.name + (uma.subtitle ? ' / ' + uma.subtitle : ''),
      image: umaOutfitIcon(id, 'normal'),
      value: String(id)
    })).sort((a, b) => a.label.localeCompare(b.label))
  );
  const supports = $derived(
    Array.from(catalog.supports, ([id, data]) => ({
      value: String(id),
      image: supportCardHalf(id),
      label: data.name + ' / ' + data.type,
      keywords: data.cardName
    })).sort((a, b) => a.label.localeCompare(b.label))
  );
  const sources = $derived([
    { label: 'Public', value: 'public' },
    ...accounts.map(({ label, value }) => ({
      label: accounts.length === 1 ? 'My logs' : label,
      value
    }))
  ]);
  const privateId = $derived(accounts.find(({ value }) => value === source)?.value ?? null);
  const grouped = $derived(!selected && !privateId && router.route.search.view === 'best');
  let mode = $derived(router.route.search.mode === 'independent' ? 'independent' : 'manual');
  let rankedPage = $derived(boardPage(router.route.search.page));
  let runA = $state.raw<RunSummary | null>(null);
  let allRegions = $derived(router.route.search.region === 'all');
  let rankedOrder = $derived(router.route.search.order === 'recent' ? 'recent' : 'best');
  const rankedRegion = $derived(allRegions ? 'all' : region || 'global');
  const runFilters = $derived({
    card,
    scenario,
    support,
    region: rankedRegion,
    mode,
    order: rankedOrder
  });
  const comparisonFilters = $derived(browseFilters(runFilters));
  const filtered = $derived(Boolean(card || scenario || region || support || trainer));
  const demo = $derived(!grouped && !selected && !privateId && !filtered);
  const emptyDescription = $derived.by(() => {
    if (grouped) return 'No public runs match these filters.';
    if (privateId) return 'Completed manual careers with recorded turns appear here.';

    return 'Only public careers with full turn history from verified trainers appear here.';
  });
  const examplePath = comparisonPath('example.a', 'example.b');

  const regions = [
    { value: '', label: 'All' },
    { value: 'global', label: 'Global' },
    { value: 'jp', label: 'JP' }
  ];
  const courses = [
    { label: 'All scenarios', value: '' },
    ...scenarios.map((s) => ({ label: s.label, value: String(s.id), image: s.image }))
  ];

  const target = $derived(left ? 'B' : 'A');

  async function examples() {
    return Promise.all(
      ['example.a', 'example.b'].map(async (key) => describeRun(await loadLog(key, [], catalog)))
    );
  }

  function setRankedPage(page: number) {
    rankedPage = page;
    const search = bestRunSearch(runFilters, page);
    history.replaceState(history.state, '', '/training?' + search);
  }

  function goToPage(page: number) {
    if (grouped) setRankedPage(page);
    else offset = (page - 1) * pageSize;
  }

  function setOrder(value: string) {
    if (grouped) rankedOrder = value;
    else order = value;

    reset();
  }

  function reset() {
    offset = 0;
    runA = null;
    if (grouped) setRankedPage(1);
  }

  function changeView(best: boolean) {
    offset = 0;
    runA = null;

    const search = new URLSearchParams(
      best
        ? bestRunSearch({ ...runFilters, region: region || 'all', order }, 1)
        : browseSearch(filters)
    );

    // Global is implicit only in rankings. Retain the explicit filter when toggling back.
    if (best && region) search.set('region', region);

    void router.navigate('/training', {
      replace: true,
      search: search.size ? '?' + search.toString() : ''
    });
  }

  function changeSource(key: string) {
    if (grouped) changeView(false);

    chosenSource = key;
    offset = 0;
  }

  function setRegion(value: string) {
    allRegions = !value;
    region = value;
    reset();
  }

  function sameBuild() {
    if (!selected) return;
    card = String(selected.report.cardId || '');
    scenario = String(selected.run.scenario_id);
    region = selected.run.region;
    reset();
  }

  function clear() {
    card = '';
    scenario = '';
    region = '';
    trainer = '';
    query = '';
    support = '';
    allRegions = true;

    reset();
  }

  $effect(() => {
    if (privateId) return;

    const value = trainer.trim();
    if (value === query) return;

    const timer = setTimeout(() => {
      query = value;
      reset();
    }, 250);

    return () => clearTimeout(timer);
  });

  $effect(() => {
    retry;
    const controller = new AbortController();
    const source: LogSource = privateId
      ? { kind: 'owner', account: privateId }
      : { kind: 'public' };

    request = grouped
      ? listRankedLogs({
          filters: runFilters,
          page: rankedPage,
          trainer: query,
          signal: controller.signal
        })
      : listLogs(
          source,
          {
            offset,
            support: support || undefined,
            card: card || undefined,
            scenario: scenario || undefined,
            region: region || undefined,
            trainer: !privateId && query ? query : undefined,
            best: order === 'best'
          },
          controller.signal
        );

    return () => controller.abort();
  });
</script>

{#snippet exampleRows()}
  {#if demo}
    <div class="demo-head">
      <Button
        variant="ghost"
        size="sm"
        href="/training?report=example.gm#scenario"
      >
        Grandmasters example
      </Button>
      <Button
        size="sm"
        href={examplePath}
      >
        Compare examples
      </Button>
    </div>
    {#await examples() then samples}
      <div class="results">
        <RunLine {catalog} />
        {#each samples as sample, i}
          <RunLine
            {scores}
            {catalog}
            item={sample}
            side={i === 0 ? 'A' : 'B'}
          />
        {/each}
      </div>
    {:catch}
      <p>Could not load the example runs.</p>
    {/await}
  {/if}
{/snippet}
<section
  class="run-list"
  aria-label="Choose a training log"
>
  <div class="history-controls">
    <Card padding="sm">
      <header class="toolbar">
        <div class="source">
          <h2 class:personal={Boolean(privateId)}>{privateId ? 'My logs' : 'Runs'}</h2>
          {#if accounts.length > 1}
            <SelectField
              id="log-source"
              label="Log source"
              hideLabel
              options={sources}
              value={source}
              onchange={changeSource}
            />
          {:else if accounts.length === 1}
            <SegmentedControl
              compact
              label="Log source"
              options={sources}
              value={source}
              onchange={changeSource}
            />
          {:else}
            <Button
              variant="ghost"
              size="sm"
              href="/settings"
              icon="user"
            >
              Link trainer
            </Button>
          {/if}
          {#if selected}
            <Button
              size="sm"
              variant="secondary"
              onclick={sameBuild}
            >
              Same trainee and scenario
            </Button>
          {/if}
          {#if !selected && !privateId}
            <ToggleButton
              label="Best per trainer"
              icon="rankings"
              pressed={grouped}
              onclick={() => changeView(!grouped)}
            />
          {/if}
        </div>
        <div
          class="filters"
          onloadcapture={fitScenarioLogo}
          class:mine={Boolean(privateId)}
        >
          {#if !privateId}
            <TextField
              id="log-trainer"
              label="Trainer"
              hideLabel
              prefixIcon="search"
              type="search"
              placeholder="Find trainer"
              bind:value={trainer}
            />
          {/if}
          {#if grouped && !catalog.characters.size && catalog.incomplete}
            <Button
              size="sm"
              variant="secondary"
              icon="refresh"
              onclick={retryCatalog}
            >
              Retry trainees
            </Button>
          {:else}
            <Combobox
              id="log-card"
              label="Trainee"
              placeholder="All trainees"
              hideLabel
              options={trainees}
              bind:value={card}
              emptyValue=""
              onchange={reset}
            />
          {/if}
          <Combobox
            id="log-support"
            label="Support card"
            placeholder="Support card"
            hideLabel
            options={supports}
            bind:value={support}
            emptyValue=""
            onchange={reset}
          />
          <SelectField
            id="log-scenario"
            label="Scenario"
            hideLabel
            options={courses}
            bind:value={scenario}
            onchange={reset}
          />
          <SegmentedControl
            compact
            label="Region"
            options={regions}
            value={grouped && !allRegions ? rankedRegion : region}
            onchange={setRegion}
          />
        </div>
        <div class="order">
          {#if grouped}
            <SelectField
              id="log-mode"
              label="Training mode"
              hideLabel
              options={[
                { label: 'Manual', value: 'manual' },
                { label: 'Independent', value: 'independent' }
              ]}
              bind:value={mode}
              onchange={reset}
            />
          {:else if !selected}
            <Button
              variant="secondary"
              size="sm"
              href={examplePath}
              icon="play"
              title="View example"
              ariaLabel="View example"
            >
              View example
            </Button>
          {/if}
          <SegmentedControl
            compact
            label="Sort logs"
            options={[
              { label: 'Newest', value: 'recent' },
              { label: 'Highest rating', short: 'Rating', value: 'best' }
            ]}
            value={grouped ? rankedOrder : order}
            onchange={setOrder}
          />

          {#if filtered}
            <Button
              size="sm"
              variant="toolbar"
              icon="close"
              ariaLabel={grouped ? 'Clear filters' : 'Clear'}
              title="Clear filters"
              onclick={clear}
            />
          {/if}
          <Button
            size="sm"
            variant="toolbar"
            icon="refresh"
            ariaLabel="Refresh"
            title="Refresh"
            onclick={() => retry++}
          />
        </div>
      </header>
    </Card>
  </div>
  {#if runA}
    <RunSelection
      run={runA}
      name={catalog.characters.get(runA.card ?? 0)?.name ?? runA.fallback}
      browseHref={browsePath(comparisonFilters, runA.key)}
      clear={() => (runA = null)}
    />
  {/if}
  <Card padding="sm">
    {#if request}
      {#await request}
        <Spinner
          centered
          label="Loading logs"
        />
      {:then logs}
        {@const total = logs[0]?.ranking?.total}
        {@const page = grouped ? rankedPage : offset / pageSize + 1}
        {@const hasNext = total != null ? page * rankedSize < total : logs.length > pageSize}
        {#if logs.length}
          <RunDirectory
            {catalog}
            runs={grouped ? logs : logs.slice(0, pageSize)}
            {scores}
            profileHistory={Boolean(privateId)}
            selectedKey={runA?.key}
            comparisonScore={runA?.score}
          >
            {#snippet actions(item, name)}
              {#if item.ranking}
                {#if !item.href}
                  <span
                    class="unshared"
                    title="This run contributes to the ranking. No public log is available."
                  >
                    <Icon
                      name="lock"
                      size={15}
                    />
                    Unshared
                  </span>
                {:else if item.hasTurnLog}
                  {#if runA?.key === item.key}
                    <Button
                      size="sm"
                      variant="row"
                      icon="check"
                      ariaPressed
                      title="Remove run A"
                      onclick={() => (runA = null)}
                      ariaLabel="Deselect run A"
                    />
                  {:else if runA}
                    <Button
                      size="sm"
                      variant="row"
                      icon="add"
                      title={'Use ' + name + ' as run B'}
                      href={browsePath(comparisonFilters, runA.key, item.key)}
                      ariaLabel={'Compare run A with ' + name + ' at rank ' + item.ranking.rank}
                    />
                  {:else}
                    <Button
                      size="sm"
                      variant="row"
                      icon="swap"
                      title="Compare runs"
                      ariaLabel={'Select ' + name + ' at rank ' + item.ranking.rank + ' as run A'}
                      onclick={() => (runA = item)}
                    />
                  {/if}
                {/if}
              {:else if item.key === left || item.key === right}
                <span class="chosen">Run {left ? 'A' : 'B'}</span>
              {:else}
                <Button
                  size="sm"
                  variant="row"
                  icon={selected ? 'add' : 'swap'}
                  title={selected ? 'Use ' + name + ' as run ' + target : 'Compare runs'}
                  ariaLabel={'Select ' + name + ' as run ' + target}
                  href={browsePath(filters, left || item.key, left ? item.key : right)}
                />
              {/if}
            {/snippet}
          </RunDirectory>
          {#if scores.failed}
            <div class="status">
              Log scores unavailable.
              <Button
                size="sm"
                variant="ghost"
                onclick={scores.retry}
              >
                Retry
              </Button>
            </div>
          {/if}
        {:else}
          <EmptyState
            icon="book"
            title="No matching logs"
            description={emptyDescription}
          >
            {#snippet actions()}
              {#if page > 1}
                <Button
                  size="sm"
                  onclick={() => goToPage(1)}
                >
                  First page
                </Button>
              {:else if filtered}
                <Button
                  size="sm"
                  onclick={clear}
                >
                  Clear filters
                </Button>
              {/if}
            {/snippet}
          </EmptyState>
          {@render exampleRows()}
        {/if}
        {#if page > 1 || hasNext}
          <div class="pager">
            <Button
              size="sm"
              variant="secondary"
              disabled={page === 1}
              onclick={() => goToPage(page - 1)}
            >
              Previous
            </Button>
            <span>Page {page}{total ? ' / ' + Math.ceil(total / rankedSize) : ''}</span>
            <Button
              size="sm"
              variant="secondary"
              disabled={!hasNext}
              onclick={() => goToPage(page + 1)}
            >
              Next
            </Button>
          </div>
        {/if}
      {:catch}
        <div class="status">
          Could not load {privateId ? 'your' : 'public'} logs.
          <Button
            size="sm"
            variant="secondary"
            onclick={() => retry++}
          >
            Retry
          </Button>
        </div>
        {@render exampleRows()}
      {/await}
    {/if}
  </Card>
</section>

<style>
  @import './run-controls.css';
  @import './log-browser.css';
</style>
