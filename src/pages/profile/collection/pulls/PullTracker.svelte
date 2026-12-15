<script lang="ts">
  import { tick } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { reconcilePulls, bannerOptions, type PullCatalog, type loadPulls } from './pull-data';
  import { reliableSamples, pullHistory, scoutCounters, type Samples } from './pull-history';
  import ScoutCounter from './ScoutCounter.svelte';
  import BannerHistory from './BannerHistory.svelte';
  import PullLog from './PullLog.svelte';

  interface Props {
    data: Awaited<ReturnType<typeof loadPulls>>;
    catalog: PullCatalog;
    luck: Promise<{ available: boolean; samples: Samples }>;
    retry: () => void;
    reload: () => void;
  }
  let { data, catalog, luck, retry, reload }: Props = $props();
  let banner = $state<number>();
  let heading: HTMLHeadingElement;
  let comparison = $state<{ available: boolean; samples: Samples }>();
  const records = $derived(reconcilePulls(data.pulls, catalog));
  const showFree = $derived(records.pulls.some((pull) => pull.free));
  const samples = $derived(
    reliableSamples(comparison?.samples ?? [], records.corrected, catalog.banners)
  );
  const pulls = $derived(
    banner === undefined ? records.pulls : records.pulls.filter((p) => p.banner === banner)
  );
  const selection = $derived(
    banner === undefined ? samples : samples.filter((s) => s.group === banner)
  );
  const trail = $derived(pullHistory(pulls));
  const counters = $derived(scoutCounters(pulls, trail, selection, catalog.banners));
  const total = $derived(
    banner === undefined
      ? data.total
      : pulls.length || selection.reduce((sum, s) => sum + s.attempts, 0)
  );
  const options = $derived(bannerOptions(data.pulls, samples, catalog));
  const focused = $derived(banner !== undefined && trail.pools.length === 1);

  async function selectBanner(id?: number) {
    banner = id;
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
  <div class="heading">
    <h2
      tabindex="-1"
      bind:this={heading}
    >
      Pull history <span>{total.toLocaleString()} {total === 1 ? 'pull' : 'pulls'}</span>
    </h2>
    <InspectPopover label="About pull counters">
      {#snippet trigger()}<InfoIcon />{/snippet}
      <strong>Synced pulls</strong>
      <p>
        Since last counts pulls after the latest 3★ trainee or SSR support. Average and best gaps
        use consecutive hits on the same banner. A ≥ marks the minimum known count. Stars on
        portraits mark featured cards.
      </p>
      <p>
        Rarities and featured cards are checked against the game catalog. Only reported free pulls
        count.
      </p>
      <p>
        Community comparisons use the same banners, weighted by your pulls. Each requires at least
        10 trainers and includes guaranteed pulls. When reliable matches are missing, the standard
        estimate uses only ordinary banners and their base rate.
      </p>
    </InspectPopover>
    {#if options.length > 2 || banner !== undefined}
      <div class="picker">
        {#if banner !== undefined}<Button
            variant="secondary"
            size="sm"
            icon="close"
            onclick={() => selectBanner()}
          >
            All banners
          </Button>{/if}
        <SelectField
          id="pull-banner"
          label="Pull banner"
          hideLabel
          {options}
          value={banner === undefined ? 'all' : String(banner)}
          onchange={(value) => (banner = value === 'all' ? undefined : Number(value))}
        />
      </div>
    {/if}
  </div>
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
  {#if counters.length}
    <section
      class="counters"
      aria-label="Pull luck"
    >
      {#each counters as pool (pool.type)}
        <ScoutCounter
          {pool}
          {catalog}
          {trail}
          {showFree}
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
    <BannerHistory
      {catalog}
      pools={trail.pools}
      samples={selection}
      selected={banner}
      select={selectBanner}
    />
  {/if}
  {#if pulls.length}
    {#key banner}<PullLog
        {pulls}
        {catalog}
        distances={trail.distances}
      />{/key}
  {/if}
</div>

<style>
  @import './scouts.css';
</style>
