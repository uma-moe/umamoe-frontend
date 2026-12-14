<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { pullHistory, scoutCounters, type Pull } from './pull-history';
  import LuckComparison from './LuckComparison.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaPortrait, supportCardHalf } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import { recordsRepository, scoutPageSize } from '../records/records-repository';
  import { recordDate, percent } from '../records/records-data';
  import RecordError from '../records/RecordError.svelte';

  let {
    accountId,
    characters
  }: { accountId: string; characters: ReadonlyMap<number, CharacterData> } = $props();
  let showLog = $state(false);
  let showBanners = $state(false);
  let view = $state('all');
  let limit = $state(40);
  let offset = $state(0);
  let banner = $state<number>();
  let attempt = $state(0);
  const cards = $derived.by(() => {
    attempt;
    return loadSupportCards().then(
      (rows) => new Map(rows.map((row) => [Number(row.id), row.name]))
    );
  });
  const request = $derived(
    Promise.all([recordsRepository.scouts(accountId, offset, banner), cards])
  );

  function rarityLabel(support: boolean, rarity: number | null) {
    if (rarity == null) return '-';
    if (support) return ['', 'R', 'SR', 'SSR'][rarity] ?? '-';

    return rarity + '★';
  }

  function filterBanner(id?: number) {
    offset = 0;
    limit = 40;
    view = 'all';
    showBanners = false;
    banner = id;
  }
  function artwork(item: Pull) {
    if (!item.id) return undefined;
    return item.type === 'support' ? supportCardHalf(item.id) : umaPortrait(item.id);
  }
  function display(item: Pull, supports: Map<number, string>) {
    if (!item.id) return 'Unknown';
    const name = item.type === 'support' ? supports.get(item.id) : characters.get(item.id)?.name;
    return name ?? 'Card #' + item.id;
  }
</script>

