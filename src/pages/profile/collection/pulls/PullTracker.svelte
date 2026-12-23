<script lang="ts">
  import { tick } from 'svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Card from '@/components/cards/Card.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import PullLuckChart from './trends/PullLuckChart.svelte';
  import VolumeChart from './trends/VolumeChart.svelte';
  import CommunityActivity from './trends/CommunityActivity.svelte';
  import { personalVolume } from './trends/pull-stats';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { reconcilePulls, bannerOptions, type PullCatalog, type loadPulls } from './pull-data';
  import { reliableSamples, pullHistory, scoutCounters } from './pull-history';
  import type { PullComparison } from '../luck';
  import ScoutCounter from './ScoutCounter.svelte';
  import BannerHistory from './BannerHistory.svelte';
  import PullLog from './PullLog.svelte';

  interface Props {
    data: Awaited<ReturnType<typeof loadPulls>>;
    catalog: PullCatalog;
    luck: Promise<PullComparison>;
    retry: () => void;
    reload: () => void;
  }
  let { data, catalog, luck, retry, reload }: Props = $props();
  let showBanners = $state(false);
  let scope = $state('personal');
  let filter = $state('all');
  const pool = $derived(filter === 'character' || filter === 'support' ? filter : undefined);
  const banner = $derived(filter === 'all' || pool ? undefined : Number(filter));
  let heading: HTMLHeadingElement;
  let comparison = $state<PullComparison>();
  const records = $derived(reconcilePulls(data.pulls, catalog));
  const showFree = $derived(records.pulls.some((pull) => pull.free));
  const samples = $derived(
    reliableSamples(comparison?.samples ?? [], records.corrected, catalog.banners)
  );
  const rolling = $derived(comparison?.rolling);
  const recentSamples = $derived(
    reliableSamples(rolling?.samples ?? [], records.corrected, catalog.banners)
  );
  const pulls = $derived.by(() => {
    if (pool) return records.pulls.filter((row) => row.type === pool);
    if (banner !== undefined) return records.pulls.filter((row) => row.banner === banner);
    return records.pulls;
  });
  const selection = $derived.by(() => {
    if (pool) return samples.filter((row) => row.metric === pool);
    if (banner !== undefined) return samples.filter((row) => row.group === banner);
    return samples;
  });
  const activity = $derived(personalVolume(pulls));
  const trail = $derived(pullHistory(pulls));
  const counters = $derived(scoutCounters(pulls, trail, selection));
  const total = $derived(
    filter === 'all'
      ? data.total
      : pulls.length || selection.reduce((sum, s) => sum + s.attempts, 0)
  );
  const options = $derived(bannerOptions(data.pulls, samples, catalog));
  const focused = $derived(banner !== undefined && trail.pools.length === 1);
  const selectedType = $derived.by(() => {
    if (!focused) return pool;
    const type = trail.pools[0]?.pull.type;
    return type === 'character' || type === 'support' ? type : undefined;
  });

  function changeFilter(value: string) {
    showBanners = false;
    filter = value;
  }

  async function selectBanner(id?: number) {
    scope = 'personal';
    changeFilter(id === undefined ? 'all' : String(id));
    await tick();
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'nearest' });
  }

  $effect(() => {
    let current = true;
    comparison = undefined;
    luck.then((value) => {
      if (current) comparison = value;
    });
    return () => {
      current = false;
    };
  });
</script>

