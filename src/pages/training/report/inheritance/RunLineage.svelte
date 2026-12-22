<script lang="ts">
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import { onMount } from 'svelte';
  import Card from '@/components/cards/Card.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { umaOutfitIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import {
    watchFactors,
    factorLoadingState,
    factorMetadata
  } from '@/lib/game-data/factors/factors';
  import type { AnalyzedParentSummary } from '../../training-analysis';
  import { lineageLabel } from './expectation';

  let {
    parents,
    traineeName
  }: { parents: AnalyzedParentSummary[]; traineeName: (id: number) => string } = $props();

  const branches = $derived.by(() => {
    if (!parents.every((parent) => lineageLabel(parent.positionId))) return [parents];

    return [
      [10, 11, 12],
      [20, 21, 22]
    ]
      .map((ids) => ids.flatMap((id) => parents.filter((parent) => parent.positionId === id)))
      .filter((branch) => branch.length);
  });
  const names = $derived.by(() => {
    $factorLoadingState;
    const labels = new Map<number, string>();
    for (const parent of parents) {
      for (const id of [parent.greenId, ...parent.whites.map((spark) => spark.id)]) {
        const label = factorMetadata(id)?.text;
        if (label) labels.set(id, label);
      }
    }

    return labels;
  });

  onMount(watchFactors);
</script>

<Card padding="sm">
  <section aria-label="Run lineage">
    <h3>{parents.length > 2 ? 'Lineage' : 'Parents'}</h3>
    <div class="branches">
      {#each branches as branch}
        <div class="branch">
          {#each branch as parent, i}
            {@const name = traineeName(parent.cardId)}
            {@const position = lineageLabel(parent.positionId)}
            {@const role = position ?? (parents.length > 2 ? 'Ancestor' : 'Parent ' + (i + 1))}
            {@const grandparent = position && parent.positionId !== 10 && parent.positionId !== 20}
            <div
              class="ancestor"
              class:grandparent={Boolean(grandparent)}
            >
              <Artwork
                size="sm"
                kind="character"
                alt=""
                src={umaOutfitIcon(parent.cardId, outfitFrame(parent.potentialLevel))}
                unframed
                fallbackSrc={umaPortrait(parent.cardId)}
              />
              <div>
                <div class="identity">
                  <small>{role}</small>
                  <strong>{name}</strong>
                  {#if parent.isBorrowed}<small>Borrowed</small>{/if}
                </div>
                <div class="sparks">
                  {#if parent.blueStars}<SparkItem
                      compact
                      tone="blue"
                      name={parent.blueStat ?? 'Blue'}
                      level={parent.blueStars}
                    />{/if}
                  {#if parent.pinkStars}<SparkItem
                      compact
                      tone="pink"
                      name={parent.pinkType ?? 'Pink'}
                      level={parent.pinkStars}
                    />{/if}
                  {#if parent.greenStars}<SparkItem
                      compact
                      tone="green"
                      name={names.get(parent.greenId) ?? 'Unique'}
                      level={parent.greenStars}
                    />{/if}
                  {#if parent.whites.length}
                    <InspectPopover label={'White sparks for ' + role + ', ' + name}>
                      {#snippet trigger()}<span class="whites">
                          {parent.whiteCount ?? parent.whites.length} white
                        </span>{/snippet}
                      <strong>{name}</strong>
                      <div class="sparks">
                        {#each parent.whites as white}
                          <SparkItem
                            compact
                            name={names.get(white.id) ?? 'White'}
                            level={white.stars}
                          />
                        {/each}
                      </div>
                      {#if parent.whiteCount !== parent.whites.length}<small>
                          Some spark details are missing.
                        </small>{/if}
                    </InspectPopover>
                  {:else if parent.whiteCount !== null}
                    <small>{parent.whiteCount} white</small>
                  {/if}
                </div>
              </div>
            </div>
          {/each}
        </div>
      {/each}
    </div>
  </section>
</Card>

<style>
  @import './run-lineage.css';
</style>
