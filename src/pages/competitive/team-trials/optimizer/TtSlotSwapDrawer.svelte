<script lang="ts">
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { runningStyleIcon } from '@/lib/race/replay/race-display';
  import Button from '@/components/controls/Button.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import AptitudeGrade, { type AptitudeGradeValue } from '@/components/game/AptitudeGrade.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import RankBadge from '@/components/game/RankBadge.svelte';
  import StatStrip, { type StatStripItem } from '@/components/game/StatStrip.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { portrait, styleColors } from '../../analysis-view';
  import {
    slotEffectiveCandidate,
    slotEffectiveRunningStyle,
    type TtSlot,
    type TtSlotIndex
  } from './tt-lineup-inference';
  import {
    formatSkillSummaryCompact,
    summarizeCandidateSkills,
    type TtActualPerformance,
    type TtCategoryAudit
  } from './tt-optimizer-insights';
  import type { TtCrossSlotSwapSuggestion, TtSlotSwapAdvice } from './tt-optimizer-solver';
  import {
    aptitudeGradeForCategory,
    runningStyleLabel,
    statTotal,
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
    audit = null,
    actualPerf = null,
    skillCatalog,
    evaluated = false,
    evaluating = false,
    onclose,
    onapplyfree,
    onapplycross,
    onchangestyle,
    onopenpicker,
    onevalcategory
  }: {
    open?: boolean;
    slot: TtSlot | null;
    advice: TtSlotSwapAdvice | null;
    audit?: TtCategoryAudit | null;
    actualPerf?: TtActualPerformance | null;
    skillCatalog?: Map<number, SkillData>;
    evaluated?: boolean;
    evaluating?: boolean;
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
    onevalcategory?: (category: TtCategory) => void;
  } = $props();

  const drawerId = $props.id();

  const meta = $derived(slot ? TT_CATEGORY_META[slot.category] : null);
  const current = $derived(slot ? slotEffectiveCandidate(slot) : null);
  const currentMetrics = $derived(advice?.currentMetrics ?? null);
  const effectiveStyle = $derived(slot ? slotEffectiveRunningStyle(slot) : 1);
  const currentSkills = $derived(current ? summarizeCandidateSkills(current, skillCatalog) : null);
  const styleValue = $derived(
    slot?.runningStyleOverride !== null && slot?.runningStyleOverride !== undefined
      ? String(slot.runningStyleOverride)
      : ''
  );

  const hasCurrentStyleCollision = $derived(
    Boolean(current && audit && (audit.styleCounts.get(effectiveStyle) ?? 0) >= 2)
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
    if (hasCurrentStyleCollision) {
      warnings.push(`Overlaps ${runningStyleLabel(effectiveStyle, true)} with teammate`);
    }
    if (styleApt.value < TT_ELIGIBLE_MIN_APTITUDE) {
      warnings.push(`Style aptitude is ${styleApt.grade}`);
    }
    if (catApt.distance < TT_ELIGIBLE_MIN_APTITUDE) {
      warnings.push(`Distance aptitude is ${catApt.distanceGrade}`);
    }
    if (catApt.ground < TT_ELIGIBLE_MIN_APTITUDE) {
      warnings.push(`Surface aptitude is ${catApt.groundGrade}`);
    }
    return warnings.length ? warnings.join(' · ') : null;
  });

  const currentStyleIcon = $derived(current ? runningStyleIcon(effectiveStyle) : undefined);
  const currentStyleApt = $derived(current ? styleAptitudeForStyle(current, effectiveStyle) : null);
  const currentCatApt = $derived(
    current && slot ? aptitudeGradeForCategory(current, slot.category) : null
  );

  const title = $derived(
    slot && meta
      ? `${meta.label} ${slot.slotIndex === 0 ? 'Ace' : `Slot ${slot.slotIndex + 1}`} Swap Advisor`
      : 'Slot Swap Advisor'
  );

  function candidateStyleImpact(candidateStyle: RunningStyleCode): string | null {
    if (!audit) return null;
    const usedByOthers = audit.styles.filter((code) => code !== effectiveStyle);
    if (hasCurrentStyleCollision && !usedByOthers.includes(candidateStyle)) {
      return 'Resolves style overlap';
    }
    if (usedByOthers.includes(candidateStyle)) {
      return `Matches ${runningStyleLabel(candidateStyle, true)}`;
    }
    return null;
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

  function formatSignedPct(value: number): string {
    const pct = Math.round(value * 100);
    return `${pct >= 0 ? '+' : ''}${pct}%`;
  }

  function deltaToneClass(value: number): string {
    if (value > 0) return 'tt-opt-delta-positive';
    if (value < 0) return 'tt-opt-delta-negative';
    return 'tt-opt-delta-neutral';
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
            {#if current?.rankScore !== null && current?.rankScore !== undefined}
              <span class="tt-slot-rank-cell">
                <RankBadge
                  score={current.rankScore}
                  size="sm"
                />
              </span>
            {/if}
            {#if current && current.cardId > 0}
              <Artwork
                src={portrait(current.cardId)}
                alt=""
                size="sm"
              />
            {/if}
            <div class="tt-drawer-identity-text">
              <div class="tt-bench-name-row">
                <strong>{current ? current.name : 'Empty slot'}</strong>
                {#if current}
                  <span class="tt-dialog-style-badge">
                    {#if currentStyleIcon}
                      <img
                        class="tt-dialog-style-icon"
                        src={currentStyleIcon}
                        alt={runningStyleLabel(effectiveStyle, true)}
                        title={runningStyleLabel(effectiveStyle)}
                        width="22"
                        height="22"
                      />
                    {:else}
                      <span
                        class="tt-bench-style"
                        style:color={styleColors[effectiveStyle]}
                      >
                        {runningStyleLabel(effectiveStyle, true)}
                      </span>
                    {/if}
                    {#if currentStyleApt}
                      <AptitudeGrade
                        grade={asGrade(currentStyleApt.grade)}
                        label={runningStyleLabel(effectiveStyle, true)}
                        size="xs"
                      />
                    {/if}
                  </span>
                  {#if currentCatApt}
                    <span class="tt-dialog-apt-group">
                      <span class="tt-apt-pair">
                        <span>{meta.shortLabel}</span>
                        <AptitudeGrade
                          grade={asGrade(currentCatApt.distanceGrade)}
                          label={meta.label}
                          size="xs"
                        />
                      </span>
                      <span class="tt-apt-pair">
                        <span>{meta.surface}</span>
                        <AptitudeGrade
                          grade={asGrade(currentCatApt.groundGrade)}
                          label={meta.surface}
                          size="xs"
                        />
                      </span>
                    </span>
                  {/if}
                {/if}
              </div>
              {#if current}
                <div class="tt-bench-detail-row">
                  <div class="tt-bench-statstrip">
                    <StatStrip
                      items={candidateStatItems(current)}
                      presentation="values"
                      compact
                      label={`${current.name} stats`}
                    />
                  </div>
                  {#if currentSkills}
                    <span class="tt-swap-sub">{formatSkillSummaryCompact(currentSkills)}</span>
                  {/if}
                  {#if currentMetrics}
                    <span class="tt-swap-sub">{`Sim ${formatInt(currentMetrics.mean_score)}`}</span>
                  {/if}
                </div>
              {:else}
                <span class="tt-swap-sub">
                  Select a veteran from the roster below to fill this slot
                </span>
              {/if}
            </div>
          </div>

          <div class="tt-drawer-head-actions">
            {#if !evaluated && onevalcategory}
              <Button
                size="sm"
                variant="primary"
                icon="chart"
                loading={evaluating}
                onclick={() => onevalcategory(slot.category)}
              >
                {`Evaluate ${meta.label}`}
              </Button>
            {/if}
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
        {:else if actualPerf}
          <dl
            class="tt-drawer-breakdown"
            aria-label="Actual replay performance"
          >
            <div>
              <dt>Actual avg</dt>
              <dd>{formatInt(actualPerf.avgScore)}</dd>
            </div>
            <div>
              <dt>Races</dt>
              <dd>{actualPerf.races}</dd>
            </div>
            <div>
              <dt>Team win</dt>
              <dd>{formatPct(actualPerf.winRate)}</dd>
            </div>
            <div>
              <dt>Top-1 / Top-3</dt>
              <dd>{`${formatPct(actualPerf.top1Rate)} / ${formatPct(actualPerf.top3Rate)}`}</dd>
            </div>
            <div>
              <dt>Avg finish</dt>
              <dd>#{actualPerf.avgFinishOrder.toFixed(1)}</dd>
            </div>
            <div>
              <dt>Skill proc</dt>
              <dd>{actualPerf.procRate !== null ? formatPct(actualPerf.procRate) : '-'}</dd>
            </div>
          </dl>
        {/if}

        {#if current}
          <div class="tt-drawer-style-row">
            <SelectFieldSlim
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
              <span class="tt-drawer-style-warn">
                <i
                  class="tt-warn-dot"
                  aria-hidden="true"
                ></i>
                <span>{styleWarning}</span>
              </span>
            {:else if slot.runningStyleOverride !== null && !currentMetrics && evaluated}
              <span class="tt-opt-meta">Re-evaluate to simulate the overridden style</span>
            {/if}
          </div>
        {/if}
      </div>

      {#if !evaluated}
        {#if audit && audit.benchCandidates.length > 0}
          <section
            class="tt-swap-section"
            aria-label="Eligible bench candidates"
          >
            <div class="tt-swap-section-head">
              <h4>Eligible bench candidates (pre-simulation)</h4>
              <span>{`${audit.benchCandidates.length} available`}</span>
            </div>
            <div class="tt-swap-list">
              {#each audit.benchCandidates.slice(0, 8) as item (item.candidate.buildSignature)}
                {@const styleNote = candidateStyleImpact(item.candidate.runningStyle)}
                {@const itemStyleIcon = runningStyleIcon(item.candidate.runningStyle)}
                <div class="tt-swap-card">
                  <div class="tt-swap-candidate">
                    {#if item.candidate.rankScore !== null}
                      <span class="tt-slot-rank-cell">
                        <RankBadge
                          score={item.candidate.rankScore}
                          size="sm"
                        />
                      </span>
                    {/if}
                    {#if item.candidate.cardId > 0}
                      <Artwork
                        src={portrait(item.candidate.cardId)}
                        alt=""
                        size="sm"
                      />
                    {/if}
                    <div class="tt-swap-info">
                      <div class="tt-bench-name-row">
                        <span class="tt-swap-name">{item.candidate.name}</span>
                        <span class="tt-dialog-style-badge">
                          {#if itemStyleIcon}
                            <img
                              class="tt-dialog-style-icon"
                              src={itemStyleIcon}
                              alt={runningStyleLabel(item.candidate.runningStyle, true)}
                              title={runningStyleLabel(item.candidate.runningStyle)}
                              width="20"
                              height="20"
                            />
                          {:else}
                            <span
                              class="tt-bench-style"
                              style:color={styleColors[item.candidate.runningStyle]}
                            >
                              {runningStyleLabel(item.candidate.runningStyle, true)}
                            </span>
                          {/if}
                          <AptitudeGrade
                            grade={asGrade(item.styleGrade)}
                            label={runningStyleLabel(item.candidate.runningStyle, true)}
                            size="xs"
                          />
                        </span>
                        <span class="tt-dialog-apt-group">
                          <span class="tt-apt-pair">
                            <span>{meta.shortLabel}</span>
                            <AptitudeGrade
                              grade={asGrade(item.distanceGrade)}
                              label={meta.label}
                              size="xs"
                            />
                          </span>
                          <span class="tt-apt-pair">
                            <span>{meta.surface}</span>
                            <AptitudeGrade
                              grade={asGrade(item.groundGrade)}
                              label={meta.surface}
                              size="xs"
                            />
                          </span>
                        </span>
                      </div>
                      <div class="tt-bench-detail-row">
                        <div class="tt-bench-statstrip">
                          <StatStrip
                            items={candidateStatItems(item.candidate)}
                            presentation="values"
                            compact
                            label={`${item.candidate.name} stats`}
                          />
                        </div>
                        <span class="tt-swap-sub">{formatSkillSummaryCompact(item.skills)}</span>
                      </div>
                      {#if styleNote}
                        <span
                          class="tt-swap-note"
                          class:is-good={item.resolvesCollision}
                        >
                          {styleNote}
                        </span>
                      {/if}
                    </div>
                  </div>

                  <div class="tt-swap-deltas">
                    <strong>
                      {item.candidate.rankScore !== null
                        ? formatInt(item.candidate.rankScore)
                        : formatInt(statTotal(item.candidate))}
                    </strong>
                    <span>{item.candidate.rankScore !== null ? 'Rating' : 'Stats'}</span>
                  </div>

                  <Button
                    size="sm"
                    variant="secondary"
                    onclick={() => {
                      onapplyfree(slot.category, slot.slotIndex, item.candidate);
                    }}
                  >
                    Apply Swap
                  </Button>
                </div>
              {/each}
            </div>
          </section>
        {:else}
          <p class="tt-drawer-empty-note">
            {#if onevalcategory}
              Run Evaluate Roster or Evaluate {meta.label} to compute projected scores, free upgrades,
              and cross-slot swap deltas.
            {:else}
              No eligible bench candidates for this slot.
            {/if}
          </p>
        {/if}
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
                {@const candSkills = summarizeCandidateSkills(item.candidate, skillCatalog)}
                {@const styleNote = candidateStyleImpact(item.candidate.runningStyle)}
                {@const itemStyleIcon = runningStyleIcon(item.candidate.runningStyle)}
                <div class="tt-swap-card">
                  <div class="tt-swap-candidate">
                    {#if item.candidate.rankScore !== null}
                      <span class="tt-slot-rank-cell">
                        <RankBadge
                          score={item.candidate.rankScore}
                          size="sm"
                        />
                      </span>
                    {/if}
                    {#if item.candidate.cardId > 0}
                      <Artwork
                        src={portrait(item.candidate.cardId)}
                        alt=""
                        size="sm"
                      />
                    {/if}
                    <div class="tt-swap-info">
                      <div class="tt-bench-name-row">
                        <span class="tt-swap-name">{item.candidate.name}</span>
                        {#if itemStyleIcon}
                          <img
                            class="tt-dialog-style-icon"
                            src={itemStyleIcon}
                            alt={runningStyleLabel(item.candidate.runningStyle, true)}
                            title={runningStyleLabel(item.candidate.runningStyle)}
                            width="20"
                            height="20"
                          />
                        {:else}
                          <span
                            class="tt-bench-style"
                            style:color={styleColors[item.candidate.runningStyle]}
                          >
                            {runningStyleLabel(item.candidate.runningStyle, true)}
                          </span>
                        {/if}
                      </div>
                      <div class="tt-bench-detail-row">
                        <div class="tt-bench-statstrip">
                          <StatStrip
                            items={candidateStatItems(item.candidate)}
                            presentation="values"
                            compact
                            label={`${item.candidate.name} stats`}
                          />
                        </div>
                        <span class="tt-swap-sub">{formatSkillSummaryCompact(candSkills)}</span>
                      </div>
                      {#if styleNote}
                        <span
                          class="tt-swap-note"
                          class:is-good={styleNote === 'Resolves style overlap'}
                        >
                          {styleNote}
                        </span>
                      {/if}
                    </div>
                  </div>

                  <div class="tt-swap-deltas">
                    <strong class={deltaToneClass(item.deltaScore)}>
                      {formatSignedInt(item.deltaScore)} pts
                    </strong>
                    <span>
                      {`Mean ${formatInt(item.metrics.mean_score)} · Win ${formatSignedPct(item.winRateDelta)} · Spurt ${formatSignedPct(item.fullSpurtDelta)}`}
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
                          {` · ${item.replacementCandidate.name} fills ${fromMeta.shortLabel}`}
                        {:else}
                          {` · Vacates ${fromMeta.shortLabel}`}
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
                        {`Slot ${formatSignedInt(item.slotDelta)} · Mean ${formatInt(item.metrics.mean_score)}`}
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
