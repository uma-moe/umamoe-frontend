<script
  module
  lang="ts"
>
  import type {
    SparkRerollOddsResult,
    SparkWhiteCandidate
  } from '@/pages/companion/career/career-sparks';

  export type SkillBucketKind = 'needed' | 'nice' | 'avoid' | 'other';

  export interface SparkTargetRow {
    id: string;
    skillId: number | null;
    candidate: SparkWhiteCandidate | null;
    name: string;
    icon?: string;
    isKey?: boolean;
    bucket: SkillBucketKind;
  }
</script>

<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { formatSparkPct } from '@/pages/companion/career/career-sparks';
  import Artwork from './Artwork.svelte';
  import SkillChip from './SkillChip.svelte';

  interface Props {
    buckets: Record<SkillBucketKind, SparkTargetRow[]>;
    odds: SparkRerollOddsResult;
    characters?: ReadonlyMap<number, { name: string }>;
    preset: boolean;
    onpriority: (row: SparkTargetRow) => void;
  }

  let { buckets, odds, characters, preset, onpriority }: Props = $props();

  let other = $state(false);
  let showUnavailable = $state(false);

  const comparing = $derived(Boolean(odds.candidateRarity));
  const hasNext = $derived(odds.rerollsRemaining > 0);
  const targetGroups = $derived(
    [
      { name: skillTier.needed, rows: buckets.needed },
      { name: skillTier.nice, rows: buckets.nice }
    ].filter((group) => group.rows.length)
  );
  const otherGroups = $derived(
    [
      { name: skillTier.avoid, rows: buckets.avoid },
      { name: 'Other sparks', rows: buckets.other }
    ].filter((group) => group.rows.length)
  );

  const canSwitch = $derived(preset && targetGroups.length > 0 && otherGroups.length > 0);
  const groups = $derived.by(() => {
    if (!preset)
      return [
        {
          name: other ? 'Missed' : 'Rolled',
          rows: buckets.other.filter((row) => hasStars(row) !== other)
        }
      ];
    if (!targetGroups.length || (canSwitch && other)) return otherGroups;
    return targetGroups;
  });
  const unavailable = $derived(
    groups.reduce((sum, group) => sum + group.rows.filter((row) => !row.candidate).length, 0)
  );
  const parents = $derived(odds.lineage.parents);
  const hasLineage = $derived(odds.lineage.memberCount > 0);
  const eligibleCount = $derived(
    groups.reduce((sum, group) => sum + group.rows.length, 0) - unavailable
  );
  const options = $derived(
    preset
      ? [
          { value: 'targets', label: 'Targets' },
          { value: 'other', label: 'Other' }
        ]
      : [
          { value: 'targets', label: 'Rolled' },
          { value: 'other', label: 'Missed' }
        ]
  );

  function hasStars(row: SparkTargetRow) {
    return Boolean(row.candidate?.rolledStars || row.candidate?.candidateStars);
  }

  function skillKey(row: SparkTargetRow) {
    if (row.candidate) return row.candidate.key;
    if (row.skillId) return `skill:${Math.floor(row.skillId / 10)}`;
    return '';
  }

  function parentLabel(position: number, cardId: number) {
    const name = characters?.get(cardId)?.name;
    return name ? `Parent ${position}, ${name}` : `Parent ${position}`;
  }
</script>

