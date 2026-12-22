<script lang="ts">
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import SparkItem, { type SparkTone } from '@/components/sparks/SparkItem.svelte';
  import { umaOutfitIcon } from '@/lib/game-assets/art-links';
  import { decodeFactor, watchFactors, factorLoadingState } from '@/lib/game-data/factors/factors';
  import { chanceLabel } from '../rolls';
  import RollPercentile from '../RollPercentile.svelte';
  import type { InheritanceReport } from './inheritance-report.svelte';

  interface Props {
    report: InheritanceReport;
    traineeName: (id: number) => string;
    inspectTurn: (turn: number) => void;
  }

  let { report, traineeName, inspectTurn }: Props = $props();
  const estimate = $derived(report.state.estimate);

  function tone(type: number): SparkTone {
    if (type === 0) return 'blue';
    if (type === 1) return 'pink';
    if (type === 5) return 'green';

    return 'white';
  }

  function sparkLabel(encodedId: number, loading: boolean) {
    const spark = decodeFactor(encodedId);
    if (spark.type >= 0) return spark.name;

    return loading ? 'Loading spark...' : 'Unknown spark';
  }

  const hasEvents = $derived(report.rows.length > 0);
  $effect(() => (hasEvents ? watchFactors() : undefined));
</script>

{#snippet results()}
  {#each report.rows as { event, result } (event.turn)}
    <div class="roll">
      <div class="numbers">
        <Button
          size="sm"
          variant="secondary"
          onclick={() => inspectTurn(event.turn)}
          ariaLabel={'Inspect inheritance at turn ' + event.turn}
        >
          {event.turn === 31 ? 'Classic' : 'Senior'} / T{event.turn}
        </Button>
        <span>
          <b>{event.hits.length}</b>
          activated
          {#if result}
            <small>{result.odds.expected.toFixed(1)} expected</small>
          {/if}
        </span>
        {#if result}
          <span>
            <b>{result.whiteHits}</b>
            white
            <small>{result.whiteOdds.expected.toFixed(1)} expected</small>
          </span>
          <span>
            <b>{chanceLabel(result.odds.tail)}</b>
            <small>Chance of {event.hits.length} or {result.odds.high ? 'more' : 'fewer'}</small>
          </span>
          <div class="percentile">
            <RollPercentile value={result.odds.percentile} />
            <small>Activation luck</small>
          </div>
        {:else if !event.complete}
          <small>Partial event. Odds unavailable.</small>
        {:else if estimate}
          <small>Some sparks could not be matched to the recorded lineage.</small>
        {/if}
      </div>
      <div class="sparks">
        {#each event.hits as hit}
          {@const source = result?.matched.get(hit)}
          {@const spark = decodeFactor(hit.encodedId)}
          <SparkItem
            compact
            name={sparkLabel(hit.encodedId, $factorLoadingState.loading)}
            level={spark.level}
            tone={tone(spark.type)}
            chance={source ? chanceLabel(source.probability) : undefined}
            portrait={source
              ? {
                  image: umaOutfitIcon(source.cardId, outfitFrame(source.potentialLevel)),
                  title: traineeName(source.cardId)
                }
              : undefined}
          />
        {/each}
      </div>
    </div>
  {/each}
{/snippet}

<Card padding="sm">
  <section
    class="inheritance"
    aria-label="Inheritance sparks"
  >
    <header>
      <h3>Inheritance sparks</h3>
      <InspectPopover label="How inheritance luck is calculated">
        {#snippet trigger()}<InfoIcon />{/snippet}
        <p>
          Each parent's and grandparent's spark gets its own chance based on its stars and base
          affinity. The estimate excludes shared G1 wins, which the run does not record.
        </p>
        <p>
          Luck ranks the number of activations against those independent chances. Higher means more
          activations. The percentages on sparks are for one event and appear when the source is
          known.
        </p>
      </InspectPopover>
    </header>
    {#if report.rows.length}
      {@render results()}
      {#if report.state.status === 'loading'}
        <small>Checking lineage...</small>
      {:else if report.state.status === 'error'}
        <div class="notice">
          Lineage data unavailable.
          <Button
            variant="secondary"
            size="sm"
            onclick={report.retry}
          >
            Retry
          </Button>
        </div>
      {:else if estimate}
        <small>Estimated with {estimate.affinity} base affinity. Shared G1 bonuses excluded.</small>
      {:else}
        <small>Odds need both parents, all four grandparents and their recorded sparks.</small>
      {/if}
    {:else}
      <small>
        No inheritance activations recorded. Parent sparks alone cannot confirm which ones
        triggered.
      </small>
    {/if}
    {#if report.rows.length && $factorLoadingState.error}
      <small>Spark names unavailable.</small>
    {/if}
  </section>
</Card>

<style>
  @import './inheritance-results.css';
</style>
