<script lang="ts">
  import SourcePage from '@/layouts/SourcePage.svelte';
  import { router } from '@/routes/router';
  import LogsNavigation from './LogsNavigation.svelte';
  import CompetitionFeed from './CompetitionFeed.svelte';
  import CommunityRuns from './CommunityRuns.svelte';
  import CurrentCompetition from './current/CurrentCompetition.svelte';
  import EventReport from './EventReport.svelte';

  const tracking = $derived(router.route.pathname.endsWith('/current'));
  const section = $derived.by(() => {
    if (router.route.pathname.startsWith('/logs/cm')) return 'cm';
    if (router.route.pathname.startsWith('/logs/loh')) return 'loh';
    return 'overview';
  });
  const title = $derived.by(() => {
    if (!tracking) return 'Community logs';
    return section === 'cm' ? 'My Champions Meeting' : 'My League of Heroes';
  });
</script>

<svelte:head>
  <title>{title} / uma.moe</title>
  <meta
    name="robots"
    content="noindex"
  />
</svelte:head>

<SourcePage
  routeId="logs"
  title="Logs"
  width="wide"
  adsEnabled={false}
>
  <div class="logs">
    <LogsNavigation current={section} />
    {#if section === 'overview'}
      <div class="latest">
        <CompetitionFeed
          kind="cm"
          preview
        />
        <CompetitionFeed
          kind="loh"
          preview
        />
      </div>
      <CommunityRuns />
    {:else if tracking}
      {#key section}
        <CurrentCompetition kind={section} />
      {/key}
    {:else if router.route.params.accountId && router.route.params.eventId}
      <EventReport
        kind={section}
        accountId={router.route.params.accountId}
        eventId={router.route.params.eventId}
      />
    {:else}
      {#key section}
        <CompetitionFeed kind={section} />
      {/key}
    {/if}
  </div>
</SourcePage>

<style>
  .logs {
    --control-height: 32px;
    --segmented-compact-height: var(--control-height);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    padding-block: var(--space-3);
    font-variant-numeric: tabular-nums;
    container-type: inline-size;
  }
  .latest {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
  }
  @container app-viewport (min-width: 768px) {
    .logs {
      padding-inline: var(--page-gutter-current);
    }
  }

  @container (max-width: 970px) {
    .latest {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
