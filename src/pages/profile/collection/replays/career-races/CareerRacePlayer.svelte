<script lang="ts">
  import { getAbortSignal } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
  import RecordedReplay from '../RecordedReplay.svelte';
  import { RaceLauncher } from '../race-launcher.svelte';
  import {
    careerRaceMetaParts,
    careerRaceSimNotice,
    describeCareerRaceLoadError,
    fetchCareerRace
  } from './career-races';

  interface Props {
    accountId: string;
    setId: string;
    replayId: string;
    title: string;
    turn?: number | null;
    rank?: number | null;
    shareable?: boolean;
    characters: ReadonlyMap<number, CharacterData>;
    onBack: () => void;
    onShare?: () => void;
  }

  let {
    accountId,
    setId,
    replayId,
    title,
    turn = null,
    rank = null,
    shareable = false,
    characters,
    onBack,
    onShare
  }: Props = $props();

  const launcher = new RaceLauncher();
  let attempt = $state(0);
  let loaded = $state.raw<{ key: string; captures: ParsedRaceCapture[] } | null>(null);

  const requestKey = $derived(`${accountId}:${setId}:${replayId}:${attempt}`);
  const readyCaptures = $derived(loaded?.key === requestKey ? loaded.captures : []);

  const request = $derived.by(() => {
    attempt;
    return fetchCareerRace(accountId, setId, replayId, getAbortSignal());
  });

  function openInRaceAnalysis() {
    if (!readyCaptures.length) return;
    const captures = readyCaptures;
    void launcher.open(async () => captures);
  }
</script>

<section
  class="career-race-player"
  aria-label="Career race replay"
>
  <header class="career-race-player-bar">
    <Button
      size="sm"
      variant="secondary"
      icon="arrow-left"
      onclick={onBack}
    >
      Back to races
    </Button>

    <div class="career-race-player-title">
      <strong {title}>{title}</strong>
      {#await request then detail}
        {@const meta = careerRaceMetaParts({
          turn: detail.turn ?? turn,
          rank: detail.rank ?? rank,
          region: detail.region
        })}
        {#if meta.length}
          <span class="career-races-meta">{meta.join(', ')}</span>
        {/if}
      {:catch}
        {@const meta = careerRaceMetaParts({ turn, rank })}
        {#if meta.length}
          <span class="career-races-meta">{meta.join(', ')}</span>
        {/if}
      {/await}
    </div>

    <div class="career-race-player-actions">
      {#if onShare}
        <Button
          size="sm"
          variant="secondary"
          icon={shareable ? 'copy' : 'share'}
          onclick={onShare}
        >
          {shareable ? 'Copy link' : 'Share'}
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

  {#await request}
    <Spinner
      centered
      minHeight="180px"
      label="Loading career race"
    />
  {:then detail}
    {@const simNotice = careerRaceSimNotice(detail.sim_status)}
    {#if simNotice}
      <Banner
        title={simNotice.title}
        tone={simNotice.tone}
        reportable={false}
      >
        {simNotice.message}
      </Banner>
    {/if}
    {#if detail.payload == null}
      {@const display = describeCareerRaceLoadError(null, detail.sim_status)}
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
      {#key detail.replay_id}
        <RecordedReplay
          shared={{ title, payload: detail.payload }}
          {characters}
          hideHeader
          onReady={(captures) => (loaded = { key: requestKey, captures })}
        />
      {/key}
    {/if}
  {:catch error}
    {@const display = describeCareerRaceLoadError(error)}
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
  {/await}
</section>

<style>
  @import './career-race-player.css';

  .career-race-player-title strong {
    margin: 0;
    font-size: var(--font-md);
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
