<script lang="ts">
  import { authReady, recordsAccess } from '@/services/auth/auth-state';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import { router } from './router';
  import { routeDefinitionForPath } from './route-manifest';
  import RouteLoadErrorPage from './RouteLoadErrorPage.svelte';
  import { afterPagePaint } from './after-page-paint';
  import { withPageRequest } from '@/services/http/page-request';

  const loadAccessPage = () => import('./RecordsAccessPage.svelte');
  const blocked = $derived(router.route.meta.records && !$recordsAccess);
  const loader = $derived(blocked ? loadAccessPage : router.route.meta.loadPage!);

  // Query changes keep the existing page and its local state mounted.
  const page = $derived(
    withPageRequest(() =>
      Promise.all([loader(), afterPagePaint()]).then(([module]) => module)
    ).catch((error) => {
      window.dispatchEvent(new CustomEvent('umamoe:module-error', { detail: error }));
      throw error;
    })
  );

  const definition = $derived(routeDefinitionForPath(router.route.pathname));
  // A detail page (one club, one trainer) would flash its section's title before its own header.
  const pageDefinition = $derived(
    definition?.path === router.route.pathname ? definition : undefined
  );

  const titles: Record<string, string> = {
    clubs: 'Club Leaderboard',
    rankings: 'Trainer Rankings',
    activity: 'Top 100 Club Activity Reports',
    statistics: 'Team Stadium',
    settings: 'Account Settings',
    privacy: 'Privacy Policy',
    tools: 'Tools & Calculators'
  };

  const title = $derived(titles[pageDefinition?.id ?? ''] ?? pageDefinition?.title ?? 'Page');
</script>

{#snippet pendingContent()}
  <div
    class="pending-content"
    aria-busy="true"
    aria-label={`${title} content`}
  >
    <Spinner
      centered
      label={'Loading ' + title + '…'}
    />
  </div>
{/snippet}

{#if blocked && !$authReady}
  {@render pendingContent()}
{:else}
  {#key loader}
    {#await page}
      {#if !blocked && pageDefinition}
        <AppPage
          routeId={pageDefinition.id}
          {title}
          description={pageDefinition.description}
          width={pageDefinition.width ?? 'normal'}
          adsActive={false}
        >
          {@render pendingContent()}
        </AppPage>
      {:else}
        {@render pendingContent()}
      {/if}
    {:then module}
      <module.default />
    {:catch}
      <RouteLoadErrorPage />
    {/await}
  {/key}
{/if}

<style>
  .pending-content {
    min-height: 55dvh;
    display: grid;
    place-items: center;
  }
</style>
