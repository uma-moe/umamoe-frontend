<script lang="ts">
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';
  import type { IconName } from '@/components/icon-types';
  import Button from '@/components/controls/Button.svelte';
  import { awardsPath, rankingLinks, type RankingBoard } from '@/routes/ranking-links';

  let { current }: { current: RankingBoard | 'catalog' } = $props();

  const icons: Record<RankingBoard, IconName> = {
    awards: 'rankings',
    titles: 'tag',
    trophies: 'trophy',
    completionists: 'star',
    fans: 'users'
  };

  let width = $state(0);
  const items = $derived<TabItem[]>(
    rankingLinks.map((link) => ({
      ...link,
      label: width < 350 && link.id === 'awards' ? 'All' : link.label,
      ariaLabel: link.label,
      icon: width >= 535 ? icons[link.id] : undefined
    }))
  );
</script>

<div
  class="ranking-nav"
  bind:clientWidth={width}
>
  <Tabs
    label="Rankings"
    {items}
    value={current}
    compact
  />
</div>
{#if current !== 'catalog'}
  <div class="catalog">
    <Button
      size="sm"
      variant="secondary"
      icon="book"
      href={awardsPath + '?view=catalog'}
    >
      Catalog
    </Button>
  </div>
{/if}

<style>
  :global(.page-actions):has(.ranking-nav) {
    flex: 1;
  }
  .ranking-nav {
    flex: 1;
    min-width: 0;
    container: ranking-nav / inline-size;
  }
  .ranking-nav :global(.tabs.compact .tab) {
    min-height: calc(var(--control-height) - 6px);
    font-size: var(--font-sm);
  }
  .catalog {
    margin-left: auto;
  }
  .catalog :global(.ui-button) {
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
  }
  @container ranking-nav (max-width: 600px) {
    .ranking-nav :global(.tabs.compact) {
      width: 100%;
    }
    .ranking-nav :global(.tabs.compact .tab) {
      flex: 1 0 auto;
      padding-inline: var(--space-1);
      font-size: var(--font-xs);
    }
  }
</style>
