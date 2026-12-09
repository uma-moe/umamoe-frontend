<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { portrait } from '../../analysis-view';
  import {
    slotEffectiveCandidate,
    slotEffectiveRunningStyle,
    type TtLineupState,
    type TtSlot,
    type TtSlotIndex
  } from './tt-lineup-inference';
  import type {
    TtCrossSlotSwapSuggestion,
    TtFreeSwapSuggestion,
    TtSlotSwapAdvice
  } from './tt-optimizer-solver';
  import {
    aptitudeGradeForCategory,
    runningStyleLabel,
    styleAptitudeForStyle,
    TT_CATEGORY_META,
    TT_ELIGIBLE_MIN_APTITUDE,
    TT_RUNNING_STYLE_OPTIONS,
    type RunningStyleCode,
    type TtCategory,
    type TtVeteranCandidate
  } from './tt-veterans';

  let {
    open = $bindable(false),
    slot,
    advice,
    evaluated = false,
    onclose,
    onapplyfree,
    onapplycross,
    onchangestyle,
    onopenpicker
  }: {
    open?: boolean;
    slot: TtSlot | null;
    advice: TtSlotSwapAdvice | null;
    evaluated?: boolean;
    onclose: () => void;
    onapplyfree: (
      category: TtCategory,
      slotIndex: TtSlotIndex,
      candidate: TtVeteranCandidate
    ) => void;
    onapplycross: (suggestion: TtCrossSlotSwapSuggestion) => void;
    onchangestyle: (
      category: TtCategory,
      slotIndex: TtSlotIndex,
      style: RunningStyleCode | null
    ) => void;
    onopenpicker: (category: TtCategory, slotIndex: TtSlotIndex) => void;
  } = $props();

  const drawerId = $props.id();

  const meta = $derived(slot ? TT_CATEGORY_META[slot.category] : null);
  const current = $derived(slot ? slotEffectiveCandidate(slot) : null);
  const currentMetrics = $derived(advice?.currentMetrics ?? null);
  const effectiveStyle = $derived(slot ? slotEffectiveRunningStyle(slot) : 1);
  const styleValue = $derived(
    slot?.runningStyleOverride !== null && slot?.runningStyleOverride !== undefined
      ? String(slot.runningStyleOverride)
      : ''
  );

  const styleOptions = $derived.by(() => {
    if (!current) return [];
    const baseLabel = runningStyleLabel(current.runningStyle, true);
    return [
      { value: '', label: `Trained (${baseLabel})` },
      ...TT_RUNNING_STYLE_OPTIONS.map((opt) => {
        const apt = styleAptitudeForStyle(current, opt.code);
        return {
          value: String(opt.code),
          label: `${opt.code}: ${opt.label} (${apt.grade})`
        };
      })
    ];
  });

  const styleWarning = $derived.by(() => {
    if (!current || !slot) return null;
    const styleApt = styleAptitudeForStyle(current, effectiveStyle);
    const catApt = aptitudeGradeForCategory(current, slot.category);
    const warnings: string[] = [];
    if (styleApt.value < TT_ELIGIBLE_MIN_APTITUDE) {
      warnings.push(`Style aptitude is ${styleApt.grade}`);
    }
    if (catApt.distance < TT_ELIGIBLE_MIN_APTITUDE) {
      warnings.push(`Distance aptitude is ${catApt.distanceGrade}`);
    }
    if (catApt.ground < TT_ELIGIBLE_MIN_APTITUDE) {
      warnings.push(`Surface aptitude is ${catApt.groundGrade}`);
    }
    return warnings.length ? warnings.join(', ') : null;
  });

  const title = $derived(
    slot && meta
      ? `${meta.label} ${slot.slotIndex === 0 ? 'Ace' : `Slot ${slot.slotIndex + 1}`} Swap Advisor`
      : 'Slot Swap Advisor'
  );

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

  function formatSignedPct(value: number): string {
    const pct = Math.round(value * 100);
    return `${pct >= 0 ? '+' : ''}${pct}%`;
  }

  function deltaToneClass(value: number): string {
    if (value > 0) return 'tt-opt-delta-positive';
    if (value < 0) return 'tt-opt-delta-negative';
    return 'tt-opt-delta-neutral';
  }
