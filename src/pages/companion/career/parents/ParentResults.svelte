<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import Button from '@/components/controls/Button.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Menu from '@/components/navigation/Menu.svelte';
  import Icon from '@/components/Icon.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import AffinityStat from '@/components/game/AffinityStat.svelte';
  import ParentSummary from './ParentSummary.svelte';
  import type {
    SetupTargetCoverageSummary,
    SetupTargetCoverageItem
  } from '../setup/setup-coverage';
  import type { PreCareerPinState } from '../setup/setup-library';
  import {
    sortLineageCandidates,
    type LineageCandidate,
    type LineageBranchSummary,
    type LineageTargetBreakdown,
    type LineageTargets,
    type LineageSortKey
  } from '../setup/setup-parent-lineage';
  import { isPinned, type ParentMode } from './parent-pins';
  import { pairPreview } from './parent-candidates';
  import {
    availableParentSkills,
    parentFit,
    parentTargets,
    sparkDisplay,
    whiteMetric
  } from './parent-fit';

  interface Props {
    candidates: LineageCandidate[];
    mode: ParentMode;
    traineeName: string;
    coverage: SetupTargetCoverageSummary;
    pins: PreCareerPinState;
    name: (cardId: number | null) => string;
    whiteCount: number;
    targets: LineageTargets;
    onInspect: (candidate: LineageCandidate, action: string) => void;
    searchParents: (text: string) => LineageCandidate[];
    onPin: (candidate: LineageCandidate, mode: ParentMode) => void;
  }

  let {
    candidates,
    mode,
    traineeName,
    coverage,
    pins,
    name,
    whiteCount,
    targets,
    searchParents,
    onPin,
    onInspect
  }: Props = $props();
  const uid = $props.id();
  const previewSize = 5;
  let query = $state('');
  let sort = $state<LineageSortKey>('score');
  let direction = $state<'ascending' | 'descending'>('descending');
  let expanded = $state(false);
  const previews = new SvelteMap<string, boolean>();
  const allMissing = new SvelteSet<string>();

  const loop = $derived(candidates[0]?.goal === 'loop');
  const pair = $derived(mode === 'pairs' && Boolean(candidates[0]?.parentTwo));
  const greenCount = $derived(targets.green?.length ?? 0);
  const options = $derived([
    { id: 'score', label: 'Best fit' },
    { id: 'affinity', label: 'Affinity' },
    { id: 'whites', label: loop ? 'On 2+ veterans' : 'White sparks' },
    { id: 'green', label: greenCount ? 'Target uniques' : 'Green stars' },
    { id: 'blue', label: 'Blue stars' },
    { id: 'pink', label: loop ? 'Pink stars' : 'Pink odds' }
  ] satisfies Array<{ id: LineageSortKey; label: string }>);
  const items = $derived(
    options.map((item) => ({
      ...item,
      checked: sort === item.id,
      label: sort === item.id ? item.label + ', ' + direction : item.label
    }))
  );
  const matches = $derived.by(() => {
    const text = query.trim();
    return sortLineageCandidates(text ? searchParents(text) : candidates, sort, direction);
  });
  const varied = $derived(pair && !query.trim() && sort === 'score' && direction === 'descending');
  const visible = $derived.by(() => {
    if (expanded) return matches;
    if (varied) return pairPreview(matches, previewSize);
    return matches.slice(0, previewSize);
  });
  const heading = $derived.by(() => {
    if (pair) return 'Pairs for ' + traineeName;
    if (mode === 'slot1' && pins.slot2 && candidates[0]?.parentTwo)
      return 'P1 with ' + pins.slot2.label;
    if (mode === 'slot2' && pins.slot1 && candidates[0]?.parentTwo)
      return 'P2 with ' + pins.slot1.label;
    return 'Parents for ' + traineeName;
  });
  const missingPartner = $derived.by(() => {
    const first = candidates[0];
    if (!first || first.parentTwo) return false;

    return positionFor(first) === 'P1' ? Boolean(pins.slot2) : Boolean(pins.slot1);
  });
  const countLabel = $derived(pair ? 'pair' : 'parent');
  const count = $derived(matches.length + ' ' + countLabel + (matches.length === 1 ? '' : 's'));
  const skillTargets = $derived(parentTargets(coverage));
  const alternatives = $derived(availableParentSkills(visible));
  const coreCount = $derived(skillTargets.filter((item) => item.tier === 'core').length);

  function toggleMissing(id: string) {
    if (allMissing.has(id)) allMissing.delete(id);
    else allMissing.add(id);
  }

  function changeSort(id: string) {
    const option = options.find((item) => item.id === id);
    if (!option) return;
    direction = sort === option.id && direction === 'descending' ? 'ascending' : 'descending';
    sort = option.id;
    previews.clear();
    allMissing.clear();
  }

  function positionFor(candidate: LineageCandidate): 'P1' | 'P2' {
    if (mode === 'slot1') return 'P1';
    if (mode === 'slot2' || candidate.borrowTrainerId || candidate.isFollowedFriend) return 'P2';
    return 'P1';
  }

  function resultName(c: LineageCandidate) {
    const primary = name(c.parentOne.self.cardId);
    if (!c.parentTwo || mode === 'slot1') return primary;
    const secondary = name(c.parentTwo.self.cardId);
    return pair ? primary + ' and ' + secondary : secondary;
  }
