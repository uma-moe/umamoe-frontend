<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import PageFrame from '@/layouts/PageFrame.svelte';
  import { scheduleEntryWhen } from '@/lib/game-data/racing/race-schedule-import';
  import { router } from '@/routes/router';
  import { authRepository } from '@/services/auth/auth-repository';
  import { authUser } from '@/services/auth/auth-state';
  import { raceScheduleRepository, type SharedRaceSchedule } from './race-schedule-repository';

  const shareId = $derived(router.route.params.shareId || '');

  let loading = $state(true);
  let error = $state('');
  let shared = $state<SharedRaceSchedule | null>(null);
  let copyBusy = $state(false);
  let copyNotice = $state('');
  let copyError = $state('');

  $effect(() => {
    const id = shareId;
    if (!id) {
      shared = null;
      loading = false;
      error = 'Missing share link.';
      return;
    }

    let cancelled = false;
    loading = true;
    error = '';
    raceScheduleRepository
      .shared(id)
      .then((result) => {
        if (!cancelled) shared = result;
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          shared = null;
          error = reason instanceof Error ? reason.message : 'Shared race schedule not found.';
        }
      })
      .finally(() => {
        if (!cancelled) loading = false;
      });

    return () => {
      cancelled = true;
    };
  });

  async function copyToMyAccount(): Promise<void> {
    if (!shared || copyBusy) return;
    copyBusy = true;
    copyNotice = '';
    copyError = '';
    try {
      const accounts = await authRepository.linkedAccounts();
      const verified = accounts.find((account) => account.verification_status === 'verified');
      if (!verified) {
        copyError = 'Link and verify a trainer account in Settings first.';
        return;
      }
      await raceScheduleRepository.save(verified.account_id, {
        region: shared.schedule.region ?? 'global',
        name: shared.schedule.name,
        card_id: shared.schedule.card_id,
        scenario_id: shared.schedule.scenario_id,
        style: shared.schedule.style,
        entries: shared.schedule.entries,
        note: shared.schedule.note
      });
      copyNotice = 'Saved to your race schedules.';
    } catch (reason: unknown) {
      copyError = reason instanceof Error ? reason.message : 'Could not copy race schedule.';
    } finally {
      copyBusy = false;
    }
  }
</script>

<svelte:head>
  <title>
    {shared ? `${shared.schedule.name} - Race Schedule` : 'Shared Race Schedule'} - uma.moe
  </title>
</svelte:head>

<PageFrame
  routeId="companion"
  pageTitle="Shared Race Schedule"
  adsEnabled={false}
>
  <div class="shared-schedule-page">
    {#if loading}
      <Spinner
        centered
        minHeight="180px"
        label="Loading race schedule"
      />
    {:else if error || !shared}
      <EmptyState
        icon="calendar"
        title="Race schedule unavailable"
        description={error || 'This shared race schedule could not be found.'}
      >
        {#snippet actions()}
          <Button
            variant="primary"
            size="sm"
            href="/companion/planner"
          >
            Open Career Planner
          </Button>
        {/snippet}
      </EmptyState>
    {:else}
      <section class="shared-schedule-card">
        <header class="shared-schedule-card__head">
          <div>
            <h1>{shared.schedule.name}</h1>
            <p class="shared-schedule-card__meta">
              {shared.schedule.entries.length}
              {shared.schedule.entries.length === 1 ? 'race' : 'races'}
              {#if shared.trainer_name}
                · by {shared.trainer_name}
              {/if}
            </p>
          </div>
          <div class="shared-schedule-card__actions">
            {#if $authUser && !shared.mine}
              <Button
                variant="primary"
                size="sm"
                loading={copyBusy}
                onclick={() => void copyToMyAccount()}
              >
                Copy into my schedules
              </Button>
            {/if}
            <Button
              variant="secondary"
              size="sm"
              href="/companion/planner"
            >
              Open Planner
            </Button>
          </div>
        </header>

        {#if copyNotice}
          <Banner
            title={copyNotice}
            tone="success"
            reportable={false}
          />
        {/if}
        {#if copyError}
          <Banner
            title={copyError}
            tone="danger"
            reportable={false}
          />
        {/if}
        {#if shared.schedule.note}
          <p class="shared-schedule-card__meta">{shared.schedule.note}</p>
        {/if}

        {#if shared.schedule.entries.length === 0}
          <p class="shared-schedule-card__meta">This schedule has no races yet.</p>
        {:else}
          <ol class="shared-schedule-card__list">
            {#each shared.schedule.entries as entry (`${entry.year}:${entry.program_id}`)}
              <li>
                <span class="shared-schedule-card__when">{scheduleEntryWhen(entry)}</span>
                <span class="shared-schedule-card__name">{entry.name}</span>
                <Badge tone="neutral">{entry.grade}</Badge>
              </li>
            {/each}
          </ol>
        {/if}
      </section>
    {/if}
  </div>
</PageFrame>

<style>
  .shared-schedule-page {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .shared-schedule-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-4);
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
  }

  .shared-schedule-card__head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .shared-schedule-card__head h1 {
    margin: 0;
    font-size: var(--font-lg);
  }

  .shared-schedule-card__meta {
    margin: 0;
    font-size: var(--font-sm);
    color: var(--text-muted);
  }

  .shared-schedule-card__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .shared-schedule-card__list {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin: 0;
    padding: var(--space-2) 0 0;
    border-top: 1px solid var(--border-subtle);
    list-style: none;
    font-size: var(--font-sm);
  }

  .shared-schedule-card__list li {
    display: grid;
    grid-template-columns: 7.5rem minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2);
  }

  .shared-schedule-card__when {
    font-size: var(--font-xs);
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .shared-schedule-card__name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
