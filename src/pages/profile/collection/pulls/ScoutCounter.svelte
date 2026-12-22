<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import Card from '@/components/cards/Card.svelte';
  import RarityDistribution from '../RarityDistribution.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import { percent, recordDate } from '../../records/records-data';
  import { bannerName, pullImage, pullName, type PullCatalog } from './pull-data';
  import { rarityLabel, type Counter, type History } from './pull-history';

  interface Props {
    pool: Counter;
    catalog: PullCatalog;
    trail: History;
    loading: boolean;
    available: boolean;
    showFree: boolean;
    focused: boolean;
    select: (banner: number) => void;
  }
  let { pool, catalog, trail, loading, available, showFree, focused, select }: Props = $props();
  const pageSize = 4;
  let start = $state(0);
  const hits = $derived(pool.recent.slice(start, start + pageSize));
  const support = $derived(pool.type === 'support');
  const top = $derived(support ? 'SSR' : '3★');
  const stats = $derived(pool.luck);
  const difference = $derived(Math.round((stats.comparedHits - stats.expected) * 10) / 10);
  const current = $derived(pool.count || stats.attempts);

  function gapLabel(gap?: number, first?: number) {
    if (gap != null) return gap.toLocaleString();
    return first == null ? '-' : '≥' + first.toLocaleString();
  }
</script>

<Card padding="sm">
  <section aria-label={support ? 'Support cards' : 'Trainees'}>
    <header>
      <h3>{support ? 'Support cards' : 'Trainees'}</h3>
      <span>
        <b>{current.toLocaleString()}</b>
        {current === 1 ? 'pull' : 'pulls'}
      </span>
    </header>
    {#if pool.count}
      <div class="summary">
        <div class="since">
          <strong>{pool.since ?? '-'}</strong>
          <span>Since last {top}</span>
        </div>
        <div>
          <strong>{pool.average?.toFixed(1) ?? '-'}</strong>
          <span>Avg. gap</span>
        </div>
        <div>
          <strong>
            {pool.featured.toLocaleString()}
          </strong>
          <span>Featured</span>
        </div>
        <div>
          {#if showFree}
            <strong>{pool.free.toLocaleString()}</strong>
            <span>Free</span>
          {:else}
            <strong>{pool.bestGap ?? '-'}</strong>
            <span>Best gap</span>
          {/if}
        </div>
      </div>
      <div class="rates">
        <RarityDistribution
          label="Pulls by rarity"
          tiers={pool.rates.map((rate) => ({
            rarity: rate.rarity,
            label: rarityLabel(pool.type, rate.rarity),
            count: rate.total
          }))}
        />
      </div>
      <div class="recent-header">
        <h4>Recent {top}</h4>
        {#if pool.recent.length > pageSize}
          <div class="paging">
            <Button
              icon="arrow-left"
              variant="secondary"
              size="sm"
              ariaLabel={'Newer ' + top + ' pulls'}
              disabled={start === 0}
              onclick={() => (start -= pageSize)}
            />
            <span aria-live="polite">
              {start + 1}-{start + hits.length} of {pool.recent.length}
            </span>
            <Button
              icon="arrow-right"
              variant="secondary"
              size="sm"
              ariaLabel={'Older ' + top + ' pulls'}
              disabled={start + pageSize >= pool.recent.length}
              onclick={() => (start += pageSize)}
            />
          </div>
        {/if}
      </div>
      <div class="recent">
        {#each hits as item (item.uid)}
          {@const name = pullName(item, catalog)}
          {@const banner = item.banner}
          {@const gap = trail.distances.get(item.uid)}
          {@const first = trail.firstHits.get(item.uid)}
          <InspectPopover
            label={'Inspect ' +
              name +
              ' / ' +
              recordDate(item.date) +
              ' / ' +
              gapLabel(gap, first) +
              ' pulls'}
          >
            {#snippet trigger()}
              <span class="hit">
                <Artwork
                  src={pullImage(item)}
                  size="sm"
                  shape="square"
                  kind={support ? 'card' : 'character'}
                  alt={name}
                />
                <span class="result">
                  <span class="hit-name">
                    <strong>{name}</strong>
                    {#if item.pickup}
                      <span
                        class="featured"
                        title="Featured"
                      >
                        <Icon
                          name="star"
                          size={12}
                        />
                      </span>
                    {/if}
                  </span>
                  <span class="hit-meta">
                    <span>{recordDate(item.date, 'short')}</span>
                    {#if gap != null || first != null}
                      <b>{gapLabel(gap, first)} {(gap ?? first) === 1 ? 'pull' : 'pulls'}</b>
                    {/if}
                  </span>
                </span>
                <Icon
                  name="chevron"
                  size={14}
                />
              </span>
            {/snippet}
            <div class="hit-detail">
              <strong>{name}</strong>
              <span>{bannerName(item.banner, catalog)}</span>
              <span>
                {recordDate(item.date)}{item.pickup ? ' / Featured' : ''}{item.free
                  ? ' / Free'
                  : ''}
              </span>
              <span>
                {#if gap !== undefined}{gap}
                  {gap === 1 ? 'pull' : 'pulls'} since the previous {top} on this banner{:else if first !== undefined}First
                  recorded {top} on this banner, at least {first}
                  {first === 1 ? 'pull' : 'pulls'}{:else}Previous {top} unknown{/if}
              </span>
              {#if item.pity !== null}<span>Pity {item.pity}</span>{/if}
              {#if !focused && banner !== null}
                <Button
                  size="sm"
                  variant="secondary"
                  icon="arrow-right"
                  onclick={() => select(banner)}
                >
                  View banner
                </Button>
              {/if}
            </div>
          </InspectPopover>
        {:else}<p>No {top} recorded in these pulls.</p>{/each}
      </div>
    {/if}
    {#if !pool.count && loading}
      <p role="status">Loading community rates...</p>
    {:else if !pool.count && available}
      <div class="comparison">
        {#if stats.attempts}
          <div>
            <b>{top} rate</b>
            <span>
              {stats.hits.toLocaleString()} of {stats.attempts.toLocaleString()}
              {stats.attempts === 1 ? 'pull' : 'pulls'}
            </span>
          </div>
          {#if stats.compared}
            <strong
              class:positive={difference > 0}
              class:negative={difference < 0}
            >
              {#if difference === 0}As expected{:else}{Math.abs(difference)}
                {difference > 0 ? 'above' : 'below'} expected{/if}
            </strong>
            <InspectPopover
              label={'How ' + top + ' rate is calculated'}
              align="end"
            >
              {#snippet trigger()}<InfoIcon />{/snippet}
              <div class="hit-detail">
                <strong>Same-banner comparison</strong>
                <span>{stats.comparedHits} / {stats.expected.toFixed(1)} observed / expected</span>
                <span>
                  {stats.compared.toLocaleString()} matched pulls of {stats.attempts.toLocaleString()}
                </span>
                <span>
                  Your rate {percent(stats.comparedHits, stats.compared)} / Community
                  {percent(stats.expected, stats.compared)}
                </span>
              </div>
            </InspectPopover>
          {:else}
            <span>Waiting for 10 trainers in a matching group</span>
          {/if}
        {:else}
          <span>No matching community data yet</span>
        {/if}
      </div>
    {/if}
  </section>
</Card>

<style>
  @import './scout-counter.css';
</style>
