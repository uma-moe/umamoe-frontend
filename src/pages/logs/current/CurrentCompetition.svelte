<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { activeWorkspace } from '@/lib/workspaces/workspace-state';
  import { authRepository } from '@/services/auth/auth-repository';
  import { authUser } from '@/services/auth/auth-state';
  import { router } from '@/routes/router';
  import type { Competition } from '../competition';
  import EventTracker from './EventTracker.svelte';

  let { kind }: { kind: Competition } = $props();
  let selected = $state('');
  let retry = $state(0);

  const label = $derived(kind === 'cm' ? 'Champions Meeting' : 'League of Heroes');
  const accounts = $derived.by(() => {
    $authUser;
    return authRepository
      .linkedAccounts(retry > 0)
      .then((links) =>
        links
          .filter((link) => link.verification_status === 'verified')
          .map((link) => ({ value: link.account_id, label: link.trainer_name || link.account_id }))
      );
  });
</script>

{#await accounts}
  <Spinner
    centered
    label="Checking linked trainers"
  />
{:then trainers}
  {@const preferred = selected || router.route.search.trainer || $activeWorkspace.accountId}
  {@const trainer = trainers.find((row) => row.value === preferred) ?? trainers[0]}
  <header>
    <h2>My {label}</h2>
    {#if trainer}
      {#if trainers.length > 1}
        <div class="picker">
          <SelectField
            id="current-trainer"
            label="Trainer"
            hideLabel
            options={trainers}
            value={trainer.value}
            onchange={(id) => (selected = id)}
          />
        </div>
      {:else}
        <strong title={trainer.label}>{trainer.label}</strong>
      {/if}
      <Button
        variant="secondary"
        size="sm"
        icon="calendar"
        href={'/profile/' + trainer.value + '/' + kind}
      >
        History
      </Button>
    {:else}
      <Button
        variant="secondary"
        size="sm"
        icon="users"
        href={'/logs/' + kind}
      >
        Community
      </Button>
    {/if}
  </header>
  {#if trainer}
    {#key trainer.value}
      <EventTracker
        accountId={trainer.value}
        {kind}
      />
    {/key}
  {:else}
    <Card padding="sm">
      <EmptyState
        icon="user"
        title="Link a trainer to follow your event"
        description="Your races appear here as Companion syncs them."
      >
        {#snippet actions()}
          <Button
            href="/settings"
            size="sm"
          >
            Link trainer
          </Button>
        {/snippet}
      </EmptyState>
    </Card>
  {/if}
{:catch}
  <EmptyState
    icon="warning"
    title="Could not load linked trainers"
  >
    {#snippet actions()}
      <Button
        size="sm"
        variant="secondary"
        icon="refresh"
        onclick={() => retry++}
      >
        Retry
      </Button>
    {/snippet}
  </EmptyState>
{/await}

<style>
  header {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }
  h2 {
    margin: 0 auto 0 0;
    font-size: var(--font-lg);
  }
  strong {
    font-size: var(--font-sm);
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .picker {
    min-width: 0;
    width: 200px;
  }
  header :global(.ui-button) {
    min-height: var(--control-height);
    padding-inline: var(--space-2);
    flex-shrink: 0;
  }
  @container (max-width:700px) {
    header {
      flex-wrap: wrap;
    }
    h2 {
      font-size: var(--font-md);
    }
    .picker,
    strong {
      flex: 1;
    }
    header :global(.ui-button) {
      padding-inline: var(--space-1);
      font-size: var(--font-xs);
    }
    strong {
      text-align: right;
      margin-right: var(--space-1);
    }
  }
  @container (max-width:350px) {
    h2 {
      width: 100%;
    }
    strong {
      text-align: left;
    }
  }
</style>
