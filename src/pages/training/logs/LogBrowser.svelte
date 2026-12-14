<script lang="ts">
  import { router } from '@/routes/router';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import RunLine from './RunLine.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import { umaPortrait, supportCardHalf } from '@/lib/game-assets/art-links';
  import { scenarios } from '@/lib/game-data/scenarios';
  import {
    describeRun,
    loadLog,
    listLogs,
    pageSize,
    comparisonPath,
    type Log,
    type Catalog,
    type LogSource
  } from './log-repository';

  let {
    accounts,
    catalog,
    left,
    right,
    selected
  }: { accounts: string[]; catalog: Catalog; left: string; right: string; selected: Log | null } =
    $props();

  let chosenSource = $state<string>();
  const source = $derived(
    chosenSource ?? (selected?.key.startsWith('mine.') ? selected.run.account_id : 'public')
  );
  let support = $state('');
  let card = $state(
    Number(router.route.search.card) > 0 ? String(Number(router.route.search.card)) : ''
  );
  let region = $state(
    ['global', 'jp'].includes(String(router.route.search.region))
      ? String(router.route.search.region)
      : ''
  );
  let scenario = $state(
    Number(router.route.search.scenario) > 0 ? String(Number(router.route.search.scenario)) : ''
  );
  let trainer = $state('');
  let query = $state('');
  let order = $state('recent');
  let offset = $state(0);
  let retry = $state(0);
  let request = $state<ReturnType<typeof listLogs>>();
  const trainees = $derived(
    Array.from(catalog.characters, ([id, uma]) => ({
      label: uma.name + (uma.subtitle ? ' / ' + uma.subtitle : ''),
      image: umaPortrait(id),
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
  const privateId = $derived(accounts.includes(source) ? source : null);
  const filtered = $derived(Boolean(card || scenario || region || support || trainer));
  const demo = $derived(!selected && !privateId && !filtered);
  const examplePath = comparisonPath('example.a', 'example.b');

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

  function reset() {
    offset = 0;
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
    region = '';
    scenario = '';
    trainer = '';
    query = '';
    support = '';
    reset();
  }

  $effect(() => {
    const value = trainer.trim();
    const timer = setTimeout(() => {
      query = value;
      reset();
    }, 250);
    return () => clearTimeout(timer);
  });
  $effect(() => {
    retry;
    const scope: LogSource = privateId ? { kind: 'owner', account: privateId } : { kind: 'public' };
    const controller = new AbortController();
    request = listLogs(
      scope,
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
<section aria-label="Choose a training log">
  <div class="bar">
    <h2>{privateId ? 'My logs' : 'Public logs'}</h2>
    {#if accounts.length}
      <SegmentedControl
        compact
        label="Log source"
        options={[
          { label: 'Public', value: 'public' },
          ...accounts.map((id) => ({ label: accounts.length === 1 ? 'My logs' : id, value: id }))
        ]}
        value={source}
        onchange={(key) => {
          chosenSource = key;
          reset();
        }}
      />
    {:else}
      <a href="/settings">Link your trainer for private logs</a>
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
    <div class="order">
      <SegmentedControl
        compact
        label="Sort logs"
        options={[
          { label: 'Newest', value: 'recent' },
          { label: 'Highest rating', value: 'best' }
        ]}
        bind:value={order}
        onchange={reset}
      />
    </div>
  </div>
  <p class="guide">
    {selected
      ? 'Select run ' + target + ' to compare it with the run above.'
      : 'Open a trainee to read the report, or select two runs to compare them turn by turn.'}
  </p>
  <div
    class="filters"
    class:mine={privateId}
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
    <Combobox
      id="log-support"
      label="Support card"
      placeholder="Any support card"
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
      options={[
        { value: '', label: 'All' },
        { value: 'global', label: 'Global' },
        { value: 'jp', label: 'JP' }
      ]}
      bind:value={region}
      onchange={reset}
    />
    {#if filtered}
      <Button
        size="sm"
        variant="ghost"
        onclick={clear}
      >
        Clear
      </Button>
    {/if}
  </div>
  {#if request}
    {#await request}
      <Spinner
        centered
        label="Loading logs"
      />
    {:then logs}
      {#if logs.length}
        <div class="results">
          <RunLine {catalog} />
          {#each logs.slice(0, pageSize) as item (item.key)}
            {@const name = item.card
              ? (catalog.characters.get(item.card)?.name ?? item.fallback)
              : item.fallback}
            <RunLine
              {catalog}
              {item}
            >
              {#if item.key === left || item.key === right}
                <span class="chosen">Run {left ? 'A' : 'B'}</span>
              {:else}
                <Button
                  size="sm"
                  variant={selected ? 'primary' : 'secondary'}
                  ariaLabel={'Select ' + name + ' as run ' + target}
                  href={comparisonPath(left || item.key, left ? item.key : right)}
                >
                  {selected ? 'Compare' : 'Select A'}
                </Button>
              {/if}
            </RunLine>
          {/each}
        </div>
      {:else}
        <EmptyState
          icon="book"
          title="No matching logs"
          description={privateId
            ? 'Completed manual careers with recorded turns appear here.'
            : 'Only public careers with full turn history from verified trainers appear here.'}
        />
        {@render exampleRows()}
      {/if}
      {#if offset || logs.length > pageSize}
        <div class="pager">
          <Button
            size="sm"
            variant="secondary"
            disabled={!offset}
            onclick={() => (offset -= pageSize)}
          >
            Previous
          </Button>
          <span>Page {offset / pageSize + 1}</span>
          <Button
            size="sm"
            variant="secondary"
            disabled={logs.length <= pageSize}
            onclick={() => (offset += pageSize)}
          >
            Next
          </Button>
        </div>
      {/if}
    {:catch}
      <div class="status">
        Could not load {privateId ? 'your' : 'public'} logs. <Button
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
</section>

<style>
  @import './log-browser.css';
</style>
