<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import { portrait } from '../../analysis-view';
  import {
    slotEffectiveCandidate,
    slotEffectiveRunningStyle,
    type TtLineupState,
    type TtSlot,
    type TtSlotIndex
  } from './tt-lineup-inference';
  import type { TtMetricsMatrix } from './tt-optimizer-client';
  import { getCandidateMetrics, type TtSlotSwapAdvice } from './tt-optimizer-solver';
  import {
    aptitudeGradeForCategory,
    runningStyleLabel,
    styleAptitudeForStyle,
    TT_CATEGORIES,
    TT_CATEGORY_META,
    TT_ELIGIBLE_MIN_APTITUDE,
    type TtCategory
  } from './tt-veterans';

  let {
    lineup,
    metrics,
    adviceByCategory,
    evaluated = false,
    oninspectslot,
    onreplaceslot,
    ontogglelock,
    onsetace,
    onclearslot
  }: {
    lineup: TtLineupState;
    metrics: TtMetricsMatrix;
    adviceByCategory: Record<
      TtCategory,
      [TtSlotSwapAdvice, TtSlotSwapAdvice, TtSlotSwapAdvice]
    > | null;
    evaluated?: boolean;
    oninspectslot: (category: TtCategory, slotIndex: TtSlotIndex) => void;
    onreplaceslot: (category: TtCategory, slotIndex: TtSlotIndex) => void;
    ontogglelock: (category: TtCategory, slotIndex: TtSlotIndex) => void;
    onsetace: (category: TtCategory, slotIndex: TtSlotIndex) => void;
    onclearslot: (category: TtCategory, slotIndex: TtSlotIndex) => void;
  } = $props();

  const phoneQuery = new MediaQuery('max-width: 767px');

  function formatInt(value: number): string {
    return Math.round(value).toLocaleString('en-US');
  }

  function formatPct(value: number): string {
    return `${Math.round(value * 100)}%`;
  }

  function categoryTotal(category: TtCategory): number | null {
    if (!evaluated) return null;
    let total = 0;
    let hasAny = false;
    for (let i = 0; i < 3; i += 1) {
      const effective = slotEffectiveCandidate(lineup.slots[category][i]!);
      const m = getCandidateMetrics(metrics, effective, category);
      if (m) {
        total += m.mean_score;
        hasAny = true;
      }
    }
    return hasAny ? total : null;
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

<div class="tt-opt-categories">
  {#each TT_CATEGORIES as category (category)}
    {@const meta = TT_CATEGORY_META[category]}
    {@const catTotal = categoryTotal(category)}
    <section
      class="tt-cat-panel"
      aria-label={`${meta.label} slots`}
      data-tt-opt-category={category}
    >
      <header class="tt-cat-head">
        <div class="tt-cat-heading">
          <h3>{meta.label}</h3>
          <span class="tt-cat-dist">{meta.distanceLabel}</span>
        </div>
        <div class="tt-cat-score">
          <span>Projected</span>
          <strong>{catTotal !== null ? formatInt(catTotal) : '-'}</strong>
        </div>
      </header>

      <div class="tt-slot-list">
        {#each lineup.slots[category] as slot (slot.slotIndex)}
          {@const effective = slotEffectiveCandidate(slot)}
          {@const slotMetrics = getCandidateMetrics(metrics, effective, category)}
          {@const advice = adviceByCategory?.[category][slot.slotIndex]}
          {@const styleCode = slotEffectiveRunningStyle(slot)}
          {@const catApt = effective ? aptitudeGradeForCategory(effective, category) : null}
          {@const styleApt = effective ? styleAptitudeForStyle(effective, styleCode) : null}
          {@const offAptitude =
            (catApt !== null && catApt.min < TT_ELIGIBLE_MIN_APTITUDE) ||
            (styleApt !== null && styleApt.value < TT_ELIGIBLE_MIN_APTITUDE)}
          <div
            class="tt-slot-row"
            class:is-upgrade={Boolean(advice?.hasUpgradeHighlight)}
            data-tt-slot={`${category}-${slot.slotIndex}`}
          >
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
                {#if effective.cardId > 0}
                  <Artwork
                    src={portrait(effective.cardId)}
                    alt=""
                    size="sm"
                  />
                {/if}
                <div class="tt-slot-identity">
                  <div class="tt-slot-name-line">
                    <span class="tt-slot-name">{effective.name}</span>
                    <span
                      class="tt-slot-style"
                      class:is-warn={offAptitude}
                    >
                      {runningStyleLabel(styleCode, true)}
                      {#if slot.runningStyleOverride !== null}
                        (override)
                      {/if}
                      {#if catApt && styleApt && offAptitude}
                        {` ${catApt.distanceGrade}/${catApt.groundGrade}/${styleApt.grade}`}
                      {/if}
                    </span>
                  </div>
                  <div class="tt-slot-stats">
                    {`${effective.stats.speed}/${effective.stats.stamina}/${effective.stats.power}/${effective.stats.guts}/${effective.stats.wisdom}`}
                    {#if effective.rankScore !== null}
                      {` Rating ${formatInt(effective.rankScore)}`}
                    {/if}
                  </div>
                  {#if advice?.hasUpgradeHighlight && advice.bestFreeDelta !== null}
                    <div class="tt-slot-upgrade-note">
                      <span
                        class="tt-upgrade-dot"
                        aria-hidden="true"
                      ></span>
                      <span>+{formatInt(advice.bestFreeDelta)} pts available</span>
                    </div>
                  {/if}
                </div>
              {:else}
                <span class="tt-slot-empty-text">Empty slot</span>
              {/if}
            </div>

            <div class="tt-slot-metrics">
              <span class="tt-slot-score">
                {slotMetrics ? formatInt(slotMetrics.mean_score) : '-'}
              </span>
              <span class="tt-slot-submetrics">
                {slotMetrics
                  ? `${formatPct(slotMetrics.win_rate)} win, ${formatPct(slotMetrics.full_spurt_rate)} spurt`
                  : '-'}
              </span>
            </div>

            <div class="tt-slot-actions">
              <Button
                size="sm"
                variant={advice?.hasUpgradeHighlight ? 'primary' : 'secondary'}
                icon="swap"
                onclick={() => oninspectslot(category, slot.slotIndex)}
              >
                {advice?.hasUpgradeHighlight ? 'Swap' : 'Advisor'}
              </Button>

              {#if !phoneQuery.current}
                <Button
                  size="sm"
                  variant="secondary"
                  onclick={() => onreplaceslot(category, slot.slotIndex)}
                >
                  Replace
                </Button>
                {#if effective && slot.slotIndex > 0}
                  <Button
                    size="sm"
                    variant="ghost"
                    onclick={() => onsetace(category, slot.slotIndex)}
                  >
                    Set Ace
                  </Button>
                {/if}
                {#if effective}
                  <IconButton
                    icon="trash"
                    size="sm"
                    label={`Clear ${meta.label} slot ${slot.slotIndex + 1}`}
                    title="Clear slot"
                    onclick={() => onclearslot(category, slot.slotIndex)}
                  />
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
        {/each}
      </div>
    </section>
  {/each}
</div>