</script>

<Dialog
  bind:open
  {title}
  maxWidth="760px"
  maxHeight="92dvh"
  mobileMaxHeight="92dvh"
  mobileFill
  contentPadding="14px"
  mobileContentPadding="8px"
  {onclose}
>
  {#if slot && meta}
    <div class="tt-drawer-body">
      <div class="tt-drawer-current">
        <div class="tt-drawer-runner-head">
          <div class="tt-drawer-identity">
            {#if current && current.cardId > 0}
              <Artwork
                src={portrait(current.cardId)}
                alt=""
                size="sm"
              />
            {/if}
            <div class="tt-drawer-identity-text">
              <strong>{current ? current.name : 'Empty slot'}</strong>
              {#if current}
                <span>
                  {`${current.stats.speed}/${current.stats.stamina}/${current.stats.power}/${current.stats.guts}/${current.stats.wisdom}`}
                  {` | ${runningStyleLabel(effectiveStyle, true)}`}
                  {currentMetrics ? ` | Mean ${formatInt(currentMetrics.mean_score)}` : ''}
                </span>
              {:else}
                <span>Select a veteran from the roster below to fill this slot</span>
              {/if}
            </div>
          </div>

          <Button
            size="sm"
            variant="secondary"
            onclick={() => {
              onopenpicker(slot.category, slot.slotIndex);
            }}
          >
            Choose manually
          </Button>
        </div>

        {#if currentMetrics}
          <dl
            class="tt-drawer-breakdown"
            aria-label="Projected score breakdown"
          >
            <div>
              <dt>Win rate</dt>
              <dd>{formatPct(currentMetrics.win_rate)}</dd>
            </div>
            <div>
              <dt>Top-3</dt>
              <dd>{formatPct(currentMetrics.top3_rate)}</dd>
            </div>
            <div>
              <dt>Full spurt</dt>
              <dd>{formatPct(currentMetrics.full_spurt_rate)}</dd>
            </div>
            <div>
              <dt>Collapse</dt>
              <dd>{formatPct(currentMetrics.stamina_collapse_rate)}</dd>
            </div>
            <div>
              <dt>Placing</dt>
              <dd>{formatInt(currentMetrics.score_breakdown.placing)}</dd>
            </div>
            <div>
              <dt>Skills</dt>
              <dd>
                {formatInt(
                  currentMetrics.score_breakdown.white_skills +
                    currentMetrics.score_breakdown.gold_skills +
                    currentMetrics.score_breakdown.unique_skills
                )}
              </dd>
            </div>
            <div>
              <dt>Start</dt>
              <dd>{formatInt(currentMetrics.score_breakdown.strong_start)}</dd>
            </div>
            <div>
              <dt>Bonuses</dt>
              <dd>{formatInt(currentMetrics.score_breakdown.bonuses)}</dd>
            </div>
          </dl>
        {/if}

        {#if current}
          <div class="tt-drawer-style-row">
            <SelectField
              id={`${drawerId}-style`}
              label="Running style override"
              options={styleOptions}
              value={styleValue}
              onchange={(next) => {
                const parsed = next ? (Number(next) as RunningStyleCode) : null;
                onchangestyle(slot.category, slot.slotIndex, parsed);
              }}
            />
            {#if styleWarning}
              <span class="tt-drawer-style-warn">{styleWarning}</span>
            {:else if slot.runningStyleOverride !== null && !currentMetrics && evaluated}
              <span class="tt-opt-meta">Re-evaluate roster to simulate the overridden style</span>
            {/if}
          </div>
        {/if}
      </div>

      {#if !evaluated}
        <p class="tt-opt-meta">
          Run Evaluate Roster to compute projected scores, free upgrades, and cross-slot swap
          deltas.
        </p>
      {:else if advice}
        <section
          class="tt-swap-section"
          aria-label="Free roster upgrades"
        >
          <div class="tt-swap-section-head">
            <h4>Free roster upgrades</h4>
            <span>{advice.freeUpgrades.length} available</span>
          </div>

          {#if advice.freeUpgrades.length === 0}
            <p class="tt-opt-meta">No unslotted eligible candidates for {meta.label}.</p>
          {:else}
            <div class="tt-swap-list">
              {#each advice.freeUpgrades.slice(0, 12) as item (item.candidate.buildSignature)}
                <div class="tt-swap-card">
                  <div class="tt-swap-candidate">
                    {#if item.candidate.cardId > 0}
                      <Artwork
                        src={portrait(item.candidate.cardId)}
                        alt=""
                        size="xs"
                      />
                    {/if}
                    <div class="tt-swap-info">
                      <span class="tt-swap-name">{item.candidate.name}</span>
                      <span class="tt-swap-sub">
                        {`${runningStyleLabel(item.candidate.runningStyle, true)} | ${item.candidate.stats.speed}/${item.candidate.stats.stamina}/${item.candidate.stats.power}/${item.candidate.stats.guts}/${item.candidate.stats.wisdom}`}
                      </span>
                    </div>
                  </div>

                  <div class="tt-swap-deltas">
                    <strong class={deltaToneClass(item.deltaScore)}>
                      {formatSignedInt(item.deltaScore)} pts
                    </strong>
                    <span>
                      {`Mean ${formatInt(item.metrics.mean_score)} | Win ${formatSignedPct(item.winRateDelta)} | Spurt ${formatSignedPct(item.fullSpurtDelta)}`}
                    </span>
                  </div>

                  <Button
                    size="sm"
                    variant={item.deltaScore >= 50 ? 'primary' : 'secondary'}
                    onclick={() => {
                      onapplyfree(slot.category, slot.slotIndex, item.candidate);
                    }}
                  >
                    Apply Swap
                  </Button>
                </div>
              {/each}
            </div>
          {/if}
        </section>

        {#if advice.crossSlotSwaps.length > 0}
          <Disclosure
            id={`${drawerId}-cross`}
            title="Cross-slot swap suggestions"
            description={`${advice.crossSlotSwaps.length} candidates currently assigned elsewhere`}
            compact
            open={false}
          >
            <div class="tt-swap-list">
              {#each advice.crossSlotSwaps.slice(0, 12) as item (`${item.candidate.buildSignature}:${item.fromCategory}:${item.fromSlotIndex}`)}
                {@const fromMeta = TT_CATEGORY_META[item.fromCategory]}
                <div class="tt-swap-card">
                  <div class="tt-swap-candidate">
                    {#if item.candidate.cardId > 0}
                      <Artwork
                        src={portrait(item.candidate.cardId)}
                        alt=""
                        size="xs"
                      />
                    {/if}
                    <div class="tt-swap-info">
                      <span class="tt-swap-name">{item.candidate.name}</span>
                      <span class="tt-swap-sub">
                        {`From ${fromMeta.label} ${item.fromSlotIndex === 0 ? 'Ace' : `#${item.fromSlotIndex + 1}`}`}
                        {#if item.blockedByLock}
                          {` (slot locked)`}
                        {:else if item.replacementCandidate}
                          {` | ${item.replacementCandidate.name} fills ${fromMeta.shortLabel}`}
                        {:else}
                          {` | Vacates ${fromMeta.shortLabel}`}
                        {/if}
                      </span>
                    </div>
                  </div>

                  <div class="tt-swap-deltas">
                    {#if item.blockedByLock}
                      <strong class="tt-opt-delta-neutral">Locked</strong>
                      <span>{`Slot delta ${formatSignedInt(item.slotDelta)} pts`}</span>
                    {:else}
                      <strong class={deltaToneClass(item.netDelta)}>
                        {`${formatSignedInt(item.netDelta)} net pts`}
                      </strong>
                      <span>
                        {`Slot ${formatSignedInt(item.slotDelta)} | Mean ${formatInt(item.metrics.mean_score)}`}
                      </span>
                    {/if}
                  </div>

                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={item.blockedByLock || !item.resultingLineup}
                    onclick={() => {
                      onapplycross(item);
                    }}
                  >
                    Apply Swap
                  </Button>
                </div>
              {/each}
            </div>
          </Disclosure>
        {/if}
      {/if}
    </div>
  {/if}
</Dialog>
