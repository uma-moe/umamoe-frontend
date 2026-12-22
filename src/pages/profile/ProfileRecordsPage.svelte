<script lang="ts">
  import { router } from '@/routes/router';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import ProfileShell from './ProfileShell.svelte';
  import { profileSection } from './records/profile-navigation';
  import ProfileAwards from './awards/ProfileAwards.svelte';
  import ProfileResults from './results/ProfileResults.svelte';
  import ProfileCollection from './collection/ProfileCollection.svelte';

  const accountId = $derived(router.route.params.accountId || '');
  const section = $derived(profileSection(router.route.pathname));
  const eventId = $derived(Number(router.route.search.event));
</script>

<svelte:head>
  <title>{section.label} / Trainer {accountId} / uma.moe</title>
  <meta
    name="robots"
    content="noindex"
  />
</svelte:head>

<ProfileShell
  {accountId}
  current={section}
>
  {#snippet children(context)}
    <!-- Visibility updates must not restart requests that depend on the character map. -->
    {@const characters = context.characters}
    {#if section.group === 'collection' && !context.ownershipReady}
      <Spinner
        centered
        label="Checking linked trainer"
      />
    {:else if section.group === 'collection' && !context.isOwner}
      <EmptyState
        title="Private collection"
        icon="lock"
        description="Only the verified owner of this trainer account can view these records."
      >
        {#snippet actions()}
          <Button
            size="sm"
            variant="secondary"
            href="/settings"
          >
            Linked accounts
          </Button>
        {/snippet}
      </EmptyState>
    {:else}
      {#key accountId}
        {#if section.group === 'awards'}
          <ProfileAwards
            {accountId}
            section={section.id}
            {characters}
          />
        {:else if section.group === 'results'}
          <ProfileResults
            isOwner={context.isOwner}
            {accountId}
            mode={section.id}
            initialEventId={Number.isSafeInteger(eventId) && eventId > 0 ? eventId : undefined}
            profile={context.profile}
            {characters}
          />
        {:else}
          <ProfileCollection
            {accountId}
            mode={section.id}
            {characters}
          />
        {/if}
      {/key}
    {/if}
  {/snippet}
</ProfileShell>
