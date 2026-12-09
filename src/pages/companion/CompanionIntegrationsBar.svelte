<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import type { IconName } from '@/components/icon-types';

  interface Props {
    accountId: string;
    compact?: boolean;
  }

  let { accountId, compact = false }: Props = $props();

  interface IntegrationLink {
    id: string;
    label: string;
    shortLabel: string;
    href: string;
    icon: IconName;
  }

  const links = $derived<IntegrationLink[]>([
    {
      id: 'profile',
      label: 'Trainer Profile',
      shortLabel: 'Profile',
      href: accountId ? `/profile/${accountId}` : '/settings',
      icon: 'user'
    },
    {
      id: 'veterans',
      label: 'My Veterans',
      shortLabel: 'Veterans',
      href: accountId ? `/veterans/${accountId}` : '/veterans',
      icon: 'veterans'
    },
    {
      id: 'activity',
      label: 'Activity Report',
      shortLabel: 'Activity',
      href: accountId ? `/activity/${accountId}` : '/activity',
      icon: 'activity'
    },
    {
      id: 'cm-logs',
      label: 'CM Logs',
      shortLabel: 'CM Logs',
      href: accountId ? `/profile/${accountId}/cm` : '/competitive/cm-data',
      icon: 'trophy'
    },
    {
      id: 'race-sim',
      label: 'Race Simulator',
      shortLabel: 'Race Sim',
      href: '/simulator/race',
      icon: 'race'
    },
    {
      id: 'build-opt',
      label: 'Build Optimizer',
      shortLabel: 'Optimizer',
      href: '/simulator/skills',
      icon: 'tune'
    },
    {
      id: 'hp-calc',
      label: 'HP Calculator',
      shortLabel: 'HP Calc',
      href: '/simulator/hp',
      icon: 'battery'
    },
    {
      id: 'team-compare',
      label: 'Team Compare',
      shortLabel: 'Teams',
      href: '/simulator/teams',
      icon: 'users'
    },
    {
      id: 'lineage',
      label: 'Lineage Planner',
      shortLabel: 'Lineage',
      href: '/tools/lineage-planner',
      icon: 'lineage'
    },
    {
      id: 'team-trials',
      label: 'Team Trials',
      shortLabel: 'Team Trials',
      href: '/competitive/team-trials',
      icon: 'trophy'
    },
    {
      id: 'race-analysis',
      label: 'Race Analysis',
      shortLabel: 'Analysis',
      href: '/competitive/race-analysis',
      icon: 'analysis'
    },
    {
      id: 'skill-explorer',
      label: 'Skill Explorer',
      shortLabel: 'Skills',
      href: '/tools/skill-explorer',
      icon: 'search'
    },
    {
      id: 'database',
      label: 'Database',
      shortLabel: 'Database',
      href: accountId ? `/database?trainer_id=${encodeURIComponent(accountId)}` : '/database',
      icon: 'database'
    },
    {
      id: 'statistics',
      label: 'Team Trials Stats',
      shortLabel: 'TT Stats',
      href: '/tools/statistics',
      icon: 'chart'
    },
    {
      id: 'timeline',
      label: 'Event Timeline',
      shortLabel: 'Timeline',
      href: '/timeline',
      icon: 'timeline'
    },
    {
      id: 'gacha-sim',
      label: 'Gacha Simulator',
      shortLabel: 'Gacha',
      href: '/tools/gacha-simulator',
      icon: 'dice'
    },
    {
      id: 'master-data',
      label: 'Master Data',
      shortLabel: 'Master',
      href: '/tools/master-data',
      icon: 'tools'
    }
  ]);
</script>

<section
  class="integrations-card"
  class:compact
  aria-label="uma.moe integrations"
>
  <header class="integrations-head">
    <h3>uma.moe Integrations</h3>
    <Button
      variant="ghost"
      size="sm"
      href={accountId ? `/profile/${accountId}` : '/settings'}
    >
      {accountId ? 'Open Profile' : 'Account Settings'}
    </Button>
  </header>

  <div class="integrations-grid">
    {#each links as item (item.id)}
      <a
        class="integration-tile"
        href={item.href}
        data-preload="hover"
      >
        <Icon
          name={item.icon}
          size={15}
        />
        <span class="label-full">{item.label}</span>
        <span class="label-short">{item.shortLabel}</span>
      </a>
    {/each}
  </div>
</section>

<style>
  .integrations-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
    container-type: inline-size;
  }

  .integrations-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .integrations-head h3 {
    margin: 0;
    font-size: var(--font-md);
    white-space: nowrap;
  }

  .integrations-grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--space-2);
  }

  .compact .integrations-grid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .integration-tile {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 36px;
    padding: 0 10px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    color: var(--color-text);
    font-size: var(--font-xs);
    font-weight: 650;
    text-decoration: none;
    white-space: nowrap;
    overflow: hidden;
    transition:
      border-color var(--duration-fast),
      background-color var(--duration-fast);
  }

  .integration-tile:hover {
    border-color: var(--border-secondary);
    background: var(--surface-3);
  }

  .integration-tile :global(svg) {
    flex: none;
    color: var(--color-accent);
  }

  .label-full,
  .label-short {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .label-short {
    display: none;
  }

  @container (max-width: 680px) {
    .integrations-card {
      padding: var(--space-3);
    }

    .integrations-grid,
    .compact .integrations-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }

    .label-full {
      display: none;
    }

    .label-short {
      display: inline;
    }
  }

  @container (max-width: 440px) {
    .integrations-grid,
    .compact .integrations-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
</style>
