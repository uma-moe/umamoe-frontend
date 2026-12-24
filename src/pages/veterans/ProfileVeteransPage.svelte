<script lang="ts">
  import { router } from '@/routes/router';
  import ProfileShell from '@/pages/profile/ProfileShell.svelte';
  import ProfileVeteransRoster from '@/pages/profile/veterans/ProfileVeteransRoster.svelte';

  const accountId = $derived(router.route.params.accountId || '');
</script>

<svelte:head>
  <meta
    name="description"
    content="Shared veteran roster."
  />
</svelte:head>

<ProfileShell
  {accountId}
  current="veterans"
>
  {#snippet children(context)}
    <ProfileVeteransRoster
      {accountId}
      profile={context.profile}
      characters={context.characters}
      isOwner={context.isOwner}
    />
  {/snippet}
</ProfileShell>
