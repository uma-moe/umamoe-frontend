<script lang="ts">
  import { router } from '@/routes/router';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import PublicRuns from './records/PublicRuns.svelte';
  import ProfileShell from './ProfileShell.svelte';
  import { profileSection } from './records/profile-navigation';
  import ProfileAwards from './awards/ProfileAwards.svelte';
  import ProfileResults from './results/ProfileResults.svelte';
  import ProfileCollection from './collection/ProfileCollection.svelte';

  const accountId = $derived(router.route.params.accountId || '');
  const section = $derived(profileSection(router.route.pathname, router.route.search.view));
  const eventId = $derived(Number(router.route.search.event));
</script>

<svelte:head>
  <title>{section.label} / Trainer {accountId} / uma.moe</title>
  <meta
    name="robots"
    content="noindex"
  />
</svelte:head>

{#key accountId}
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
      {:else if section.group === 'collection' && !context.isOwner && !context.visibilityReady}
        <Spinner
          centered
          label="Checking profile visibility"
        />
      {:else if section.group === 'collection' && !context.sectionVisible(section.visibility)}
        <EmptyState
          title="Private records"
          icon="lock"
          description="This trainer has hidden this section."
        />
      {:else if section.id === 'runs' && !context.isOwner}
        <PublicRuns {accountId} />
      {:else if section.group === 'awards'}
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
          isOwner={context.isOwner}
          mode={section.id === 'luck' ? 'runs' : section.id}
          {characters}
        />
      {/if}
    {/snippet}
  </ProfileShell>
{/key}
