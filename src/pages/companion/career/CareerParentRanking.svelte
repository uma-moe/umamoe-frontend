<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import { ParentPickerSources } from '@/components/parent-picker/parent-picker-sources.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { factorMetadata } from '@/lib/game-data/factors/factors';
  import { parentCharacter } from '@/lib/veterans/parents/parent-picker';
  import type { ProfileVeteran } from '@/pages/profile/profile-repository';
  import { rankParents, type ParentRanking, type RankedParentPair } from './career-parent-ranking';
  import type { CareerPlanParentsPayload } from './career-plan-repository';

  interface Props {
    accountId: string;
    traineeCardId: number;
    traineeName: string;
    parentTargets: CareerPlanParentsPayload[];
    hideHeading?: boolean;
  }

  let {
    accountId,
    traineeCardId,
    traineeName,
    parentTargets,
    hideHeading = false
  }: Props = $props();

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
        <span class="career-parent-ranking__metrics">
          {#if pair.sparkFit.length > 0}
            <Badge tone="neutral">{Math.round(pair.sparkFit[0]!.chance)}%</Badge>
          {/if}
          <span class="career-parent-ranking__score">{pair.affinity}</span>
        </span>
      </li>
    {/each}
  </ol>
{/snippet}

<div class="career-parent-ranking">
  {#if !hideHeading}
    <h5>Best veteran pairs</h5>
  {/if}
  {#if loadError}
    <p class="career-parent-ranking__note">Could not rank parents. {loadError}</p>
  {:else if !ranking}
    <p class="career-parent-ranking__note">Loading veterans...</p>
  {:else if ranking.kind === 'no-trainee'}
    <p class="career-parent-ranking__note">Select a trainee to rank parents.</p>
  {:else if ranking.kind === 'no-veterans'}
    <p class="career-parent-ranking__note">No veterans uploaded yet.</p>
  {:else if ranking.kind === 'no-pairs'}
    <p class="career-parent-ranking__note">No eligible veteran pairs for {traineeName}.</p>
  {:else if ranking.kind === 'by-affinity'}
    {@render pairList(ranking.pairs)}
  {:else}
    {#if ranking.uncarriedFactorIds.length > 0}
      <p class="career-parent-ranking__note">
        Missing on veterans: {ranking.uncarriedFactorIds.map(factorName).join(', ')}
      </p>
    {/if}
    {@render pairList(ranking.pairs)}
  {/if}
</div>

<style>
  @import './career-parent-ranking.css';
</style>
