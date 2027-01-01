<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import AppPage from '@/layouts/AppPage.svelte';
  import { loadCharacters } from '@/lib/game-data/characters';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import { router } from '@/routes/router';
  import { completion } from '@/pages/training/logs/completion';
  import RecordedReplay from '../RecordedReplay.svelte';
  import { RaceLauncher } from '../race-launcher.svelte';
  import {
    careerRaceMetaParts,
    careerRaceSimNotice,
    careerRaceTitle,
    describeCareerRaceLoadError,
    fetchSharedCareerRace,
    loadCareerRaceNames
  } from './career-races';

  const launcher = new RaceLauncher();
  let attempt = $state(0);
  let loaded = $state.raw<{ key: string; captures: ParsedRaceCapture[] } | null>(null);

  const requestKey = $derived(
    `${router.route.params.setId ?? ''}:${router.route.params.replayId ?? ''}:${attempt}`
  );
  const readyCaptures = $derived(loaded?.key === requestKey ? loaded.captures : []);

  const request = $derived.by(() => {
    attempt;
    const setId = router.route.params.setId ?? '';
    const replayId = router.route.params.replayId ?? '';
    return load(setId, replayId, getAbortSignal());
  });

  async function load(setId: string, replayId: string, signal: AbortSignal) {
    const [shared, characters, raceNames] = await Promise.all([
      fetchSharedCareerRace(setId, replayId, signal),
      loadCharacters(),
      loadCareerRaceNames()
    ]);

    return { shared, characters, raceNames };
  }

  function openInRaceAnalysis() {
    if (!readyCaptures.length) return;
    const captures = readyCaptures;
    void launcher.open(async () => captures);
  }
</script>

<svelte:head>
  <title>Shared career race - uma.moe</title>
  <meta
    name="robots"
    content="noindex"
  />
</svelte:head>

<AppPage
  routeId="race-analysis"
  title="Shared career race"
  width="wide"
  adsEnabled={false}
  heading={false}
>
  {#await request}
    <Spinner
      centered
      label="Loading shared career race"
    />
  {:then result}
    {@const { shared, characters, raceNames } = result}
    {@const title = careerRaceTitle(shared, raceNames)}
    {@const meta = careerRaceMetaParts(shared)}
    {@const recorded = completion(shared.recorded_at)}
    {@const simNotice = careerRaceSimNotice(shared.sim_status)}
    <section
      class="career-race-player"
      aria-label="Shared career race"
    >
      <header class="career-race-player-bar">
        <div class="career-race-player-title">
          <h1 {title}>{title}</h1>
          {#if meta.length || recorded}
            <span class="career-races-meta">
              {[...meta, recorded?.day].filter(Boolean).join(', ')}
            </span>
          {/if}
        </div>
        <div class="career-race-player-actions">
          {#if !shared.redact_trainer && shared.account_id && /^\d{1,20}$/.test(shared.account_id)}
            <Button
              size="sm"
              variant="ghost"
              icon="user"
              href={'/profile/' + shared.account_id + '/runs'}
            >
              Trainer runs
            </Button>
          {/if}
          {#if readyCaptures.length}
            <Button
              size="sm"
              variant="secondary"
              icon="external"
              onclick={openInRaceAnalysis}
            >
              Race Analysis
            </Button>
          {/if}
        </div>
      </header>

      {#if launcher.error}
        <p
          class="career-races-alert"
          role="alert"
        >
          {launcher.error}
        </p>
      {/if}

      {#if simNotice}
        <Banner
          title={simNotice.title}
          tone={simNotice.tone}
          reportable={false}
        >
          {simNotice.message}
        </Banner>
      {/if}

      {#if shared.payload == null}
        {@const display = describeCareerRaceLoadError(null, shared.sim_status)}
        <EmptyState
          compact
          icon={display.icon}
          title={display.title}
          description={display.description}
        >
          {#snippet actions()}
            {#if display.retryable}
              <Button
                size="sm"
                variant="secondary"
                icon="refresh"
                onclick={() => attempt++}
              >
                Retry
              </Button>
            {/if}
          {/snippet}
        </EmptyState>
      {:else}
        {#key shared.replay_id}
          <RecordedReplay
            shared={{ title, payload: shared.payload }}
            {characters}
            hideHeader
            onReady={(captures) => (loaded = { key: requestKey, captures })}
          />
        {/key}
      {/if}
    </section>
  {:catch error}
    {@const display = describeCareerRaceLoadError(error)}
    <EmptyState
      icon={display.icon}
      title={display.title}
      description={display.description}
    >
      {#snippet actions()}
        {#if display.retryable}
          <Button
            size="sm"
            variant="secondary"
            icon="refresh"
            onclick={() => attempt++}
          >
            Retry
          </Button>
        {/if}
      {/snippet}
    </EmptyState>
  {/await}
</AppPage>

<style>
  @import './career-race-player.css';

  .career-race-player-title h1 {
    margin: 0;
    font-size: var(--font-md);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
