<script lang="ts">
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { CollectionSection } from '../records/profile-navigation';
  import ProfileRoster from './ProfileRoster.svelte';
  import ProfileScouts from './pulls/ProfileScouts.svelte';
  import ProfileHistory from './ProfileHistory.svelte';

  let {
    accountId,
    mode,
    characters
  }: {
    accountId: string;
    mode: CollectionSection;
    characters: ReadonlyMap<number, CharacterData>;
  } = $props();
</script>

{#if mode === 'runs' || mode === 'replays'}
  {#key mode}
    <ProfileHistory
      {characters}
      {accountId}
      {mode}
    />
  {/key}
{:else if mode === 'scouts'}
  <ProfileScouts
    {accountId}
    {characters}
  />
{:else}
  <ProfileRoster
    {accountId}
    {characters}
    supports={mode === 'supports'}
  />
{/if}
