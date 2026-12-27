<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { CareerSkillBadgeData } from '@/pages/companion/career/career-helper';
  import {
    estimateSparkChance,
    type SpPlannerResult,
    type SpPlannerSort,
    type SpPlannerStrategy
  } from '@/pages/companion/career/career-planner';
  import type { LoopPresetSkillBucket } from '@/pages/companion/career/spark-presets';
  import SkillChip from './SkillChip.svelte';
  import SkillPoints from './SkillPoints.svelte';
  import {
    CAREER_STAT_KEYS,
    CAREER_STAT_LABELS,
    type CareerHintPoolSkill,
    type CareerPartnerHintPool
  } from './career-types';

  interface Props {
    plan: SpPlannerResult;
    learnedSkills: CareerSkillBadgeData[];
    partnerHintPools?: CareerPartnerHintPool[];
    eventSkillPool?: CareerHintPoolSkill[];
    activeFacility?: number | null;
    activePartnerSlot?: number | null;
    pinnedPartnerSlot?: number | null;
    hasFastLearner?: boolean;
    strategy: SpPlannerStrategy;
    sortBy: SpPlannerSort;
    onstrategychange: (next: SpPlannerStrategy) => void;
    onsortchange: (next: SpPlannerSort) => void;
    ontoggleskill: (skillId: number) => void;
    onresetoverrides: () => void;
    onclearpartner?: () => void;
    hasOverrides?: boolean;
    highlightedSkillIds?: ReadonlySet<number> | null;
    loopSkillStatus?: (skillId: number, name?: string) => LoopPresetSkillBucket | null;
    loopListName?: string | null;
    loopSummary?: string | null;
    loopPresetPicker?: Snippet;
    panelMode?: 'hints' | 'buy' | 'sparks';
    sparksContent?: Snippet;
    sparksSubbarRight?: Snippet;
  }

  let {
    plan,
    learnedSkills,
    partnerHintPools = [],
    eventSkillPool = [],
    activeFacility = null,
    activePartnerSlot = null,
    pinnedPartnerSlot = null,
    hasFastLearner = false,
    strategy,
    sortBy,
    onstrategychange,
    onsortchange,
    ontoggleskill,
    onresetoverrides,
    onclearpartner,
    hasOverrides = false,
    highlightedSkillIds = null,
    loopSkillStatus,
    loopListName = null,
    loopSummary = null,
    loopPresetPicker,
    panelMode = $bindable<'hints' | 'buy' | 'sparks'>('hints'),
    sparksContent,
    sparksSubbarRight
  }: Props = $props();

  const HINT_DISCOUNT_PCT = [0, 10, 20, 30, 35, 40] as const;
  const HINT_PIPS = [1, 2, 3, 4, 5] as const;

  let learnedOpen = $state(true);
  let expandedCardSlots = $state.raw<Set<number>>(new Set());
  let expandedSectionKeys = $state.raw<Set<string>>(new Set());

  $effect(() => {
    if (panelMode === 'sparks' && !sparksContent) {
      panelMode = 'hints';
    }
  });

  function toggleCardPool(slot: number): void {
    const next = new Set(expandedCardSlots);
    if (next.has(slot)) next.delete(slot);
    else next.add(slot);
    expandedCardSlots = next;
  }

  function toggleSection(key: string): void {
    const next = new Set(expandedSectionKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    expandedSectionKeys = next;
  }

  const modeOptions = $derived(
    sparksContent
      ? [
          {
            value: 'hints',
            label: 'Hints',
            title: 'Training and event hint pools with current hint levels'
          },
          { value: 'buy', label: 'Buy', title: 'SP planner picks and rating efficiency' },
          {
            value: 'sparks',
            label: 'Sparks',
            title: 'Live parent spark odds, stat thresholds, and loop skill checklist'
          }
        ]
      : [
          {
            value: 'hints',
            label: 'Hints',
            title: 'Training and event hint pools with current hint levels'
          },
          { value: 'buy', label: 'Buy', title: 'SP planner picks and rating efficiency' }
        ]
  );

  const strategyOptions = [
    { value: 'rating', label: 'Rating', title: 'Maximize aptitude-weighted rating points' },
    {
      value: 'race',
      label: 'Race',
      title: 'Prioritize race value from Skill Explorer and aptitudes'
    },
    { value: 'gold', label: 'Gold', title: 'Prioritize gold and evolved upgrades' }
  ];

  const hasExplorerData = $derived(
    plan.rows.some((row) => row.explorerWinPts !== null && row.explorerWinPts !== undefined)
  );

  const sortOptions = $derived(
    hasExplorerData || sortBy === 'explorer'
      ? [
          {
            value: 'explorer',
            label: 'Win/100',
            title: 'Skill Explorer expected win points per 100 SP'
          },
          { value: 'efficiency', label: 'pts/SP', title: 'Rating points per SP' },
          { value: 'cost', label: 'Cost', title: 'SP cost ascending' },
          { value: 'spark', label: 'Spark', title: 'Parent spark roll chance' }
        ]
      : [
          { value: 'efficiency', label: 'pts/SP', title: 'Rating points per SP' },
          { value: 'cost', label: 'Cost', title: 'SP cost ascending' },
          { value: 'spark', label: 'Spark', title: 'Parent spark roll chance' }
        ]
  );

  function formatHintLevel(hintLevel: number): string {
    const clamped = Math.max(0, Math.trunc(hintLevel));
    if (clamped === 0) return '-';

    return clamped >= 5 ? 'MAX' : `Lv.${clamped}`;
  }

  function formatSparkPct(sparkPct: number | null): string {
    return sparkPct !== null ? `${sparkPct}%` : '-';
  }

  function totalDiscountPct(hintLevel: number): number {
    const clamped = Math.max(0, Math.min(5, Math.trunc(hintLevel)));
    return Math.min(50, (HINT_DISCOUNT_PCT[clamped] ?? 0) + (hasFastLearner ? 10 : 0));
  }

  function skillPriceText(hintLevel: number, baseCost: number): string {
    const discount = totalDiscountPct(hintLevel);
    return `Hint Lv.${Math.max(0, hintLevel)}, ${discount}% off ${baseCost} SP`;
  }

  function facilityKey(index: number | null): (typeof CAREER_STAT_KEYS)[number] | null {
    if (index === null || index < 0 || index >= CAREER_STAT_KEYS.length) return null;
    return CAREER_STAT_KEYS[index] ?? null;
  }

  function toggleCardExpanded(slot: number): void {
    const next = new Set(expandedCardSlots);
    if (next.has(slot)) next.delete(slot);
    else next.add(slot);
    expandedCardSlots = next;
  }

  function skillHintTooltip(skill: CareerHintPoolSkill, gainPerHit?: number): string {
    const sparkPct = estimateSparkChance(skill.rarity, skill.name);
    const sparkSuffix = sparkPct !== null ? `, Spark ${sparkPct}%` : '';
    if (skill.isOwned) return `${skill.name}: Already learned${sparkSuffix}`;
    const curDiscount = totalDiscountPct(skill.currentHintLevel);
    if (skill.currentHintLevel >= 5) {
      return `${skill.name}: Hint Lv.5 Max (-${curDiscount}% SP)${sparkSuffix}`;
    }
    const base =
      skill.currentHintLevel > 0
        ? `${skill.name}: Hint Lv.${skill.currentHintLevel} (-${curDiscount}% SP)`
        : `${skill.name}: No hint yet (Lv.0)`;
    if (gainPerHit && gainPerHit > 0) {
      const nextLv = Math.min(5, skill.currentHintLevel + gainPerHit);
      const nextDisc = totalDiscountPct(nextLv);
      return `${base}, trigger gives +${gainPerHit} Lv to Lv.${nextLv} (-${nextDisc}% SP)${sparkSuffix}`;
    }
    return `${base}${sparkSuffix}`;
  }

  const focusedPartnerPool = $derived(
    activePartnerSlot !== null
      ? (partnerHintPools.find((p) => p.slot === activePartnerSlot) ?? null)
      : null
  );

  const focusedFacilityKey = $derived(focusedPartnerPool ? null : facilityKey(activeFacility));

  const focusedFacilityPools = $derived.by<CareerPartnerHintPool[]>(() => {
    if (focusedPartnerPool || activeFacility === null) return [];
    return partnerHintPools
      .filter((p) => p.facilityIndex === activeFacility)
      .sort((a, b) => Number(b.hasHintNow) - Number(a.hasHintNow) || a.slot - b.slot);
  });

  const activeHintPools = $derived(partnerHintPools.filter((p) => p.hasHintNow));

  const inactiveDeckPools = $derived(partnerHintPools.filter((p) => !p.hasHintNow));

  const coveredSkillIds = $derived.by<Set<number>>(() => {
    const ids = new Set<number>();
    for (const pool of partnerHintPools) {
      for (const sk of pool.trainingSkills) ids.add(sk.skillId);
      for (const sk of pool.eventSkills) ids.add(sk.skillId);
    }
    return ids;
  });

  const focusedFacilitySlotSet = $derived(new Set(focusedFacilityPools.map((p) => p.slot)));

  const otherActiveHintPools = $derived(
    focusedFacilityKey
      ? activeHintPools.filter((p) => !focusedFacilitySlotSet.has(p.slot))
      : activeHintPools
  );

  const otherInactiveDeckPools = $derived(
    focusedFacilityKey
      ? inactiveDeckPools.filter((p) => !focusedFacilitySlotSet.has(p.slot))
      : inactiveDeckPools
  );

  const extraOfferedHints = $derived(plan.rows.filter((row) => !coveredSkillIds.has(row.skillId)));

  const openEventCount = $derived(eventSkillPool.filter((sk) => !sk.isMaxed).length);

  const activeUsefulHintCards = $derived(activeHintPools.filter((p) => !p.allTrainingMaxed).length);
</script>

{#snippet loopTag(skillId: number, name?: string)}
  {@const bucket = loopSkillStatus?.(skillId, name) ?? null}
  {#if bucket}
    <span
      class={`loop-list-tag is-${bucket}`}
      title={`${bucket === 'core' ? 'Core' : bucket === 'flex' ? 'Flex' : 'Banned'} skill in ${loopListName || 'active looping list'}`}
    >
      {bucket === 'core' ? 'Core' : bucket === 'flex' ? 'Flex' : 'Ban'}
    </span>
  {/if}
{/snippet}

{#snippet hintLevelAndSpark(hintLevel: number, isOwned: boolean, sparkPct: number | null)}
  <span
    class="hint-spark-pct"
    title={sparkPct !== null ? `White spark chance ${sparkPct}%` : 'No white spark roll'}
  >
    {formatSparkPct(sparkPct)}
  </span>
  {#if isOwned}
    <span class="hint-owned-slot">
      <span class="hint-status-tag is-owned">Owned</span>
    </span>
  {:else}
    <span
      class="hint-lv-num"
      class:is-max={hintLevel >= 5}
      class:is-zero={hintLevel === 0}
    >
      {formatHintLevel(hintLevel)}
    </span>
    <span
      class="hint-pips"
      aria-hidden="true"
    >
      {#each HINT_PIPS as pip (pip)}
        <span
          class="hint-pip"
          class:is-filled={pip <= hintLevel}
          class:is-max={hintLevel >= 5}
        ></span>
      {/each}
    </span>
  {/if}
{/snippet}

{#snippet buyTable(rows: SpPlannerResult['rows'])}
  <table
    class="sp-table"
    class:is-sort-explorer={sortBy === 'explorer'}
  >
    <thead>
      <tr>
        <th
          scope="col"
          class="sp-col-pick"
        >
          Pick
        </th>
        <th
          scope="col"
          class="sp-col-name"
        >
          Hinted Skill
        </th>
        <th
          scope="col"
          class="sp-col-hint"
        >
          Hint
        </th>
        <th
          scope="col"
          class="sp-col-cost"
        >
          Cost
        </th>
        <th
          scope="col"
          class="sp-col-pts"
        >
          +Pts
        </th>
        <th
          scope="col"
          class="sp-col-eff"
        >
          pts/SP
        </th>
        {#if hasExplorerData}
          <th
            scope="col"
            class="sp-col-exp"
            title="Skill Explorer expected win points per 100 SP"
          >
            Win/100
          </th>
        {/if}
        <th
          scope="col"
          class="sp-col-spark"
        >
          Spark
        </th>
      </tr>
    </thead>
    <tbody>
      {#each rows as row (row.skillId)}
        {@const discount = totalDiscountPct(row.hintLevel)}
        {@const loopBucket = loopSkillStatus?.(row.skillId, row.name) ?? null}
        <tr
          class:is-picked={row.recommended}
          class:is-avoided={row.avoided || row.ratingPoints <= 0}
          class:is-event-highlighted={Boolean(highlightedSkillIds?.has(row.skillId))}
          class:is-loop-core={!row.recommended && loopBucket === 'core'}
          tabindex="0"
          onclick={() => ontoggleskill(row.skillId)}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              ontoggleskill(row.skillId);
            }
          }}
          title={`${skillPriceText(row.hintLevel, row.baseCost)}. Click to cycle Auto / Lock / Drop${row.sparkChancePct !== null ? ` (Spark roll ${row.sparkChancePct}%)` : ''}`}
        >
          <td class="sp-col-pick">
            <span
              class="pick-pill"
              class:pick-pill--lock={row.locked}
              class:pick-pill--auto={row.recommended && !row.locked}
              class:pick-pill--skip={row.avoided}
            >
              {row.locked ? 'LOCK' : row.avoided ? 'DROP' : row.recommended ? 'BUY' : '-'}
            </span>
          </td>
          <td class="sp-col-name">
            <span class="sp-skill-wrap">
              <SkillChip
                name={row.name}
                icon={row.icon}
                rarity={row.rarity}
                variant="row"
              />
              {@render loopTag(row.skillId, row.name)}
            </span>
          </td>
          <td class="sp-col-hint">
            <span
              class="hint-gauge"
              title={row.hintLevel > 0
                ? `Hint Lv.${row.hintLevel} (-${discount}%)`
                : 'No hint discount (Lv.0)'}
            >
              <span
                class="hint-lv-txt"
                class:is-max={row.hintLevel >= 5}
                class:is-zero={row.hintLevel === 0}
              >
                {formatHintLevel(row.hintLevel)}
              </span>
              <span
                class="hint-pips"
                aria-hidden="true"
              >
                {#each HINT_PIPS as pip (pip)}
                  <span
                    class="hint-pip"
                    class:is-filled={pip <= row.hintLevel}
                    class:is-max={row.hintLevel >= 5}
                  ></span>
                {/each}
              </span>
            </span>
          </td>
          <td class="sp-col-cost">
            <span class="sp-cost-cell">
              {#if discount > 0 && row.spCost < row.baseCost}
                <s class="sp-base-strike">{row.baseCost}</s>
              {/if}
              <SkillPoints value={row.spCost} />
            </span>
          </td>
          <td
            class="sp-num sp-col-pts"
            class:sp-pts={row.ratingPoints > 0}
            class:sp-pts--neg={row.ratingPoints < 0}
          >
            {row.ratingPoints > 0 ? `+${row.ratingPoints}` : row.ratingPoints}
          </td>
          <td class="sp-num sp-col-eff">{row.ptsPerSp.toFixed(2)}</td>
          {#if hasExplorerData}
            <td
              class="sp-num sp-col-exp"
              class:sp-exp--good={(row.explorerWinPer100Sp ?? 0) >= 1}
              title={row.explorerWinPts !== null && row.explorerWinPts !== undefined
                ? `Skill Explorer: ${row.explorerWinPts >= 0 ? '+' : ''}${row.explorerWinPts.toFixed(2)} win pts overall`
                : 'No Skill Explorer data for this skill'}
            >
              {row.explorerWinPer100Sp !== null && row.explorerWinPer100Sp !== undefined
                ? row.explorerWinPer100Sp.toFixed(2)
                : '-'}
            </td>
          {/if}
          <td class="sp-num sp-col-spark">
            {formatSparkPct(row.sparkChancePct)}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
{/snippet}

<section
  class="sp-section"
  aria-label="Skill hints and SP planner"
>
  <header class="sp-head">
    <div class="sp-title-group">
      <h3>{panelMode === 'sparks' ? 'Sparks' : 'Skills'}</h3>
      {#if panelMode === 'hints'}
        {#if activeHintPools.length > 0}
          <span
            class="sp-count-tag"
            class:is-all-maxed={activeUsefulHintCards === 0}
            title={`${activeHintPools.length} active hint partner${activeHintPools.length === 1 ? '' : 's'} this turn`}
          >
            {activeUsefulHintCards === 0 ? 'All ! maxed' : `${activeHintPools.length} ! active`}
          </span>
        {:else if plan.rows.length > 0}
          <span class="sp-count-tag">{plan.rows.length} hints</span>
        {/if}
      {:else if panelMode === 'buy' && plan.rows.length > 0}
        <span
          class="sp-budget-inline"
          title={`Spent ${plan.spentSp} of ${plan.budget} SP across ${plan.pickedCount} recommended picks${hasFastLearner ? ' (includes Fast Learner -10% cost)' : ''}`}
        >
          <SkillPoints
            value={plan.spentSp}
            budget={plan.budget}
          />
        </span>
      {:else if panelMode === 'buy'}
        <span class="sp-budget-inline">
          <SkillPoints value={plan.budget} />
        </span>
      {/if}
    </div>

    {#if loopPresetPicker}
      <div
        class="sp-head-picker"
        title={loopSummary
          ? `${loopListName || 'Looping list'}: ${loopSummary}`
          : loopListName || undefined}
      >
        {@render loopPresetPicker()}
      </div>
    {/if}

    <div
      class="sp-controls"
      class:is-push-right={!loopPresetPicker}
    >
      <SegmentedControl
        label="Skills panel view"
        compact
        options={modeOptions}
        value={panelMode}
        onchange={(next) => (panelMode = next as 'hints' | 'buy' | 'sparks')}
      />
    </div>
  </header>

  {#if panelMode === 'sparks' && sparksSubbarRight}
    <div class="sp-subbar">
      <div class="sp-subbar-sparks">
        {@render sparksSubbarRight()}
      </div>
    </div>
  {/if}

  {#if panelMode === 'sparks' && sparksContent}
    <div class="sp-sparks-body">
      {@render sparksContent()}
    </div>
  {:else if panelMode === 'hints'}
    <div class="hints-scroll">
      {#if focusedPartnerPool}
        {@const facKey = facilityKey(focusedPartnerPool.facilityIndex)}
        <div class="hint-group is-focused">
          <div class="hint-group-head">
            <span class="hint-card-id">
              {#if focusedPartnerPool.image}
                <img
                  class="hint-card-thumb"
                  src={focusedPartnerPool.image}
                  alt=""
                  width="16"
                  height="16"
                  decoding="async"
                />
              {/if}
              <strong>{focusedPartnerPool.name}</strong>
              {#if facKey}
                <span class="hint-fac-mini">
                  <img
                    src={statIcon(facKey)}
                    alt=""
                    width="10"
                    height="10"
                    decoding="async"
                  />
                  <span>{CAREER_STAT_LABELS[facKey].short}</span>
                </span>
              {/if}
            </span>
            <span class="hint-group-meta">
              {#if focusedPartnerPool.hasHintNow}
                <span
                  class="hint-live-pill"
                  class:is-maxed={focusedPartnerPool.allTrainingMaxed}
                >
                  ! +{focusedPartnerPool.hintGainPerHit} Lv
                </span>
              {:else}
                <span class="hint-gain-pill">+{focusedPartnerPool.hintGainPerHit} Lv</span>
              {/if}
              {#if pinnedPartnerSlot === focusedPartnerPool.slot && onclearpartner}
                <span class="hint-clear-wrap">
                  <Button
                    variant="secondary"
                    size="sm"
                    onclick={() => onclearpartner?.()}
                  >
                    Clear
                  </Button>
                </span>
              {/if}
            </span>
          </div>

          {#if focusedPartnerPool.trainingSkills.length > 0}
            <div class="hint-sub-bar">
              <span>Training hints</span>
              <span
                class="hint-pool-state"
                class:is-done={focusedPartnerPool.allTrainingMaxed}
              >
                {focusedPartnerPool.allTrainingMaxed
                  ? 'All maxed'
                  : `${focusedPartnerPool.openTrainingCount}/${focusedPartnerPool.trainingSkills.length} open`}
              </span>
            </div>
            <ul class="hint-skill-list">
              {#each focusedPartnerPool.trainingSkills as sk (`foc-t-${focusedPartnerPool.slot}-${sk.skillId}`)}
                {@const loopBucket = loopSkillStatus?.(sk.skillId, sk.name) ?? null}
                <li
                  class="hint-skill-row"
                  class:is-maxed={sk.isMaxed}
                  class:is-highlighted={Boolean(highlightedSkillIds?.has(sk.skillId))}
                  class:is-loop-core={loopBucket === 'core'}
                  title={skillHintTooltip(sk, focusedPartnerPool.hintGainPerHit)}
                >
                  <span class="hint-skill-name">
                    <SkillChip
                      name={sk.name}
                      icon={sk.icon}
                      rarity={sk.rarity}
                      variant="row"
                    />
                    {@render loopTag(sk.skillId, sk.name)}
                  </span>
                  <span class="hint-skill-right">
                    {@render hintLevelAndSpark(
                      sk.currentHintLevel,
                      sk.isOwned,
                      estimateSparkChance(sk.rarity, sk.name)
                    )}
                  </span>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="hint-empty-sub">No training hint skills on this card.</p>
          {/if}

          {#if focusedPartnerPool.eventSkills.length > 0}
            <div class="hint-sub-bar">
              <span>Event skills</span>
              <span class="hint-pool-state">{focusedPartnerPool.eventSkills.length}</span>
            </div>
            <ul class="hint-skill-list">
              {#each focusedPartnerPool.eventSkills as sk (`foc-e-${focusedPartnerPool.slot}-${sk.skillId}`)}
                {@const loopBucket = loopSkillStatus?.(sk.skillId, sk.name) ?? null}
                <li
                  class="hint-skill-row"
                  class:is-maxed={sk.isMaxed}
                  class:is-highlighted={Boolean(highlightedSkillIds?.has(sk.skillId))}
                  class:is-loop-core={loopBucket === 'core'}
                  title={skillHintTooltip(sk, sk.eventHintDelta)}
                >
                  <span class="hint-skill-name">
                    <SkillChip
                      name={sk.name}
                      icon={sk.icon}
                      rarity={sk.rarity}
                      variant="row"
                    />
                    {@render loopTag(sk.skillId, sk.name)}
                    {#if sk.eventHintDelta && sk.eventHintDelta > 0}
                      <span class="hint-ev-delta">+{sk.eventHintDelta}</span>
                    {/if}
                  </span>
                  <span class="hint-skill-right">
                    {@render hintLevelAndSpark(
                      sk.currentHintLevel,
                      sk.isOwned,
                      estimateSparkChance(sk.rarity, sk.name)
                    )}
                  </span>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      {:else}
        {#if focusedFacilityKey}
          <div class="hint-fac-banner">
            <img
              src={statIcon(focusedFacilityKey)}
              alt=""
              width="12"
              height="12"
              decoding="async"
            />
            <strong>{CAREER_STAT_LABELS[focusedFacilityKey].full} training hints</strong>
          </div>

          {#if focusedFacilityPools.length === 0}
            <p class="hint-empty-sub">
              No deck support cards on {CAREER_STAT_LABELS[focusedFacilityKey].short} this turn.
            </p>
          {:else}
            {#if !focusedFacilityPools.some((p) => p.hasHintNow)}
              <div class="hint-quiet-banner">
                No active ! hint on {CAREER_STAT_LABELS[focusedFacilityKey].short} this turn.
              </div>
            {/if}
            {#each focusedFacilityPools as pool (pool.slot)}
              {@const isExpanded = pool.hasHintNow || expandedCardSlots.has(pool.slot)}
              <div
                class="hint-group"
                class:is-focused={pool.hasHintNow}
                class:is-muted-group={!pool.hasHintNow}
              >
                {#if pool.hasHintNow}
                  <div class="hint-group-head">
                    <span class="hint-card-id">
                      {#if pool.image}
                        <img
                          class="hint-card-thumb"
                          src={pool.image}
                          alt=""
                          width="16"
                          height="16"
                          decoding="async"
                        />
                      {/if}
                      <strong>{pool.name}</strong>
                    </span>
                    <span class="hint-group-meta">
                      <span
                        class="hint-live-pill"
                        class:is-maxed={pool.allTrainingMaxed}
                      >
                        ! +{pool.hintGainPerHit} Lv
                      </span>
                      {#if pool.trainingSkills.length > 0}
                        <span
                          class="hint-pool-state"
                          class:is-done={pool.allTrainingMaxed}
                        >
                          {pool.allTrainingMaxed
                            ? 'All maxed'
                            : `${pool.openTrainingCount}/${pool.trainingSkills.length}`}
                        </span>
                      {/if}
                    </span>
                  </div>
                {:else}
                  <button
                    type="button"
                    class="hint-collapse-btn"
                    aria-expanded={isExpanded}
                    onclick={() => toggleCardPool(pool.slot)}
                  >
                    <span class="hint-card-id">
                      {#if pool.image}
                        <img
                          class="hint-card-thumb"
                          src={pool.image}
                          alt=""
                          width="16"
                          height="16"
                          decoding="async"
                        />
                      {/if}
                      <strong>{pool.name}</strong>
                    </span>
                    <span class="hint-group-meta">
                      <span class="hint-no-trigger">No ! now</span>
                      {#if pool.trainingSkills.length > 0}
                        <span
                          class="hint-pool-state"
                          class:is-done={pool.allTrainingMaxed}
                        >
                          {pool.allTrainingMaxed
                            ? 'All maxed'
                            : `${pool.openTrainingCount}/${pool.trainingSkills.length}`}
                        </span>
                      {/if}
                      <span
                        class="hint-chevron"
                        class:is-open={isExpanded}
                      >
                        <Icon
                          name="chevron"
                          size={11}
                        />
                      </span>
                    </span>
                  </button>
                {/if}

                {#if isExpanded && pool.trainingSkills.length > 0}
                  <ul class="hint-skill-list">
                    {#each pool.trainingSkills as sk (`fac-${pool.slot}-${sk.skillId}`)}
                      {@const loopBucket = loopSkillStatus?.(sk.skillId, sk.name) ?? null}
                      <li
                        class="hint-skill-row"
                        class:is-maxed={sk.isMaxed}
                        class:is-highlighted={Boolean(highlightedSkillIds?.has(sk.skillId))}
                        class:is-loop-core={loopBucket === 'core'}
                        title={skillHintTooltip(sk, pool.hintGainPerHit)}
                      >
                        <span class="hint-skill-name">
                          <SkillChip
                            name={sk.name}
                            icon={sk.icon}
                            rarity={sk.rarity}
                            variant="row"
                          />
                          {@render loopTag(sk.skillId, sk.name)}
                        </span>
                        <span class="hint-skill-right">
                          {@render hintLevelAndSpark(
                            sk.currentHintLevel,
                            sk.isOwned,
                            estimateSparkChance(sk.rarity, sk.name)
                          )}
                        </span>
                      </li>
                    {/each}
                  </ul>
                {/if}
              </div>
            {/each}
          {/if}
        {/if}

        {#if otherActiveHintPools.length > 0}
          {#if focusedFacilityKey}
            {@const otherOpen = expandedSectionKeys.has('other')}
            <div class="hint-group is-muted-group">
              <button
                type="button"
                class="hint-collapse-btn"
                aria-expanded={otherOpen}
                onclick={() => toggleSection('other')}
              >
                <span class="hint-section-title">Other facilities</span>
                <span class="hint-group-meta">
                  <span class="hint-pool-state">{otherActiveHintPools.length} ! active</span>
                  <span
                    class="hint-chevron"
                    class:is-open={otherOpen}
                  >
                    <Icon
                      name="chevron"
                      size={11}
                    />
                  </span>
                </span>
              </button>
              {#if otherOpen}
                {#each otherActiveHintPools as pool (pool.slot)}
                  {@const facKey = facilityKey(pool.facilityIndex)}
                  <div class="hint-group-sub">
                    <div class="hint-group-head">
                      <span class="hint-card-id">
                        {#if pool.image}
                          <img
                            class="hint-card-thumb"
                            src={pool.image}
                            alt=""
                            width="16"
                            height="16"
                            decoding="async"
                          />
                        {/if}
                        <strong>{pool.name}</strong>
                        {#if facKey}
                          <span class="hint-fac-mini">
                            <img
                              src={statIcon(facKey)}
                              alt=""
                              width="10"
                              height="10"
                              decoding="async"
                            />
                            <span>{CAREER_STAT_LABELS[facKey].short}</span>
                          </span>
                        {/if}
                      </span>
                      <span class="hint-group-meta">
                        <span
                          class="hint-live-pill"
                          class:is-maxed={pool.allTrainingMaxed}
                        >
                          ! +{pool.hintGainPerHit} Lv
                        </span>
                      </span>
                    </div>
                    {#if pool.trainingSkills.length > 0}
                      <ul class="hint-skill-list">
                        {#each pool.trainingSkills as sk (`act-${pool.slot}-${sk.skillId}`)}
                          {@const loopBucket = loopSkillStatus?.(sk.skillId, sk.name) ?? null}
                          <li
                            class="hint-skill-row"
                            class:is-maxed={sk.isMaxed}
                            class:is-highlighted={Boolean(highlightedSkillIds?.has(sk.skillId))}
                            class:is-loop-core={loopBucket === 'core'}
                            title={skillHintTooltip(sk, pool.hintGainPerHit)}
                          >
                            <span class="hint-skill-name">
                              <SkillChip
                                name={sk.name}
                                icon={sk.icon}
                                rarity={sk.rarity}
                                variant="row"
                              />
                              {@render loopTag(sk.skillId, sk.name)}
                            </span>
                            <span class="hint-skill-right">
                              {@render hintLevelAndSpark(
                                sk.currentHintLevel,
                                sk.isOwned,
                                estimateSparkChance(sk.rarity, sk.name)
                              )}
                            </span>
                          </li>
                        {/each}
                      </ul>
                    {/if}
                  </div>
                {/each}
              {/if}
            </div>
          {:else}
            {#each otherActiveHintPools as pool (pool.slot)}
              {@const facKey = facilityKey(pool.facilityIndex)}
              <div class="hint-group is-focused">
                <div class="hint-group-head">
                  <span class="hint-card-id">
                    {#if pool.image}
                      <img
                        class="hint-card-thumb"
                        src={pool.image}
                        alt=""
                        width="16"
                        height="16"
                        decoding="async"
                      />
                    {/if}
                    <strong>{pool.name}</strong>
                    {#if facKey}
                      <span class="hint-fac-mini">
                        <img
                          src={statIcon(facKey)}
                          alt=""
                          width="10"
                          height="10"
                          decoding="async"
                        />
                        <span>{CAREER_STAT_LABELS[facKey].short}</span>
                      </span>
                    {/if}
                  </span>
                  <span class="hint-group-meta">
                    <span
                      class="hint-live-pill"
                      class:is-maxed={pool.allTrainingMaxed}
                    >
                      ! +{pool.hintGainPerHit} Lv
                    </span>
                    {#if pool.trainingSkills.length > 0}
                      <span
                        class="hint-pool-state"
                        class:is-done={pool.allTrainingMaxed}
                      >
                        {pool.allTrainingMaxed
                          ? 'All maxed'
                          : `${pool.openTrainingCount}/${pool.trainingSkills.length}`}
                      </span>
                    {/if}
                  </span>
                </div>

                {#if pool.trainingSkills.length > 0}
                  <ul class="hint-skill-list">
                    {#each pool.trainingSkills as sk (`act-${pool.slot}-${sk.skillId}`)}
                      {@const loopBucket = loopSkillStatus?.(sk.skillId, sk.name) ?? null}
                      <li
                        class="hint-skill-row"
                        class:is-maxed={sk.isMaxed}
                        class:is-highlighted={Boolean(highlightedSkillIds?.has(sk.skillId))}
                        class:is-loop-core={loopBucket === 'core'}
                        title={skillHintTooltip(sk, pool.hintGainPerHit)}
                      >
                        <span class="hint-skill-name">
                          <SkillChip
                            name={sk.name}
                            icon={sk.icon}
                            rarity={sk.rarity}
                            variant="row"
                          />
                          {@render loopTag(sk.skillId, sk.name)}
                        </span>
                        <span class="hint-skill-right">
                          {@render hintLevelAndSpark(
                            sk.currentHintLevel,
                            sk.isOwned,
                            estimateSparkChance(sk.rarity, sk.name)
                          )}
                        </span>
                      </li>
                    {/each}
                  </ul>
                {:else}
                  <p class="hint-empty-sub">Hint skill pool unavailable.</p>
                {/if}
              </div>
            {/each}
          {/if}
        {:else if !focusedFacilityKey && extraOfferedHints.length === 0 && eventSkillPool.length === 0}
          <div class="hint-quiet-banner">No active ! training hints this turn.</div>
        {/if}

        {#if eventSkillPool.length > 0}
          {@const eventsOpen = !focusedFacilityKey || expandedSectionKeys.has('events')}
          <div
            class="hint-group"
            class:is-muted-group={Boolean(focusedFacilityKey)}
          >
            {#if focusedFacilityKey}
              <button
                type="button"
                class="hint-collapse-btn"
                aria-expanded={eventsOpen}
                onclick={() => toggleSection('events')}
              >
                <span class="hint-section-title">Event Skills</span>
                <span class="hint-group-meta">
                  <span
                    class="hint-pool-state"
                    class:is-done={openEventCount === 0}
                  >
                    {openEventCount === 0
                      ? 'All maxed'
                      : `${openEventCount}/${eventSkillPool.length} open`}
                  </span>
                  <span
                    class="hint-chevron"
                    class:is-open={eventsOpen}
                  >
                    <Icon
                      name="chevron"
                      size={11}
                    />
                  </span>
                </span>
              </button>
            {:else}
              <div class="hint-group-head">
                <span class="hint-section-title">Event Skills</span>
                <span
                  class="hint-pool-state"
                  class:is-done={openEventCount === 0}
                >
                  {openEventCount === 0
                    ? 'All maxed'
                    : `${openEventCount}/${eventSkillPool.length} open`}
                </span>
              </div>
            {/if}
            {#if eventsOpen}
              <ul class="hint-skill-list">
                {#each eventSkillPool as sk (`ev-${sk.sourceSlot ?? 0}-${sk.skillId}`)}
                  {@const loopBucket = loopSkillStatus?.(sk.skillId, sk.name) ?? null}
                  <li
                    class="hint-skill-row"
                    class:is-maxed={sk.isMaxed}
                    class:is-highlighted={Boolean(highlightedSkillIds?.has(sk.skillId))}
                    class:is-loop-core={loopBucket === 'core'}
                    title={`${sk.sourceCardName ?? 'Event'}${sk.eventTitle ? ` (${sk.eventTitle})` : ''}: ${skillHintTooltip(sk, sk.eventHintDelta)}`}
                  >
                    <span class="hint-skill-name">
                      <SkillChip
                        name={sk.name}
                        icon={sk.icon}
                        rarity={sk.rarity}
                        variant="row"
                      />
                      {@render loopTag(sk.skillId, sk.name)}
                      {#if sk.sourceCardImage}
                        <img
                          class="hint-src-thumb"
                          src={sk.sourceCardImage}
                          alt={sk.sourceCardName ?? ''}
                          title={sk.sourceCardName ?? ''}
                          width="14"
                          height="14"
                          decoding="async"
                        />
                      {:else if sk.sourceCardName}
                        <span class="hint-src-tag">{sk.sourceCardName}</span>
                      {/if}
                    </span>
                    <span class="hint-skill-right">
                      {@render hintLevelAndSpark(
                        sk.currentHintLevel,
                        sk.isOwned,
                        estimateSparkChance(sk.rarity, sk.name)
                      )}
                    </span>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {/if}

        {#if extraOfferedHints.length > 0}
          {@const offeredOpen = !focusedFacilityKey || expandedSectionKeys.has('offered')}
          <div
            class="hint-group"
            class:is-muted-group={Boolean(focusedFacilityKey)}
          >
            {#if focusedFacilityKey}
              <button
                type="button"
                class="hint-collapse-btn"
                aria-expanded={offeredOpen}
                onclick={() => toggleSection('offered')}
              >
                <span class="hint-section-title">Offered Hints</span>
                <span class="hint-group-meta">
                  <span class="hint-pool-state">{extraOfferedHints.length}</span>
                  <span
                    class="hint-chevron"
                    class:is-open={offeredOpen}
                  >
                    <Icon
                      name="chevron"
                      size={11}
                    />
                  </span>
                </span>
              </button>
            {:else}
              <div class="hint-group-head">
                <span class="hint-section-title">
                  {activeHintPools.length === 0 && eventSkillPool.length === 0
                    ? 'Offered Hints'
                    : 'Other Offered Hints'}
                </span>
                <span class="hint-pool-state">{extraOfferedHints.length}</span>
              </div>
            {/if}
            {#if offeredOpen}
              <ul class="hint-skill-list">
                {#each extraOfferedHints as row (`extra-${row.skillId}`)}
                  {@const loopBucket = loopSkillStatus?.(row.skillId, row.name) ?? null}
                  <li
                    class="hint-skill-row"
                    class:is-maxed={row.hintLevel >= 5}
                    class:is-highlighted={Boolean(highlightedSkillIds?.has(row.skillId))}
                    class:is-loop-core={loopBucket === 'core'}
                    title={`${row.name}: Hint Lv.${row.hintLevel} (-${totalDiscountPct(row.hintLevel)}% SP)`}
                  >
                    <span class="hint-skill-name">
                      <SkillChip
                        name={row.name}
                        icon={row.icon}
                        rarity={row.rarity}
                        variant="row"
                      />
                      {@render loopTag(row.skillId, row.name)}
                    </span>
                    <span class="hint-skill-right">
                      {@render hintLevelAndSpark(row.hintLevel, false, row.sparkChancePct)}
                    </span>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        {/if}

        {#if otherInactiveDeckPools.some((p) => p.trainingSkills.length > 0)}
          <div class="hint-group">
            <div class="hint-group-head">
              <span class="hint-section-title">Deck Hint Pools</span>
              <span class="hint-pool-state">Expand</span>
            </div>
            {#each otherInactiveDeckPools as pool (pool.slot)}
              {#if pool.trainingSkills.length > 0}
                {@const isOpen = expandedCardSlots.has(pool.slot)}
                {@const facKey = facilityKey(pool.facilityIndex)}
                <div class="hint-accordion">
                  <button
                    type="button"
                    class="hint-acc-btn"
                    aria-expanded={isOpen}
                    onclick={() => toggleCardExpanded(pool.slot)}
                  >
                    <span class="hint-card-id">
                      {#if pool.image}
                        <img
                          class="hint-card-thumb"
                          src={pool.image}
                          alt=""
                          width="15"
                          height="15"
                          decoding="async"
                        />
                      {/if}
                      <span>{pool.name}</span>
                      {#if facKey}
                        <span class="hint-fac-mini">
                          <img
                            src={statIcon(facKey)}
                            alt=""
                            width="10"
                            height="10"
                            decoding="async"
                          />
                        </span>
                      {/if}
                    </span>
                    <span class="hint-group-meta">
                      <span class="hint-gain-pill">+{pool.hintGainPerHit}</span>
                      <span
                        class="hint-pool-state"
                        class:is-done={pool.allTrainingMaxed}
                      >
                        {pool.allTrainingMaxed
                          ? 'Maxed'
                          : `${pool.openTrainingCount}/${pool.trainingSkills.length}`}
                      </span>
                      <span class="hint-acc-caret">{isOpen ? '▴' : '▾'}</span>
                    </span>
                  </button>
                  {#if isOpen}
                    <ul class="hint-skill-list">
                      {#each pool.trainingSkills as sk (`deck-${pool.slot}-${sk.skillId}`)}
                        {@const loopBucket = loopSkillStatus?.(sk.skillId, sk.name) ?? null}
                        <li
                          class="hint-skill-row"
                          class:is-maxed={sk.isMaxed}
                          class:is-highlighted={Boolean(highlightedSkillIds?.has(sk.skillId))}
                          class:is-loop-core={loopBucket === 'core'}
                          title={skillHintTooltip(sk, pool.hintGainPerHit)}
                        >
                          <span class="hint-skill-name">
                            <SkillChip
                              name={sk.name}
                              icon={sk.icon}
                              rarity={sk.rarity}
                              variant="row"
                            />
                            {@render loopTag(sk.skillId, sk.name)}
                          </span>
                          <span class="hint-skill-right">
                            {@render hintLevelAndSpark(
                              sk.currentHintLevel,
                              sk.isOwned,
                              estimateSparkChance(sk.rarity, sk.name)
                            )}
                          </span>
                        </li>
                      {/each}
                    </ul>
                  {/if}
                </div>
              {/if}
            {/each}
          </div>
        {/if}
      {/if}
    </div>
  {:else}
    <div class="sp-buy-controls">
      <SegmentedControl
        label="SP planner strategy"
        compact
        options={strategyOptions}
        value={strategy}
        onchange={(next) => onstrategychange(next as SpPlannerStrategy)}
      />
      {#if plan.rows.length > 0}
        <SegmentedControl
          label="Sort offered skills"
          compact
          options={sortOptions}
          value={sortBy}
          onchange={(next) => onsortchange(next as SpPlannerSort)}
        />
      {/if}
    </div>

    {#if plan.rows.length > 0}
      {@const canSplitBuy = plan.rows.length > 6}
      {@const buyMid = Math.ceil(plan.rows.length / 2)}
      <div class="sp-table-scroll">
        <div
          class="sp-buy-single"
          class:is-splittable={canSplitBuy}
        >
          {@render buyTable(plan.rows)}
        </div>
        {#if canSplitBuy}
          <div class="sp-buy-split">
            <div class="sp-buy-half">
              {@render buyTable(plan.rows.slice(0, buyMid))}
            </div>
            <div class="sp-buy-half">
              {@render buyTable(plan.rows.slice(buyMid))}
            </div>
          </div>
        {/if}
      </div>
      <div class="sp-summary-bar">
        <div class="sp-summary-metrics">
          <span
            class="sp-summary-rating"
            title="Estimated evaluation rating points gained from recommended skill picks"
          >
            +{plan.gainedRating.toLocaleString('en-US')} Eval pts
          </span>
          <span class="sp-summary-sep"></span>
          <span>{plan.remainingSp.toLocaleString('en-US')} SP left</span>
          {#if hasFastLearner}
            <span class="sp-summary-sep"></span>
            <span class="sp-summary-buff">-10%</span>
          {/if}
        </div>
        {#if hasOverrides}
          <div class="sp-reset-btn">
            <Button
              variant="secondary"
              size="sm"
              onclick={onresetoverrides}
            >
              Reset
            </Button>
          </div>
        {/if}
      </div>
    {:else}
      <p class="sp-empty-note">
        No skill hints offered yet. Picks update automatically as hints drop.
      </p>
    {/if}
  {/if}

  {#if panelMode !== 'sparks' && learnedSkills.length > 0}
    <section
      class="sp-learned-panel"
      aria-label="Learned skills"
    >
      <button
        type="button"
        class="sp-learned-head"
        aria-expanded={learnedOpen}
        onclick={() => (learnedOpen = !learnedOpen)}
      >
        <span class="sp-learned-label">Learned ({learnedSkills.length})</span>
        <span
          class="hint-chevron"
          class:is-open={learnedOpen}
        >
          <Icon
            name="chevron"
            size={11}
          />
        </span>
      </button>
      {#if learnedOpen}
        <div class="sp-learned-grid">
          {#each learnedSkills as skill, idx (`learned-${skill.skillId}-${idx}`)}
            {@const loopBucket = loopSkillStatus?.(skill.skillId, skill.name) ?? null}
            <span
              class="sp-learned-item"
              class:is-loop-core={loopBucket === 'core'}
            >
              <SkillChip
                name={skill.name}
                icon={skill.icon}
                level={skill.level > 1 ? `Lv.${skill.level}` : undefined}
                rarity={skill.rarity}
                variant="row"
              />
              {@render loopTag(skill.skillId, skill.name)}
            </span>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
</section>

<style>
  .sp-section {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    min-width: 0;
    container-type: inline-size;
  }

  .sp-sparks-body {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-height: 0;
    min-width: 0;
    overflow-y: auto;
    padding: 6px 8px;
  }

  .sp-head {
    --control-height: 24px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
    min-height: 32px;
    padding: 4px 8px;
    border-bottom: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .sp-title-group {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }

  .sp-title-group h3 {
    margin: 0;
    font-size: var(--font-sm);
    font-weight: 750;
    color: var(--color-text);
    white-space: nowrap;
    flex: none;
  }

  .sp-count-tag {
    padding: 2px 6px;
    border-radius: var(--radius-xs);
    background: rgb(var(--accent-error-rgb) / 0.16);
    color: var(--accent-error);
    font-size: var(--font-xs);
    font-weight: 750;
    line-height: 1.2;
    white-space: nowrap;
    flex: none;
  }

  .sp-count-tag.is-all-maxed {
    background: var(--surface-3);
    color: var(--color-text-muted);
  }

  .sp-budget-inline {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--font-xs);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
    white-space: nowrap;
    flex: none;
  }

  .sp-head-picker {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    flex: 0 1 auto;
    min-width: 0;
    margin-left: auto;
  }

  .sp-head-picker :global(.loop-picker-anchor),
  .sp-head-picker :global(.inspect),
  .sp-head-picker :global(.trigger),
  .sp-head-picker :global(.loop-picker-trigger) {
    min-width: 0;
    max-width: 100%;
  }

  .sp-head-picker :global(.trigger) {
    display: inline-flex;
  }

  .sp-head-picker :global(.loop-picker-trigger.is-compact) {
    height: 24px;
    padding: 0 7px;
  }

  .sp-head-picker :global(.loop-picker-val) {
    max-width: 168px;
  }

  .sp-controls {
    --segmented-compact-height: 24px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    min-width: 0;
  }

  .sp-controls.is-push-right {
    margin-left: auto;
  }

  .sp-subbar {
    --control-height: 22px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 30px;
    padding: 3px 8px;
    background: color-mix(in srgb, var(--surface-3) 38%, transparent);
    border-bottom: 1px solid var(--border-subtle);
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }

  .sp-subbar-sparks {
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
  }

  @container (max-width: 390px) {
    .sp-head {
      flex-wrap: wrap;
      padding: 4px 7px;
      gap: 4px 6px;
    }

    .sp-head-picker {
      order: 3;
      flex: 1 0 100%;
      justify-content: flex-start;
      margin-left: 0;
    }

    .sp-head-picker :global(.loop-picker-val) {
      max-width: 240px;
    }

    .sp-controls {
      margin-left: auto;
    }

    .sp-subbar {
      padding: 3px 7px;
      gap: 6px;
    }
  }

  .loop-list-tag {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    font-size: var(--font-xs);
    font-weight: 750;
    line-height: 13px;
    white-space: nowrap;
    flex: none;
  }

  .loop-list-tag.is-core {
    background: rgb(var(--accent-success-rgb) / 0.18);
    color: var(--accent-success);
  }

  .loop-list-tag.is-flex {
    background: rgb(var(--accent-primary-rgb) / 0.16);
    color: var(--accent-primary);
  }

  .loop-list-tag.is-ban {
    background: rgb(var(--accent-error-rgb) / 0.16);
    color: var(--accent-error);
  }

  .hints-scroll {
    flex: 1 1 0;
    min-height: 120px;
    overflow-y: auto;
    overflow-x: hidden;
    display: flex;
    flex-direction: column;
    container-type: inline-size;
    scrollbar-width: thin;
  }

  .hint-fac-banner,
  .hint-quiet-banner {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 3px 6px;
    border-bottom: 1px solid var(--border-subtle);
    background: color-mix(in srgb, var(--surface-2) 60%, transparent);
    font-size: var(--font-xs);
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .hint-fac-banner strong {
    color: var(--color-text);
    font-weight: 750;
  }

  .hint-group {
    display: flex;
    flex-direction: column;
    border-bottom: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .hint-group:last-child {
    border-bottom: 0;
  }

  .hint-group.is-muted-group {
    opacity: 0.72;
  }

  .hint-group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 22px;
    padding: 2px 8px;
    line-height: 1;
    background: color-mix(in srgb, var(--surface-2) 65%, transparent);
    border-bottom: 1px solid color-mix(in srgb, var(--border-subtle) 65%, transparent);
    min-width: 0;
  }

  .hint-group.is-focused > .hint-group-head {
    background: color-mix(in srgb, var(--surface-3) 65%, transparent);
  }

  .hint-card-id {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    font-size: var(--font-xs);
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
  }

  .hint-card-id strong,
  .hint-card-id > span:not(.hint-fac-mini) {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hint-card-thumb {
    width: 16px;
    height: 16px;
    border-radius: 2px;
    object-fit: cover;
    object-position: top center;
    flex: none;
  }

  .hint-section-title {
    font-size: var(--font-xs);
    font-weight: 750;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .hint-fac-mini {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 0 4px;
    height: 15px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: var(--font-xs);
    font-weight: 750;
    flex: none;
  }

  .hint-group-meta {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
    font-variant-numeric: tabular-nums;
  }

  .hint-live-pill {
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: rgb(239 68 68 / 0.18);
    color: #f87171;
    font-size: var(--font-xs);
    font-weight: 800;
    line-height: 1.2;
    white-space: nowrap;
  }

  .hint-live-pill.is-maxed {
    background: var(--surface-3);
    color: var(--color-text-subtle);
  }

  :global(:root[data-theme='light']) .hint-live-pill:not(.is-maxed) {
    background: rgb(220 38 38 / 0.12);
    color: #b91c1c;
  }

  .hint-gain-pill {
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: var(--font-xs);
    font-weight: 750;
    line-height: 1.2;
    white-space: nowrap;
  }

  .hint-no-trigger {
    font-size: var(--font-xs);
    color: var(--color-text-subtle);
    white-space: nowrap;
  }

  .hint-pool-state {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .hint-pool-state.is-done {
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    background: rgb(245 158 11 / 0.16);
    color: #fbbf24;
  }

  :global(:root[data-theme='light']) .hint-pool-state.is-done {
    color: #b45309;
  }

  .hint-clear-wrap {
    --control-height: 18px;
    display: inline-flex;
    align-items: center;
  }

  .hint-clear-wrap :global(.ui-button) {
    height: 18px;
    min-height: 18px;
    padding: 0 5px;
    border-radius: var(--radius-xs);
    font-size: var(--font-xs);
  }

  .hint-sub-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 1px 6px;
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-subtle);
    border-bottom: 1px solid color-mix(in srgb, var(--border-subtle) 50%, transparent);
  }

  .hint-empty-sub {
    margin: 0;
    padding: 5px 6px;
    font-size: var(--font-xs);
    color: var(--color-text-muted);
  }

  .hint-skill-list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .hint-skill-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 20px;
    padding: 1.5px 7px;
    line-height: 1;
    border-bottom: 1px solid color-mix(in srgb, var(--border-subtle) 45%, transparent);
    font-variant-numeric: tabular-nums;
    min-width: 0;
  }

  .hint-skill-row:last-child {
    border-bottom: 0;
  }

  @container (min-width: 560px) {
    .hint-skill-list {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .hint-skill-row:nth-child(odd) {
      border-right: 1px solid color-mix(in srgb, var(--border-subtle) 45%, transparent);
    }

    .hint-skill-row:only-child {
      border-bottom: 0;
    }

    .hint-skill-row:nth-last-child(2):nth-child(odd) {
      border-bottom: 0;
    }
  }

  .hint-skill-row.is-maxed {
    opacity: 0.48;
  }

  .hint-skill-row.is-loop-core {
    background: rgb(var(--accent-success-rgb) / 0.06);
  }

  .hint-skill-row.is-highlighted {
    background: color-mix(in srgb, var(--stat-speed) 14%, transparent);
    opacity: 1;
  }

  .hint-skill-name {
    display: flex;
    align-items: center;
    gap: 4px;
    line-height: 1;
    min-width: 0;
    flex: 1 1 auto;
    overflow: hidden;
    --skill-row-height: 17px;
    --skill-row-icon: 14px;
    --skill-row-gap: 4px;
    --skill-row-pad-left: 6px;
    --skill-row-pad-right: 2px;
    --skill-row-font-size: var(--font-xs);
  }

  .hint-skill-name :global(.skill-chip.row) {
    min-width: 0;
    max-width: 100%;
    overflow: hidden;
  }

  .hint-skill-name :global(.skill-chip.row .skill-body) {
    min-width: 0;
    overflow: hidden;
  }

  .hint-skill-name .hint-src-thumb,
  .hint-skill-name .hint-src-tag,
  .hint-skill-name .hint-ev-delta {
    margin-left: auto;
  }

  .hint-collapse-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 1px 6px;
    min-height: 19px;
    line-height: 1;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background var(--duration-fast);
  }

  .hint-collapse-btn:hover {
    background: color-mix(in srgb, var(--surface-3) 75%, transparent);
  }

  .hint-group-sub {
    border-top: 1px solid color-mix(in srgb, var(--border-subtle) 50%, transparent);
  }

  .hint-chevron {
    display: inline-flex;
    align-items: center;
    color: var(--color-text-subtle);
    transform: rotate(-90deg);
    transition: transform var(--duration-fast);
  }

  .hint-chevron.is-open {
    transform: rotate(0deg);
  }

  .hint-skill-right {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    flex: none;
    white-space: nowrap;
  }

  .hint-owned-slot {
    width: 50px;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    flex: none;
  }

  .hint-src-thumb {
    width: 14px;
    height: 14px;
    border-radius: 2px;
    object-fit: cover;
    object-position: top center;
    flex: none;
  }

  .hint-src-tag {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--color-text-subtle);
    max-width: 56px;
    overflow: hidden;
    text-overflow: ellipsis;
    flex: none;
  }

  .hint-ev-delta {
    font-size: var(--font-xs);
    font-weight: 750;
    color: #4ade80;
    flex: none;
  }

  :global(:root[data-theme='light']) .hint-ev-delta {
    color: #15803d;
  }

  .hint-status-tag {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    font-size: var(--font-xs);
    font-weight: 750;
    line-height: 1.35;
  }

  .hint-status-tag.is-owned {
    background: rgb(34 197 94 / 0.16);
    color: #4ade80;
  }

  :global(:root[data-theme='light']) .hint-status-tag.is-owned {
    background: rgb(21 128 61 / 0.12);
    color: #15803d;
  }

  .hint-spark-pct {
    font-size: var(--font-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-subtle);
    width: 2.2em;
    text-align: right;
    flex: none;
  }

  .hint-lv-num {
    font-size: var(--font-xs);
    font-weight: 800;
    color: #fbbf24;
    width: 2.2em;
    text-align: right;
    flex: none;
  }

  .hint-lv-num.is-zero {
    color: var(--color-text-subtle);
    font-weight: 650;
  }

  .hint-lv-num.is-max {
    color: #4ade80;
  }

  :global(:root[data-theme='light']) .hint-lv-num:not(.is-zero):not(.is-max) {
    color: #b45309;
  }

  :global(:root[data-theme='light']) .hint-lv-num.is-max {
    color: #15803d;
  }

  .hint-pips {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 1.5px;
    width: 21px;
    flex: none;
  }

  .hint-pip {
    width: 3px;
    height: 7px;
    border-radius: 0;
    background: var(--surface-3);
  }

  .hint-pip.is-filled {
    background: #f59e0b;
  }

  .hint-pip.is-max {
    background: #22c55e;
  }

  .hint-accordion {
    border-bottom: 1px solid color-mix(in srgb, var(--border-subtle) 50%, transparent);
  }

  .hint-accordion:last-child {
    border-bottom: 0;
  }

  .hint-acc-btn {
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    height: 22px;
    padding: 0 6px;
    border: 0;
    background: transparent;
    color: var(--color-text);
    font: inherit;
    font-size: var(--font-xs);
    cursor: pointer;
    text-align: left;
  }

  .hint-acc-btn:hover {
    background: var(--surface-3);
  }

  .hint-acc-caret {
    font-size: var(--font-xs);
    color: var(--color-text-subtle);
  }

  .sp-buy-controls {
    --segmented-compact-height: 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 4px 8px;
    border-bottom: 1px solid var(--border-subtle);
    flex-wrap: wrap;
  }

  .sp-table-scroll {
    flex: 1 1 0;
    min-height: 120px;
    overflow-x: auto;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .sp-buy-split {
    display: none;
  }

  @container (min-width: 580px) {
    .sp-buy-single.is-splittable {
      display: none;
    }

    .sp-buy-split {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: start;
      min-width: 0;
    }

    .sp-buy-half {
      min-width: 0;
    }

    .sp-buy-half + .sp-buy-half {
      border-left: 1px solid var(--border-subtle);
    }

    .sp-buy-split .sp-table {
      table-layout: fixed;
    }

    .sp-buy-split .sp-col-eff,
    .sp-buy-split .sp-table:not(.is-sort-explorer) .sp-col-exp,
    .sp-buy-split .sp-table.is-sort-explorer .sp-col-pts,
    .sp-buy-split .sp-col-hint .hint-pips,
    .sp-buy-split .sp-base-strike {
      display: none;
    }

    .sp-buy-split .sp-col-pick {
      width: 28px;
    }

    .sp-buy-split .sp-col-hint {
      width: 28px;
    }

    .sp-buy-split .sp-col-cost {
      width: 42px;
    }

    .sp-buy-split .sp-col-pts,
    .sp-buy-split .sp-col-exp {
      width: 38px;
    }

    .sp-buy-split .sp-col-spark {
      width: 32px;
    }

    .sp-buy-split .sp-table th,
    .sp-buy-split .sp-table td {
      padding: 1.5px 2px;
    }

    .sp-buy-split .sp-table th:first-child,
    .sp-buy-split .sp-table td:first-child {
      padding-left: 5px;
    }

    .sp-buy-split .sp-table th:last-child,
    .sp-buy-split .sp-table td:last-child {
      padding-right: 5px;
    }

    .sp-buy-split .pick-pill {
      min-width: 24px;
      padding: 0 3px;
    }
  }

  :global([data-stage-layout='tall']) .sp-buy-single.is-splittable {
    display: block;
  }

  :global([data-stage-layout='tall']) .sp-buy-split {
    display: none;
  }

  .sp-table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--font-sm);
    font-variant-numeric: tabular-nums;
  }

  .sp-table th,
  .sp-table td {
    padding: 3px 4px;
    line-height: 1;
    border-bottom: 1px solid color-mix(in srgb, var(--border-subtle) 65%, transparent);
    text-align: left;
    white-space: nowrap;
    vertical-align: middle;
  }

  .sp-table tbody td {
    height: 24px;
  }

  .sp-table th:first-child,
  .sp-table td:first-child {
    padding-left: 6px;
  }

  .sp-table th:last-child,
  .sp-table td:last-child {
    padding-right: 6px;
  }

  .sp-table thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding-block: 3px;
    background: var(--surface-2);
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-subtle);
  }

  .sp-table tbody tr {
    cursor: pointer;
    transition: background var(--duration-fast);
  }

  .sp-table tbody tr:hover {
    background: var(--surface-3);
  }

  .sp-table tbody tr:last-child td {
    border-bottom: 0;
  }

  .sp-table tbody tr.is-picked {
    background: rgb(var(--accent-success-rgb) / 0.1);
  }

  .sp-table tbody tr.is-loop-core {
    background: rgb(var(--accent-success-rgb) / 0.055);
  }

  .sp-table tbody tr.is-avoided {
    opacity: 0.48;
  }

  .sp-table tbody tr.is-event-highlighted {
    background: color-mix(in srgb, var(--stat-speed) 13%, transparent);
  }

  .sp-col-pick {
    width: 34px;
  }

  .sp-col-name {
    width: auto;
    max-width: 0;
    overflow: hidden;
    --skill-row-height: 18px;
    --skill-row-icon: 15px;
    --skill-row-gap: 4px;
    --skill-row-pad-left: 6px;
    --skill-row-pad-right: 2px;
    --skill-row-font-size: var(--font-sm);
  }

  .sp-skill-wrap {
    display: flex;
    align-items: center;
    gap: 4px;
    line-height: 1;
    min-width: 0;
    overflow: hidden;
  }

  .sp-col-name :global(.skill-chip.row) {
    max-width: 100%;
  }

  .sp-col-hint {
    width: 60px;
  }

  .sp-col-cost {
    width: 58px;
    text-align: right !important;
  }

  .sp-col-pts,
  .sp-col-eff,
  .sp-col-spark {
    text-align: right !important;
    width: 38px;
  }

  .sp-col-exp {
    text-align: right !important;
    width: 44px;
  }

  :global([data-stage-layout='tall']) .sp-col-eff,
  :global([data-stage-layout='tall']) .sp-table:not(.is-sort-explorer) .sp-col-exp,
  :global([data-stage-layout='tall']) .sp-table.is-sort-explorer .sp-col-pts,
  :global([data-stage-layout='tall']) .sp-col-hint .hint-pips {
    display: none;
  }

  :global([data-stage-layout='tall']) .sp-col-pick {
    width: 28px;
  }

  :global([data-stage-layout='tall']) .sp-col-hint {
    width: 24px;
  }

  :global([data-stage-layout='tall']) .sp-col-cost {
    width: 44px;
  }

  :global([data-stage-layout='tall']) .sp-col-pts,
  :global([data-stage-layout='tall']) .sp-col-exp {
    width: 36px;
  }

  :global([data-stage-layout='tall']) .sp-col-spark {
    width: 32px;
  }

  :global([data-stage-layout='tall']) .sp-table th,
  :global([data-stage-layout='tall']) .sp-table td {
    padding: 2px 2.5px;
  }

  :global([data-stage-layout='tall']) .sp-table th:first-child,
  :global([data-stage-layout='tall']) .sp-table td:first-child {
    padding-left: 6px;
  }

  :global([data-stage-layout='tall']) .sp-table th:last-child,
  :global([data-stage-layout='tall']) .sp-table td:last-child {
    padding-right: 6px;
  }

  .pick-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    height: 16px;
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-subtle);
    font-size: var(--font-xs);
    font-weight: 800;
    letter-spacing: 0.03em;
  }

  .pick-pill--auto {
    background: rgb(34 197 94 / 0.16);
    color: #4ade80;
  }

  .pick-pill--lock {
    background: var(--color-accent-soft);
    color: var(--stat-speed);
  }

  .pick-pill--skip {
    background: var(--color-danger-soft);
    color: var(--accent-error);
  }

  :global(:root[data-theme='light']) .pick-pill--auto {
    background: rgb(21 128 61 / 0.13);
    color: #15803d;
  }

  .hint-gauge {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .hint-lv-txt {
    font-size: var(--font-xs);
    font-weight: 750;
    color: #fbbf24;
    min-width: 24px;
  }

  .hint-lv-txt.is-zero {
    color: var(--color-text-subtle);
    font-weight: 600;
  }

  .hint-lv-txt.is-max {
    color: #4ade80;
  }

  :global(:root[data-theme='light']) .hint-lv-txt:not(.is-zero):not(.is-max) {
    color: #b45309;
  }

  :global(:root[data-theme='light']) .hint-lv-txt.is-max {
    color: #15803d;
  }

  .sp-cost-cell {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 3px;
  }

  .sp-base-strike {
    font-size: var(--font-xs);
    color: var(--color-text-subtle);
  }

  .sp-num {
    font-weight: 700;
    color: var(--color-text-muted);
  }

  .sp-pts,
  .sp-exp--good {
    color: #4ade80;
    font-weight: 800;
  }

  :global(:root[data-theme='light']) .sp-pts,
  :global(:root[data-theme='light']) .sp-exp--good {
    color: #15803d;
  }

  .sp-pts--neg {
    color: var(--accent-error);
  }

  .sp-summary-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-height: 22px;
    padding: 2px 6px;
    border-top: 1px solid var(--border-subtle);
    background: color-mix(in srgb, var(--surface-2) 55%, transparent);
    font-size: var(--font-xs);
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .sp-summary-metrics {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    white-space: nowrap;
  }

  .sp-summary-rating,
  .sp-summary-buff {
    color: #4ade80;
    font-weight: 800;
  }

  :global(:root[data-theme='light']) .sp-summary-rating,
  :global(:root[data-theme='light']) .sp-summary-buff {
    color: #15803d;
  }

  .sp-summary-sep {
    width: 1px;
    height: 10px;
    background: var(--border-subtle);
    flex: none;
  }

  .sp-reset-btn {
    --control-height: 22px;
  }

  .sp-reset-btn :global(.ui-button) {
    height: 22px;
    min-height: 22px;
    padding: 0 7px;
    border-radius: var(--radius-sm);
    font-size: var(--font-xs);
  }

  .sp-empty-note {
    margin: 0;
    padding: 10px 8px;
    font-size: var(--font-xs);
    color: var(--color-text-muted);
    flex: 1 1 auto;
  }

  .sp-learned-panel {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--border-subtle);
    background: color-mix(in srgb, var(--surface-2) 45%, transparent);
    min-width: 0;
    flex: none;
  }

  .sp-learned-head {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 3px 6px;
    min-height: 20px;
    border: 0;
    background: color-mix(in srgb, var(--surface-2) 70%, transparent);
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: background var(--duration-fast);
  }

  .sp-learned-head:hover {
    background: color-mix(in srgb, var(--surface-3) 75%, transparent);
  }

  .sp-learned-label {
    font-size: var(--font-xs);
    font-weight: 750;
    color: var(--color-text-muted);
    white-space: nowrap;
    flex: none;
  }

  .sp-learned-grid {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 4px;
    padding: 4px 6px 5px;
    max-height: 92px;
    overflow-y: auto;
    scrollbar-width: thin;
    min-width: 0;
    --skill-row-height: 17px;
    --skill-row-icon: 14px;
    --skill-row-gap: 4px;
    --skill-row-pad-left: 6px;
    --skill-row-pad-right: 4px;
    --skill-row-font-size: var(--font-xs);
  }

  .sp-learned-item {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    max-width: 100%;
    padding: 1px 5px 1px 2px;
    border-radius: var(--radius-xs);
    background: var(--skill-bg, var(--surface-2));
    border: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .sp-learned-item.is-loop-core {
    background: rgb(var(--accent-success-rgb) / 0.1);
  }

  .sp-learned-grid :global(.skill-chip.row) {
    max-width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
  }

  .sp-learned-grid
    :global(
      .skill-chip.row:is(
          .rarity-gold,
          .rarity-evolved,
          .rarity-special,
          .rarity-unique-inherited,
          .rarity-unique-main
        )
        .skill-name
    ) {
    color: var(--skill-text);
  }

  /* Beside the deck, skill names matter more than how the price was worked out. */
  @container (max-width: 380px) {
    .sp-col-hint,
    .sp-col-spark,
    .sp-base-strike {
      display: none;
    }
  }
</style>
