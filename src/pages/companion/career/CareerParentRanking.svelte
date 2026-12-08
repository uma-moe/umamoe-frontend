<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { ParentPickerSources } from '@/components/parent-picker/parent-picker-sources.svelte';
  import { factorMetadata } from '@/lib/game-data/factors/factors';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { parentCharacter } from '@/lib/veterans/parents/parent-picker';
  import type { ProfileVeteran } from '@/pages/profile/profile-repository';
  import { rankParents, type ParentRanking, type RankedParentPair } from './career-parent-ranking';
  import type { CareerPlanParentsPayload } from './career-plan-repository';

  interface Props {
    accountId: string;
    traineeCardId: number;
    traineeName: string;
    parentTargets: CareerPlanParentsPayload[];
  }

  let { accountId, traineeCardId, traineeName, parentTargets }: Props = $props();

  const sources = new ParentPickerSources();

  const accountKey = $derived(`account:${accountId}`);
  const veterans = $derived(sources.veterans[accountId]);
  const loadError = $derived(
    sources.errors[accountKey] || (sources.engine ? '' : sources.gameDataError)
  );

  const ranking = $derived.by((): ParentRanking | null => {
    const engine = sources.engine;
    if (!engine || !veterans) return null;

    return rankParents({
      traineeCardId,
      wantedBlue: parentTargets.flatMap((targets) => targets.blue),
      wantedPink: parentTargets.flatMap((targets) => targets.pink),
      wantedWhite: parentTargets.flatMap((targets) => targets.white),
      veterans,
      affinity: { engine, g1SaddleGroups: sources.groups }
    });
  });

  function factorName(factorId: number): string {
    return factorMetadata(factorId)?.text ?? `Factor ${factorId}`;
  }

  function veteranName(veteran: ProfileVeteran): string {
    return parentCharacter(veteran, sources.characters).name;
  }

  function sparkFitText(pair: RankedParentPair): string {
    return pair.sparkFit
      .map((fit) => `${factorName(fit.factorId)} ${Math.round(fit.chance)}%`)
      .join(', ');
  }

  function pairTitle(pair: RankedParentPair): string {
    const names = `${veteranName(pair.parentOne)} and ${veteranName(pair.parentTwo)}`;
    return pair.sparkFit.length > 0
      ? `${names}: ${sparkFitText(pair)}`
      : `${names}: affinity ${pair.affinity}`;
  }

  $effect(() => {
    const account = accountId;
    untrack(() => void sources.loadAccount(account));
  });

  onMount(() => {
    void sources.loadGameData();
    return () => sources.dispose();
  });
</script>

{#snippet pairList(pairs: RankedParentPair[])}
  <ol class="career-parent-ranking__pairs">
    {#each pairs as pair, index (`${pair.parentOne.id}:${pair.parentTwo.id}`)}
      <li
        class="career-parent-ranking__pair"
        title={pairTitle(pair)}
      >
        <span class="career-parent-ranking__rank">{index + 1}</span>
        <span class="career-parent-ranking__pair-faces">
          {#each [pair.parentOne, pair.parentTwo] as parent, side (`${parent.id}:${side}`)}
            {@const character = parentCharacter(parent, sources.characters)}
            {@const cardId = character.cardId ?? 0}
            <span class="career-parent-ranking__parent">
              {#if cardId > 0}
                <img
                  class="career-parent-ranking__portrait"
                  src={umaPortrait(cardId)}
                  alt=""
                  loading="lazy"
                  width="24"
                  height="24"
                />
              {/if}
              <span class="career-parent-ranking__name">{character.name}</span>
            </span>
          {/each}
        </span>
        <span class="career-parent-ranking__score">Affinity {pair.affinity}</span>
      </li>
    {/each}
  </ol>
{/snippet}

<div class="career-parent-ranking">
  <h5>Best pairs from your veterans</h5>
  {#if loadError}
    <p class="career-parent-ranking__note">Could not rank parents. {loadError}</p>
  {:else if !ranking}
    <p class="career-parent-ranking__note">Loading your veterans...</p>
  {:else if ranking.kind === 'no-trainee'}
    <p class="career-parent-ranking__note">Pick a trainee to rank parents.</p>
  {:else if ranking.kind === 'no-veterans'}
    <p class="career-parent-ranking__note">
      No veterans on this account yet. Sync them with the companion to rank parents.
    </p>
  {:else if ranking.kind === 'no-pairs'}
    <p class="career-parent-ranking__note">
      None of your veterans can be paired as parents for {traineeName}.
    </p>
  {:else if ranking.kind === 'by-affinity'}
    <p class="career-parent-ranking__note">
      {#if ranking.reason === 'no-wanted-factors'}
        The plan names no blue or pink sparks, so pairs are ranked by affinity.
      {:else}
        None of your veterans carry the wanted sparks, so pairs are ranked by affinity.
      {/if}
    </p>
    {@render pairList(ranking.pairs)}
  {:else}
    <p class="career-parent-ranking__note">
      Ranked by the chance the wanted sparks proc over the run.
      {#if ranking.uncarriedFactorIds.length > 0}
        None of your veterans carry {ranking.uncarriedFactorIds.map(factorName).join(', ')}.
      {/if}
    </p>
    {@render pairList(ranking.pairs)}
  {/if}
</div>

<style>
  @import './career-parent-ranking.css';
</style>
