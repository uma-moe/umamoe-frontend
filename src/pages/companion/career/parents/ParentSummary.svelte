<script lang="ts">
  import RankBadge from '@/components/game/RankBadge.svelte';
  import Icon from '@/components/Icon.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { resolveFactorLabel } from '../career-plan-factors';
  import type { PreCareerPinSlot } from '../setup/setup-library';
  import type { LineageBranchSummary, LineageTargets } from '../setup/setup-parent-lineage';
  import { shortFactorName } from './parent-pins';

  interface Props {
    member: PreCareerPinSlot | LineageBranchSummary;
    label: string;
    name?: (id: number | null) => string;
    position?: string;
    note?: string;
    conflict?: boolean;
    matched?: boolean;
    targets?: LineageTargets;
    kept?: boolean;
  }

  let {
    member,
    label,
    name,
    position,
    note,
    conflict,
    matched,
    targets,
    kept = false
  }: Props = $props();

  const ancestors = $derived([member.gp1, member.gp2].filter((gp) => gp?.cardId != null));
  const desiredGreens = $derived(targets?.green ?? []);
  const rolledUniques = $derived.by(() => {
    if ('self' in member) {
      return Array.from(member.ownGreenByFactor, ([id, stars]) => ({ id, stars }));
    }

    return member.ownGreenFactorIds?.map((id) => ({ id, stars: null })) ?? [];
  });
  const missingUnique = $derived(
    'self' in member && desiredGreens.length > 0 && !rolledUniques.length
  );
  const summary = $derived.by(() => {
    if ('self' in member) {
      const { cardId, ownBlue, ownPink, whiteCount } = member.self;
      return {
        cardId,
        blue: ownBlue?.name,
        blueMatched: ownBlue !== null && targets?.blue.includes(ownBlue.id),
        blueStars: ownBlue?.stars,
        pink: ownPink?.name,
        pinkMatched: ownPink !== null && targets?.pink.includes(ownPink.id),
        pinkStars: ownPink?.stars,
        whiteCount
      };
    }

    return {
      cardId: member.cardId,
      blue: member.ownBlueName,
      blueMatched: matchesPinnedSpark(member.ownBlueName, targets?.blue),
      blueStars: member.ownBlueStars,
      blueLabel: member.ownBlueLabel,
      pink: member.ownPinkName,
      pinkMatched: matchesPinnedSpark(member.ownPinkName, targets?.pink),
      pinkStars: member.ownPinkStars,
      pinkLabel: member.ownPinkLabel,
      whiteCount: member.ownWhiteCount ?? member.ancestorWhiteFactorIds?.length
    };
  });

  // Saved pins carry short stat and aptitude names without factor IDs.
  function matchesPinnedSpark(label: string | null | undefined, ids?: readonly number[]) {
    if (!label || !ids?.length) return false;

    const shortName = shortFactorName(label);
    return ids.some((id) => shortFactorName(resolveFactorLabel(id)) === shortName);
  }
</script>

<span class="branch">
  <span class="pedigree">
    {#if summary.cardId}
      <span class="main">
        <img
          src={umaPortrait(summary.cardId)}
          alt=""
          width="38"
          height="38"
          loading="lazy"
        />
        {#if member.rankScore && member.rankScore > 0}
          <RankBadge
            size="xs"
            score={member.rankScore}
          />
        {/if}
      </span>
    {/if}
    {#if ancestors.length}
      <span class="ancestors">
        {#each ancestors as gp}
          {#if gp?.cardId}
            {@const ancestor = 'label' in gp ? gp.label : name?.(gp.cardId)}
            <img
              src={umaPortrait(gp.cardId)}
              alt=""
              title={ancestor}
              width="20"
              height="20"
              loading="lazy"
            />
          {/if}
        {/each}
      </span>
    {/if}
  </span>
  <span class="copy">
    <span class="identity">
      {#if position}
        <span class="position">{position}</span>
      {/if}
      {#if kept}
        <span
          class="locked"
          title="Kept for comparison"
        >
          <Icon
            name="lock"
            size={13}
          />
          <span class="sr-only">Kept for comparison</span>
        </span>
      {/if}
      <strong title={label}>{label}</strong>
    </span>
    {#if conflict}
      <span class="warning">Same as trainee</span>
    {:else}
      <span class="traits">
        {#if summary.blue && summary.blueStars}
          <SparkItem
            tone="blue"
            compact
            matched={summary.blueMatched}
            name={shortFactorName(summary.blue)}
            level={summary.blueStars}
            title={summary.blue}
          />
        {:else if summary.blueLabel}
          <span class="blue">{summary.blueLabel}</span>
        {/if}
        {#if summary.pink && summary.pinkStars}
          <SparkItem
            tone="pink"
            compact
            matched={summary.pinkMatched}
            name={shortFactorName(summary.pink)}
            level={summary.pinkStars}
            title={summary.pink}
          />
        {:else if summary.pinkLabel}
          <span class="pink">{summary.pinkLabel}</span>
        {/if}
        {#if !summary.blue && !summary.pink && !summary.blueLabel && !summary.pinkLabel}
          {summary.whiteCount != null
            ? summary.whiteCount + ' white sparks'
            : 'Spark data unavailable'}
        {:else if summary.whiteCount != null}
          <span
            class="white"
            title="White sparks on this parent"
          >
            {summary.whiteCount} white
          </span>
        {/if}
        {#if missingUnique}
          <span
            class="missing"
            title="No green spark"
          >
            No green spark
          </span>
        {/if}
        {#each rolledUniques as unique (unique.id)}
          <SparkItem
            compact
            tone="green"
            matched={desiredGreens.includes(unique.id)}
            name={resolveFactorLabel(unique.id)}
            level={unique.stars}
          />
        {/each}
      </span>
      {#if note || matched}
        <span
          class="note"
          title={note}
        >
          {#if matched}
            <strong>In game</strong>
          {/if}
          {note ?? ''}
        </span>
      {/if}
    {/if}
  </span>
</span>

<style>
  @import './parent-summary.css';
</style>
