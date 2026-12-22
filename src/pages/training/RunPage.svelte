<script lang="ts">
  import LogsNavigation from '@/pages/logs/LogsNavigation.svelte';
  import { loadTrainingCatalog } from '@/lib/game-data/training-catalog';

  import { router } from '@/routes/router';
  import { authReady, authUser } from '@/services/auth/auth-state';
  import { authRepository } from '@/services/auth/auth-repository';
  import { HttpError } from '@/services/http/http-client';
  import SourcePage from '@/layouts/SourcePage.svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import { loadCharacters } from '@/lib/game-data/characters';
  import { loadSkills } from '@/lib/game-data/skills/skills';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import { companionRepository } from '@/pages/companion/companion-repository';
  import { buildDetailFromShared } from './run-links';
  import { comparisonPath, finalStats, logKey } from './logs/log-repository';
  import { effectiveSp, finalSkillIds } from './report/effective-sp';
  import RunSharing from './RunSharing.svelte';
  import RunAnalysisView from './RunAnalysisView.svelte';

  type Target =
    { kind: 'shared'; shareId: string } | { kind: 'owner'; accountId: string; runId: string };
  let attempt = $state(0);
  const target = $derived.by((): Target => {
    const params = router.route.params;
    if (params.shareId) return { kind: 'shared', shareId: params.shareId };
    return { kind: 'owner', accountId: params.accountId ?? '', runId: params.runId ?? '' };
  });
  const request = $derived.by(() => {
    attempt;
    if (target.kind === 'owner' && !$authReady) return null;
    return load(target, target.kind === 'owner' ? $authUser?.id : undefined);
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
        ? companionRepository.getRunDetail(route.accountId, route.runId, true)
        : companionRepository.getPublicRunShare(route.shareId, true).then(buildDetailFromShared);
    const [run, characters, skills, cards, training] = await Promise.all([
      record,
      loadCharacters(),
      loadSkills(),
      loadSupportCards(),
      loadTrainingCatalog()
    ]);

    return {
      kind: 'run' as const,
      run,
      characters,
      training,
      skills,
      supportCards: new Map(cards.map((card) => [Number(card.id), card]))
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
            <div class="sharing">
              {#if target.kind === 'owner'}
                <Button
                  size="sm"
                  variant="ghost"
                  icon="arrow-left"
                  href={router.route.search.from === 'companion'
                    ? '/companion/runs'
                    : '/profile/' + target.accountId + '/runs'}
                >
                  Training runs
                </Button>
              {/if}
              <h2>{target.kind === 'owner' ? 'Run details' : 'Shared run'}</h2>
              <Button
                size="sm"
                variant="ghost"
                linkState={JSON.stringify({
                  finalStats: finalStats(result.run.final_stats),
                  effectiveSp: effectiveSp(
                    result.skills,
                    finalSkillIds(result.run.summary_metrics?.final_skill_ids)
                  )
                })}
                href={'/training?view=statistics&region=' +
                  encodeURIComponent(result.run.region) +
                  '&mode=' +
                  encodeURIComponent(result.run.run_mode) +
                  '&scenario=' +
                  Number(result.run.scenario_id) +
                  (result.run.card_id ? '&card=' + result.run.card_id : '') +
                  (result.run.rank_score ? '&rating=' + result.run.rank_score : '')}
              >
                Global analytics
              </Button>
              {#if result.run.has_turn_log}
                {@const key =
                  target.kind === 'owner'
                    ? logKey({ kind: 'owner', account: target.accountId, run: target.runId })
                    : logKey({ kind: 'shared', share: target.shareId })}
                <Button
                  size="sm"
                  variant="secondary"
                  href={comparisonPath(key)}
                  icon="chart"
                >
                  Compare
                </Button>
              {/if}
              {#if target.kind === 'owner'}
                <RunSharing
                  run={result.run}
                  updated={() => attempt++}
                />
              {/if}
            </div>
            <RunAnalysisView
              fullReport
              training={result.training}
              run={result.run}
              characters={result.characters}
              skills={result.skills}
              supportCards={result.supportCards}
              sharedView={target.kind === 'shared'}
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
