<script lang="ts">
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import type { IconName } from '@/components/icon-types';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { router } from '@/routes/router';
  import type { Kind } from '@/pages/profile/awards/catalog';
  import { awardsPath, rankingLinks, type RankingBoard } from '@/routes/ranking-links';

  type Props = { current: RankingBoard } | { current: 'catalog'; kind: Kind };

  let navigation: Props = $props();

  const icons: Record<RankingBoard, IconName> = {
    awards: 'rankings',
    titles: 'tag',
    trophies: 'trophy',
    completionists: 'star',
    fans: 'users'
  };

  let width = $state(0);
  const catalogPath = $derived(
    awardsPath + (navigation.current === 'trophies' ? '?view=catalog&kind=trophy' : '?view=catalog')
  );
  const items = $derived<TabItem[]>(
    rankingLinks.map((link) => ({
      ...link,
      label: width < 350 && link.id === 'awards' ? 'Awards' : link.label,
      ariaLabel: link.label,
      icon: width >= 535 ? icons[link.id] : undefined
    }))
  );

  function selectCatalog(kind: string) {
    if (kind !== 'title' && kind !== 'trophy' && kind !== 'mission') return;

    void router.navigate(awardsPath, { search: '?view=catalog&kind=' + kind, replace: true });
  }
</script>

<div
  class="ranking-nav record-navigation"
  bind:clientWidth={width}
>
  {#if navigation.current === 'catalog'}
    <SegmentedControl
      compact
      label="Collection catalog"
      value={navigation.kind}
      onchange={selectCatalog}
      options={[
        { value: 'title', label: 'Titles' },
        { value: 'trophy', label: 'Trophies' },
        { value: 'mission', label: 'Missions' }
      ]}
    />
  {:else}
    <Tabs
      label="Rankings"
      {items}
      value={navigation.current}
      compact
    />
  {/if}
</div>
<div class="destination">
  {#if navigation.current === 'catalog'}
    <Button
      href={navigation.kind === 'trophy' ? awardsPath + '?category=trophies' : awardsPath}
      icon="rankings"
      variant="secondary"
      size="sm"
    >
      Rankings
    </Button>
  {:else}
    <Button
      size="sm"
      variant="secondary"
      icon="book"
      href={catalogPath}
    >
      Catalog
    </Button>
  {/if}
</div>

<style>
  @import '../../components/navigation/record-navigation.css';

  :global(.page-actions):has(.ranking-nav) {
    flex: 1;
    --control-height: 32px;
    --segmented-compact-height: var(--control-height);
  }

  .ranking-nav {
    flex: 1;
    min-width: 0;
    container-type: inline-size;
  }

  .ranking-nav :global(.segments button) {
    font-size: var(--font-sm);
  }

  .destination {
    margin-left: auto;
  }

  .destination :global(.ui-button) {
    min-height: var(--control-height);
  }

  @container app-viewport (max-width: 930px) {
    :global(.page-actions):has(.ranking-nav) {
      display: contents;
    }

    .ranking-nav {
      flex: 1 1 100%;
      order: 1;
    }

    .ranking-nav :global(.segments) {
      width: 100%;
    }

    .ranking-nav :global(.segments button) {
      flex: 1;
    }
  }

  @container app-viewport (max-width: 767px) {
    :global(.page-heading):has(.ranking-nav) {
      padding-inline: 0;
    }

    :global(.page-heading):has(.ranking-nav) :global(h1) {
      margin: 0;
      font-size: var(--font-xl);
    }
  }
</style>
