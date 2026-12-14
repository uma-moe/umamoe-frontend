<script lang="ts">
  import { authReady, authUser, recordsAccess } from '@/services/auth/auth-state';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import { router } from './router';
  import { routeDefinitionForPath } from './route-manifest';
  import RouteLoadErrorPage from './RouteLoadErrorPage.svelte';
  import { afterPagePaint } from './after-page-paint';
  import { withPageRequest } from '@/services/http/page-request';

  const loader = $derived(router.route.meta.loadPage!);
  const blocked = $derived(router.route.meta.records && !$recordsAccess);
  // Query changes keep the existing page and its local state mounted.
  const page = $derived(
    blocked
      ? null
      : withPageRequest(() =>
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

{#if blocked}
  {#if !$authReady}
    {@render pendingContent()}
  {:else}
    <AppPage
      routeId="records-access"
      title="Companion beta"
      width="normal"
      adsActive={false}
    >
      <section
        class="access-message"
        aria-label="Companion access"
      >
        {#if $authUser}
          <p>
            Sync once in Companion with an active upload token for this account, then check access
            again.
          </p>
          <div class="access-actions">
            <Button href="/companion/sync">Open Companion sync</Button>
            <Button
              variant="secondary"
              icon="refresh"
              onclick={() => location.reload()}
            >
              Check access
            </Button>
          </div>
        {:else}
          <p>Sign in with the account you use to sync Companion to view trainer records.</p>
          <Button href={'/login?returnTo=' + encodeURIComponent(router.route.pathname)}>
            Sign in
          </Button>
        {/if}
      </section>
    </AppPage>
  {/if}
{:else}
  {#key loader}
    {#await page}
      {#if pageDefinition}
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
      {#if module}
        <module.default />
      {/if}
    {:catch}
      <RouteLoadErrorPage />
    {/await}
  {/key}
{/if}

<style>
  .access-message {
    display: grid;
    justify-items: start;
    gap: 0.75rem;
    max-width: 60ch;
  }

  .access-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .pending-content {
    min-height: 55dvh;
    display: grid;
    place-items: center;
  }
</style>
