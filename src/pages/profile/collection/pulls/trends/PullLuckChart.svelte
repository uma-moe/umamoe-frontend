<script lang="ts">
  import ChartFrame from '@/components/charts/ChartFrame.svelte';
  import LazyEChartsSurface from '@/components/charts/LazyEChartsSurface.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import { theme } from '@/stores/theme';
  import type { PullCatalog } from '../pull-data';
  import type { PullComparison } from '../../luck';
  import type { PoolType, Pull, Samples } from '../pull-history';
  import {
    baseOdds,
    communityRates,
    percentileLabel,
    pullDistribution,
    pullResults,
    pullTrend,
    rateLabel
  } from './pull-luck';
  import { distributionOption, luckOption } from './pull-charts';

  interface Props {
    pulls: Pull[];
    samples: Samples;
    population?: PullComparison['population'];
    pool?: PoolType;
    banner?: number;
    loading: boolean;
    catalog: PullCatalog;
  }
  let { pulls, samples, population, pool, banner, loading, catalog }: Props = $props();
  const tiers = [
    { key: 'high', star: 3, support: 'SSR' },
    { key: 'middle', star: 2, support: 'SR' },
    { key: 'low', star: 1, support: 'R' }
  ] as const;
  const id = $props.id();
  let expanded = $state(false);
  let mode = $state('total');
  let timeline = $state(false);
  const recent = $derived(mode === 'recent');
  const personal = $derived(pullResults(pulls, recent));
  const community = $derived(communityRates({ samples, population, pool, banner }));
  const reference = $derived(community.odds?.average ?? null);
  const standard = $derived(banner === undefined || catalog.banners.get(banner)?.standard === true);
  const distribution = $derived(standard && !timeline ? pullDistribution(personal) : null);
  const trend = $derived(pullTrend(pulls, recent));
  const matched = $derived(!community.general && banner === undefined && community.attempts > 0);
  const sources = $derived([
    { name: 'You', key: 'you', odds: personal.odds },
    { name: matched ? 'Matched' : 'Community', key: 'community', odds: community.odds },
    { name: 'Game odds', key: 'game', odds: standard ? baseOdds : null }
  ]);
  const description = $derived.by(() => {
    const scope = matched ? 'banners you pulled on' : 'eligible banners';
    const where = banner === undefined ? scope : 'this banner';
    const known = personal.count.toLocaleString() + ' pulls with known rarity. ';
    const covered =
      community.attempts.toLocaleString() +
      ' community pulls on ' +
      where +
      '. Each banner needs at least 10 trainers. ';
    const scoring = 'Average rarity counts each pull as 1, 2 or 3. ';
    const graph = timeline
      ? 'The line shows your average rarity in pull order. Rolling uses the latest 50 at each point. '
      : 'The curve shows the expected range of averages for the same number of standard pulls. Your percentile counts half of tied results. ';
    return (
      known +
      covered +
      scoring +
      (standard
        ? graph +
          'Game odds are for regular single pulls. Guarantees and special rates can change the results.'
        : 'Game odds are unavailable for this banner.')
    );
  });
</script>

<ChartFrame
  {id}
  title="Pull luck"
  {description}
  expandable
  bind:expanded
  compact
>
  {#snippet actions()}
    {#if pulls.length > 50}
      <SegmentedControl
        compact
        label="Luck window"
        options={[
          { value: 'total', label: 'All' },
          { value: 'recent', label: timeline ? 'Rolling 50' : 'Last 50' }
        ]}
        bind:value={mode}
      />
    {/if}
    {#if standard && pulls.length > 1}
      <IconButton
        icon="trending-up"
        label="Luck timeline"
        title={timeline ? 'Show probability curve' : 'Show luck timeline'}
        selected={timeline}
        onclick={() => (timeline = !timeline)}
      />
    {/if}
  {/snippet}
  <table aria-label="Rarity odds">
    <thead>
      <tr>
        <th scope="col">Rarity</th>
        {#each sources as source}
          <th
            scope="col"
            class={source.key}
          >
            <span>{source.name}</span>
          </th>
        {/each}
      </tr>
    </thead>
    <tbody>
      {#each tiers as tier}
        <tr>
          <th
            scope="row"
            class={tier.key}
          >
            {#if pool !== 'support'}{tier.star}★{/if}
            {#if !pool}<span class="separator">/</span>{/if}
            {#if pool !== 'character'}{tier.support}{/if}
          </th>
          {#each sources as source}
            <td>
              {#if source.key === 'community' && loading}Loading{:else}{rateLabel(
                  source.odds?.[tier.key]
                )}{/if}
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
    <tfoot>
      <tr>
        <th scope="row">Avg. rarity</th>
        {#each sources as source}
          <td class={source.key}>{source.odds?.average?.toFixed(3) ?? '-'}</td>
        {/each}
      </tr>
    </tfoot>
  </table>
  {#if distribution}
    <LazyEChartsSurface
      option={distributionOption(distribution, $theme === 'dark', reference)}
      height={expanded ? 374 : 163}
      label={'Average rarity distribution for ' +
        personal.count +
        (personal.count === 1 ? ' pull. ' : ' pulls. ') +
        percentileLabel(distribution.percentile) +
        ' against standard single pulls.'}
      dismissTouchTooltip
    />
  {:else if personal.count > 0}
    <LazyEChartsSurface
      option={luckOption(trend, $theme === 'dark', reference, standard)}
      height={expanded ? 374 : 163}
      label="Average rarity by pull number"
      dismissTouchTooltip
    />
  {:else}
    <p>No pulls with known rarity.</p>
  {/if}
  {#if personal.excluded}<p>
      {personal.excluded.toLocaleString()} excluded due to unknown rarity.
    </p>{/if}
</ChartFrame>

<style>
  @import './pull-luck.css';
</style>
