<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import { umaOutfitIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { completion } from './completion';
  import type { RunSummary } from './log-repository';

  let {
    run,
    name,
    browseHref,
    clear
  }: {
    run: RunSummary;
    name: string;
    browseHref: string;
    clear: () => void;
  } = $props();

  const date = $derived(completion(run.date));
  const browseLabel = $derived(run.ranking ? 'Find run B' : 'Browse logs');
  const cancelLabel = $derived(run.ranking ? 'Clear run A' : 'Cancel comparison');
</script>

<div class="comparison">
  <Card padding="sm">
    <div class="compare-bar">
      <Artwork
        src={run.card ? umaOutfitIcon(run.card, outfitFrame(run.potentialLevel)) : undefined}
        unframed
        fallbackSrc={run.card ? umaPortrait(run.card) : undefined}
        size="sm"
        alt=""
      />
      <div
        class="first"
        role="status"
      >
        <strong>
          <span>Run A</span>
          {#if run.ranking}
            #{run.ranking.rank}
          {/if}
          {name}
        </strong>
        <small>
          {scenarioLabel(run.scenario) ?? 'Scenario #' + run.scenario}
          {#if run.score != null}
            / {run.score.toLocaleString('en-US')}
          {/if}
          {#if date}
            / {date.day}
          {/if}
        </small>
      </div>
      <strong class="choose">Choose run B</strong>
      <Button
        size="sm"
        variant="secondary"
        href={browseHref}
        icon="search"
        ariaLabel={browseLabel}
        title={browseLabel}
      />
      <Button
        size="sm"
        variant="secondary"
        icon="close"
        ariaLabel={cancelLabel}
        title={cancelLabel}
        onclick={clear}
      />
    </div>
  </Card>
</div>

<style>
  @import './run-selection.css';
</style>
