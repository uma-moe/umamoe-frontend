<script lang="ts">
  import type { Snippet } from 'svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import type { SkillCostBreakdown } from '../skill-explorer-view';
  import type { SkillEffectDetails } from './skill-effects';

  interface Props {
    name: string;
    image?: string;
    badge?: string;
    description?: string;
    effects: SkillEffectDetails[];
    requirements: string[][];
    spCost?: SkillCostBreakdown;
    metrics?: Snippet;
    efficiency?: Snippet;
    notes?: Snippet;
  }

  let {
    name,
    image,
    badge,
    description,
    effects,
    requirements,
    spCost,
    metrics,
    efficiency,
    notes
  }: Props = $props();

  const NUMBER = /([+−-]?\d+(?:\.\d+)?%?)/;

  // Older catalogs append translations and raw game data to the skill text.
  const summary = $derived(
    description?.split(/EN description:|ID:\s*\d+|Supports \(hint\):|Rarity:/, 1)[0]?.trim()
  );

  const spCostNote = $derived.by(() => {
    if (spCost === undefined) return undefined;
    if (spCost.prerequisite > 0) {
      const origin = spCost.fromBase ? ' via base skill' : '';
      return `${spCost.total} SP total${origin} (${spCost.direct} + ${spCost.prerequisite} prereq), before hint discounts`;
    }
    if (spCost.fromBase) {
      return `${spCost.total} SP via base skill, before hint discounts`;
    }
    return 'Base cost before hint discounts';
  });
</script>

{#snippet numberText(value: string)}
  {#each value.split(NUMBER) as part, index}
    <span class:number={index % 2 === 1}>{part}</span>
  {/each}
{/snippet}

<header>
  {#if image}
    <span
      class="portrait"
      class:character={badge !== undefined}
    >
      <img
        src={image}
        alt=""
      />
      {#if badge}
        <img
          class="badge"
          src={badge}
          alt=""
        />
      {/if}
    </span>
  {/if}
  <div>
    <h3>{name}</h3>
    {#if summary}
      <p>{@render numberText(summary)}</p>
    {/if}
  </div>
</header>

{@render metrics?.()}
<section class="effects">
  <div class="effect-heading">
    <h4>Base effect</h4>
    {#if spCost !== undefined}
      <span class="sp-meta">
        <span class="sp-cost">
          <SkillPoints
            value={spCost.total}
            note={spCostNote}
          />
        </span>
        {@render efficiency?.()}
      </span>
    {/if}
  </div>
  {#each effects as alternative, index (alternative.effects.join('|') + alternative.duration)}
    {#if index > 0}
      <span class="or">or</span>
    {/if}
    <p>{@render numberText(alternative.effects.join(', '))}</p>
    {#if alternative.duration}
      <small>{@render numberText(alternative.duration)}</small>
    {/if}
  {:else}
    <p class="unavailable">No effect data.</p>
  {/each}
</section>

{@render notes?.()}
{#if requirements.length > 0}
  <section class="needs">
    <h4>Needs</h4>
    {#each requirements as alternative, index (alternative.join('|'))}
      {#if index > 0}
        <span class="or">or</span>
      {/if}
      <p>{@render numberText(alternative.join(', '))}</p>
    {/each}
  </section>
{/if}

<style>
  @import './skill-facts.css';
</style>
