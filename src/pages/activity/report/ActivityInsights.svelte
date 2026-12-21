<script lang="ts">
  import type { InsightGroup } from '@/lib/activity/activity-types';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';

  let { groups }: { groups: InsightGroup[] } = $props();
</script>

<div
  class="insight-grid"
  class:three={groups.length === 3}
>
  {#each groups as group}
    <article>
      <header>
        <h4>{group.title}</h4>
        <InspectPopover
          label={`About ${group.title}`}
          openOnHover
        >
          {#snippet trigger()}
            <InfoIcon />
          {/snippet}
          <p>{group.description}</p>
          {#each group.metrics as metric}
            {#if metric.hint}
              <p>
                <strong>{metric.label}</strong>
                {metric.hint}
              </p>
            {/if}
          {/each}
        </InspectPopover>
      </header>
      <dl>
        {#each group.metrics as metric}
          <div>
            <dt>{metric.label}</dt>
            <dd>{metric.value}</dd>
          </div>
        {/each}
      </dl>
    </article>
  {/each}
</div>

<style>
  @import '../activity-metrics.css';
  @import './activity-insights.css';
</style>
