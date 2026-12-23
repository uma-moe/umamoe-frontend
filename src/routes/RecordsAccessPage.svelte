<script lang="ts">
  import { authUser } from '@/services/auth/auth-state';
  import { router } from './router';
  import Button from '@/components/controls/Button.svelte';
  import AppPage from '@/layouts/AppPage.svelte';
</script>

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
      <Button href={'/login?returnTo=' + encodeURIComponent(router.route.pathname)}>Sign in</Button>
    {/if}
  </section>
</AppPage>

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
</style>
