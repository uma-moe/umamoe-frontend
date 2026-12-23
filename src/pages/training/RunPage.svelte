<script lang="ts">
  import LogsNavigation from '@/pages/logs/LogsNavigation.svelte';
  import { router } from '@/routes/router';
  import { authReady, authUser } from '@/services/auth/auth-state';
  import { authRepository } from '@/services/auth/auth-repository';
  import { HttpError } from '@/services/http/http-client';
  import SourcePage from '@/layouts/SourcePage.svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import {
    companionRepository,
    type TrainingRunDetail
  } from '@/pages/companion/companion-repository';
  import type { SavedRunShare } from './run-sharing';
  import { buildDetailFromShared } from './run-links';
  import { comparisonPath, finalStats, loadCatalog, logKey } from './logs/log-repository';
  import { effectiveSp, finalSkillIds } from './report/effective-sp';
  import RunSharing from './RunSharing.svelte';
  import RunAnalysisView from './RunAnalysisView.svelte';

  type Target =
    { kind: 'shared'; shareId: string } | { kind: 'owner'; accountId: string; runId: string };
  let attempt = $state(0);
  let saved = $state.raw<{ source: TrainingRunDetail; settings: SavedRunShare }>();
  const target = $derived.by((): Target => {
    const params = router.route.params;
    if (params.shareId) return { kind: 'shared', shareId: params.shareId };
    return { kind: 'owner', accountId: params.accountId ?? '', runId: params.runId ?? '' };
  });
  const request = $derived.by(() => {
    attempt;
    if (!$authReady) return null;
    return load(target, $authUser?.id);
  });

  async function load(route: Target, userId?: string) {
    if (route.kind === 'owner') {
      if (!userId) return { kind: 'private' as const };
      const linked = await authRepository.linkedAccounts();
      if (
        !linked.some(
          (row) => row.account_id === route.accountId && row.verification_status === 'verified'
        )
      )
        return { kind: 'private' as const };
    }

    const record =
      route.kind === 'owner'
        ? companionRepository
            .getRunDetail(route.accountId, route.runId, true)
            .then((run) => ({ run, isOwner: true }))
        : companionRepository
            .getPublicRunShare(route.shareId, true)
            .then((shared) => ({
              run: buildDetailFromShared(shared),
              isOwner: shared.is_owner === true
            }));
    const [{ run, isOwner }, catalog] = await Promise.all([record, loadCatalog()]);

    return {
      kind: 'run' as const,
      run,
      isOwner,
      characters: catalog.characters,
      training: catalog.training,
      skills: catalog.skills,
      supportCards: catalog.supports
    };
  }
</script>

<svelte:head>
  <title>Training run / uma.moe</title>
  <meta
    name="robots"
    content="noindex"
  />
</svelte:head>
<SourcePage
  routeId="profile"
  title="Training run"
  width="wide"
  adsEnabled={false}
>
  <div class="run-page">
    <LogsNavigation current="training" />
    {#if !request}
      <Spinner
        centered
        label="Checking account"
      />
    {:else}
      {#await request}
        <Spinner
          centered
          label="Loading training run"
        />
      {:then result}
        {#if result.kind === 'private'}
          <EmptyState
            title="Private training run"
            icon="lock"
            description="Sign in with the verified trainer account to open this run."
          >
            {#snippet actions()}
              <Button
                size="sm"
                href={$authUser ? '/settings' : '/login'}
              >
                {$authUser ? 'Linked accounts' : 'Sign in'}
              </Button>
            {/snippet}
          </EmptyState>
        {:else}
          {#key result.run}
            {@const run =
              saved?.source === result.run ? { ...result.run, ...saved.settings } : result.run}
            {@const isOwner = result.isOwner}
            {@const ownerAccount = target.kind === 'owner' ? target.accountId : run.account_id}
            <div class="sharing">
              {#if isOwner && /^\d{1,20}$/.test(ownerAccount)}
                <Button
                  size="sm"
                  variant="ghost"
                  icon="arrow-left"
                  href={router.route.search.from === 'companion'
                    ? '/companion/runs'
                    : '/profile/' + ownerAccount + '/runs'}
                >
                  Training runs
                </Button>
              {:else if !run.redact_trainer && /^\d{1,20}$/.test(run.account_id)}
                <Button
                  size="sm"
                  variant="ghost"
                  icon="user"
                  href={'/profile/' + run.account_id + '/runs'}
                >
                  Trainer runs
                </Button>
              {/if}
              <h2>{isOwner ? 'Run details' : 'Shared run'}</h2>
              <Button
                size="sm"
                variant="ghost"
                linkState={JSON.stringify({
                  finalStats: finalStats(run.final_stats),
                  effectiveSp: effectiveSp(
                    result.skills,
                    finalSkillIds(run.summary_metrics?.final_skill_ids)
                  )
                })}
                href={'/training?view=statistics&region=' +
                  encodeURIComponent(run.region) +
                  '&mode=' +
                  encodeURIComponent(run.run_mode) +
                  '&scenario=' +
                  Number(run.scenario_id) +
                  (run.card_id ? '&card=' + run.card_id : '') +
                  (run.rank_score ? '&rating=' + run.rank_score : '')}
              >
                Global analytics
              </Button>
              {#if run.has_turn_log}
                {@const key =
                  isOwner && /^\d{1,20}$/.test(ownerAccount)
                    ? logKey({ kind: 'owner', account: ownerAccount, run: run.run_id })
                    : logKey({
                        kind: 'shared',
                        share: target.kind === 'shared' ? target.shareId : run.run_id
                      })}
                <Button
                  size="sm"
                  variant="secondary"
                  href={comparisonPath(key)}
                  icon="chart"
                >
                  Compare
                </Button>
              {/if}
              {#if isOwner}
                <RunSharing
                  {run}
                  updated={(settings) => (saved = { source: result.run, settings })}
                />
              {/if}
            </div>
            <RunAnalysisView
              fullReport
              training={result.training}
              {run}
              characters={result.characters}
              skills={result.skills}
              supportCards={result.supportCards}
              sharedView={!isOwner}
            />
          {/key}
        {/if}
      {:catch error}
        {#if error instanceof HttpError && [401, 403, 404].includes(error.status)}
          <EmptyState
            icon="lock"
            title="Run unavailable"
            description="This run is private, has been removed or is no longer shared."
          />
        {:else}
          <EmptyState
            icon="warning"
            title="Could not load the training run"
            description="Retry to load the run and its turn history."
          >
            {#snippet actions()}
              <Button
                size="sm"
                variant="secondary"
                onclick={() => attempt++}
              >
                Retry
              </Button>
            {/snippet}
          </EmptyState>
        {/if}
      {/await}
    {/if}
  </div>
</SourcePage>

<style>
  .run-page {
    container-type: inline-size;
    padding: var(--space-3) var(--page-gutter-current);
    min-width: 0;
  }

  .sharing {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-block: var(--space-3) var(--space-2);
    flex-wrap: wrap;
  }
  .sharing :global(.ui-button--sm) {
    min-height: var(--control-height);
  }
  h2 {
    font-size: var(--font-lg);
    margin: 0 auto 0 0;
    white-space: nowrap;
  }
  @container (max-width: 420px) {
    .sharing {
      gap: var(--space-1);
    }
  }
</style>
