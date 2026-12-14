<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import { router } from '@/routes/router';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Icon from '@/components/Icon.svelte';
  import ProfileShell from './ProfileShell.svelte';
  import { profileSection, sectionLinks } from './records/profile-navigation';

  import ProfileAwards from './awards/ProfileAwards.svelte';
  import ProfileResults from './results/ProfileResults.svelte';
  import ProfileCollection from './collection/ProfileCollection.svelte';

  const accountId = $derived(router.route.params.accountId || '');
  const section = $derived(profileSection(router.route.pathname));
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
  current={section.group}
>
  {#snippet children(context)}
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
      {#snippet visibility()}
        {#if section.group === 'collection'}
          <span>
            <Icon
              name="lock"
              size={14}
            />Only you
          </span>
        {:else if context.isOwner && context.visibilityReady}
          {@const hidden =
            context.visibility.profile_hidden ||
            context.visibility.hidden_sections.includes(section.visibility)}
          <Button
            variant="secondary"
            size="sm"
            disabled={context.savingVisibility || context.visibility.profile_hidden}
            ariaLabel={hidden ? 'Hidden' : 'Public'}
            icon={hidden ? 'eye-off' : 'eye'}
            ariaPressed={hidden}
            title={section.group === 'awards'
              ? 'Trophies, titles and missions share visibility'
              : section.label + ' visibility'}
            onclick={() => context.toggleSection(section.visibility)}
          >
            <span class="visibility-label">{hidden ? 'Hidden' : 'Public'}</span>
          </Button>
        {/if}
      {/snippet}
      {#if section.group !== 'awards'}
        <div class="record-nav">
          <Tabs
            items={sectionLinks(accountId, section.group)}
            value={section.id}
            label="Record categories"
            compact
          />
          {@render visibility()}
        </div>
      {/if}
      {#key accountId}
        {#if section.group === 'awards'}
          <Card padding="sm">
            <ProfileAwards
              {visibility}
              {accountId}
              section={section.id}
              characters={context.characters}
            />
          </Card>
        {:else if section.group === 'results'}
          <Card padding="sm">
            <ProfileResults
              isOwner={context.isOwner}
              {accountId}
              mode={section.id}
              profile={context.profile}
              characters={context.characters}
            />
          </Card>
        {:else}
          <ProfileCollection
            {accountId}
            mode={section.id}
            characters={context.characters}
          />
        {/if}
      {/key}
    {/if}
  {/snippet}
</ProfileShell>

<style>
  .record-nav {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    justify-content: space-between;
    margin-bottom: 8px;
    min-width: 0;
  }
  .record-nav :global(.tabs .tab) {
    flex: 1;
    justify-content: center;
  }
  .record-nav :global(.tabs) {
    flex: 1;
    min-width: 0;
  }
  .record-nav > span,
  .record-nav :global(.ui-button) {
    flex-shrink: 0;
  }
  @media (max-width: 410px) {
    .record-nav :global(.tabs .tab) {
      padding-inline: 4px;
    }
  }
  @media (max-width: 375px) {
    .record-nav > span,
    .visibility-label {
      display: none;
    }
    .record-nav :global(.ui-button) {
      padding-inline: 5px;
    }
  }
  span {
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--font-xs);
    color: var(--color-text-muted);
  }
</style>