</script>

{#snippet portrait(branch: LineageBranchSummary, position: 'P1' | 'P2')}
  <ParentSummary
    member={branch}
    {position}
    {targets}
    label={name(branch.self.cardId)}
    note={branch.borrowTrainerName || branch.memo || undefined}
    {name}
  />
{/snippet}

{#snippet keep(candidate: LineageCandidate, slot: 'slot1' | 'slot2', label: string)}
  {@const position = slot === 'slot1' ? 'P1' : 'P2'}
  <div class="keep">
    <Button
      size="sm"
      variant="ghost"
      icon="lock"
      ariaLabel={'Keep ' + position + ', ' + label}
      title={'Keep ' + label + ' and compare ' + (slot === 'slot1' ? 'P2' : 'P1') + ' options'}
      onclick={() => onPin(candidate, slot)}
    >
      <span class="keep-label">Keep</span>
    </Button>
  </div>
{/snippet}

{#snippet tradeoff(label: string, name: string, count: number, warning = false)}
  <span class="tradeoff">
    <strong
      class:uncovered={warning}
      class:gained={!warning}
    >
      {label}
    </strong>
    <span title={name}>{name}</span>
    {#if count > 1}
      <small>+{count - 1}</small>
    {/if}
  </span>
{/snippet}

{#snippet sparks(label: string, matches: LineageTargetBreakdown[])}
  {#if matches.length}
    <div class="spark-group">
      <span>{label}</span>
      <div class="chips">
        {#each matches as item (item.factorId)}
          <SparkItem
            compact
            tone="white"
            matched={item.wanted}
            name={item.name}
            {...sparkDisplay(item, loop ? 'loop' : 'run')}
          />
        {/each}
      </div>
    </div>
  {/if}
{/snippet}

{#snippet skills(label: string, items: SetupTargetCoverageItem[], previewId?: string)}
  {#if items.length}
    {@const showAll = !previewId || allMissing.has(previewId)}
    {@const limit = showAll ? items.length : 4}
    <div class="spark-group">
      <span class="uncovered">{label} {items.length}</span>
      <div class="chips">
        {#each items.slice(0, limit) as item (item.key)}
          <SkillChip
            compact
            name={item.label}
          />
        {/each}
        {#if items.length > 4 && previewId}
          <Button
            size="sm"
            variant="ghost"
            ariaExpanded={showAll}
            onclick={() => toggleMissing(previewId)}
          >
            {showAll ? 'Show less' : '+' + (items.length - limit) + ' more'}
          </Button>
        {/if}
      </div>
    </div>
  {/if}
{/snippet}

<div class="search">
  <TextField
    id={uid + '-search'}
    type="search"
    hideLabel
    label="Filter parent results"
    placeholder="Parent or skill"
    prefixIcon="search"
    bind:value={query}
  />
  <Menu
    ariaLabel="Sort parents"
    label={options.find((item) => item.id === sort)?.label ?? 'Sort'}
    {items}
    onselect={changeSort}
  />
  <InspectPopover
    label="How parents are ranked"
    align="end"
  >
    {#snippet trigger()}<InfoIcon />{/snippet}
    <p>
      Target whites count distinct sparks from your {skillTier.core} and {skillTier.bonus} lists and selected
      white targets. Best fit scores affinity and your selected spark categories. Only a direct parent
      with the requested green spark earns points for that unique. Open Build fit in Details to see the
      points.
    </p>
    {#if loop}
      <p>
        Parent Loop favors white sparks that more parents and grandparents have. A 3× spark is on
        three veterans. It counts once under Target whites and once under On 2+ veterans.
      </p>
    {:else}
      <p>
        Ace Run favors more distinct white sparks and a higher chance of activating each one. Avg
        proc is the mean chance across the matched sparks for one run.
      </p>
    {/if}
    <p>
      Search by name, memo or skill. Skill matches rank by {loop
        ? 'how many parents and grandparents have the spark'
        : 'proc chance per run'}.
    </p>
    <p>
      Skill sources include your support deck. New and lost skills show how coverage would change if
      you used this selection. Missing skills that another visible result offers appear first. Gold
      skills are not counted because parents cannot give them.
    </p>
    {#if pair}
      <p>Best fit previews different outfits first. Show all includes the other ranked pairings.</p>
    {/if}
    <p>
      Affinity includes shared G1 wins. Blue and pink targets use {loop
        ? 'direct parents'
        : 'the full lineage'}.
    </p>
    {#if !pair && candidates[0]?.parentTwo}
      <p>Each score includes your selected {mode === 'slot1' ? 'P2' : 'P1'}.</p>
    {/if}
  </InspectPopover>
</div>

{#if visible.length}
  <div class="alternatives">
    <strong>
      <span class="goal">{loop ? 'Parent Loop' : 'Ace Run'}</span>
      {heading}
    </strong>
    {#if matches.length > previewSize}
      <Button
        variant="ghost"
        size="sm"
        ariaLabel={expanded
          ? 'Show top ' + previewSize + ' ' + countLabel + 's'
          : 'Show all ' + count}
        ariaExpanded={expanded}
        ariaControls={uid + '-results'}
        onclick={() => (expanded = !expanded)}
      >
        {expanded ? 'Show fewer' : 'Show all ' + matches.length}
        <Icon
          name="chevron"
          size={13}
        />
      </Button>
    {:else}
      <span class="count">{count}</span>
    {/if}
  </div>
  <div
    class="results"
    role="list"
    aria-label="Ranked parents"
    id={uid + '-results'}
  >
    {#each visible as candidate, index (candidate.id)}
      {@const pinned = isPinned(candidate, mode, pins)}
      {@const position = positionFor(candidate)}
      {@const action = pair ? 'Use pair' : 'Use ' + position}
      {@const label = resultName(candidate)}
      {@const fit = parentFit({ candidate, mode, coverage, alternatives, missingPartner })}
      {@const metric = whiteMetric(candidate)}
      {@const open = previews.get(candidate.id) ?? (index === 0 || pinned)}
      {@const previewId = uid + '-preview-' + index}
      <div
        role="listitem"
        class="result"
        class:pinned
        class:open
        class:pair
      >
        <div class="comparison">
          <div class="identities">
            {#if pair && candidate.parentTwo}
              <div class="parent">
                {@render portrait(candidate.parentOne, 'P1')}
                {@render keep(candidate, 'slot1', name(candidate.parentOne.self.cardId))}
              </div>
              <div class="parent">
                {@render portrait(candidate.parentTwo, 'P2')}
                {@render keep(candidate, 'slot2', name(candidate.parentTwo.self.cardId))}
              </div>
            {:else if position === 'P1'}
              <div class="parent">{@render portrait(candidate.parentOne, position)}</div>
            {:else}
              <div class="parent">
                {@render portrait(candidate.parentTwo ?? candidate.parentOne, position)}
              </div>
            {/if}
          </div>
          <span class="metrics">
            <span
              class="affinity-total"
              title={candidate.affinityBase + ' base + ' + candidate.affinityG1 + ' G1'}
            >
              <small>Affinity</small>
              <AffinityStat
                compact
                kind="total"
                label="Affinity"
                value={candidate.affinityTotal}
              />
              {#if candidate.affinityG1}
                <span class="g1">+{candidate.affinityG1} G1</span>
              {/if}
            </span>
            <span class:matched={candidate.goodWhiteCount > 0}>
              {#if whiteCount}
                <small>
                  <span class="qualifier">Target</span>
                  whites
                </small>
                <strong>{candidate.goodWhiteCount}/{whiteCount}</strong>
              {:else}
                <small>Whites</small>
                <strong>{candidate.whiteMatchedCount}</strong>
              {/if}
            </span>
            <span title={metric.title}>
              <small>{metric.label}</small>
              <strong>{metric.value}</strong>
            </span>
            {#if sort === 'green'}
              <span
                class:matched={candidate.directGreenMatchedCount > 0}
                title="Green sparks rolled by direct parents"
              >
                <small>{greenCount ? 'Wanted' : 'Green'}</small>
                <strong>
                  {#if greenCount}
                    {candidate.directGreenMatchedCount}/{greenCount}
                  {:else}
                    {candidate.directGreenStars}★
                  {/if}
                </strong>
              </span>
            {:else if sort === 'blue'}
              <span
                class="blue"
                title={loop
                  ? 'Target blue stars on direct parents'
                  : 'Target blue stars across the lineage'}
              >
                <small>Blue</small>
                <strong>
                  {loop ? candidate.directTargetBlueStars : candidate.targetBlueStars}★
                </strong>
              </span>
            {:else if sort === 'pink'}
              <span
                class="pink"
                title={candidate.pinkHeadlineLabel || 'Pink sparks'}
              >
                <small>{loop ? 'Pink' : candidate.pinkHeadlineLabel || 'Pink'}</small>
                <strong>
                  {loop
                    ? candidate.directTargetPinkStars + '★'
                    : candidate.pinkOddsPct.toFixed(1) + '%'}
                </strong>
              </span>
            {:else}
              <span class="score">
                <small>Fit</small>
                <strong>{candidate.score.toFixed(1)}</strong>
              </span>
            {/if}
            {#if candidate.searchedWhite}
              {@const match = candidate.searchedWhite}
              <span class="search-hit">
                <span title={match.name}>{match.name}</span>
                <span>
                  {loop
                    ? match.carriers + ' of ' + (candidate.parentTwo ? 6 : 3) + ' veterans'
                    : match.chancePct.toFixed(1) + '% per run'}
                </span>
              </span>
            {/if}
          </span>
          <div class="actions">
            <Button
              size="sm"
              variant="ghost"
              ariaLabel={'Preview skill sources for ' + label}
              ariaControls={previewId}
              ariaExpanded={open}
              onclick={() => previews.set(candidate.id, !open)}
            >
              <span class="preview-label">
                <span class="totals">
                  {#if skillTargets.length && fit.projected !== null}
                    <span>
                      Skills <strong>{fit.projected}/{skillTargets.length}</strong>
                    </span>
                    {#if coreCount && coreCount !== skillTargets.length}
                      <span class="core-count">
                        {skillTier.core}
                        <strong>{coreCount - fit.missingCore}/{coreCount}</strong>
                      </span>
                    {/if}
                    {#if fit.gained.length}
                      <span class="change gained">+{fit.gained.length} new</span>
                    {/if}
                    {#if fit.lost.length}
                      <span class="change uncovered">{fit.lost.length} lost</span>
                    {:else if fit.missing.length}
                      <span class="change uncovered">{fit.missing.length} missing</span>
                    {/if}
                  {:else if fit.added !== null && whiteCount}
                    +{fit.added} white targets
                  {:else}
                    Spark matches
                  {/if}
                </span>
                {#if !open}
                  <span class="tradeoffs">
                    {#if fit.gained[0]}
                      {@render tradeoff('Adds', fit.gained[0].name, fit.gained.length)}
                    {:else if fit.fromParents[0]}
                      {@render tradeoff('Parents', fit.fromParents[0].name, fit.fromParents.length)}
                    {:else if fit.alsoInDeck[0]}
                      {@render tradeoff('In deck', fit.alsoInDeck[0].name, fit.alsoInDeck.length)}
                    {/if}
                    {#if fit.lost[0]}
                      {@render tradeoff('Loses', fit.lost[0].label, fit.lost.length, true)}
                    {:else if fit.missingUniques[0]}
                      {@render tradeoff(
                        'No direct roll',
                        fit.missingUniques[0].name,
                        fit.missingUniques.length,
                        true
                      )}
                    {:else if fit.missing[0]}
                      {@render tradeoff('Missing', fit.missing[0].label, fit.missing.length, true)}
                    {/if}
                  </span>
                {/if}
                <Icon
                  name="chevron"
                  size={14}
                />
              </span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              ariaLabel={'Details for ' + label}
              onclick={() => onInspect(candidate, action)}
            >
              Details
            </Button>
            <Button
              size="sm"
              variant={open && !pinned ? 'primary' : 'secondary'}
              ariaLabel={(pinned ? 'In use' : action) + ', ' + label}
              disabled={pinned}
              onclick={() => onPin(candidate, mode)}
            >
              {pinned ? 'In use' : action}
            </Button>
          </div>
          <div
            class="projection"
            id={previewId}
            hidden={!open}
          >
            {#if open}
              {#if candidate.whiteMatchedCount}
                <span class="white-summary">
                  {#if loop}
                    {metric.title}
                  {:else}
                    {candidate.expectedWhiteProcs.toFixed(1)} white sparks expected to proc per run
                  {/if}
                </span>
              {/if}
              {@render sparks('New sources', fit.gained)}
              {@render skills('Lost', fit.lost)}
              {@render sparks('Parents', fit.fromParents)}
              {@render sparks('Also in deck', fit.alsoInDeck)}
              {@render sparks('White sparks', fit.otherSparks)}
              {#if !whiteCount}
                {@render sparks('Top whites', candidate.topWhiteProcs.slice(0, 4))}
              {/if}
              {#if fit.missingUniques.length}
                <div class="spark-group">
                  <span class="uncovered">No direct roll</span>
                  <div class="chips">
                    {#each fit.missingUniques as unique (unique.factorId)}
                      <SkillChip
                        compact
                        name={unique.name}
                        rarity="unique-inherited"
                      />
                    {/each}
                  </div>
                </div>
              {/if}
              {@render skills('Missing', fit.missing, candidate.id)}
              {#if fit.projected === null}
                <span>{missingPartner ? 'Kept parent unavailable' : 'Deck hints unavailable'}</span>
              {:else if !candidate.goodWhiteCount && (whiteCount || !candidate.topWhiteProcs.length)}
                <span>{whiteCount ? 'No matching white sparks' : 'No white sparks recorded'}</span>
              {/if}
            {/if}
          </div>
        </div>
      </div>
    {/each}
  </div>
{:else}
  <div class="no-match">
    <span>No matching parents.</span>
    <Button
      size="sm"
      variant="secondary"
      onclick={() => (query = '')}
    >
      Clear search
    </Button>
  </div>
{/if}

<style>
  @import './parent-results.css';
</style>
