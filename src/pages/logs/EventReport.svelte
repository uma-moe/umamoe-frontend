<script lang="ts">
  import { router } from '@/routes/router';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { loadCharacters } from '@/lib/game-data/characters';
  import { profileRepository } from '@/pages/profile/profile-repository';
  import RecordError from '@/pages/profile/records/RecordError.svelte';
  import ProfileResults from '@/pages/profile/results/ProfileResults.svelte';
  import type { Competition } from './competition';

  let { kind, accountId, eventId }: { kind: Competition; accountId: string; eventId: string } =
    $props();
  let retry = $state(0);
  const event = $derived(Number(eventId));
  const filter = $derived(
    '?event=' + event + (kind === 'cm' && router.route.search.region === 'jp' ? '&region=jp' : '')
  );
  const request = $derived.by(() => {
    retry;
    if (!/^\d{1,20}$/.test(accountId) || !/^[1-9]\d{0,9}$/.test(eventId)) return null;

    return Promise.all([profileRepository.loadCurrent(accountId), loadCharacters()]);
  });
</script>

{#if request}
  {#await request}
    <Spinner
      centered
      label="Loading trainer"
    />
  {:then [profile, characters]}
    <div class="trainer">
      <Artwork
        src={profile.inheritance?.main_parent_id
          ? umaPortrait(profile.inheritance.main_parent_id)
          : undefined}
        alt=""
        size="md"
        shape="circle"
      />
      <div class="identity">
        <h2 title={profile.trainer.name}>{profile.trainer.name || 'Trainer ' + accountId}</h2>
        <small>{accountId.replace(/(\d{3})(?=\d)/g, '$1 ')}</small>
      </div>
      <Button
        size="sm"
        variant="ghost"
        href={'/logs/' + kind + filter}
        icon="arrow-left"
      >
        Same event
      </Button>
      <Button
        size="sm"
        variant="secondary"
        icon="user"
        href={'/profile/' + accountId + '/' + kind + filter}
      >
        Profile
      </Button>
    </div>
    <ProfileResults
      mode={kind}
      {profile}
      {accountId}
      {characters}
      isOwner={false}
      reportEventId={event}
    />
  {:catch error}
    <RecordError
      {error}
      retry={() => retry++}
    />
  {/await}
{:else}
  <EmptyState
    title="Invalid report"
    description="Choose a report from the community logs."
    icon="warning"
  />
{/if}

<style>
  .trainer {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  .identity {
    margin-right: auto;
    min-width: 0;
  }
  small {
    color: var(--color-text-muted);
    font-size: var(--font-xs);
  }
  h2 {
    margin: 0;
    font-size: var(--font-lg);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @container (max-width: 470px) {
    .trainer {
      gap: var(--space-1);
    }
    .trainer :global(.ui-button) {
      padding-inline: var(--space-1);
      font-size: var(--font-xs);
    }
    h2 {
      font-size: var(--font-md);
    }
    small {
      display: none;
    }
  }
  .trainer :global(.ui-button) {
    flex-shrink: 0;
    min-height: var(--control-height);
  }
</style>
