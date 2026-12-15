<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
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
      {accountId}
      {characters}
      {mode}
    />
  {/key}
{:else if mode === 'scouts'}
  <ProfileScouts
    {accountId}
    {characters}
  />
{:else}
  <Card padding="sm">
    <ProfileRoster
      {accountId}
      {characters}
      supports={mode === 'supports'}
    />
  </Card>
{/if}
