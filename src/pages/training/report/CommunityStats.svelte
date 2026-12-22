<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import { router } from '@/routes/router';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import { loadLog, type Catalog } from '../logs/log-repository';
  import type { AnalyzedTurnRow } from '../training-analysis';
  import { fetchBenchmarks, type BuildMetric } from './benchmarks';
  import { careerGains, type CareerGains } from './gains/career-gains';
  import ScenarioTrends from './ScenarioTrends.svelte';
  import RunPicker from './analytics/RunPicker.svelte';
  import { linkedBuild, loadRunSp, type RecentRun, type RunSp } from './analytics/recent-runs';
  import { describeCohorts, positiveId, type Focus, type Cohort } from './analytics/cohorts';
  import BenchmarkReport from './analytics/BenchmarkReport.svelte';

  type RunOverlay =
    | { status: 'loading' | 'unavailable' }
    | { status: 'ready'; rows: AnalyzedTurnRow[]; gains?: CareerGains };
  let { catalog, accounts }: { catalog: Catalog; accounts: string[] } = $props();

  const initial = router.route.search;
  let region = $state(initial.region === 'jp' ? 'jp' : 'global');
  let mode = $state(initial.mode === 'independent' ? 'independent' : 'manual');
  let focus = $state.raw<Focus>({
    scenario: positiveId(initial.scenario),
    card: positiveId(initial.card)
  });
  let run = $state.raw<RecentRun | null>(null);
  let linked = $state.raw(linkedBuild(router.route.state));
  let rating = $state(positiveId(initial.rating));
  let view = $state('ratings');
  let buildMetric = $state<BuildMetric>('Total stats');
  let spRetry = $state(0);
  let sp = $state.raw<RunSp>({ status: 'ready', value: null });
  let retry = $state(0);
  let overlay = $state.raw<RunOverlay>({ status: 'ready', rows: [] });
  let turnRetry = $state(0);
  let autoSelect = $state(
    !['scenario', 'card', 'rating', 'region', 'mode'].some((key) => initial[key] != null)
  );
  const turns = $derived(view === 'turns');
  const request = $derived.by(() => {
    retry;
    const { characters } = catalog;
    return fetchBenchmarks(region, mode, getAbortSignal()).then((rows) =>
      describeCohorts(rows, characters)
    );
  });

  const spRequest = $derived.by(() => {
    spRetry;
    if (!run) return null;

    return loadRunSp(run, catalog.skills);
  });

  const turnLog = $derived.by(() => {
    turnRetry;
    if (!run?.hasTurns) return null;

    return loadLog(run.key, accounts, catalog).then(({ report, run }) => ({
      rows: report.turns,
      gains: careerGains(report.turns, run)
    }));
  });

  function selectRun(next: RecentRun | null) {
    autoSelect = false;
    linked = null;
    run = next;
    rating = next?.rating ?? null;
    focus = { scenario: next?.scenario ?? null, card: next?.card ?? null };
    if (!next) return;

    region = next.region;
    mode = next.mode;
  }

  function browse(row?: Cohort) {
    selectRun(null);
    if (row) focus = { scenario: row.scenario, card: row.card };
  }

  function setRating(next: number | null) {
    autoSelect = false;
    linked = null;
    run = null;
    rating = next;
  }

  $effect(() => {
    if (view !== 'builds') return;

    const pending = spRequest;
    if (!pending) {
      sp = { status: 'ready', value: linked?.sp ?? null };
      return;
    }

    let stale = false;
    sp = { status: 'loading' };
    void pending.then(
      (value) => {
        if (!stale) sp = { status: 'ready', value };
      },
      () => {
        if (!stale) sp = { status: 'unavailable' };
      }
    );

    return () => {
      stale = true;
    };
  });

  $effect(() => {
    if (!turns) return;

    const pending = turnLog;
    if (!pending) {
      overlay = { status: 'ready', rows: [] };
      return;
    }

    let stale = false;
    overlay = { status: 'loading' };
    void pending.then(
      (result) => {
        if (!stale) overlay = { status: 'ready', ...result };
      },
      () => {
        if (!stale) overlay = { status: 'unavailable' };
      }
    );

    return () => {
      stale = true;
    };
  });
