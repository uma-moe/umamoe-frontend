<script lang="ts">
  import Tabs from '@/components/navigation/Tabs.svelte';
  import Menu from '@/components/navigation/Menu.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { router } from '@/routes/router';
  import { profileGroups, sectionLinks, type ProfileSection } from './profile-navigation';

  interface Props {
    accountId: string;
    isOwner: boolean;
    section?: ProfileSection;
  }

  let { accountId, isOwner, section }: Props = $props();
  let width = $state(0);
  const groups = $derived(profileGroups(accountId, isOwner));
  const links = $derived([
    { id: 'overview', label: 'Overview', href: '/profile/' + accountId, icon: 'user' as const },
    ...groups
  ]);
  const active = $derived(groups.find((group) => group.id === section?.group));
  const luck = $derived(section?.id === 'runs' && router.route.search.view === 'luck');
  const shortcuts = $derived(
    groups.flatMap((group, groupIndex) =>
      sectionLinks(accountId, group.id).map((link, index) => ({
        ...link,
        separator: groupIndex > 0 && index === 0
      }))
    )
  );
  const tracking = $derived(
    isOwner && (section?.id === 'cm' || section?.id === 'loh')
      ? {
          id: 'current',
          label: 'My event',
          icon: 'activity' as const,
          href: '/logs/' + section.id + '/current?trainer=' + accountId
        }
      : undefined
  );
  const destinations = $derived({
    results: {
      id: 'logs',
      label: 'Community logs',
      href: section?.id === 'loh' ? '/logs/loh' : '/logs/cm',
      icon: 'activity'
    },
    awards: { id: 'rankings', label: 'Rankings', href: '/rankings/achievements', icon: 'rankings' },
    collection: { id: 'training', label: 'Training logs', href: '/training', icon: 'chart' }
  } as const);
</script>

<div
  class="profile-tabs"
  data-profile-tabs
  bind:clientWidth={width}
>
  {#if section && active}
    {@const related = destinations[active.id]}
    {@const showLink = width >= 640}
    {@const showTracker = tracking && width >= 980}
    {@const menuLinks =
      tracking && !showTracker ? [...links, { ...tracking, separator: true }] : links}
    {@const short = width < 780}
    {@const small = width < 320 || (active.id === 'collection' && width < 450)}
    <Menu
      label={active.label}
      ariaLabel={'Profile section, ' + active.label}
      icon={small ? 'menu' : active.icon}
      iconOnly={small}
      items={showLink ? menuLinks : [...menuLinks, { ...related, separator: !tracking }]}
    />
    <Tabs
      label="Record categories"
      items={sectionLinks(accountId, active.id, short)}
      value={luck ? 'luck' : section.id}
      compact={short}
    />
    {#if showTracker && tracking}
      <Button
        variant="secondary"
        size="sm"
        href={tracking.href}
        icon={tracking.icon}
      >
        My event
      </Button>
    {/if}
    {#if showLink}
      <Button
        size="sm"
        variant="secondary"
        icon={related.icon}
        title={related.label}
        ariaLabel={related.label}
        href={related.href}
      >
        {#if width >= 820}{related.label}{/if}
      </Button>
    {/if}
  {:else}
    <Tabs
      label="Trainer profile sections"
      items={links}
      value="overview"
    />
    <Menu
      label="Jump to"
      icon="compass"
      iconOnly={width < 560}
      items={shortcuts}
    />
  {/if}
</div>

<style>
  @import './profile-directory.css';
</style>
