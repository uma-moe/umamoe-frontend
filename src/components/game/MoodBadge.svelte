<script lang="ts">
  import { moodIcon } from '@/lib/game-assets/art-links';
  import type { MoodName } from '@/lib/race/replay/race-display';

  interface Props {
    /** Game mood value: 1 Awful, 2 Bad, 3 Normal, 4 Good, 5 Great. */
    mood: number;
    compact?: boolean;
  }

  let { mood, compact = false }: Props = $props();

  const MOOD_NAMES: Record<number, MoodName> = {
    1: 'Awful',
    2: 'Bad',
    3: 'Normal',
    4: 'Good',
    5: 'Great'
  };

  const name = $derived<MoodName>(MOOD_NAMES[mood] ?? 'Normal');
  const iconSrc = $derived(moodIcon(name));
  let iconFailed = $state(false);

  $effect(() => {
    iconSrc;
    iconFailed = false;
  });
</script>

<span
  class="mood-pill"
  class:compact
  title={`Mood: ${name}`}
>
  {#if !iconFailed}
    <img
      src={iconSrc}
      alt=""
      decoding="async"
      onerror={() => (iconFailed = true)}
    />
  {/if}
  <span>{name}</span>
</span>

<style>
  .mood-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 26px;
    padding: 2px 9px 2px 5px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--color-text);
    font-size: var(--font-xs);
    font-weight: 700;
    white-space: nowrap;
  }

  .mood-pill.compact {
    min-height: 22px;
    padding: 1px 7px 1px 4px;
  }

  img {
    width: 18px;
    height: 18px;
    flex: none;
    object-fit: contain;
  }

  .compact img {
    width: 15px;
    height: 15px;
  }
</style>
