<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import { untrack } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import AffinityStat from '@/components/game/AffinityStat.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import { copyText } from '@/lib/clipboard';
  import type { FactorOwner } from '@/lib/inheritance/sparks/inheritance-factors';
  import { veteranInheritanceRecord } from '@/lib/profile/veterans/profile-veteran-metrics';
  import InheritanceCharacterPanel from '@/pages/database/results/card/InheritanceCharacterPanel.svelte';
  import InheritanceSparkArrays from '@/pages/database/results/card/InheritanceSparkArrays.svelte';
  import { resolveFactorLabel } from '../career-plan-factors';
  import {
    buildLineagePlannerUrl,
    type LineageBranchSummary,
    type LineageCandidate
  } from '../setup/setup-parent-lineage';
  import { parentIdentity, parentPin, type ParentMode } from './parent-pins';
  import {
    branchAffinity,
    lineageSparkRows,
    meetsSparkTarget,
    parentPortrait
  } from './parent-inheritance';
  import { whiteMetric } from './parent-fit';

  interface Props {
    candidate: LineageCandidate;
    mode: ParentMode;
    traineeCardId: number;
    name: (cardId: number | null) => string;
    onToggleUnique: (id: number) => void;
    pinned: boolean;
    action: string;
    onPin: (selection: ParentMode) => void;
    onClose: () => void;
  }

  type Side = 'p1' | 'p2';
  const owners = ['main', 'left', 'right'] as const;

  let {
    candidate,
    mode,
    traineeCardId,
    name,
    onToggleUnique,
    pinned,
    action,
    onPin,
    onClose
  }: Props = $props();
  let copyLabel = $state('');
  let expanded = $state<'affinity' | 'fit'>();
  let view = $state(
    untrack(() => {
      if (!candidate.targetBreakdown.length) return 'all';
      const hasMatch = candidate.targetBreakdown.some((item) =>
        meetsSparkTarget(item, candidate.goal)
      );
      return hasMatch ? 'matches' : 'missing';
    })
  );
  let focus = $state<{ side: Side; owner: FactorOwner }>();
  let layout = $state('table');
  let sparkPerRun = $state(true);
  let showOccurrences = $state(untrack(() => candidate.goal === 'loop'));
  let showP2Sparks = $state(true);
  let collapsedWhiteSections = $state<number[]>([]);

  const loop = $derived(candidate.goal === 'loop');
  const first = $derived(candidate.parentOne);
  const second = $derived(candidate.parentTwo);
  const singleP2 = $derived(
    !second && (mode === 'slot2' || first.borrowTrainerId || first.isFollowedFriend)
  );
  const affinity = $derived(candidate.affinityBreakdown);
  const targets = $derived(candidate.targetBreakdown);
  const targetFactors = $derived(
    new Set(
      targets.filter((item) => meetsSparkTarget(item, candidate.goal)).map((item) => item.factorId)
    )
  );
  const whites = $derived(targets.filter((item) => item.tone === 'white'));
  const whiteSummary = $derived(whiteMetric(candidate));
  const statTargets = $derived(
    targets.filter((item) => item.tone === 'blue' || item.tone === 'pink')
  );
  const greenTargets = $derived(targets.filter((item) => item.tone === 'green'));
  const scoreLabels = $derived({
    affinity: 'Affinity',
    white: loop ? 'White spark depth' : 'White spark coverage and odds',
    blue: loop ? 'Blue stars on parents' : 'Blue stars in lineage',
    pink: loop ? 'Pink stars on parents' : 'Pink spark chance per run',
    green: 'Target uniques on parents'
  });
  const missing = $derived(targets.filter((item) => !targetFactors.has(item.factorId)));
  const ancestorOnly = $derived(missing.filter((item) => item.stars > 0));
  const absent = $derived(missing.filter((item) => item.stars === 0));
  const sections = $derived([
    { value: 'matches', label: 'Matches ' + (targets.length - missing.length) },
    { value: 'missing', label: 'Missing ' + missing.length },
    { value: 'all', label: 'All sparks' }
  ]);
  const showMissing = $derived(!focus && targets.length > 0 && view === 'missing');
  const matchesOnly = $derived(!focus && targets.length > 0 && view === 'matches');
  const rows = $derived(lineageSparkRows(candidate));
  const visibleRows = $derived(matchesOnly ? rows.filter((row) => row.matched) : rows);
  const primary = $derived(lineage(first, 'p1'));
  const partner = $derived(second ? lineage(second, 'p2') : null);
  const branches = $derived(partner ? [primary, partner] : [primary]);
  const active = $derived(focus?.side === 'p2' && partner ? partner : primary);
  const veterans = $derived(
    branches.flatMap((branch) =>
      owners.map((owner) => ({
        side: branch.side,
        owner,
        portrait: branch.portraits[owner],
        role: branch.label + (owner === 'main' ? ' parent' : ' grandparent')
      }))
    )
  );
  const characters = $derived(
    veterans.map((veteran) => veteran.portrait).filter((entry) => entry !== undefined)
  );
  const url = $derived(buildLineagePlannerUrl(traineeCardId, candidate, singleP2 ? 'p2' : 'p1'));

  function lineage(branch: LineageBranchSummary, side: Side) {
    const record = veteranInheritanceRecord(branch.parent);
    const pin = parentPin(branch, name);
    return {
      side,
      label: side === 'p2' || singleP2 ? 'P2' : 'P1',
      identity: parentIdentity(pin),
      trainerId: pin.viewerId,
      uniques: [...branch.ownGreenByFactor].map(([id, stars]) => ({
        id,
        stars,
        name: resolveFactorLabel(id)
      })),
      record,
      sparks: branch.record,
      affinity: branchAffinity(candidate, side),
      portraits: {
        main: parentPortrait(record.mainParentId, name),
        left: parentPortrait(record.leftParentId, name),
        right: parentPortrait(record.rightParentId, name)
      }
    };
  }

  function select(side: Side, owner: FactorOwner) {
    focus = focus?.side === side && focus.owner === owner ? undefined : { side, owner };
  }

  async function copyTrainer(id: string) {
    copyLabel = (await copyText(id)) ? 'Copied' : 'Copy failed';
  }

  $effect(() => {
    if (!copyLabel) return;
    const timer = setTimeout(() => (copyLabel = ''), 2200);
    return () => clearTimeout(timer);
  });