</script>

<div class="benchmarks parse-colors">
  <header>
    <h2>Global analytics</h2>
    <div class="views">
      <SegmentedControl
        compact
        label="Analytics report"
        bind:value={view}
        options={[
          { value: 'ratings', label: 'Ratings' },
          { value: 'builds', label: 'Stats & SP' },
          { value: 'turns', label: 'Turn progression', short: 'Turns' }
        ]}
      />
    </div>
    <div
      class="scope"
      hidden={turns}
    >
      <SegmentedControl
        compact
        label="Analytics region"
        bind:value={region}
        options={[
          { value: 'global', label: 'Global' },
          { value: 'jp', label: 'JP' }
        ]}
        onchange={() => browse()}
      />
      <SegmentedControl
        compact
        label="Training mode"
        bind:value={mode}
        options={[
          { value: 'manual', label: 'Manual' },
          { value: 'independent', label: 'Independent' }
        ]}
        onchange={() => browse()}
      />
    </div>
    {#if accounts.length}
      <div class="picker">
        <RunPicker
          {accounts}
          characters={catalog.characters}
          {autoSelect}
          value={run?.key ?? ''}
          onselect={selectRun}
        />
      </div>
    {:else if !turns}
      <Button
        size="sm"
        variant="secondary"
        href="/training"
      >
        Browse runs
      </Button>
    {/if}
  </header>

  {#if turns}
    {#if run && (overlay.status !== 'ready' || !overlay.rows.length)}
      <div class="selected-run">
        {#if overlay.status === 'loading'}
          <span role="status">Loading recorded turns...</span>
        {:else if overlay.status === 'unavailable'}
          <span role="status">Could not load your turns.</span>
          <Button
            size="sm"
            variant="ghost"
            onclick={() => turnRetry++}
          >
            Retry turns
          </Button>
        {:else}
          <span>This run has no recorded turns.</span>
        {/if}
        <Button
          size="sm"
          variant="secondary"
          href={run.href}
        >
          Open run
        </Button>
      </div>
    {/if}
    {#key run?.key}
      <ScenarioTrends
        initial={focus.scenario ?? 0}
        runHref={overlay.status === 'ready' && overlay.rows.length ? run?.href : undefined}
        gains={overlay.status === 'ready' ? overlay.gains : undefined}
        turns={overlay.status === 'ready' ? overlay.rows : []}
      />
    {/key}
  {:else}
    {#await request}
      <Card padding="sm">
        <Spinner
          centered
          label="Loading community statistics"
        />
      </Card>
    {:then groups}
      {#if groups.length}
        {#key focus}
          <BenchmarkReport
            {groups}
            {focus}
            {region}
            {mode}
            {run}
            build={run ?? linked}
            {rating}
            measure={view === 'builds' ? buildMetric : 'Rating'}
            selectMetric={(value) => (buildMetric = value)}
            {sp}
            retrySp={() => spRetry++}
            {setRating}
            {browse}
            missingName={focus.card === null
              ? ''
              : (catalog.characters.get(focus.card)?.name ?? 'This trainee')}
          />
        {/key}
      {:else}
        <Card padding="sm">
          <EmptyState
            title="No qualifying careers yet"
            icon="chart"
            description="Try a different region or training mode. Each group needs at least 10 trainers."
          />
        </Card>
      {/if}
    {:catch}
      <Card padding="sm">
        <EmptyState
          title="Community statistics are unavailable"
          icon="warning"
          description="The benchmark data could not be loaded."
        >
          {#snippet actions()}
            <Button
              size="sm"
              variant="secondary"
              onclick={() => retry++}
            >
              Retry
            </Button>
          {/snippet}
        </EmptyState>
      </Card>
    {/await}
  {/if}
</div>

<style>
  @import './parse-colors.css';
  @import './community-stats.css';
</style>
