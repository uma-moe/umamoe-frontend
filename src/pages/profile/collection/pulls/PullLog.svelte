<script lang="ts">
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { bannerName, pullName, pullImage, type PullCatalog } from './pull-data';
  import { type Pull, type PoolType, type History, rarityLabel } from './pull-history';
  import { recordDate } from '../../records/records-data';

  interface Props {
    pulls: Pull[];
    catalog: PullCatalog;
    pool?: PoolType;
    distances: History['distances'];
  }

  let { pulls, catalog, distances, pool }: Props = $props();
  let open = $state(false);
  let query = $state('');
  let view = $state('all');
  let limit = $state(40);
  const hasFree = $derived(pulls.some((pull) => pull.free));
  const visible = $derived.by(() => {
    if (!open) return [];
    const search = query.trim().toLowerCase();
    return pulls.filter((item) => {
      if (view === 'rare' && item.rarity !== 3) return false;
      if (view === 'featured' && !item.pickup) return false;
      if (view === 'free' && !item.free) return false;
      if (!search) return true;
      return [
        pullName(item, catalog),
        bannerName(item.banner, catalog),
        String(item.banner ?? '')
      ].some((s) => s.toLowerCase().includes(search));
    });
  });
</script>

<Disclosure
  size="sm"
  title={'Individual pulls (' + pulls.length.toLocaleString() + ')'}
  bind:open
>
  {#if open}
    <div class="filters">
      <TextField
        id="pull-search"
        label="Search pulls"
        hideLabel
        type="search"
        prefixIcon="search"
        placeholder="Search name or banner"
        bind:value={query}
        oninput={() => (limit = 40)}
      />
      <SegmentedControl
        label="Pull history filter"
        compact
        options={[
          { value: 'all', label: 'All' },
          { value: 'rare', label: pool ? rarityLabel(pool, 3) : '3★ / SSR' },
          { value: 'featured', label: 'Featured' },
          ...(hasFree ? [{ value: 'free', label: 'Free' }] : [])
        ]}
        bind:value={view}
        onchange={() => (limit = 40)}
      />
    </div>
    <div class="log">
      {#each visible.slice(0, limit) as pull (pull.uid)}
        {@const name = pullName(pull, catalog)}
        {@const gap = distances.get(pull.uid)}
        <div class="pull">
          <Artwork
            src={pullImage(pull)}
            kind={pull.type === 'support' ? 'card' : 'character'}
            size="sm"
            alt=""
          />
          <div class="identity">
            <strong title={name}>
              <b class:gold={pull.rarity === 3}>{rarityLabel(pull.type, pull.rarity)}</b>
              {name}
            </strong>
            <span title={bannerName(pull.banner, catalog)}>{bannerName(pull.banner, catalog)}</span>
          </div>
          <div class="status">
            <time>{recordDate(pull.date)}</time>
            <small>
              {#if pull.pickup}<span>Featured</span>{/if}
              {#if pull.free}<span>Free</span>{/if}
              {#if pull.pity !== null}<span>Pity {pull.pity}</span>{:else if gap !== undefined}<span
                >
                  Gap {gap}
                </span>{/if}
            </small>
          </div>
        </div>
      {:else}<p>No matching pulls.</p>{/each}
    </div>
    {#if visible.length > limit}<footer>
        <Button
          size="sm"
          variant="secondary"
          onclick={() => (limit += 40)}
        >
          Show {Math.min(visible.length - limit, 40)} more
        </Button>
      </footer>{/if}
  {/if}
</Disclosure>

<style>
  @import './pull-log.css';
</style>