<div class="scout-sections">
  <Card padding="sm">
    <div class="toolbar">
      <h2>
        Pull history{#if banner != null}<span>Banner #{banner}</span>{/if}
      </h2>
      {#if banner != null}<Button
          size="sm"
          variant="secondary"
          icon="close"
          onclick={() => filterBanner()}
        >
          All banners
        </Button>{/if}
    </div>
    {#await request}
      <Spinner
        centered
        label="Loading scouts"
      />
    {:then [data, supports]}
      {#if data.total}
        {@const trail = pullHistory(data.pulls)}
        {@const rares = data.pulls.filter((pull) => pull.rarity === 3)}
        {@const counters = scoutCounters(data.pulls, trail)}
        {@const visible = data.pulls.filter(
          (pull) =>
            view === 'all' ||
            (view === 'rare' && pull.rarity === 3) ||
            (view === 'featured' && pull.pickup)
        )}
        <div class="stats">
          <span>
            <strong>{data.total.toLocaleString()}</strong>
            pulls
          </span>
          <span>
            <strong>{data.rare ?? '-'}</strong>
            SSR / 3★ {data.rare != null ? '(' + percent(data.rare, data.total) + ')' : ''}
          </span>
          <span>
            <strong>{data.second ?? '-'}</strong>
            SR / 2★
          </span>
          <span>
            <strong>{data.pickup ?? '-'}</strong>
            featured
          </span>
          <span>
            <strong>{data.free ?? '-'}</strong>
            free
          </span>
        </div>
        <div class="tracker">
          {#if data.total > data.pulls.length}<p>
              Showing pulls {offset + 1} to {offset + data.pulls.length} of {data.total.toLocaleString()}.
              The totals above cover all matching pulls.
            </p>{/if}
          <div class="counters">
            {#each counters as pool}
              {@const support = pool.type === 'support'}
              {@const top = support ? 'SSR' : '3★'}
              <section>
                <div class="pool-title">
                  <h3>{support ? 'Support cards' : 'Trainees'}</h3>
                  <span>
                    <b>{pool.count.toLocaleString()}</b>
                    pulls
                  </span>
                </div>
                <div class="rarities">
                  {#each pool.rates as rate}
                    <div class:rare={rate.rarity === 3}>
                      <span>{rarityLabel(support, rate.rarity)}</span>
                      <b>{rate.total}</b>
                      <small>{percent(rate.total, pool.known)}</small>
                    </div>
                  {/each}
                </div>
                <div class="interval">
                  <span>Since last {top}</span>
                  <strong>{pool.since ?? '-'}</strong>
                </div>
                <div class="interval">
                  <span>Average gap on the same banner</span>
                  <strong>{pool.average === null ? '-' : pool.average.toFixed(1)}</strong>
                </div>
                <div class="interval">
                  <span>Featured / free</span>
                  <strong>{pool.featured} / {pool.free}</strong>
                </div>
                {#if pool.recent.length}
                  <h4>
                    Recent {top}
                    <small>Pulls since previous {top} on that banner</small>
                  </h4>
                  <div class="recent">
                    {#each pool.recent as item}
                      {@const name = display(item, supports)}
                      <div
                        title={name +
                          ' / ' +
                          recordDate(item.date) +
                          ' / Banner #' +
                          (item.banner ?? '-') +
                          (item.pickup ? ' / Featured' : '')}
                      >
                        <Artwork
                          src={artwork(item)}
                          kind={support ? 'card' : 'character'}
                          size="md"
                          alt={name}
                        />
                        <b>{trail.distances.get(item.uid) ?? '-'}</b>
                      </div>
                    {/each}
                  </div>
                {:else}<p>No {top} in this group of pulls.</p>{/if}
              </section>
            {/each}
          </div>
          {#if trail.pools.length}
            <h3>By banner</h3>
            <div class="pool labels">
              <span>Banner</span>
              <span>Pulls</span>
              <span>Top rarity</span>
              <span>Since last</span>
              <span>Avg. gap</span>
            </div>
            {#each trail.pools.slice(0, showBanners ? trail.pools.length : 4) as pool}
              <div class="pool">
                <div>
                  {#if banner == null}
                    <button
                      class="banner-link"
                      aria-label={'Filter by banner ' + pool.pull.banner}
                      onclick={() => filterBanner(pool.pull.banner ?? undefined)}
                    >
                      {pool.pull.type === 'support' ? 'Support' : 'Trainee'} #{pool.pull.banner}
                    </button>
                  {:else}<strong>
                      {pool.pull.type === 'support' ? 'Support' : 'Trainee'} #{pool.pull.banner}
                    </strong>{/if}
                  {#if pool.pull.pity != null}<small>Pity {pool.pull.pity}</small>{/if}
                </div>
                <span>{pool.count}</span>
                <b>{pool.rares}</b>
                <span>{pool.since ?? '≥' + pool.count}</span>
                <span>
                  {pool.gaps.length
                    ? (pool.gaps.reduce((sum, n) => sum + n, 0) / pool.gaps.length).toFixed(1)
                    : '-'}
                </span>
              </div>
            {/each}
            {#if trail.pools.length > 4}<button
                class="banner-link"
                aria-expanded={showBanners}
                onclick={() => (showBanners = !showBanners)}
              >
                {showBanners ? 'Show fewer' : 'Show all ' + trail.pools.length + ' banners'}
              </button>{/if}
          {/if}
          <Disclosure
            size="sm"
            id="individual-pulls"
            title={'Individual pulls (' + data.pulls.length + ')'}
            bind:open={showLog}
          >
            {#if showLog}<SegmentedControl
                compact
                label="Pull history filter"
                options={[
                  { value: 'all', label: 'All ' + data.pulls.length },
                  { value: 'rare', label: 'SSR / 3★ ' + rares.length },
                  {
                    value: 'featured',
                    label: 'Featured ' + data.pulls.filter((r) => r.pickup).length
                  }
                ]}
                bind:value={view}
                onchange={() => (limit = 40)}
              />
              <div class="log">
                {#each visible.slice(0, limit) as pull (pull.uid)}
                  {@const support = pull.type === 'support'}
                  <div
                    class="pull"
                    class:rare={pull.rarity === 3}
                  >
                    <Artwork
                      src={artwork(pull)}
                      size="sm"
                      kind={support ? 'card' : 'character'}
                      alt=""
                    />
                    <b>{rarityLabel(support, pull.rarity)}</b>
                    <strong title={display(pull, supports)}>{display(pull, supports)}</strong>
                    <small>
                      {pull.pickup ? 'Featured' : ''}{pull.free ? ' Free' : ''}{pull.pity != null
                        ? ' Pity ' + pull.pity
                        : ''}
                    </small>
                    <span>#{pull.banner ?? '-'}</span>
                    <time>{recordDate(pull.date)}</time>
                  </div>
                {:else}<p>No matching pulls in this batch.</p>{/each}
              </div>
              {#if visible.length > limit}<Button
                  size="sm"
                  variant="secondary"
                  onclick={() => (limit += 40)}
                >
                  Show {Math.min(visible.length - limit, 40)} more
                </Button>{/if}
            {/if}
          </Disclosure>
        </div>
        {#if data.total > scoutPageSize}
          <div class="more">
            <Button
              size="sm"
              variant="secondary"
              disabled={!offset}
              onclick={() => (offset -= scoutPageSize)}
            >
              Previous
            </Button>
            <span class="measure">
              <strong>{offset + 1} - {offset + data.pulls.length}</strong>
            </span>
            <Button
              size="sm"
              variant="secondary"
              disabled={offset + data.pulls.length >= data.total}
              onclick={() => (offset += scoutPageSize)}
            >
              Next
            </Button>
          </div>
        {/if}
      {:else}
        <EmptyState
          title="No scouts synced yet"
          icon="star"
          description="Sync your pull history to see results by banner."
        />
      {/if}
    {:catch error}
      <RecordError
        {error}
        retry={() => attempt++}
      />
    {/await}
  </Card>
  <LuckComparison
    {accountId}
    kind="pulls"
    refresh={attempt}
    {banner}
    filter={filterBanner}
  />
</div>

<style>
  @import '../records/record-stats.css';
  @import './scouts.css';
  @import '../records/record-toolbar.css';
  .scout-sections {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }
  .more {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin-top: 8px;
  }

  .toolbar h2 span {
    font-size: var(--font-sm);
    color: var(--color-text-muted);
    font-weight: 500;
    margin-left: 4px;
  }
</style>
