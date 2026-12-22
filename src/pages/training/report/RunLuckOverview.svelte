<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import RollPercentile from './RollPercentile.svelte';
  import { grandmasters } from './scenario/grandmasters';
  import { scenarioLuck, type LuckReading } from './run-luck';
  import type { CareerStep } from './turns';

  let {
    readings,
    steps,
    openScenario
  }: {
    readings: LuckReading[];
    steps: CareerStep[];
    openScenario: () => void;
  } = $props();

  const shards = $derived(
    steps.some((step) => step.row.scenario?.tree) ? scenarioLuck(grandmasters(steps)) : []
  );
</script>

{#snippet meters(values: LuckReading[])}
  <dl
    style:--rows={Math.ceil(values.length / 2)}
    style:--wide-rows={Math.ceil(values.length / 4)}
  >
    {#each values as value (value.name)}
      <div>
        <dt>{value.name}</dt>
        <dd>
          <RollPercentile
            value={value.percentile}
            highlight={!value.neutral}
            compact
          />
        </dd>
      </div>
    {/each}
  </dl>
{/snippet}

<Card padding="sm">
  <div
    class="summary"
    class:scenario={shards.length > 0}
  >
    <section aria-label="Run luck">
      <header>
        <h3>Run luck</h3>
        <InspectPopover label="How to read run luck">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <p>
            Each marker shows a percentile for the same set of chances. P50 is typical. P5 is near
            the bottom 5% and P95 is near the top 5%. Tied outcomes count half.
          </p>
          <p>
            Further right means more of the named outcome. Training success rewards fewer failures.
            Off-stat placements and absences show frequency only.
          </p>
          <p>
            These estimates cover the whole career and all stat cards. A dash means the log lacks
            comparable rolls. Filters below narrow only the breakdowns.
          </p>
        </InspectPopover>
      </header>
      {@render meters(readings)}
    </section>
    {#if shards.length}
      <section aria-label="Grandmasters luck">
        <header>
          <h3>Grandmasters</h3>
          <InspectPopover label="How to read Wisdom and shard luck">
            {#snippet trigger()}<InfoIcon />{/snippet}
            <p>
              Wisdom ranks use only 50/50 ties. Shard ranks compare offers against estimated rates
              for the available facilities. A high rank means that color or stat appeared more
              often.
            </p>
          </InspectPopover>
          <Button
            size="sm"
            variant="ghost"
            ariaLabel="View shard and Wisdom luck"
            icon="arrow-right"
            onclick={openScenario}
          >
            Wisdoms
          </Button>
        </header>
        {@render meters(shards)}
      </section>
    {/if}
  </div>
</Card>

<style>
  @import './run-luck.css';
</style>
