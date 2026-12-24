<script lang="ts">
  import { browseFilters, browsePath } from './browse-filters';
  import LogsNavigation from '@/pages/logs/LogsNavigation.svelte';
  import RunAnalysisView from '../RunAnalysisView.svelte';
  import SourcePage from '@/layouts/SourcePage.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import RunLine from './RunLine.svelte';
  import { loadLogScores } from './log-scores.svelte';
  import { router } from '@/routes/router';
  import { authReady, authUser } from '@/services/auth/auth-state';
  import { verifiedTrainerOptions } from '@/lib/profile/trainer-name';
  import { authRepository } from '@/services/auth/auth-repository';
  import {
    describeRun,
    loadCatalog,
    loadLog,
    comparisonPath,
    type Log,
    type Catalog
  } from './log-repository';
  import CommunityStats from '../report/CommunityStats.svelte';
  import LogBrowser from './LogBrowser.svelte';
  import Comparison from './Comparison.svelte';

  const filters = $derived(browseFilters(router.route.search));
  const statistics = $derived(router.route.search.view === 'statistics');
  let retry = $state(0);
  const reportKey = $derived(
    ['example.a', 'example.b', 'example.gm'].includes(String(router.route.search.report))
      ? String(router.route.search.report)
      : ''
  );
  const left = $derived(reportKey || String(router.route.search.a ?? ''));
  const right = $derived(String(router.route.search.b ?? ''));
  const examplesOnly = $derived(left.startsWith('example.') && right.startsWith('example.'));
  const scores = loadLogScores(() => !statistics && !reportKey && !examplesOnly);
  const catalog = $derived.by(() => {
    retry;
    return loadCatalog();
  });
  const accounts = $derived.by(() => {
    retry;
    if (!$authReady) return null;
    if (!$authUser) return Promise.resolve({ options: [], ids: [], failed: false });
    return authRepository
      .linkedAccounts()
      .then((rows) => {
        const options = verifiedTrainerOptions(rows);
        return { options, ids: options.map((option) => option.value), failed: false };
      })
      .catch(() => ({ options: [], ids: [], failed: true }));
  });
  const context = $derived(accounts ? Promise.all([catalog, accounts]) : null);
  const a = $derived(loadSelection(left, context));
  const b = $derived(loadSelection(right, context));
  const request = $derived(context ? Promise.all([context, a, b]) : null);

  async function loadSelection(key: string, data: typeof context) {
    if (!key || !data) return null;
    const [assets, user] = await data;
    try {
      return await loadLog(key, user.ids, assets);
    } catch {
      return 'unavailable' as const;
    }
  }
</script>

<svelte:head>
  {#if left || right}
    <meta
      name="robots"
      content="noindex"
    />
  {/if}
  <title>Training Logs / uma.moe</title>
</svelte:head>
{#snippet slot(label: string, log: Log | 'unavailable' | null, remove: string, assets: Catalog)}
  {#if log === 'unavailable'}
    <div class="problem">
      <strong>Log unavailable</strong>
      Check access to run {label}.
      <Button
        size="sm"
        variant="ghost"
        onclick={() => retry++}
      >
        Retry
      </Button>
      <Button
        variant="secondary"
        size="sm"
        href={remove}
      >
        Change run {label}
      </Button>
    </div>
  {:else if log}
    <RunLine
      item={describeRun(log)}
      {scores}
      catalog={assets}
      side={label}
    >
      <Button
        variant="row"
        size="sm"
        href={remove}
        icon="swap"
        title={'Change run ' + label}
        ariaLabel={'Change run ' + label}
      />
    </RunLine>
  {/if}
{/snippet}

<SourcePage
  routeId="training"
  title="Training Logs"
  width="wide"
  adsEnabled={false}
>
  <div class="logs">
    <LogsNavigation current={statistics ? 'analytics' : 'training'} />
    {#if !statistics && (left || right)}
      <header>
        <h1>
          {#if reportKey}Career report{:else if left && right}Run comparison{:else}Choose run {left
              ? 'B'
              : 'A'}{/if}
          {#if left.startsWith('example.') || right.startsWith('example.')}
            <small>Example data</small>
          {/if}
        </h1>
        <div class="tools">
          {#if reportKey}<Button
              size="sm"
              variant="secondary"
              href={comparisonPath(left, left === 'example.a' ? 'example.b' : 'example.a')}
            >
              Compare
            </Button>
          {:else if left && right}
            <Button
              size="sm"
              variant="ghost"
              href={browsePath(filters, right, left)}
            >
              Swap A / B
            </Button>
          {/if}
          <Button
            size="sm"
            variant="secondary"
            href={browsePath(filters)}
          >
            Browse runs
          </Button>
        </div>
      </header>
    {/if}
    {#if !request}
      <Spinner
        centered
        label="Checking account"
      />
    {:else}
      {#await request}
        <Spinner
          centered
          label="Loading training logs"
        />
      {:then [[assets, user], first, second]}
        {#if (!reportKey && (first || second)) || first === 'unavailable'}
          <div class="pair">
            <RunLine catalog={assets} />
            {@render slot('A', first, browsePath(filters, undefined, right), assets)}
            {@render slot('B', second, browsePath(filters, left), assets)}
          </div>
        {/if}
        {#if assets.incomplete && !(router.route.search.view === 'best' && !assets.characters.size)}
          <p>
            Some names are unavailable. Showing game IDs. <Button
              variant="ghost"
              size="sm"
              onclick={() => retry++}
            >
              Retry
            </Button>
          </p>
        {/if}
        {#if user.failed}
          <p>
            Could not check linked trainers. <Button
              variant="ghost"
              size="sm"
              onclick={() => retry++}
            >
              Retry
            </Button>
          </p>
        {/if}
        {#if statistics}
          <CommunityStats
            catalog={assets}
            accounts={user.ids}
          />
        {:else if reportKey && first && first !== 'unavailable'}
          {#key first.key}<RunAnalysisView
              fullReport
              example={first.example}
              run={first.run}
              training={assets.training}
              characters={assets.characters}
              skills={assets.skills}
              supportCards={assets.supports}
              sharedView={!first.key.startsWith('mine.')}
            />{/key}
        {:else if first && second && first !== 'unavailable' && second !== 'unavailable'}
          {#if first.run.run_id === second.run.run_id}
            <p>Choose two different runs. These links open the same career.</p>
          {:else}
            {#key first.key + '|' + second.key}
              <Comparison
                {scores}
                a={first}
                b={second}
                catalog={assets}
              />
            {/key}
          {/if}
        {:else if first !== 'unavailable' && second !== 'unavailable'}
          <LogBrowser
            {scores}
            {left}
            {right}
            catalog={assets}
            accounts={user.options}
            retryCatalog={() => retry++}
            selected={first ?? second}
          />
        {/if}
      {:catch}
        <EmptyState
          icon="warning"
          title="Could not load game data"
          description="Refresh the trainee, card and skill lists to try again."
        >
          {#snippet actions()}<Button
              size="sm"
              onclick={() => retry++}
            >
              Retry
            </Button>{/snippet}
        </EmptyState>
      {/await}
    {/if}
  </div>
</SourcePage>

<style>
  @import './training-logs.css';
</style>
