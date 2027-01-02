<script lang="ts">
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import { verifiedTrainerOptions } from '@/lib/profile/trainer-name';
  import { router } from '@/routes/router';
  import { authRepository } from '@/services/auth/auth-repository';
  import { authUser } from '@/services/auth/auth-state';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import { normalizeRegion, type GameRegion } from '@/pages/companion/companion-live-state';
  import CareerPlannerPanel from '@/pages/companion/career/CareerPlannerPanel.svelte';

  const SERVER_SEGMENTS = [
    { value: 'global', label: 'Global' },
    { value: 'jp', label: 'JP' }
  ];

  let region = $state<GameRegion>('global');
  let verifiedAccounts = $state<LinkedAccount[]>([]);
  let selectedAccountId = $state('');
  let accountsError = $state('');

  const accountOptions = $derived(verifiedTrainerOptions(verifiedAccounts));

  $effect(() => {
    const user = $authUser;
    if (!user) {
      verifiedAccounts = [];
      selectedAccountId = '';
      accountsError = '';
      return;
    }

    let cancelled = false;
    accountsError = '';
    void authRepository
      .linkedAccounts()
      .then((accounts) => {
        if (cancelled) return;
        const verified = accounts.filter((account) => account.verification_status === 'verified');
        verifiedAccounts = verified;
        if (!verified.some((account) => account.account_id === selectedAccountId)) {
          selectedAccountId = verified[0]?.account_id ?? '';
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          accountsError =
            reason instanceof Error ? reason.message : 'Could not load linked trainer accounts.';
        }
      });

    return () => {
      cancelled = true;
    };
  });
</script>

<svelte:head>
  <title>Career Setups - uma.moe</title>
  <meta
    name="description"
    content="Manage, sync, and share Umamusume career setups, support decks, skill lists, spark targets, and race schedules"
  />
</svelte:head>

<AppPage
  routeId="setups"
  width="wide"
  title="Career Setups"
  description="Manage, sync, and share career setups, support decks, skill lists, spark targets, and race schedules."
>
  {#snippet actions()}
    <div class="setups-page-controls">
      <SegmentedControl
        label="Game server"
        compact
        options={SERVER_SEGMENTS}
        value={region}
        onchange={(value) => (region = normalizeRegion(value))}
      />
      {#if accountOptions.length > 1}
        <div class="setups-account-picker">
          <SelectField
            id="web-setups-account"
            label="Trainer account"
            hideLabel
            options={accountOptions}
            value={selectedAccountId}
            onchange={(value) => (selectedAccountId = value)}
          />
        </div>
      {/if}
    </div>
  {/snippet}

  {#if accountsError}
    <Banner
      title={accountsError}
      tone="warning"
      reportable={false}
    />
  {/if}

  <div class="web-setups-host">
    <CareerPlannerPanel
      accountId={selectedAccountId}
      isSignedIn={Boolean($authUser)}
      bind:region
      signInHref="/login?returnTo=/tools/setups"
      onOpenSetup={() => router.navigate('/settings')}
    />
  </div>
</AppPage>

<style>
  .setups-page-controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .setups-account-picker {
    min-width: 180px;
  }

  .web-setups-host {
    --companion-control-height: max(32px, calc(var(--font-sm) * 1.7));
    --plan-padding: var(--space-3);
    min-width: 0;
  }
</style>