{#snippet stars(count: number, improved = false)}
  {#if count}
    <span
      class="stars"
      class:improved
    >
      {count}★
    </span>
  {:else}
    <span class="absent">-</span>
  {/if}
{/snippet}

<section aria-label="White spark comparison">
  <header>
    <div class="heading">
      <h3>White sparks</h3>
      <InspectPopover label="How to compare spark rolls">
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        <p>
          {#if comparing}
            Kept and New show the stars on each roll. Green marks the higher star count.
          {:else}
            Now shows the stars on your current roll.
          {/if}
          Group totals include unavailable targets.
        </p>
        {#if hasNext}
          <p>
            Next is the estimated chance of rolling that spark on one more try. A group average is
            the number of sparks expected on one roll.
          </p>
          <p>
            {#if odds.lineage.counts.size}
              Lineage counts the parents and grandparents who have that skill spark. Each one
              multiplies its roll chance by 1.1, regardless of stars.
            {:else}
              These estimates use base chances. No matching lineage data was available.
            {/if}
          </p>
        {/if}
        {#if parents.length}
          <p>
            The portraits show your direct parents. Their columns show the skill spark stars each
            has.
          </p>
        {/if}
        {#if preset}
          <p>
            Select a learned skill to switch between {skillTier.needed} and {skillTier.nice}. More
            {skillTier.needed} sparks always make a better roll, and {skillTier.nice} sparks break ties.
            Select another eligible spark to add it to {skillTier.needed}.
          </p>
        {/if}
      </InspectPopover>
    </div>
    {#if canSwitch || !preset}
      <SegmentedControl
        label="White sparks breakdown"
        compact
        {options}
        value={other ? 'other' : 'targets'}
        onchange={(value) => (other = value === 'other')}
      />
    {/if}
  </header>

  {#if groups.some((group) => group.rows.length)}
    <table
      aria-label="Spark stars and roll chances"
      class:single={!comparing && !hasNext}
    >
      <thead>
        <tr>
          <th scope="col">Name</th>
          <th
            scope="col"
            class="roll"
          >
            {comparing ? 'Kept' : 'Now'}
          </th>
          {#if comparing}
            <th
              scope="col"
              class="roll"
            >
              New
            </th>
          {/if}
          {#if hasNext}
            <th
              scope="col"
              class="chance"
            >
              Next
              <span class="long">roll</span>
            </th>
          {/if}
          {#if hasLineage}
            <th
              scope="col"
              class="depth"
            >
              Lineage
            </th>
          {/if}
          {#each parents as parent (parent.positionId)}
            {@const position = parent.positionId / 10}
            {@const label = parentLabel(position, parent.cardId)}
            <th
              scope="col"
              class="parent"
              title={label}
            >
              {#if parent.cardId}
                <Artwork
                  src={umaPortrait(parent.cardId)}
                  size="xs"
                  shape="circle"
                  alt={label}
                />
              {:else}
                P{position}
              {/if}
            </th>
          {/each}
        </tr>
      </thead>
      {#each groups as group (group.name)}
        {@const kept = group.rows.filter((row) => row.candidate?.rolledStars).length}
        {@const next = group.rows.filter((row) => row.candidate?.candidateStars).length}
        {@const expected =
          group.rows.reduce((sum, row) => sum + (row.candidate?.procPct ?? 0), 0) / 100}
        {@const eligible = group.rows.filter((row) => row.candidate).length}
        <tbody>
          <tr class="group">
            <th scope="rowgroup">
              {group.name}
              {#if eligible !== group.rows.length}
                <span class="eligible">{eligible} eligible</span>
              {/if}
            </th>
            <td>{kept}/{group.rows.length}</td>
            {#if comparing}
              <td>{next}/{group.rows.length}</td>
            {/if}
            {#if hasNext}
              <td title="Average per reroll">
                {expected.toFixed(1)}
                <span class="average">avg</span>
              </td>
            {/if}
            {#if hasLineage}
              <td class="depth">
                {group.rows.filter((row) => odds.lineage.counts.has(skillKey(row))).length}
              </td>
            {/if}
            {#each parents as parent (parent.positionId)}
              <td>{group.rows.filter((row) => parent.stars.has(skillKey(row))).length}</td>
            {/each}
          </tr>
          {#each group.rows as row (row.id)}
            {@const candidate = row.candidate}
            {@const previousStars = candidate?.rolledStars ?? 0}
            {@const newStars = candidate?.candidateStars ?? 0}
            {@const key = skillKey(row)}
            {@const count = odds.lineage.counts.get(key) ?? 0}
            {#if candidate || showUnavailable || !eligibleCount}
              <tr class:unavailable={!candidate}>
                <th scope="row">
                  {#snippet skill()}
                    <SkillChip
                      name={row.name}
                      icon={row.icon}
                      variant="row"
                      rarity={candidate?.isGoldSource ? 'gold' : 'normal'}
                    />
                  {/snippet}
                  {#if preset && candidate && candidate.kind !== 'scenario' && row.bucket !== 'avoid'}
                    {@const action = `Move ${row.name} to ${row.bucket === 'needed' ? skillTier.nice : skillTier.needed}`}
                    <button
                      class="skill"
                      type="button"
                      aria-label={action}
                      title={action}
                      onclick={() => onpriority(row)}
                    >
                      {@render skill()}
                    </button>
                  {:else}
                    {@render skill()}
                  {/if}
                </th>
                {#if !candidate}
                  <td
                    class="reason"
                    colspan={1 + Number(comparing) + Number(hasNext)}
                  >
                    {row.skillId ? 'Not learned' : 'Other scenario'}
                  </td>
                {:else}
                  <td>{@render stars(previousStars, comparing && previousStars > newStars)}</td>
                  {#if comparing}
                    <td>{@render stars(newStars, newStars > previousStars)}</td>
                  {/if}
                  {#if hasNext}
                    <td
                      class:opportunity={!hasStars(row)}
                      title={`${candidate.procPct}% on one reroll${count ? `, held by ${count} in the lineage` : ''}`}
                    >
                      {formatSparkPct(candidate.procPct)}
                    </td>
                  {/if}
                {/if}
                {#if hasLineage}
                  <td class="depth">
                    {#if count}
                      {count}/{odds.lineage.memberCount}
                    {:else}
                      <span class="absent">-</span>
                    {/if}
                  </td>
                {/if}
                {#each parents as parent (parent.positionId)}
                  <td class="inherited">{@render stars(parent.stars.get(key) ?? 0)}</td>
                {/each}
              </tr>
            {/if}
          {/each}
        </tbody>
      {/each}
    </table>
    {#if unavailable && eligibleCount}
      <div class="excluded">
        <Button
          size="sm"
          variant="ghost"
          ariaExpanded={showUnavailable}
          onclick={() => (showUnavailable = !showUnavailable)}
        >
          {showUnavailable ? 'Hide' : 'Show'}
          {unavailable} unavailable
        </Button>
        <span>{eligibleCount} eligible this run</span>
      </div>
    {/if}
  {:else}
    <p class="empty">{other ? 'All eligible sparks rolled.' : 'No white sparks rolled.'}</p>
  {/if}
</section>

<style>
  @import './spark-roll-table.css';
</style>
