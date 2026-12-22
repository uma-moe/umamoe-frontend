<script lang="ts">
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';

  let { current }: { current: 'overview' | 'cm' | 'loh' | 'training' | 'analytics' } = $props();
  let width = $state(0);
  const compact = $derived(width > 0 && width < 935);
  const items = $derived<TabItem[]>([
    {
      id: 'overview',
      label: compact ? 'Latest' : 'Latest uploads',
      href: '/logs',
      icon: 'activity'
    },
    { id: 'cm', label: compact ? 'CM' : 'Champions Meeting', href: '/logs/cm', icon: 'trophy' },
    { id: 'loh', label: compact ? 'LoH' : 'League of Heroes', href: '/logs/loh', icon: 'stadium' },
    { id: 'training', label: 'Training', href: '/training', icon: 'book' },
    {
      id: 'analytics',
      label: compact ? 'Stats' : 'Analytics',
      href: '/training?view=statistics',
      icon: 'chart'
    }
  ]);
</script>

<header bind:clientWidth={width}>
  <h1>Logs</h1>
  <div class="links">
    <Tabs
      label="Log sections"
      {items}
      value={current}
      compact
    />
  </div>
</header>

<style>
  header {
    display: flex;
    align-items: center;
    gap: var(--space-3);
  }
  h1 {
    margin: 0;
    font-size: var(--font-xl);
  }
  .links {
    --tab-btn-color: var(--text-secondary);
    min-width: 0;
    margin-right: auto;
  }
  .links :global(.tabs.compact .tab) {
    min-height: calc(var(--control-height) - 6px);
    font-size: var(--font-sm);
  }
  @container (max-width: 690px) {
    header {
      flex-wrap: wrap;
      justify-content: space-between;
      gap: var(--space-2);
    }
    .links {
      order: 1;
      width: 100%;
    }
    .links :global(.tabs.compact) {
      width: 100%;
    }
    .links :global(.tabs.compact .tab) {
      flex: 1 0 auto;
      padding-inline: var(--space-1);
    }
  }
</style>
