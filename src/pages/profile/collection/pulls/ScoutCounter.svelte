<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import Card from '@/components/cards/Card.svelte';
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
  }
  let { pool, catalog, trail, loading, available, showFree }: Props = $props();
  const support = $derived(pool.type === 'support');
  const top = $derived(support ? 'SSR' : '3★');
  const stats = $derived(pool.luck);
  const difference = $derived(Math.round((stats.comparedHits - stats.expected) * 10) / 10);
  const current = $derived(pool.count || stats.attempts);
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
        {#each pool.rates as rate}
          <div>
            <b
              class:gold={rate.rarity === 3}
              class:silver={rate.rarity === 2}
            >
              {rarityLabel(pool.type, rate.rarity)}
            </b>
            <strong>{rate.total.toLocaleString()}</strong>
            <span>{percent(rate.total, pool.known)}</span>
          </div>
        {/each}
      </div>
      <div class="recent-header">
        <h4>Recent {top}</h4>
        <span>Pulls to each {top}</span>
      </div>
      <div class="recent">
        {#each pool.recent as item (item.uid)}
          {@const name = pullName(item, catalog)}
          {@const gap = trail.distances.get(item.uid)}
          {@const first = trail.firstHits.get(item.uid)}
          <InspectPopover
            label={'Inspect ' + name + ' / ' + recordDate(item.date)}
            openOnHover
          >
            {#snippet trigger()}
              <span class="hit">
                <Artwork
                  src={pullImage(item)}
                  size="md"
                  shape={support ? 'square' : 'circle'}
                  kind={support ? 'card' : 'character'}
                  alt={name}
                />
                {#if item.pickup}<span
                    class="featured"
                    title="Featured"
                  >
                    <Icon
                      name="star"
                      size={12}
                    />
                  </span>{/if}
                <b class:first={gap === undefined}>
                  {gap ?? (first === undefined ? '-' : '≥' + first)}
                </b>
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
            </div>
          </InspectPopover>
        {:else}<p>No {top} recorded in these pulls.</p>{/each}
      </div>
    {/if}
    {#if loading}
      <p role="status">Loading community rates...</p>
    {:else if available || stats.standard}
      <div class="comparison">
        {#if stats.attempts}
          <div>
            <b>{top} {stats.standard ? 'base odds' : 'luck'}</b>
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
              label={'How ' + top + ' luck is calculated'}
              align="end"
            >
              {#snippet trigger()}<InfoIcon />{/snippet}
              <div class="hit-detail">
                <strong>
                  {stats.standard ? 'Standard banner estimate' : 'Same-banner comparison'}
                </strong>
                <span>{stats.comparedHits} / {stats.expected.toFixed(1)} observed / expected</span>
                <span>
                  {stats.compared.toLocaleString()} matched pulls of {stats.attempts.toLocaleString()}
                </span>
                <span>
                  Your rate {percent(stats.comparedHits, stats.compared)} / {stats.standard
                    ? 'Base rate'
                    : 'Community'}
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
