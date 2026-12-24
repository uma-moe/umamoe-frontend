<script lang="ts">
  import { innerHeight } from 'svelte/reactivity/window';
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
    isStandardScout,
    luckSelection,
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
    recentSamples: Samples;
    recentPopulation?: PullComparison['population'];
    population?: PullComparison['population'];
    pool?: PoolType;
    banner?: number;
    loading: boolean;
    catalog: PullCatalog;
  }
  let {
    pulls,
    samples,
    population,
    recentSamples,
    recentPopulation,
    pool,
    banner,
    loading,
    catalog
  }: Props = $props();
  const tiers = [
    { key: 'high', star: 3, support: 'SSR' },
    { key: 'middle', star: 2, support: 'SR' },
    { key: 'low', star: 1, support: 'R' }
  ] as const;
  const id = $props.id();
  let expanded = $state(false);
  const height = $derived(
    expanded ? Math.max(180, Math.floor((innerHeight.current ?? 800) * 0.94) - 248) : 230
  );
  let mode = $state('total');
  let timeline = $state(false);
  const selection = $derived(luckSelection(pulls, catalog.banners));
  const standard = $derived(selection.standard);
  const recent = $derived(mode === 'recent' && selection.draws.length > 50);
  const personal = $derived(pullResults(selection.draws, recent));
  const community = $derived.by(() => {
    const groups = recent ? recentSamples : samples;
    if (banner !== undefined) return communityRates({ samples: groups, pool, banner });
    if (!standard) return communityRates({ samples: [] });

    const totals = recent ? recentPopulation : population;
    if (totals) return communityRates({ samples: [], pool, population: totals });

    // Older snapshots only support comparisons on matching standard banners.
    const eligible = groups.filter((row) =>
      isStandardScout(catalog.banners.get(row.group), row.metric)
    );
    return communityRates({ samples: eligible, pool });
  });
  const reference = $derived(community.odds?.average ?? null);
  const showTrend = $derived((timeline && selection.draws.length > 1) || !standard);
  const distribution = $derived(standard && !showTrend ? pullDistribution(personal) : null);
  const trend = $derived(pullTrend(selection.draws, recent));
  const matched = $derived(!community.general && banner === undefined && community.attempts > 0);
  const communityLabel = $derived(matched ? 'Matched' : 'Community');
  const sources = $derived([
    { name: 'You', key: 'you', odds: personal.odds },
    {
      name: recent ? communityLabel + ' 30d' : communityLabel,
      key: 'community',
      odds: community.odds
    },
    { name: 'Game odds', key: 'game', odds: standard ? baseOdds : null }
  ]);
  const description = $derived.by(() => {
    const scope = matched ? 'standard banners you pulled on' : 'eligible standard banners';
    const where = banner === undefined ? scope : 'this banner';
    const known = personal.count.toLocaleString() + ' pulls with known rarity. ';
    const covered =
      community.attempts.toLocaleString() +
      ' community pulls on ' +
      where +
      (recent ? ' in the last 30 days' : '') +
      '. Each banner needs at least 10 trainers. ';
    const scoring = 'Average rarity counts each pull as 1, 2 or 3. ';
    const graph = showTrend
      ? 'The line shows your average rarity in pull order. Rolling uses the latest 50 at each point. '
      : 'The curve shows the expected range of averages for the same number of standard pulls. Your percentile counts half of tied results. ';
    return (
      known +
      covered +
      scoring +
      graph +
      (standard
        ? 'The benchmark uses standard single pulls. We exclude special banners, unverified banners and pulls with unknown rarity before selecting the last 50.'
        : 'Standard odds do not apply to this selection, so no percentile is shown.')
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
    {#if selection.draws.length > 50}
      <SegmentedControl
        compact
        label="Luck window"
        options={[
          { value: 'total', label: 'All' },
          { value: 'recent', label: showTrend ? 'Rolling 50' : 'Last 50' }
        ]}
        bind:value={mode}
      />
    {/if}
    {#if standard && selection.draws.length > 1}
      <IconButton
        variant="toolbar"
        icon="trending-up"
        label="Luck timeline"
        title={timeline ? 'Show probability curve' : 'Show luck timeline'}
        selected={timeline}
        onclick={() => (timeline = !timeline)}
      />
    {/if}
  {/snippet}
  <div class="parse-colors">
    {#if distribution}
      <LazyEChartsSurface
        option={distributionOption(distribution, $theme === 'dark', reference)}
        {height}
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
        {height}
        label="Average rarity by pull number"
        dismissTouchTooltip
      />
    {:else}
      <p class="empty">No pulls with known rarity.</p>
    {/if}
    {#if !standard}
      <p>Recorded rates only. No verified standard pulls in this selection.</p>
    {:else if selection.excluded}
      <p>
        Standard banners only. {selection.excluded.toLocaleString()}
        {selection.excluded === 1 ? 'pull' : 'pulls'} excluded from luck.
      </p>
    {/if}
    <table aria-label="Rarity odds">
      <thead>
        <tr class="table-heading">
          <th scope="col">Rarity</th>
          {#each sources as source}
            <th
              scope="col"
              aria-label={source.key === 'community' && recent
                ? communityLabel + ', last 30 days'
                : undefined}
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
  </div>
</ChartFrame>

<style>
  @import '../../../../training/report/parse-colors.css';
  @import './pull-luck.css';
  @import '@/components/data/table-heading.css';
  .parse-colors {
    display: contents;
  }
</style>
