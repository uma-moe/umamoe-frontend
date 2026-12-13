<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { runningStyleIcon } from '@/lib/race/replay/race-display';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import AptitudeGrade, { type AptitudeGradeValue } from '@/components/game/AptitudeGrade.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import StatStrip, { type StatStripItem } from '@/components/game/StatStrip.svelte';
  import Icon from '@/components/Icon.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import { portrait, styleColors } from '../../analysis-view';
  import { SCORE_SLICES, type ScoreSliceId } from '../tracker/team-trial-leaderboard';
  import {
    slotEffectiveCandidate,
    slotEffectiveRunningStyle,
    type TtLineupState,
    type TtSlot,
    type TtSlotIndex
  } from './tt-lineup-inference';
  import type { TtCandidateCategoryMetrics, TtMetricsMatrix } from './tt-optimizer-client';
  import {
    formatSkillSummaryCompact,
    lookupActualPerformance,
    summarizeCandidateSkills,
    type ActualPerformanceIndex,
    type TtActualPerformance,
    type TtCategoryAudit
  } from './tt-optimizer-insights';
  import { getCandidateMetrics, type TtSlotSwapAdvice } from './tt-optimizer-solver';
  import {
    aptitudeGradeForCategory,
    runningStyleLabel,
    statTotal,
    styleAptitudeForStyle,
    TT_CATEGORIES,
    TT_CATEGORY_META,
    TT_ELIGIBLE_MIN_APTITUDE,
    type RunningStyleCode,
    type TtCategory,
    type TtVeteranCandidate
  } from './tt-veterans';

  let {
    categories = TT_CATEGORIES,
    singleFocus = false,
    lineup,
    metrics,
    adviceByCategory,
    auditsByCategory,
    actualIndex,
    skillCatalog,
    evaluated = false,
    optimalCategoryScores = null,
    evaluating = false,
    evaluatingCategory = null,
    oninspectslot,
    onreplaceslot,
    ontogglelock,
    onsetace,
    onclearslot,
    onchangestyle,
    onapplybench,
    onevalcategory
  }: {
    categories?: readonly TtCategory[];
    singleFocus?: boolean;
    lineup: TtLineupState;
    metrics: TtMetricsMatrix;
    adviceByCategory: Record<
      TtCategory,
      [TtSlotSwapAdvice, TtSlotSwapAdvice, TtSlotSwapAdvice]
    > | null;
    auditsByCategory: Record<TtCategory, TtCategoryAudit>;
    actualIndex: ActualPerformanceIndex;
    skillCatalog?: Map<number, SkillData>;
    evaluated?: boolean;
    optimalCategoryScores?: Record<TtCategory, number> | null;
    evaluating?: boolean;
    evaluatingCategory?: TtCategory | null;
    oninspectslot: (category: TtCategory, slotIndex: TtSlotIndex) => void;
    onreplaceslot: (category: TtCategory, slotIndex: TtSlotIndex) => void;
    ontogglelock: (category: TtCategory, slotIndex: TtSlotIndex) => void;
    onsetace: (category: TtCategory, slotIndex: TtSlotIndex) => void;
    onclearslot: (category: TtCategory, slotIndex: TtSlotIndex) => void;
    onchangestyle?: (
      category: TtCategory,
      slotIndex: TtSlotIndex,
      style: RunningStyleCode | null
    ) => void;
    onapplybench?: (
      category: TtCategory,
      slotIndex: TtSlotIndex,
      candidate: TtVeteranCandidate
    ) => void;
    onevalcategory?: (category: TtCategory) => void;
  } = $props();

  const compactActionsQuery = new MediaQuery('max-width: 1080px');
  const CATEGORY_DOT_COLORS: Readonly<Record<TtCategory, string>> = {
    sprint: 'var(--distance-sprint)',
    mile: 'var(--distance-mile)',
    medium: 'var(--distance-medium)',
    long: 'var(--distance-long)',
    dirt: 'var(--distance-dirt)'
  };
  let openBench = $state<Record<TtCategory, boolean>>({
    sprint: false,
    mile: false,
    medium: false,
    long: false,
    dirt: false
  });
  let expandedBreakdownKey = $state<string | null>(null);

  function toggleBench(category: TtCategory) {
    openBench = { ...openBench, [category]: !openBench[category] };
  }

  function toggleSlotBreakdown(key: string) {
    expandedBreakdownKey = expandedBreakdownKey === key ? null : key;
  }

  function formatInt(value: number): string {
    return Math.round(value).toLocaleString('en-US');
  }

  function formatSignedInt(value: number): string {
    const rounded = Math.round(value);
    return `${rounded >= 0 ? '+' : ''}${rounded.toLocaleString('en-US')}`;
  }

  function formatPct(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  function asGrade(grade: string): AptitudeGradeValue {
    return (
      ['S', 'A', 'B', 'C', 'D', 'E', 'F', 'G'].includes(grade) ? grade : 'G'
    ) as AptitudeGradeValue;
  }

  function candidateStatItems(candidate: TtVeteranCandidate): StatStripItem[] {
    return [
      {
        id: 'speed',
        label: 'Speed',
        value: candidate.stats.speed,
        tone: 'speed',
        icon: statIcon('speed')
      },
      {
        id: 'stamina',
        label: 'Stamina',
        value: candidate.stats.stamina,
        tone: 'stamina',
        icon: statIcon('stamina')
      },
      {
        id: 'power',
        label: 'Power',
        value: candidate.stats.power,
        tone: 'power',
        icon: statIcon('power')
      },
      {
        id: 'guts',
        label: 'Guts',
        value: candidate.stats.guts,
        tone: 'guts',
        icon: statIcon('guts')
      },
      { id: 'wit', label: 'Wit', value: candidate.stats.wisdom, tone: 'wit', icon: statIcon('wit') }
    ];
  }

  function formatStyleMix(audit: TtCategoryAudit): string {
    if (audit.filledSlots === 0) return 'No runners';
    const entries = [...audit.styleCounts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    return entries
      .map(([code, count]) =>
        count > 1 ? `${count}x ${runningStyleLabel(code, true)}` : runningStyleLabel(code, true)
      )
      .join(' · ');
  }

  interface BreakdownView {
    sourceLabel: 'Sim' | 'Actual';
    total: number;
    items: Array<{
      id: ScoreSliceId;
      label: string;
      shortLabel: string;
      color: string;
      value: number;
      share: number;
    }>;
    title: string;
  }

  function buildSlotBreakdown(
    sim: TtCandidateCategoryMetrics | null,
    actual: TtActualPerformance | null
  ): BreakdownView | null {
    if (sim) {
      const b = sim.score_breakdown;
      const values: Record<ScoreSliceId, number> = {
        position: Math.max(0, b.placing + b.margin),
        white_skills: Math.max(0, b.white_skills),
        gold_skills: Math.max(0, b.gold_skills),
        unique_skills: Math.max(0, b.unique_skills),
        strong_start: Math.max(0, b.strong_start),
        bonuses: Math.max(0, b.bonuses)
      };
      const sum = Object.values(values).reduce((acc, v) => acc + v, 0);
      if (sum <= 0) return null;
      const items = SCORE_SLICES.map((slice) => ({
        id: slice.id,
        label: slice.label,
        shortLabel: slice.shortLabel,
        color: slice.color,
        value: values[slice.id],
        share: Math.round((values[slice.id] / sum) * 100)
      })).filter((item) => item.value > 0);
      return {
        sourceLabel: 'Sim',
        total: sum,
        items,
        title: `Sim breakdown: ${items.map((i) => `${i.shortLabel} ${formatInt(i.value)} (${i.share}%)`).join(' · ')}`
      };
    }

    if (actual) {
      const values: Record<ScoreSliceId, number> = {
        position: Math.max(0, actual.scoreSlices.position ?? 0),
        white_skills: Math.max(0, actual.scoreSlices.white_skills ?? 0),
        gold_skills: Math.max(0, actual.scoreSlices.gold_skills ?? 0),
        unique_skills: Math.max(0, actual.scoreSlices.unique_skills ?? 0),
        strong_start: Math.max(0, actual.scoreSlices.strong_start ?? 0),
        bonuses: Math.max(0, actual.scoreSlices.bonuses ?? 0)
      };
      const sum = Object.values(values).reduce((acc, v) => acc + v, 0);
      if (sum <= 0) return null;
      const items = SCORE_SLICES.map((slice) => ({
        id: slice.id,
        label: slice.label,
        shortLabel: slice.shortLabel,
        color: slice.color,
        value: values[slice.id],
        share: Math.round((values[slice.id] / sum) * 100)
      })).filter((item) => item.value > 0);
      return {
        sourceLabel: 'Actual',
        total: sum,
        items,
        title: `Actual replay breakdown: ${items.map((i) => `${i.shortLabel} ${formatInt(i.value)} (${i.share}%)`).join(' · ')}`
      };
    }

    return null;
  }

  function slotMenuItems(slot: TtSlot): MenuItem[] {
    const items: MenuItem[] = [{ id: 'replace', label: 'Replace Uma', icon: 'users' }];
    if (slot.candidate && slot.slotIndex > 0) {
      items.push({ id: 'ace', label: 'Set Ace', icon: 'star' });
    }
    if (slot.candidate) {
      items.push({
        id: 'clear',
        label: 'Clear slot',
        icon: 'trash',
        danger: true,
        separator: true
      });
    }
    return items;
  }

  function handleSlotMenu(category: TtCategory, slotIndex: TtSlotIndex, actionId: string) {
    if (actionId === 'replace') onreplaceslot(category, slotIndex);
    else if (actionId === 'ace') onsetace(category, slotIndex);
    else if (actionId === 'clear') onclearslot(category, slotIndex);
  }
</script>

<div class="tt-opt-matrix">
  <div
    class="tt-opt-col-head"
    aria-hidden="true"
  >
    <span>Slot</span>
    <span>Uma</span>
    <span>Style</span>
    <span>Aptitude</span>
    <span>Stats</span>
    <span class="is-right">Score</span>
    <span class="is-right">Actions</span>
  </div>

  {#each categories as category (category)}
    {@const meta = TT_CATEGORY_META[category]}
    {@const audit = auditsByCategory[category]}
    {@const optCatScore = optimalCategoryScores?.[category] ?? null}
    {@const optCatDelta =
      evaluated && audit.projectedTotal !== null && optCatScore !== null
        ? optCatScore - audit.projectedTotal
        : null}
    {@const isCatEvaluating = evaluating && evaluatingCategory === category}
    {@const isBenchOpen = singleFocus || openBench[category]}
    <section
      class="tt-cat-group"
      aria-label={`${meta.label} slots`}
      data-tt-opt-category={category}
    >
      <header class="tt-cat-band">
        <div class="tt-cat-heading">
          <span class="tt-cat-title-wrap">
            <i
              class="tt-opt-dist-dot"
              style:background={CATEGORY_DOT_COLORS[category]}
              aria-hidden="true"
            ></i>
            <h3>{meta.label}</h3>
          </span>
          <span
            class="tt-cat-style-mix"
            class:is-collision={audit.hasStyleCollision}
            title={audit.hasStyleCollision
              ? 'Duplicate running styles compete for mid/late style-lead bonuses'
              : 'All slotted runners use distinct running styles'}
          >
            {#if audit.hasStyleCollision}
              <i
                class="tt-warn-dot"
                aria-hidden="true"
              ></i>
            {/if}
            {formatStyleMix(audit)}
          </span>
          {#if audit.styleFixSuggestion && onchangestyle}
            {@const fix = audit.styleFixSuggestion}
            <Button
              size="sm"
              variant="secondary"
              onclick={() => onchangestyle(category, fix.slotIndex, fix.toStyle)}
            >
              {`Fix #${fix.slotIndex + 1} -> ${runningStyleLabel(fix.toStyle, true)}`}
            </Button>
          {/if}
          {#if audit.aceSuggestion}
            {@const ace = audit.aceSuggestion}
            <Button
              size="sm"
              variant="secondary"
              onclick={() => onsetace(category, ace.slotIndex)}
            >
              {`Ace #${ace.slotIndex + 1} (+${formatInt(ace.bonusGain)})`}
            </Button>
          {/if}
        </div>

        <div class="tt-cat-head-right">
          <div class="tt-cat-totals">
            {#if audit.projectedTotal !== null}
              <span class="tt-cat-score">
                <strong>{formatInt(audit.projectedTotal)}</strong>
                {#if optCatDelta !== null && optCatDelta >= 50}
                  <em class="tt-opt-delta-positive">{formatSignedInt(optCatDelta)}</em>
                {/if}
              </span>
            {:else if audit.actualTotal !== null}
              <span class="tt-cat-score is-actual">
                <strong>{formatInt(audit.actualTotal)}</strong>
                <span>Act</span>
              </span>
            {/if}
          </div>

          <div class="tt-cat-controls">
            {#if !singleFocus && audit.benchCandidates.length > 0}
              <Button
                size="sm"
                variant="ghost"
                ariaExpanded={isBenchOpen}
                onclick={() => toggleBench(category)}
              >
                {`Bench (${audit.benchCandidates.length})`}
              </Button>
            {/if}
            {#if onevalcategory}
              <Button
                size="sm"
                variant="secondary"
                icon="chart"
                loading={isCatEvaluating}
                disabled={evaluating}
                ariaLabel={`Evaluate ${meta.label}`}
                onclick={() => onevalcategory(category)}
              >
                {audit.evaluatedCount > 0 ? 'Re-eval' : 'Eval'}
              </Button>
            {/if}
          </div>
        </div>
      </header>

      <div class="tt-slot-list">
        {#each lineup.slots[category] as slot (slot.slotIndex)}
          {@const slotKey = `${category}-${slot.slotIndex}`}
          {@const effective = slotEffectiveCandidate(slot)}
          {@const slotMetrics = getCandidateMetrics(metrics, effective, category)}
          {@const actualPerf = lookupActualPerformance(actualIndex, effective, category)}
          {@const breakdown = buildSlotBreakdown(slotMetrics, actualPerf)}
          {@const breakdownOpen = expandedBreakdownKey === slotKey && breakdown !== null}
          {@const advice = adviceByCategory?.[category][slot.slotIndex]}
          {@const styleCode = slotEffectiveRunningStyle(slot)}
          {@const styleIcon = runningStyleIcon(styleCode)}
          {@const catApt = effective ? aptitudeGradeForCategory(effective, category) : null}
          {@const styleApt = effective ? styleAptitudeForStyle(effective, styleCode) : null}
          {@const skillSummary = effective
            ? summarizeCandidateSkills(effective, skillCatalog)
            : null}
          {@const offDist = catApt !== null && catApt.distance < TT_ELIGIBLE_MIN_APTITUDE}
          {@const offGround = catApt !== null && catApt.ground < TT_ELIGIBLE_MIN_APTITUDE}
          <div
            class="tt-slot-block"
            class:is-upgrade={Boolean(advice?.hasUpgradeHighlight)}
            data-tt-slot={slotKey}
          >
            <div class="tt-slot-row">
              <div class="tt-slot-tag">
                <span
                  class="tt-slot-pos"
                  class:is-ace={slot.slotIndex === 0}
                >
                  {slot.slotIndex === 0 ? 'Ace' : `#${slot.slotIndex + 1}`}
                </span>
                {#if slot.locked}
                  <span class="tt-slot-lock-label">Locked</span>
                {/if}
              </div>

              <div class="tt-slot-runner">
                {#if effective}
                  <button
                    type="button"
                    class="tt-slot-runner-btn"
                    title={`Inspect ${effective.name} in Swap Advisor`}
                    onclick={() => oninspectslot(category, slot.slotIndex)}
                  >
                    <span class="tt-slot-rank-cell">
                      {#if effective.rankScore !== null}
                        <RankBadge
                          score={effective.rankScore}
                          size="sm"
                        />
                      {/if}
                    </span>
                    {#if effective.cardId > 0}
                      <Artwork
                        src={portrait(effective.cardId)}
                        alt=""
                        size="sm"
                      />
                    {/if}
                    <span class="tt-slot-identity">
                      <span class="tt-slot-name-line">
                        <span class="tt-slot-name">{effective.name}</span>
                        {#if slot.runningStyleOverride !== null}
                          <span class="tt-slot-override">(override)</span>
                        {/if}
                      </span>
                      <span class="tt-slot-sub-line">
                        {#if skillSummary && skillSummary.total > 0}
                          <span class="tt-slot-skills">
                            {formatSkillSummaryCompact(skillSummary)}
                          </span>
                        {/if}
                        {#if advice?.hasUpgradeHighlight && advice.bestFreeDelta !== null}
                          <span class="tt-slot-upgrade-note">
                            +{formatInt(advice.bestFreeDelta)} pts available
                          </span>
                        {/if}
                      </span>
                    </span>
                  </button>
                {:else}
                  <button
                    type="button"
                    class="tt-slot-empty-btn"
                    onclick={() => onreplaceslot(category, slot.slotIndex)}
                  >
                    <span class="tt-slot-empty-text">Empty slot</span>
                  </button>
                {/if}
              </div>

              <div class="tt-slot-style-col">
                {#if effective}
                  {#if styleIcon}
                    <img
                      class="tt-opt-style-icon"
                      src={styleIcon}
                      alt={runningStyleLabel(styleCode, true)}
                      title={runningStyleLabel(styleCode)}
                      width="26"
                      height="26"
                    />
                  {:else}
                    <span
                      class="tt-slot-style-text"
                      style:color={styleColors[styleCode]}
                    >
                      {runningStyleLabel(styleCode, true)}
                    </span>
                  {/if}
                  {#if styleApt}
                    <AptitudeGrade
                      grade={asGrade(styleApt.grade)}
                      label={runningStyleLabel(styleCode, true)}
                      size="xs"
                    />
                  {/if}
                {/if}
              </div>

              <div class="tt-slot-apt-col">
                {#if effective && catApt}
                  <span
                    class="tt-apt-pair"
                    class:is-warn={offDist}
                  >
                    <span>{meta.shortLabel}</span>
                    <AptitudeGrade
                      grade={asGrade(catApt.distanceGrade)}
                      label={meta.label}
                      size="xs"
                    />
                  </span>
                  <span
                    class="tt-apt-pair"
                    class:is-warn={offGround}
                  >
                    <span>{meta.surface}</span>
                    <AptitudeGrade
                      grade={asGrade(catApt.groundGrade)}
                      label={meta.surface}
                      size="xs"
                    />
                  </span>
                {/if}
              </div>

              <div class="tt-slot-stats-col">
                {#if effective}
                  <div class="tt-slot-statstrip">
                    <StatStrip
                      items={candidateStatItems(effective)}
                      presentation="values"
                      compact
                      label={`${effective.name} stats`}
                    />
                  </div>
                {/if}
              </div>

              <div class="tt-slot-score-col">
                {#if breakdown}
                  <button
                    type="button"
                    class="tt-slot-score-btn"
                    aria-expanded={breakdownOpen}
                    title={breakdown.title}
                    onclick={() => toggleSlotBreakdown(slotKey)}
                  >
                    <span class="tt-slot-score">
                      {#if slotMetrics}
                        {formatInt(slotMetrics.mean_score)}
                      {:else if actualPerf}
                        {formatInt(actualPerf.avgScore)}
                        <small class="tt-metric-tag">Act</small>
                      {/if}
                    </span>
                    <span
                      class="tt-opt-stack-bar"
                      aria-hidden="true"
                    >
                      {#each breakdown.items as seg (seg.id)}
                        <span
                          style:flex-grow={seg.value}
                          style:background={seg.color}
                        ></span>
                      {/each}
                    </span>
                    <span class="tt-slot-submetrics">
                      {#if slotMetrics}
                        {`${formatPct(slotMetrics.win_rate)} win · ${formatPct(slotMetrics.full_spurt_rate)} spurt`}
                      {:else if actualPerf}
                        {`${formatPct(actualPerf.winRate)} win · ${actualPerf.races}r`}
                      {/if}
                    </span>
                  </button>
                {:else if effective}
                  <div class="tt-slot-score-static">
                    <span class="tt-slot-score is-muted">
                      {effective.rankScore !== null
                        ? formatInt(effective.rankScore)
                        : formatInt(statTotal(effective))}
                    </span>
                    <span class="tt-slot-submetrics">
                      {effective.rankScore !== null ? 'Rating' : 'Stats'}
                    </span>
                  </div>
                {/if}
              </div>

              <div
                class="tt-slot-actions"
                class:is-compact={compactActionsQuery.current}
              >
                <Button
                  size="sm"
                  variant={advice?.hasUpgradeHighlight ? 'primary' : 'ghost'}
                  icon="swap"
                  onclick={() => oninspectslot(category, slot.slotIndex)}
                >
                  {advice?.hasUpgradeHighlight ? 'Swap' : 'Advisor'}
                </Button>

                {#if !compactActionsQuery.current}
                  <Button
                    size="sm"
                    variant="ghost"
                    onclick={() => onreplaceslot(category, slot.slotIndex)}
                  >
                    Replace
                  </Button>

                  {#if effective && slot.slotIndex > 0}
                    <IconButton
                      icon="star"
                      size="sm"
                      label="Set Ace"
                      title="Set as Ace (+10% score bonus)"
                      onclick={() => onsetace(category, slot.slotIndex)}
                    />
                  {:else if effective && slot.slotIndex === 0}
                    <span
                      class="tt-ace-indicator"
                      title="Category Ace (+10% score bonus)"
                      aria-hidden="true"
                    >
                      <Icon
                        name="star"
                        size={14}
                      />
                    </span>
                  {:else}
                    <span
                      class="tt-slot-action-spacer"
                      aria-hidden="true"
                    ></span>
                  {/if}

                  {#if effective}
                    <IconButton
                      icon="trash"
                      size="sm"
                      label={`Clear ${meta.label} slot ${slot.slotIndex + 1}`}
                      title="Clear slot"
                      onclick={() => onclearslot(category, slot.slotIndex)}
                    />
                  {:else}
                    <span
                      class="tt-slot-action-spacer"
                      aria-hidden="true"
                    ></span>
                  {/if}
                {:else}
                  <Menu
                    label={`${meta.label} slot ${slot.slotIndex + 1} actions`}
                    icon="more"
                    iconOnly
                    items={slotMenuItems(slot)}
                    onselect={(id) => handleSlotMenu(category, slot.slotIndex, id)}
                  />
                {/if}

                <IconButton
                  icon={slot.locked ? 'lock' : 'lock-open'}
                  size="sm"
                  selected={slot.locked}
                  label={slot.locked
                    ? `Unlock ${meta.label} slot ${slot.slotIndex + 1}`
                    : `Lock ${meta.label} slot ${slot.slotIndex + 1}`}
                  title={slot.locked ? 'Unlock slot' : 'Lock slot'}
                  onclick={() => ontogglelock(category, slot.slotIndex)}
                />
              </div>
            </div>

            {#if breakdownOpen && breakdown}
              <div class="tt-slot-breakdown-drawer">
                <span class="tt-slot-breakdown-tag">{breakdown.sourceLabel} split</span>
                <div class="tt-slot-breakdown-items">
                  {#each breakdown.items as item (item.id)}
                    <span class="tt-slot-breakdown-item">
                      <i style:background={item.color}></i>
                      <span>{item.shortLabel}</span>
                      <strong>{formatInt(item.value)}</strong>
                      <small>{item.share}%</small>
                    </span>
                  {/each}
                </div>
              </div>
            {/if}
          </div>
        {/each}
      </div>

      {#if isBenchOpen && audit.benchCandidates.length > 0}
        <div
          class="tt-bench-drawer"
          aria-label={`${meta.label} bench candidates`}
        >
          <div class="tt-bench-head">
            <span>{`A/S bench (${meta.label})`}</span>
            <span>
              {`${Math.min(8, audit.benchCandidates.length)} of ${audit.benchCandidates.length}`}
            </span>
          </div>
          <div class="tt-bench-list">
            {#each audit.benchCandidates.slice(0, 8) as bench, benchIndex (bench.candidate.buildSignature)}
              {@const benchStyleIcon = runningStyleIcon(bench.candidate.runningStyle)}
              <div class="tt-bench-row">
                <div class="tt-slot-tag">
                  <span class="tt-bench-pos">#{benchIndex + 1}</span>
                </div>

                <div class="tt-bench-identity">
                  <span class="tt-slot-rank-cell">
                    {#if bench.candidate.rankScore !== null}
                      <RankBadge
                        score={bench.candidate.rankScore}
                        size="sm"
                      />
                    {/if}
                  </span>
                  {#if bench.candidate.cardId > 0}
                    <Artwork
                      src={portrait(bench.candidate.cardId)}
                      alt=""
                      size="sm"
                    />
                  {/if}
                  <div class="tt-bench-text">
                    <div class="tt-bench-name-row">
                      <span class="tt-bench-name">{bench.candidate.name}</span>
                      {#if bench.resolvesCollision}
                        <span class="tt-bench-fit is-good">Fixes overlap</span>
                      {/if}
                    </div>
                    <span class="tt-slot-skills">{formatSkillSummaryCompact(bench.skills)}</span>
                  </div>
                </div>

                <div class="tt-slot-style-col">
                  {#if benchStyleIcon}
                    <img
                      class="tt-opt-style-icon"
                      src={benchStyleIcon}
                      alt={runningStyleLabel(bench.candidate.runningStyle, true)}
                      title={runningStyleLabel(bench.candidate.runningStyle)}
                      width="26"
                      height="26"
                    />
                  {:else}
                    <span
                      class="tt-slot-style-text"
                      style:color={styleColors[bench.candidate.runningStyle]}
                    >
                      {runningStyleLabel(bench.candidate.runningStyle, true)}
                    </span>
                  {/if}
                  <AptitudeGrade
                    grade={asGrade(bench.styleGrade)}
                    label={runningStyleLabel(bench.candidate.runningStyle, true)}
                    size="xs"
                  />
                </div>

                <div class="tt-slot-apt-col">
                  <span class="tt-apt-pair">
                    <span>{meta.shortLabel}</span>
                    <AptitudeGrade
                      grade={asGrade(bench.distanceGrade)}
                      label={meta.label}
                      size="xs"
                    />
                  </span>
                  <span class="tt-apt-pair">
                    <span>{meta.surface}</span>
                    <AptitudeGrade
                      grade={asGrade(bench.groundGrade)}
                      label={meta.surface}
                      size="xs"
                    />
                  </span>
                </div>

                <div class="tt-slot-stats-col">
                  <div class="tt-bench-statstrip">
                    <StatStrip
                      items={candidateStatItems(bench.candidate)}
                      presentation="values"
                      compact
                      label={`${bench.candidate.name} stats`}
                    />
                  </div>
                </div>

                <div class="tt-bench-score">
                  {#if bench.simMetrics}
                    <strong>{formatInt(bench.simMetrics.mean_score)}</strong>
                    {#if bench.weakestSlotDelta !== null}
                      <span
                        class={bench.weakestSlotDelta > 0
                          ? 'tt-opt-delta-positive'
                          : 'tt-opt-delta-neutral'}
                      >
                        {`${formatSignedInt(bench.weakestSlotDelta)} vs #${bench.weakestSlotIndex + 1}`}
                      </span>
                    {/if}
                  {:else if bench.candidate.rankScore !== null}
                    <strong>{formatInt(bench.candidate.rankScore)}</strong>
                    <span>Rating</span>
                  {:else}
                    <strong>{formatInt(statTotal(bench.candidate))}</strong>
                    <span>Stats</span>
                  {/if}
                </div>

                <div class="tt-bench-action">
                  {#if onapplybench}
                    <Button
                      size="sm"
                      variant={bench.weakestSlotDelta !== null && bench.weakestSlotDelta >= 50
                        ? 'primary'
                        : 'secondary'}
                      onclick={() =>
                        onapplybench(category, bench.weakestSlotIndex, bench.candidate)}
                    >
                      {`Use ${bench.weakestSlotIndex === 0 ? 'Ace' : `#${bench.weakestSlotIndex + 1}`}`}
                    </Button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </section>
  {/each}
</div>
