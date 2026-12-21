<script lang="ts">
  import type { ActivityScore } from '@/lib/activity/activity-types';
  import { buildEvidenceGroups, buildScoreInsights, viewerFlags } from '@/lib/activity/activity';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import ActivityInsights from './ActivityInsights.svelte';

  let { score }: { score: ActivityScore } = $props();

  const evidenceGroups = $derived(buildEvidenceGroups(score.evidence?.reasons ?? []));
  const scoreInsights = $derived(buildScoreInsights(score));
  const flags = $derived(viewerFlags(score));
</script>

<section class="detail-section">
  <header class="section-heading">
    <h3>Why this account received this score</h3>
  </header>

  {#if score.evidence?.summary}
    <p class="summary">{score.evidence.summary}</p>
  {/if}

  {#each evidenceGroups as group, index (group.key)}
    <div class="evidence-group">
      <Disclosure
        id={`activity-${group.key}`}
        title={group.label}
        open={index === 0}
        compact
      >
        {#snippet heading()}
          <strong>{group.label}</strong>
          <span class="signal-count">
            {group.reasons.length}
            {group.reasons.length === 1 ? 'signal' : 'signals'}
          </span>
          <span class="signal-labels">
            {group.reasons.map((reason) => reason.label).join(', ')}
          </span>
        {/snippet}
        {#each group.reasons as reason}
          <article>
            <header>
              <h4>{reason.label}</h4>
              <span>{reason.confidence} confidence</span>
            </header>
            <strong>{reason.display_value}</strong>
            <p>{reason.message}</p>
            {#if reason.caveat}
              <small>{reason.caveat}</small>
            {/if}
          </article>
        {/each}
      </Disclosure>
    </div>
  {:else}
    {#if !score.evidence?.summary}
      <p class="summary">No unusual activity signals recorded.</p>
    {/if}
  {/each}
</section>

<section class="detail-section">
  <header class="section-heading">
    <h3>Score inputs</h3>
    {#if flags.length}
      <span class="flags">{flags.join(', ')}</span>
    {/if}
  </header>
  <ActivityInsights groups={scoreInsights} />
</section>

<style>
  @import './activity-section.css';
  @import './activity-report-signals.css';
</style>
