<script lang="ts">
  import Tabs, { type TabItem } from '@/components/navigation/Tabs.svelte';

  let { current }: { current: 'overview' | 'cm' | 'loh' | 'training' | 'analytics' } = $props();
  let width = $state(0);
  const compact = $derived(width > 0 && width < 700);
  const items = $derived<TabItem[]>([
    {
      id: 'overview',
      ariaLabel: 'Latest uploads',
      label: compact ? 'Latest' : 'Latest uploads',
      href: '/logs',
      icon: 'activity'
    },
    {
      id: 'cm',
      ariaLabel: 'Champions Meeting',
      label: compact ? 'CM' : 'Champions Meeting',
      href: '/logs/cm',
      icon: 'trophy'
    },
    {
      id: 'loh',
      ariaLabel: 'League of Heroes',
      label: compact ? 'LoH' : 'League of Heroes',
      href: '/logs/loh',
      icon: 'stadium'
    },
    { id: 'training', label: 'Training', href: '/training', icon: 'book' },
    {
      id: 'analytics',
      ariaLabel: 'Analytics',
      label: width > 0 && width < 365 ? 'Stats' : 'Analytics',
      href: '/training?view=statistics',
      icon: 'chart'
    }
  ]);
</script>

<header bind:clientWidth={width}>
  <h1>Logs</h1>
  <div class="links record-navigation">
    <Tabs
      label="Log sections"
      {items}
      value={current}
      compact
    />
  </div>
</header>

<style>
  @import '../../components/navigation/record-navigation.css';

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
    container-type: inline-size;
    flex: 1;
    min-width: 0;
  }
  @container (max-width: 484px) {
    header {
      flex-direction: column;
      align-items: stretch;
      gap: var(--space-2);
    }
    .links {
      flex: auto;
    }
  }
</style>