<div class="tracker">
  <Card padding="sm">
    <div class="heading">
      <h2
        tabindex="-1"
        bind:this={heading}
      >
        Pull history {#if scope === 'personal'}<span>
            {total.toLocaleString()}
            {total === 1 ? 'pull' : 'pulls'}
          </span>{/if}
      </h2>
      {#if scope === 'personal'}
        <InspectPopover label="About pull counters">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <strong>Synced pulls</strong>
          <p>
            Since last counts pulls after the latest 3★ trainee or SSR support. Gaps count pulls
            between two consecutive results of that rarity on the same banner. A ≥ marks the minimum
            known count. A star marks a featured card.
          </p>
          <p>
            Rarities and featured cards are checked against the game catalog. Only reported free
            pulls count.
          </p>
          <p>
            Luck compares standard banners with at least 10 trainers in the community sample.
            History and volume include all scouts. Select a special banner to see its recorded
            rates.
          </p>
        </InspectPopover>
      {/if}
      <div class="scope-toggle">
        <SegmentedControl
          label="Pull history scope"
          compact
          options={[
            { value: 'personal', label: 'Mine' },
            { value: 'community', label: 'Community' }
          ]}
          bind:value={scope}
        />
      </div>
      {#if scope === 'personal' && (options.length > 1 || filter !== 'all')}
        <div class="picker">
          {#if filter !== 'all'}<Button
              variant="secondary"
              size="sm"
              icon="close"
              ariaLabel="All banners"
              title="Show all banners"
              onclick={() => selectBanner()}
            >
              <span class="reset-label">All banners</span>
            </Button>{/if}
          <SelectField
            id="pull-banner"
            label="Pull banner"
            hideLabel
            {options}
            value={filter}
            onchange={changeFilter}
          />
        </div>
      {/if}
    </div>
  </Card>
  {#if scope === 'community'}
    <CommunityActivity
      {catalog}
      pulls={records.pulls}
      select={selectBanner}
      {samples}
    />
  {:else if !data.total}
    <EmptyState
      title="No pulls synced yet"
      icon="star"
      description="Sync your scout history in Companion to see your trainees and support cards."
    >
      {#snippet actions()}
        <Button
          size="sm"
          variant="secondary"
          href="/companion/sync"
        >
          Open Companion sync
        </Button>
      {/snippet}
    </EmptyState>
  {:else}
    {#if !data.pulls.length}
      <div
        class="notice"
        role="status"
      >
        Pull details unavailable. Showing synced totals only. <Button
          size="sm"
          variant="secondary"
          onclick={reload}
        >
          Retry
        </Button>
      </div>
    {/if}
    {#if pulls.length}
      <div class="plots">
        {#key filter}<PullLuckChart
            {pulls}
            samples={selection}
            population={comparison?.population}
            {recentSamples}
            recentPopulation={rolling?.population}
            pool={selectedType}
            {banner}
            loading={!comparison}
            {catalog}
          />{/key}
        <VolumeChart
          buckets={activity.buckets}
          total={activity.total}
          breakdown={activity.breakdown}
          undated={activity.undated}
          period={activity.interval}
        />
      </div>
    {/if}
    {#if counters.length}
      <section
        class="counters"
        aria-label="Pull luck"
      >
        {#each counters as pool (filter + '/' + pool.type)}
          <ScoutCounter
            {pool}
            {catalog}
            {trail}
            {showFree}
            select={selectBanner}
            {focused}
            loading={!comparison}
            available={comparison?.available ?? false}
          />
        {/each}
        {#if focused}
          <BannerHistory
            {catalog}
            pools={trail.pools}
            samples={selection}
            selected={banner}
            select={selectBanner}
          />
        {/if}
      </section>
    {/if}
    {#if comparison && !comparison.available}
      <div
        class="notice"
        role="status"
      >
        Community rates unavailable. <Button
          size="sm"
          variant="secondary"
          onclick={retry}
        >
          Retry
        </Button>
      </div>
    {/if}
    {#if trail.pools.length && !focused}
      <Disclosure
        size="sm"
        title={'Banner history (' + trail.pools.length.toLocaleString() + ')'}
        bind:open={showBanners}
      >
        {#if showBanners}
          <BannerHistory
            {catalog}
            pools={trail.pools}
            samples={selection}
            selected={banner}
            select={selectBanner}
          />
        {/if}
      </Disclosure>
    {/if}
    {#if pulls.length}
      {#key filter}<PullLog
          {pulls}
          {catalog}
          distances={trail.distances}
          pool={selectedType}
        />{/key}
    {/if}
  {/if}
</div>

<style>
  @import './scouts.css';
</style>
