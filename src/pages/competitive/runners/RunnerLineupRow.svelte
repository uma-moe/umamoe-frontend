<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { RaceRunner } from '@/lib/race/capture/race-capture-parser';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import StatStrip from '@/components/game/StatStrip.svelte';
  import { identity, stats } from '../analysis-view';
  import SkillPoints, { LEARNED_SKILL_POINTS_NOTE } from '@/components/game/SkillPoints.svelte';

  let {
    runner,
    outfit,
    style,
    color,
    showStats = true,
    layout = 'inline',
    rating,
    sp,
    metadata
  }: {
    runner: RaceRunner;
    outfit?: string;
    style?: string;
    color?: string;
    showStats?: boolean;
    layout?: 'inline' | 'team';
    rating?: number | null;
    sp?: number | null;
    metadata?: Snippet;
  } = $props();

  const summary = $derived(identity(runner));
  const score = $derived(rating != null && Number.isFinite(rating) && rating >= 0 ? rating : null);
</script>

<div
  class="lineup-row"
  class:compact={!showStats}
  class:team={layout === 'team'}
  class:rated={rating !== undefined}
>
  <Artwork
    src={summary.image}
    alt=""
    size="sm"
  />
  {#if rating !== undefined}
    <div class="member-rating">
      {#if score !== null}
        <RankBadge
          {score}
          size="sm"
        />
        <span>{score.toLocaleString('en-US')}</span>
      {:else}
        <span aria-label="Rating unavailable">-</span>
      {/if}
    </div>
  {/if}
  <div class="member-content">
    <div class="member-line">
      <h3 title={runner.name}>{runner.name}</h3>
      {#if showStats}
        <div class="member-stats">
          <StatStrip
            items={stats(runner)}
            presentation="values"
            compact
            label={runner.name + ' build stats'}
          />
        </div>
      {/if}
    </div>
    <div class="member-meta">
      <small>
        {#if outfit}
          <span
            class="outfit"
            title={outfit}
          >
            {outfit}
          </span>
        {/if}
        <span style:color>{style ?? summary.detail}</span>
      </small>
      {#if sp !== undefined || metadata}
        <div class="member-results">
          {#if sp !== undefined}
            <SkillPoints
              value={sp}
              note={LEARNED_SKILL_POINTS_NOTE}
            />
          {/if}
          {@render metadata?.()}
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  @import './runner-lineup-row.css';
</style>