</script>

<Dialog
  id="career-parent-details"
  open
  placement="top"
  compact
  title="Parent details"
  maxWidth="800px"
  maxHeight="92dvh"
  contentPadding="0"
  mobileContentPadding="0"
  onclose={onClose}
>
  {#snippet headerActions()}
    <Button
      size="sm"
      variant="ghost"
      icon="lineage"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      ariaLabel="Lineage planner"
    >
      <span class="planner">Lineage planner</span>
    </Button>
  {/snippet}
  <div class="details">
    <div class="summary">
      <h3>
        <button
          type="button"
          aria-expanded={expanded === 'affinity'}
          onclick={() => (expanded = expanded === 'affinity' ? undefined : 'affinity')}
        >
          <span>
            Affinity <Icon
              name="chevron"
              size={12}
            />
          </span>
          <AffinityStat
            value={candidate.affinityTotal}
            kind="total"
            compact
          />
        </button>
      </h3>
      <div>
        <span>{whites.length ? 'Target whites' : 'Whites'}</span>
        <strong class:match={candidate.goodWhiteCount > 0}>
          {whites.length
            ? candidate.goodWhiteCount + '/' + whites.length
            : candidate.whiteMatchedCount}
        </strong>
      </div>
      <div title={whiteSummary.title}>
        <span>{whiteSummary.label}</span>
        <strong>{whiteSummary.value}</strong>
      </div>
      <h3>
        <button
          type="button"
          aria-expanded={expanded === 'fit'}
          onclick={() => (expanded = expanded === 'fit' ? undefined : 'fit')}
        >
          <span>
            Build fit <Icon
              name="chevron"
              size={12}
            />
          </span>
          <strong class="fit">
            {candidate.score.toFixed(1)}
            <small>/100</small>
          </strong>
        </button>
      </h3>
    </div>

    {#if expanded === 'fit'}
      <section
        class="parts"
        aria-label="Build fit breakdown"
      >
        <b>{loop ? 'Parent Loop' : 'Ace Run'}</b>
        <strong>Points</strong>
        {#each candidate.scoreParts as part (part.category)}
          <span>{scoreLabels[part.category]}</span>
          <strong>{part.points.toFixed(1)} / {part.maximum.toFixed(1)}</strong>
        {/each}
        <p>
          {#if targets.length}
            Only affinity and selected targets contribute.
          {:else}
            With no targets, fit uses affinity, blue, pink and white sparks.
          {/if}
          {#if whites.length || !targets.length}
            {#if loop}
              A white spark is worth more when several veterans carry it.
            {:else}
              White sparks score for distinct skills and their chance to activate at least once per
              run.
            {/if}
          {/if}
          {#if greenTargets.length}
            Only a direct parent who rolled the target unique earns its points.
          {/if}
        </p>
      </section>
    {:else if expanded === 'affinity'}
      <div class="parts">
        {#if affinity}
          <span>{name(first.self.cardId)}</span>
          <strong>
            {affinity.parentOne.total} + {affinity.race.p1Left + affinity.race.p1Right} G1
          </strong>
          {#if second}
            <span>{name(second.self.cardId)}</span>
            <strong>
              {affinity.parentTwo.total} + {affinity.race.p2Left + affinity.race.p2Right} G1
            </strong>
            <span>Between parents</span>
            <strong>{affinity.shared} + {affinity.race.parentPair} G1</strong>
          {/if}
          <b>Total affinity</b>
          <strong>{candidate.affinityBase} base + {candidate.affinityG1} G1</strong>
        {:else}
          <p>Affinity data unavailable.</p>
        {/if}
      </div>
    {/if}

    {#if statTargets.length || greenTargets.length}
      <div class="target-sparks">
        {#if statTargets.length}
          <div class="chips">
            <span>{loop ? 'On parents' : 'In lineage'}</span>
            {#each statTargets as item (item.factorId)}
              <SparkItem
                compact
                tone={item.tone}
                name={item.name}
                level={loop ? item.directStars : item.stars}
                chance={!loop && item.tone === 'pink' ? item.chancePct.toFixed(1) + '%' : undefined}
              />
            {/each}
          </div>
        {/if}
        {#each greenTargets as item (item.factorId)}
          {@const source = branches.find((branch) =>
            branch.uniques.some((skill) => skill.id === item.factorId)
          )}
          <div class="chips">
            <span class:missing={!source}>
              {source?.label ?? (item.stars ? 'Grandparents only' : 'Missing')}
            </span>
            <SparkItem
              compact
              tone="green"
              name={item.name}
              matched={Boolean(source)}
              level={item.directStars || null}
            />
          </div>
        {/each}
      </div>
    {/if}

    <div
      class="lineages"
      class:pair={partner}
    >
      {#each branches as branch (branch.side)}
        <section
          class="lineage"
          aria-label={branch.label + ' lineage'}
        >
          <header>
            <h3>
              <span>{branch.label}</span>
              <b title={name(branch.record.mainParentId)}>{name(branch.record.mainParentId)}</b>
            </h3>
            {#if branch.record.rankScore > 0}
              <RankBadge
                score={branch.record.rankScore}
                size="xs"
              />
            {/if}
          </header>
          <InheritanceCharacterPanel
            record={branch.record}
            {...branch.portraits}
            showNames
            activeFocus={focus?.side === branch.side ? focus.owner : undefined}
            affinity={branch.affinity}
            targetId={traineeCardId}
            onselect={(owner) => select(branch.side, owner)}
          />
          <div class="unique">
            {#each branch.uniques as skill (skill.id)}
              {@const wanted = targetFactors.has(skill.id)}
              <SparkItem
                compact
                tone="green"
                matched={wanted}
                name={skill.name}
                level={skill.stars}
              />
              <Button
                size="sm"
                variant={wanted ? 'secondary' : 'ghost'}
                icon={wanted ? 'check' : 'add'}
                ariaLabel={(wanted ? 'Remove target ' : 'Target ') + skill.name}
                title={(wanted ? 'Remove target ' : 'Target ') + skill.name}
                ariaPressed={wanted}
                onclick={() => onToggleUnique(skill.id)}
              >
                {wanted ? 'Targeted' : 'Target'}
              </Button>
            {:else}
              <span>No green spark recorded</span>
            {/each}
          </div>
          {#if branch.identity || branch.trainerId}
            <div class="owner">
              <span title={branch.identity}>{branch.identity}</span>
              {#if branch.trainerId}
                {@const id = branch.trainerId}
                <Button
                  size="sm"
                  variant="ghost"
                  icon="copy"
                  ariaLabel="Copy trainer ID"
                  title="Copy trainer ID"
                  onclick={() => copyTrainer(id)}
                >
                  {copyLabel || 'Copy ID'}
                </Button>
              {/if}
            </div>
          {/if}
        </section>
      {/each}
    </div>

    <section class="sparks">
      <header>
        <h3>{focus ? active.portraits[focus.owner]?.title : 'Inheritance sparks'}</h3>
        <InspectPopover label="How spark matches are counted">
          {#snippet trigger()}<InfoIcon />{/snippet}
          <p>
            Target whites count each {skillTier.core}, {skillTier.bonus} or selected white spark once
            across the lineage. Build fit rewards the green sparks you selected when direct parents rolled
            them.
          </p>
          <p>
            {#if loop}
              Parent Loop puts white sparks held by the most veterans first. Three veterans with 1★
              each give the same total stars as one veteran with 3★.
            {:else}
              Ace Run shows the chance of inheriting each white spark at least once during the run.
            {/if}
            Select a portrait to see that veteran’s sparks.
          </p>
        </InspectPopover>
        {#if focus}
          <div class="reset-focus">
            <Button
              size="sm"
              variant="secondary"
              onclick={() => (focus = undefined)}
            >
              Show all
            </Button>
          </div>
        {:else if !showMissing}
          <div class="layout">
            <SegmentedControl
              compact
              label="Spark layout"
              options={[
                { value: 'table', label: 'Table' },
                { value: 'chips', label: 'Chips' },
                { value: 'sources', label: 'By source' }
              ]}
              bind:value={layout}
            />
          </div>
        {/if}
      </header>
      {#if targets.length && !focus}
        <div class="spark-tabs">
          <SegmentedControl
            compact
            label="Spark display"
            options={sections}
            bind:value={view}
          />
        </div>
      {/if}
      {#if showMissing}
        {#if absent.length}
          <div class="chips">
            {#each absent as item (item.factorId)}
              {#if item.tone === 'white'}
                <SkillChip
                  compact
                  name={item.name}
                  rarity="normal"
                />
              {:else}
                <SparkItem
                  compact
                  tone={item.tone}
                  name={item.name}
                  level={null}
                />
              {/if}
            {/each}
          </div>
        {/if}
        {#if ancestorOnly.length}
          <div class="chips">
            <p>Grandparents only</p>
            {#each ancestorOnly as item (item.factorId)}
              <SparkItem
                compact
                tone={item.tone}
                name={item.name}
                level={item.stars}
              />
            {/each}
          </div>
        {:else if !missing.length}
          <p>Every target is covered.</p>
        {/if}
      {:else if focus || layout !== 'table'}
        <InheritanceSparkArrays
          compact
          record={active.sparks}
          affinity={active.affinity}
          activeFocus={focus?.owner}
          {characters}
          {...active.portraits}
          partner={focus ? undefined : second?.record}
          {targetFactors}
          {matchesOnly}
          splitSparks={!focus && layout === 'sources'}
          sparkPortraits
          sparkOrder="main"
          hiddenSparkFactorIds={[]}
          bind:sparkPerRun
          bind:showOccurrences
          bind:showP2Sparks
          bind:collapsedWhiteSections
        />
      {:else if visibleRows.length}
        <table
          class="sources"
          class:single={!partner}
          aria-label="Veterans with each spark"
        >
          <thead>
            <tr>
              <th
                scope="col"
                rowspan="2"
              >
                <strong>{loop ? 'Parent Loop' : 'Ace Run'}</strong>
                <span>{loop ? 'Who has each spark' : 'Chance per run'}</span>
              </th>
              <th
                scope="col"
                rowspan="2"
              >
                Veterans
              </th>
              {#each branches as branch (branch.side)}
                <th
                  scope="col"
                  class="parent"
                >
                  {branch.label}
                </th>
                <th
                  scope="colgroup"
                  colspan="2"
                  class="grandparents"
                >
                  <span class="full-label">Grandparents</span>
                  <abbr title="Grandparents">GP1 / GP2</abbr>
                </th>
              {/each}
            </tr>
            <tr>
              {#each veterans as veteran}
                {@const label = veteran.role + ', ' + (veteran.portrait?.title ?? 'Unknown')}
                <th
                  scope="col"
                  class:parent={veteran.owner === 'main'}
                  title={label}
                >
                  <Artwork
                    src={veteran.portrait?.image}
                    alt={label}
                    size="xs"
                    shape="circle"
                  />
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each visibleRows as item (item.id)}
              <tr>
                <th scope="row">
                  <SparkItem
                    compact
                    tone={item.tone}
                    matched={item.matched}
                    name={item.name}
                    level={item.stars}
                    chance={item.chance === undefined ? undefined : item.chance.toFixed(1) + '%'}
                  />
                  {#if item.grandparentsOnly}
                    <span>Grandparents only</span>
                  {/if}
                </th>
                <td class="count">
                  <strong>{item.sources.length}</strong>
                  of {veterans.length}
                </td>
                {#each veterans as veteran}
                  {@const source = item.sources.find(
                    (entry) => entry.side === veteran.side && entry.owner === veteran.owner
                  )}
                  {@const label = veteran.portrait?.title ?? veteran.role}
                  <td
                    class:parent={veteran.owner === 'main'}
                    class:absent={!source}
                    title={label}
                  >
                    {#if source}
                      {source.level}★
                    {:else}
                      -
                    {/if}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      {:else}
        <p>{matchesOnly ? 'No matching sparks in this lineage.' : 'No sparks recorded.'}</p>
      {/if}
    </section>
  </div>
  {#snippet actions()}
    {#if mode === 'pairs' && second}
      <div class="keep">
        <Button
          size="sm"
          variant="secondary"
          ariaLabel="Keep P1, find P2"
          title="Keep P1, find P2"
          onclick={() => onPin('slot1')}
        >
          Keep P1
        </Button>
        <Button
          size="sm"
          variant="secondary"
          ariaLabel="Keep P2, find P1"
          title="Keep P2, find P1"
          onclick={() => onPin('slot2')}
        >
          Keep P2
        </Button>
      </div>
    {:else}
      <Button
        size="sm"
        variant="ghost"
        onclick={onClose}
      >
        Close
      </Button>
    {/if}
    <Button
      size="sm"
      variant="primary"
      icon="check"
      disabled={pinned}
      onclick={() => onPin(mode)}
    >
      {pinned ? 'In use' : action}
    </Button>
  {/snippet}
</Dialog>

<style>
  @import './parent-details.css';
</style>
