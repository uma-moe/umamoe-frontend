<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import DataTable from '@/components/data/DataTable.svelte';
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

  const columns = $derived([
    { key: 'name', label: 'Banner', sortable: false },
    { key: 'pulls', label: 'Pulls', numeric: true, sortable: false },
    { key: 'rares', label: '3★ / SSR', numeric: true, sortable: false },
    { key: 'rate', label: 'Your rate', short: 'You', numeric: true, sortable: false },
    ...(hasRates ? [{ key: 'community', label: 'Community', numeric: true, sortable: false }] : []),
    { key: 'featured', label: 'Featured', numeric: true, sortable: false },
    { key: 'gap', label: 'Avg. gap', numeric: true, sortable: false },
    { key: 'since', label: 'Since last', numeric: true, sortable: false }
  ]);

  const rows = $derived(
    pools.slice(0, limit).map((pool) => {
      const { banner, type, date, pity, uid } = pool.pull;
      const comparison = rates.get(type + '/' + banner);
      const kind = type === 'support' ? 'Support' : 'Trainee';
      const oddsLabel = banner === null ? undefined : catalog.banners.get(banner)?.oddsLabel;
      const recordedPity = pity === null ? '' : ' / Pity ' + pity;

      return {
        id: uid,
        banner: banner ?? '',
        name: bannerName(banner, catalog),
        detail: [kind, oddsLabel, recordDate(date, 'short') + recordedPity]
          .filter(Boolean)
          .join(' / '),
        pulls: pool.count.toLocaleString(),
        rares: pool.rares,
        rarity: rarityLabel(type, 3),
        rate: percent(pool.rares, pool.known),
        community: comparison ? percent(comparison.hits, comparison.attempts) : '-',
        sample: comparison
          ? comparison.trainers.toLocaleString() +
            ' trainers / ' +
            comparison.attempts.toLocaleString() +
            ' pulls'
          : '',
        featured: pool.featured,
        gap: averageGap(pool.gaps)?.toFixed(1) ?? '-',
        since: pool.since ?? (pool.count === pool.known ? '≥' + pool.count : '-')
      };
    })
  );

  function selectRow(row: Record<string, string | number>) {
    if (typeof row.banner === 'number') select(row.banner);
  }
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
        {#if detail?.oddsLabel}<span>{detail.oddsLabel}</span>{/if}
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
      <DataTable
        caption="Banner results"
        plain
        compact
        pinnedColumns={1}
        {columns}
        {rows}
        onrowclick={selected === undefined ? selectRow : undefined}
      >
        {#snippet cell(row, column)}
          {#if column.key === 'name'}
            {@const image =
              typeof row.banner === 'number' ? catalog.banners.get(row.banner)?.image : undefined}
            {#snippet identity()}
              <span class="identity">
                {#if image}
                  <img
                    src={image}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    onerror={(event) => event.currentTarget.setAttribute('hidden', '')}
                  />
                {/if}
                <span>
                  <strong title={String(row.name)}>{row.name}</strong>
                  <small>{row.detail}</small>
                </span>
              </span>
            {/snippet}
            {#if selected === undefined && typeof row.banner === 'number'}
              <Button
                variant="ghost"
                size="sm"
                icon="arrow-right"
                ariaLabel={'Filter by banner ' + row.banner + ', ' + row.name + ', ' + row.detail}
                title={'View ' + row.name + ', ' + row.detail}
                onclick={() => selectRow(row)}
              >
                {@render identity()}
              </Button>
            {:else}
              {@render identity()}
            {/if}
          {:else if column.key === 'rares'}
            <b
              class:hit={Number(row.rares) > 0}
              title={String(row.rarity)}
            >
              {row.rares}
            </b>
          {:else if column.key === 'community'}
            <span title={row.sample ? String(row.sample) : undefined}>{row.community}</span>
          {:else}
            {row[column.key]}
          {/if}
        {/snippet}
      </DataTable>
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
