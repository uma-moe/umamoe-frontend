<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { portrait } from '../../analysis-view';
  import { findCharaConflict, type TtLineupState, type TtSlotIndex } from './tt-lineup-inference';
  import type { TtMetricsMatrix } from './tt-optimizer-client';
  import { getCandidateMetrics } from './tt-optimizer-solver';
  import {
    aptitudeGradeForCategory,
    isEligibleForCategory,
    runningStyleLabel,
    statTotal,
    TT_CATEGORY_META,
    TT_ELIGIBLE_MIN_APTITUDE,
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
    onclose,
    onselect
  }: {
    open?: boolean;
    category: TtCategory | null;
    slotIndex: TtSlotIndex | null;
    lineup: TtLineupState;
    veterans: readonly TtVeteranCandidate[];
    metrics: TtMetricsMatrix;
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
    {@const currentSlotHasRunner = Boolean(lineup.slots[category][slotIndex]?.candidate)}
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
          label={`Eligible only (${meta.label} B+)`}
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
          {@const apt = aptitudeGradeForCategory(candidate, category)}
          {@const candMetrics = getCandidateMetrics(metrics, candidate, category)}
          <div
            class="tt-picker-row"
            role="listitem"
          >
            <div class="tt-swap-candidate">
              {#if candidate.cardId > 0}
                <Artwork
                  src={portrait(candidate.cardId)}
                  alt=""
                  size="sm"
                />
              {/if}
              <div class="tt-swap-info">
                <span class="tt-swap-name">{candidate.name}</span>
                <span class="tt-swap-sub">
                  {`${meta.shortLabel} ${apt.distanceGrade}/${apt.groundGrade} | ${runningStyleLabel(candidate.runningStyle, true)} | ${candidate.stats.speed}/${candidate.stats.stamina}/${candidate.stats.power}/${candidate.stats.guts}/${candidate.stats.wisdom}`}
                  {candMetrics ? ` | Est ${formatInt(candMetrics.mean_score)}` : ''}
                </span>
                {#if conflict}
                  {@const conflictMeta = TT_CATEGORY_META[conflict.category]}
                  <span class="tt-picker-conflict">
                    {conflict.slot.locked
                      ? `Locked in ${conflictMeta.label} ${conflict.slotIndex === 0 ? 'Ace' : `#${conflict.slotIndex + 1}`}`
                      : `In use in ${conflictMeta.label} ${conflict.slotIndex === 0 ? 'Ace' : `#${conflict.slotIndex + 1}`}`}
                  </span>
                {/if}
              </div>
            </div>

            <div class="tt-picker-actions">
              {#if conflict}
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
