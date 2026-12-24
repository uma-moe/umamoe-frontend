<script lang="ts">
  import Artwork from '@/components/game/Artwork.svelte';
  import { characterIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { LiveIdleTrainingPayload } from '../companion-live-state';
  import { formatTimeLeft, idleTrainingStatus } from './idle-training';

  interface Props {
    training: LiveIdleTrainingPayload;
    characters: ReadonlyMap<number, CharacterData>;
  }

  let { training, characters }: Props = $props();

  let nowSeconds = $state(currentSeconds());

  const status = $derived(idleTrainingStatus(training, nowSeconds));
  const isRunning = $derived(status?.kind === 'running');
  const catalogName = $derived(
    training.cardId === null ? undefined : characters.get(training.cardId)?.name
  );
  const traineeName = $derived(catalogName || training.traineeName || 'Unknown trainee');
  const icon = $derived(training.charaId === null ? undefined : characterIcon(training.charaId));
  const portrait = $derived(training.cardId === null ? icon : umaPortrait(training.cardId));

  function currentSeconds(): number {
    return Math.floor(Date.now() / 1000);
  }

  $effect(() => {
    if (!isRunning) return;

    nowSeconds = currentSeconds();
    const timer = setInterval(() => {
      nowSeconds = currentSeconds();
    }, 1000);

    return () => clearInterval(timer);
  });
</script>

{#if status}
  <section
    class="idle-training"
    aria-label="Independent Training"
  >
    <Artwork
      src={portrait}
      fallbackSrc={icon}
      alt=""
      size="md"
      shape="circle"
    />
    <div class="trainee">
      <h3 title={traineeName}>{traineeName}</h3>
      <span>Independent Training</span>
    </div>
    {#if status.kind === 'running'}
      <strong>{formatTimeLeft(status.secondsLeft)} left</strong>
    {:else}
      <strong class="ready">Ready to collect</strong>
    {/if}
  </section>
{/if}

<style>
  .idle-training {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--plan-padding);
    background: var(--card-surface-bg);
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--card-surface-shadow);
  }

  .trainee {
    flex: 1;
    min-width: 0;
    display: grid;
  }

  h3 {
    margin: 0;
    overflow: hidden;
    font-size: var(--font-lg);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  span {
    color: var(--text-secondary);
  }

  strong {
    flex: none;
    font-variant-numeric: tabular-nums;
  }

  .ready {
    color: var(--color-success);
  }
</style>
