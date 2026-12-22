<script lang="ts">
  import { fitScenarioLogo } from '@/lib/game-assets/fit-scenario-logo';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Icon from '@/components/Icon.svelte';
  import { scenarios } from '@/lib/game-data/scenarios';
  import RunDirectory from '@/pages/training/logs/RunDirectory.svelte';
  import { loadLogScores } from '@/pages/training/logs/log-scores.svelte';
  import { listLogs, loadRunDirectory, comparisonPath } from '@/pages/training/logs/log-repository';

  const all = { label: 'All scenarios', value: '' };
  const scores = loadLogScores();

  let scenario = $state('');
  let order = $state('recent');
  let retry = $state(0);
  let width = $state(0);
  let request = $state<ReturnType<typeof listLogs>>();

  const options = $derived(
    scenarios.map(({ id, label, image }) => {
      const samples = scores.benchmarks?.get(id)?.runs;

      return {
        label,
        value: String(id),
        image,
        description: samples == null ? undefined : samples.toLocaleString('en-US') + ' in sample'
      };
    })
  );
  const showFeatured = $derived(width >= 990);
  const featured = $derived(options.slice(0, 5).reverse());
  const more = $derived(options.slice(5));
  const directory = $derived.by(() => {
    retry;
    return loadRunDirectory();
  });
  const selectedMore = $derived(more.some((item) => item.value === scenario));
  const destination = $derived.by(() => {
    const params = new URLSearchParams();

    if (scenario) params.set('scenario', scenario);
    if (order === 'best') params.set('order', 'best');

    return params.size ? '/training?' + params : '/training';
  });

  $effect(() => {
    retry;
    const controller = new AbortController();

    request = listLogs(
      { kind: 'public' },
      { offset: 0, best: order === 'best', scenario: scenario || undefined },
      controller.signal
    );

    return () => controller.abort();
  });
</script>

<Card padding="sm">
  <section
    aria-label="Community training runs"
    bind:clientWidth={width}
  >
    <header onloadcapture={fitScenarioLogo}>
      <h2>
        <Icon
          name="book"
          size={18}
        />Training scenarios
      </h2>
      {#if !showFeatured}
        <SelectField
          id="community-scenario"
          label="Training scenario"
          hideLabel
          options={[all, ...options]}
          bind:value={scenario}
        />
      {/if}
      <SegmentedControl
        label="Order community runs"
        options={[
          { value: 'recent', label: 'Newest' },
          { value: 'best', label: 'Highest rating', short: 'Best' }
        ]}
        bind:value={order}
        compact
      />
      <Button
        size="sm"
        variant="secondary"
        href={destination}
      >
        Browse runs <Icon
          name="arrow-right"
          size={14}
        />
      </Button>
    </header>
    {#if showFeatured}
      <div
        class="scenarios"
        onloadcapture={fitScenarioLogo}
        class:selected-more={selectedMore}
        role="group"
        aria-label="Filter by scenario"
      >
        <Button
          variant="secondary"
          icon="grid"
          size="sm"
          ariaPressed={!scenario}
          onclick={() => (scenario = '')}
        >
          All scenarios
        </Button>
        {#each featured as item}
          <Button
            ariaLabel={item.label}
            title={item.description ? item.label + ' / ' + item.description : item.label}
            size="sm"
            variant="secondary"
            ariaPressed={scenario === item.value}
            onclick={() => (scenario = item.value)}
          >
            <img
              alt=""
              width="42"
              height="32"
              src={item.image}
            />
            <span class="scenario-option">
              {item.label}
              {#if item.description}
                <small>{item.description}</small>
              {/if}
            </span>
          </Button>
        {/each}
        <SelectField
          id="other-scenario"
          label="More scenarios"
          hideLabel
          options={[{ ...all, label: 'More scenarios' }, ...more]}
          value={selectedMore ? scenario : ''}
          onchange={(value) => (scenario = value)}
        />
      </div>
    {/if}

    {#await directory}
      <Spinner
        centered
        label="Loading trainees and supports"
      />
    {:then catalog}
      {#if catalog.incomplete}
        <div class="notice">
          Some names are unavailable. <Button
            variant="secondary"
            size="sm"
            onclick={() => retry++}
          >
            Retry
          </Button>
        </div>
      {/if}
      {#if request}
        {#await request}
          <Spinner
            centered
            label="Loading community runs"
          />
        {:then runs}
          {#if runs.length}
            <RunDirectory
              {catalog}
              runs={runs.slice(0, 5)}
              {scores}
            >
              {#snippet actions(item, name)}
                <Button
                  size="sm"
                  variant="secondary"
                  icon="swap"
                  title="Compare runs"
                  ariaLabel={'Compare ' + name}
                  href={comparisonPath(item.key)}
                />
              {/snippet}
            </RunDirectory>
            {#if scores.failed}
              <div class="notice">
                Log scores unavailable. <Button
                  size="sm"
                  variant="ghost"
                  onclick={scores.retry}
                >
                  Retry
                </Button>
              </div>
            {/if}
          {:else}
            <div class="notice">
              No shared runs {scenario ? 'for this scenario' : 'yet'}.
              {#if scenario}
                <Button
                  size="sm"
                  variant="secondary"
                  onclick={() => (scenario = '')}
                >
                  All scenarios
                </Button>
              {:else}
                <Button
                  size="sm"
                  variant="secondary"
                  href="/training?report=example.gm"
                >
                  Example report
                </Button>
              {/if}
            </div>
          {/if}
        {:catch}
          <div class="notice">
            Could not load shared runs. <Button
              size="sm"
              icon="refresh"
              variant="secondary"
              onclick={() => retry++}
            >
              Retry
            </Button>
          </div>
        {/await}
      {/if}
    {:catch}
      <div class="notice">
        Could not load training data.
        <Button
          size="sm"
          icon="refresh"
          variant="secondary"
          onclick={() => retry++}
        >
          Retry
        </Button>
      </div>
    {/await}
  </section>
</Card>

<style>
  @import './community-runs.css';
</style>
