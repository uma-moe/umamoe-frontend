<script lang="ts">
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { runningStyleIcon } from '@/lib/race/replay/race-display';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import AptitudeGrade, { type AptitudeGradeValue } from '@/components/game/AptitudeGrade.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import StatStrip, { type StatStripItem } from '@/components/game/StatStrip.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { portrait, styleColors } from '../../analysis-view';
  import { findCharaConflict, type TtLineupState, type TtSlotIndex } from './tt-lineup-inference';
  import type { TtMetricsMatrix } from './tt-optimizer-client';
  import {
    formatSkillSummaryCompact,
    lookupActualPerformance,
    summarizeCandidateSkills,
    type ActualPerformanceIndex
  } from './tt-optimizer-insights';
  import { getCandidateMetrics } from './tt-optimizer-solver';
  import {
    aptitudeGradeForCategory,
    isEligibleForCategory,
    runningStyleLabel,
    statTotal,
    styleAptitudeForStyle,
    TT_CATEGORY_META,
    TT_ELIGIBLE_MIN_APTITUDE,
    type RunningStyleCode,
    type TtCategory,
    type TtVeteranCandidate
  } from './tt-veterans';

  let {
    open = $bindable(false),
    category,
    slotIndex,
    lineup,
    veterans,
    metrics,
    actualIndex,
    skillCatalog,
    otherCategoryStyles = new Set<RunningStyleCode>(),
    onclose,
    onselect
  }: {
    open?: boolean;
    category: TtCategory | null;
    slotIndex: TtSlotIndex | null;
    lineup: TtLineupState;
    veterans: readonly TtVeteranCandidate[];
    metrics: TtMetricsMatrix;
    actualIndex?: ActualPerformanceIndex;
    skillCatalog?: Map<number, SkillData>;
    otherCategoryStyles?: Set<RunningStyleCode>;
    onclose: () => void;
    onselect: (
      category: TtCategory,
      slotIndex: TtSlotIndex,
      candidate: TtVeteranCandidate,
      swapWithConflict: boolean
    ) => void;
  } = $props();

  const pickerId = $props.id();

  let searchQuery = $state('');
  let eligibleOnly = $state(true);

  $effect(() => {
    if (open) {
      searchQuery = '';
      eligibleOnly = true;
    }
  });

  const meta = $derived(category ? TT_CATEGORY_META[category] : null);
  const title = $derived(
    category && slotIndex !== null && meta
      ? `Select Uma for ${meta.label} ${slotIndex === 0 ? 'Ace' : `Slot ${slotIndex + 1}`}`
      : 'Select Veteran'
  );

  const rankedVeterans = $derived.by(() => {
    if (!category || slotIndex === null) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = veterans.filter((candidate) => {
      if (eligibleOnly && !isEligibleForCategory(candidate, category, TT_ELIGIBLE_MIN_APTITUDE)) {
        return false;
      }
      if (!q) return true;
      return (
        candidate.name.toLowerCase().includes(q) ||
        (candidate.subtitle?.toLowerCase().includes(q) ?? false)
      );
    });

    return [...list].sort((a, b) => {
      const ma = getCandidateMetrics(metrics, a, category)?.mean_score ?? -1;
      const mb = getCandidateMetrics(metrics, b, category)?.mean_score ?? -1;
      if (ma !== mb) return mb - ma;
      const aa = aptitudeGradeForCategory(a, category).min;
      const ab = aptitudeGradeForCategory(b, category).min;
      if (aa !== ab) return ab - aa;
      return (
        (b.rankScore ?? 0) - (a.rankScore ?? 0) ||
        statTotal(b) - statTotal(a) ||
        a.name.localeCompare(b.name)
      );
    });
  });

  function formatInt(value: number): string {
    return Math.round(value).toLocaleString('en-US');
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
</script>

<Dialog
  bind:open
  {title}
  maxWidth="720px"
  maxHeight="90dvh"
  mobileMaxHeight="90dvh"
  mobileFill
  contentPadding="14px"
  mobileContentPadding="8px"
  {onclose}
>
  {#if category && slotIndex !== null && meta}
    {@const currentSlotCandidate = lineup.slots[category][slotIndex]?.candidate ?? null}
    {@const currentSlotHasRunner = Boolean(currentSlotCandidate)}
    <div class="tt-picker-body">
      <div class="tt-picker-filters">
        <TextField
          id={`${pickerId}-search`}
          label="Search roster"
          type="search"
          placeholder="Uma name..."
          bind:value={searchQuery}
        />
        <Checkbox
          id={`${pickerId}-eligible`}
          label={`Eligible only (${meta.label} A/S)`}
          bind:checked={eligibleOnly}
        />
      </div>

      <div
        class="tt-picker-list"
        role="list"
        aria-label="Veteran candidates"
      >
        {#each rankedVeterans.slice(0, 80) as candidate (candidate.id)}
          {@const conflict = findCharaConflict(lineup, candidate.charaId, category, slotIndex)}
          {@const isCurrentBuild = Boolean(
            currentSlotCandidate && currentSlotCandidate.buildSignature === candidate.buildSignature
          )}
          {@const conflictSameBuild = Boolean(
            conflict && conflict.slot.candidate?.buildSignature === candidate.buildSignature
          )}
          {@const apt = aptitudeGradeForCategory(candidate, category)}
          {@const styleApt = styleAptitudeForStyle(candidate, candidate.runningStyle)}
          {@const candStyleIcon = runningStyleIcon(candidate.runningStyle)}
          {@const candMetrics = getCandidateMetrics(metrics, candidate, category)}
          {@const actualPerf = actualIndex
            ? lookupActualPerformance(actualIndex, candidate, category)
            : null}
          {@const skillSummary = summarizeCandidateSkills(candidate, skillCatalog)}
          {@const styleOverlaps = otherCategoryStyles.has(candidate.runningStyle)}
          <div
            class="tt-picker-row"
            class:is-current={isCurrentBuild}
            role="listitem"
          >
            <div class="tt-swap-candidate">
              <span class="tt-slot-rank-cell">
                {#if candidate.rankScore !== null}
                  <RankBadge
                    score={candidate.rankScore}
                    size="sm"
                  />
                {/if}
              </span>
              {#if candidate.cardId > 0}
                <Artwork
                  src={portrait(candidate.cardId)}
                  alt=""
                  size="sm"
                />
              {/if}
              <div class="tt-swap-info">
                <div class="tt-bench-name-row">
                  <span class="tt-swap-name">{candidate.name}</span>
                  <span class="tt-dialog-style-badge">
                    {#if candStyleIcon}
                      <img
                        class="tt-dialog-style-icon"
                        src={candStyleIcon}
                        alt={runningStyleLabel(candidate.runningStyle, true)}
                        title={runningStyleLabel(candidate.runningStyle)}
                        width="20"
                        height="20"
                      />
                    {:else}
                      <span
                        class="tt-bench-style"
                        style:color={styleColors[candidate.runningStyle]}
                      >
                        {runningStyleLabel(candidate.runningStyle, true)}
                      </span>
                    {/if}
                    <AptitudeGrade
                      grade={asGrade(styleApt.grade)}
                      label={runningStyleLabel(candidate.runningStyle, true)}
                      size="xs"
                    />
                  </span>
                  <span class="tt-dialog-apt-group">
                    <span class="tt-apt-pair">
                      <span>{meta.shortLabel}</span>
                      <AptitudeGrade
                        grade={asGrade(apt.distanceGrade)}
                        label={meta.label}
                        size="xs"
                      />
                    </span>
                    <span class="tt-apt-pair">
                      <span>{meta.surface}</span>
                      <AptitudeGrade
                        grade={asGrade(apt.groundGrade)}
                        label={meta.surface}
                        size="xs"
                      />
                    </span>
                  </span>
                </div>
                <div class="tt-bench-detail-row">
                  <div class="tt-bench-statstrip">
                    <StatStrip
                      items={candidateStatItems(candidate)}
                      presentation="values"
                      compact
                      label={`${candidate.name} stats`}
                    />
                  </div>
                  <span class="tt-swap-sub">{formatSkillSummaryCompact(skillSummary)}</span>
                </div>
                {#if isCurrentBuild || conflict || styleOverlaps}
                  <span class="tt-picker-notes">
                    {#if isCurrentBuild}
                      <span class="tt-picker-current-note">Current slot</span>
                    {/if}
                    {#if conflict}
                      {@const conflictMeta = TT_CATEGORY_META[conflict.category]}
                      <span class="tt-picker-conflict">
                        {conflict.slot.locked
                          ? `Locked in ${conflictMeta.label} ${conflict.slotIndex === 0 ? 'Ace' : `#${conflict.slotIndex + 1}`}`
                          : conflictSameBuild
                            ? `In use in ${conflictMeta.label} ${conflict.slotIndex === 0 ? 'Ace' : `#${conflict.slotIndex + 1}`}`
                            : `In use in ${conflictMeta.label} ${conflict.slotIndex === 0 ? 'Ace' : `#${conflict.slotIndex + 1}`} (alt build)`}
                      </span>
                    {/if}
                    {#if styleOverlaps && !isCurrentBuild}
                      <span class="tt-picker-style-note">
                        {`Matches ${runningStyleLabel(candidate.runningStyle, true)} in ${meta.shortLabel}`}
                      </span>
                    {/if}
                  </span>
                {/if}
              </div>
            </div>

            <div class="tt-picker-score">
              {#if candMetrics}
                <strong>{formatInt(candMetrics.mean_score)}</strong>
                <span>Sim</span>
              {:else if actualPerf}
                <strong>{formatInt(actualPerf.avgScore)}</strong>
                <span>Act</span>
              {:else if candidate.rankScore !== null}
                <strong>{formatInt(candidate.rankScore)}</strong>
                <span>Rating</span>
              {:else}
                <strong>{formatInt(statTotal(candidate))}</strong>
                <span>Stats</span>
              {/if}
            </div>

            <div class="tt-picker-actions">
              {#if isCurrentBuild}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled
                >
                  Current
                </Button>
              {:else if conflict}
                {#if !conflict.slot.locked}
                  {#if currentSlotHasRunner}
                    <Button
                      size="sm"
                      variant="secondary"
                      onclick={() => onselect(category, slotIndex, candidate, true)}
                    >
                      Swap slots
                    </Button>
                  {/if}
                  <Button
                    size="sm"
                    variant="primary"
                    onclick={() => onselect(category, slotIndex, candidate, false)}
                  >
                    Move here
                  </Button>
                {:else}
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled
                  >
                    Locked
                  </Button>
                {/if}
              {:else}
                <Button
                  size="sm"
                  variant="primary"
                  onclick={() => onselect(category, slotIndex, candidate, false)}
                >
                  Select
                </Button>
              {/if}
            </div>
          </div>
        {:else}
          <p class="tt-opt-meta">No matching veterans found.</p>
        {/each}
      </div>
    </div>
  {/if}
</Dialog>
