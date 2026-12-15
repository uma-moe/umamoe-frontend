<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Card from '@/components/cards/Card.svelte';
  import { percent, recordDate } from '../../records/records-data';
  import { averageGap, rarityLabel, type History, type Samples } from './pull-history';
  import { bannerName, type PullCatalog } from './pull-data';

  interface Props {
    catalog: PullCatalog;
    pools: History['pools'];
    samples: Samples;
    selected?: number;
    select: (id: number) => void;
  }
  let { catalog, pools, samples, selected, select }: Props = $props();
  let limit = $state(6);
  const hasRates = $derived(samples.some((row) => row.community !== undefined));
  const rates = $derived(
    new Map(samples.map((row) => [row.metric + '/' + row.group, row.community]))
  );
</script>

<Card padding="sm">
  {#if selected !== undefined && pools.length === 1 && pools[0]}
    {@const pool = pools[0]}
    {@const detail = catalog.banners.get(selected)}
    {@const community = rates.get(pool.pull.type + '/' + selected)}
    <section
      class="focus"
      aria-label="Banner details"
    >
      <header>
        <h3 title={detail?.name}>{bannerName(selected, catalog)}</h3>
        {#if detail}<span>#{selected}</span>{/if}
      </header>
      {#if detail?.image}<img
          src={detail.image}
          alt=""
          decoding="async"
          onerror={(event) => event.currentTarget.setAttribute('hidden', '')}
        />{/if}
      <dl>
        <div>
          <dt>Latest pull</dt>
          <dd>{recordDate(pool.pull.date)}</dd>
        </div>
        {#if pool.pull.pity !== null}<div>
            <dt>Recorded pity</dt>
            <dd>{pool.pull.pity}</dd>
          </div>{/if}
        {#if community}
          <div>
            <dt>Community {rarityLabel(pool.pull.type, 3)} rate</dt>
            <dd>{percent(community.hits, community.attempts)}</dd>
          </div>
          <div>
            <dt>{community.trainers.toLocaleString()} trainers</dt>
            <dd>{community.attempts.toLocaleString()} pulls</dd>
          </div>
        {/if}
      </dl>
    </section>
  {:else}
    <section aria-label="Banner history">
      <header>
        <h3>{selected === undefined ? 'Banner history' : 'Banner details'}</h3>
        {#if selected === undefined}<span>
            {pools.length.toLocaleString()}
            {pools.length === 1 ? 'banner' : 'banners'}
          </span>{/if}
      </header>
      <div
        class="list"
        class:no-rates={!hasRates}
        class:filtered={selected !== undefined}
      >
        <div class="row labels">
          <span>Banner</span>
          <span>Pulls</span>
          <span>3★ / SSR</span>
          <span class="extra">Featured</span>
          <span>Your rate</span>
          {#if hasRates}<span class="community">Community</span>{/if}
          <span class="extra">Avg. gap</span>
          <span class="since">Since last</span>
        </div>
        {#each pools.slice(0, limit) as pool}
          {@const id = pool.pull.banner}
          {@const name = bannerName(id, catalog)}
          {@const image = id === null ? undefined : catalog.banners.get(id)?.image}
          {@const comparison = rates.get(pool.pull.type + '/' + id)}
          {@const type = pool.pull.type === 'support' ? 'Support' : 'Trainee'}
          <div class="row">
            <div class="identity">
              {#if image}<img
                  src={image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onerror={(event) => event.currentTarget.setAttribute('hidden', '')}
                />{/if}
              <div>
                <strong title={name}>{name}</strong>
                <small>
                  {type} / {recordDate(pool.pull.date, 'short')}{#if pool.pull.pity !== null}
                    / Pity {pool.pull.pity}{/if}
                </small>
              </div>
            </div>
            <span>{pool.count.toLocaleString()}</span>
            <b
              class:hit={pool.rares > 0}
              title={rarityLabel(pool.pull.type, 3)}
            >
              {pool.rares}
            </b>
            <span class="extra">{pool.featured}</span>
            <span>{percent(pool.rares, pool.known)}</span>
            {#if hasRates}
              <span
                class="community"
                title={comparison
                  ? comparison.trainers.toLocaleString() +
                    ' trainers / ' +
                    comparison.attempts.toLocaleString() +
                    ' pulls'
                  : undefined}
              >
                {comparison ? percent(comparison.hits, comparison.attempts) : '-'}
              </span>{/if}
            <span class="extra">{averageGap(pool.gaps)?.toFixed(1) ?? '-'}</span>
            <span class="since">
              {pool.since ?? (pool.count === pool.known ? '≥' + pool.count : '-')}
            </span>
            {#if selected === undefined && id !== null}
              <Button
                variant="secondary"
                size="sm"
                icon="arrow-right"
                ariaLabel={'Filter by banner ' + id + ', ' + name}
                title={'View ' + name}
                onclick={() => select(id)}
              />
            {/if}
          </div>
        {/each}
      </div>
      {#if pools.length > 6 && selected === undefined}
        <footer>
          {#if limit < pools.length}<Button
              variant="secondary"
              size="sm"
              onclick={() => (limit += 12)}
            >
              Show {Math.min(pools.length - limit, 12)} more
            </Button>{/if}
          {#if limit > 6}<Button
              variant="secondary"
              size="sm"
              onclick={() => (limit = 6)}
            >
              Show fewer
            </Button>{/if}
        </footer>
      {/if}
    </section>
  {/if}
</Card>

<style>
  @import './banner-history.css';
</style>
