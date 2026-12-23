<script lang="ts">
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { CollectionSection } from '../records/profile-navigation';
  import ProfileRoster from './ProfileRoster.svelte';
  import ProfileScouts from './pulls/ProfileScouts.svelte';
  import PublicReplays from './replays/PublicReplays.svelte';
  import LuckComparison from './LuckComparison.svelte';
  import ProfileHistory from './ProfileHistory.svelte';

  let {
    accountId,
    isOwner,
    mode,
    characters
  }: {
    accountId: string;
    isOwner: boolean;
    mode: CollectionSection;
    characters: ReadonlyMap<number, CharacterData>;
  } = $props();
  const viewer = $derived(isOwner ? 'owner' : 'visitor');
</script>

{#if !isOwner && mode === 'runs'}
  <LuckComparison
    {accountId}
    {characters}
    {viewer}
  />
{:else if !isOwner && mode === 'replays'}
  <PublicReplays
    {accountId}
    {characters}
  />
{:else if mode === 'runs' || mode === 'replays'}
  {#key mode}
    <ProfileHistory
      {characters}
      {accountId}
      {mode}
    />
  {/key}
{:else if mode === 'scouts'}
  <ProfileScouts
    {viewer}
    {accountId}
    {characters}
  />
{:else}
  <ProfileRoster
    {viewer}
    {accountId}
    {characters}
    supports={mode === 'supports'}
  />
{/if}
