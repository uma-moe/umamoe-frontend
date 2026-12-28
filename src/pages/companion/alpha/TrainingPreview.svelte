<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { CAREER_STAT_KEYS, CAREER_STAT_LABELS } from '@/components/game/career-types';
  import { statIcon } from '@/lib/game-assets/art-links';
  import { SAMPLE_CAREER_TURN as turn } from '../career/sample-turn';

  const options = CAREER_STAT_KEYS.map((key) => ({
    value: key,
    label: CAREER_STAT_LABELS[key].full,
    short: CAREER_STAT_LABELS[key].short
  }));

  const unavailableIcons = new SvelteSet<string>();
  let selected = $state('speed');
  const offer = $derived(
    turn.facilities.find((item) => CAREER_STAT_KEYS[item.facility] === selected)
  );
</script>

<section aria-label="Sample training">
  <header>
    <h2>Training preview</h2>
    <span>Turn {turn.turn}</span>
  </header>
  <SegmentedControl
    label="Preview training"
    {options}
    bind:value={selected}
  />
  <div
    class="stat-list"
    aria-live="polite"
  >
    {#each CAREER_STAT_KEYS as key, index (key)}
      {@const gain = offer?.gains[index] ?? 0}
      {@const stat = turn.stats[index] ?? 0}
      {@const cap = turn.stat_caps[index] ?? 1200}
      <div
        class="stat"
        style:--stat={`var(--stat-${key})`}
      >
        {#if !unavailableIcons.has(key)}
          <img
            src={statIcon(key)}
            width="20"
            height="20"
            alt=""
            onerror={() => unavailableIcons.add(key)}
          />
        {/if}
        <span>{CAREER_STAT_LABELS[key].full}</span>
        <span
          class="track"
          aria-hidden="true"
        >
          <span style:width={`${(100 * stat) / cap}%`}></span>
          <span
            class="gain"
            style:width={`${(100 * gain) / cap}%`}
          ></span>
        </span>
        <strong>{stat}</strong>
        <strong class="delta">{gain > 0 ? `+${gain}` : ''}</strong>
      </div>
    {/each}
  </div>
  <p>No sign-in or installation needed for the demo.</p>
  <nav aria-label="Career demos">
    <Button
      size="sm"
      href="/companion/career?sample=1"
    >
      Try demo
    </Button>
    <Button
      variant="secondary"
      size="sm"
      href="/companion/career?sample=finish"
      ariaLabel="Skill buying"
    >
      Skills
    </Button>
    <Button
      variant="secondary"
      size="sm"
      href="/companion/career?sample=sparks"
      ariaLabel="Spark reroll"
    >
      Reroll
    </Button>
  </nav>
</section>

<style>
  @import './training-preview.css';
</style>
