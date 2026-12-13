<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import type { IconName } from '@/components/icon-types';
  import { SKILL_POINTS_ICON, statIcon, statusRankIcon } from '@/lib/game-assets/art-links';
  import {
    computeEndingOvercapWaste,
    nextRankProgress,
    type CareerAdvisory,
    type CareerEndingBonusEstimate,
    type CareerStatBarData,
    type SpPlannerResult
  } from '@/pages/companion/career/career-planner';
  import EnergyBar from './EnergyBar.svelte';
  import MoodBadge from './MoodBadge.svelte';
  import RankBadge from './RankBadge.svelte';
  import type { CareerConditionBadge, CareerLivePaceJudge } from './career-types';

  interface Props {
    traineeName: string;
    traineeSubtitle?: string;
    traineeImage?: string;
    scenarioName: string;
    scenarioImage?: string;
    turn: number;
    maxTurns: number;
    calendarLabel: string;
    mood: number;
    energy: number;
    maxEnergy: number;
    projectedEnergyDelta?: number | null;
    projectedSpDelta?: number | null;
    projectedStatDeltas?: readonly [number, number, number, number, number] | null;
    projectedRawStatDeltas?: readonly [number, number, number, number, number] | null;
    skillPoints: number;
    fans: number;
    wins: number;
    races: number;
    evaluationValue?: number | null;
    conditions?: CareerConditionBadge[];
    statBars?: CareerStatBarData[];
    endingBonus?: CareerEndingBonusEstimate | null;
    spPlan?: SpPlannerResult | null;
    baseRatingFloor?: number | null;
    hoverRatingDelta?: number | null;
    livePaceJudge?: CareerLivePaceJudge | null;
    advisories?: CareerAdvisory[];
    isSample?: boolean;
    actions?: Snippet;
  }

  let {
    traineeName,
    scenarioName,
    turn,
    maxTurns,
    calendarLabel,
    mood,
    energy,
    maxEnergy,
    projectedEnergyDelta = null,
    projectedSpDelta = null,
    projectedStatDeltas = null,
    projectedRawStatDeltas = null,
    skillPoints,
    fans,
    wins,
    races,
    evaluationValue = null,
    conditions = [],
    statBars = [],
    endingBonus = null,
    spPlan = null,
    baseRatingFloor = null,
    hoverRatingDelta = null,
    livePaceJudge,
    advisories = [],
    actions
  }: Props = $props();

  const topAdvisory = $derived.by(() => {
    const warn = advisories.find((a) => a.tone === 'warning');
    if (warn) return warn;
    const activeSuccess = advisories.find((a) => a.tone === 'success');
    if (activeSuccess) return activeSuccess;
    return null;
  });

  let failedRankIcons = $state.raw<Set<string>>(new Set());

  function markRankIconFailed(src: string): void {
    if (failedRankIcons.has(src)) return;
    const next = new Set(failedRankIcons);
    next.add(src);
    failedRankIcons = next;
  }

  interface ConditionPresentation {
    kind:
      | 'fast-learner'
      | 'charming'
      | 'hot-topic'
      | 'practice-good'
      | 'bright'
      | 'warning'
      | 'danger'
      | 'neutral';
    icon?: IconName;
    useSpIcon?: boolean;
    hint?: string;
    tooltip: string;
  }

  function conditionPriority(cond: CareerConditionBadge): number {
    if (cond.tone === 'danger') return 0;
    if (cond.tone === 'warning') return 1;
    if (cond.tone === 'success') return 2;
    return 3;
  }

  const orderedConditions = $derived(
    [...conditions].sort((a, b) => conditionPriority(a) - conditionPriority(b) || a.id - b.id)
  );

  function conditionPresentation(cond: CareerConditionBadge): ConditionPresentation {
    switch (cond.id) {
      case 1:
        return {
          kind: 'danger',
          icon: 'moon',
          hint: '-EN/turn',
          tooltip: 'Night Owl: loses energy at turn start (visit Infirmary to cure)'
        };
      case 2:
        return {
          kind: 'danger',
          icon: 'warning',
          hint: 'Skip risk',
          tooltip: 'Slacker: may skip training randomly (visit Infirmary to cure)'
        };
      case 3:
        return {
          kind: 'danger',
          icon: 'warning',
          hint: '-Mood',
          tooltip: 'Skin Outbreak: risks random mood drop (visit Infirmary to cure)'
        };
      case 4:
        return {
          kind: 'danger',
          icon: 'warning',
          hint: 'No SPD',
          tooltip: 'Slow Metabolism: blocks Speed gains from training (visit Infirmary to cure)'
        };
      case 5:
        return {
          kind: 'danger',
          icon: 'warning',
          hint: 'Mood lock',
          tooltip: 'Migraine: prevents Mood from increasing (visit Infirmary to cure)'
        };
      case 6:
        return {
          kind: 'warning',
          icon: 'warning',
          hint: '+2% fail',
          tooltip: 'Practice Poor: increases training failure rate by +2%'
        };
      case 7:
        return {
          kind: 'fast-learner',
          useSpIcon: true,
          hint: '-10% SP',
          tooltip: 'Fast Learner: -10% skill point cost on all skills'
        };
      case 8:
        return {
          kind: 'charming',
          icon: 'heart',
          hint: '+2 bond',
          tooltip: 'Charming: +2 extra bond gain when training with partners'
        };
      case 9:
        return {
          kind: 'hot-topic',
          icon: 'users',
          hint: '+2 staff',
          tooltip: 'Hot Topic: +2 bond gain with Director Akikawa and reporters'
        };
      case 10:
        return {
          kind: 'practice-good',
          icon: 'trending-up',
          hint: '-2% fail',
          tooltip: 'Practice Perfect: lowers training failure rate by 2%'
        };
      case 11:
        return {
          kind: 'practice-good',
          icon: 'trending-up',
          hint: '-5% fail',
          tooltip: 'Practice Perfect+: lowers training failure rate by 5%'
        };
      case 12:
        return {
          kind: 'warning',
          icon: 'warning',
          hint: '-Energy',
          tooltip: 'Under the Weather: negative condition active (visit Infirmary to cure)'
        };
      case 13:
        return {
          kind: 'bright',
          icon: 'star',
          hint: 'Buff',
          tooltip: 'Shining Brightly: positive career condition active'
        };
      case 19:
      case 20:
        return {
          kind: 'danger',
          icon: 'warning',
          hint: 'Infirmary',
          tooltip: `${cond.label}: negative condition active (visit Infirmary to cure)`
        };
      default:
        if (cond.tone === 'danger') {
          return {
            kind: 'danger',
            icon: 'warning',
            hint: 'Infirmary',
            tooltip: `${cond.label}: negative condition active (visit Infirmary to cure)`
          };
        }
        if (cond.tone === 'warning') {
          return {
            kind: 'warning',
            icon: 'warning',
            tooltip: `${cond.label}: negative condition active`
          };
        }
        return {
          kind: 'neutral',
          icon: 'star',
          tooltip: cond.label
        };
    }
  }

  const compactFans = $derived(
    fans >= 100000
      ? `${Math.round(fans / 1000)}k`
      : fans >= 1000
        ? `${(fans / 1000).toFixed(1)}k`
        : fans.toLocaleString('en-US')
  );
  const baseScore = $derived(baseRatingFloor ?? spPlan?.floorScore ?? evaluationValue ?? 0);
  const effectiveHoverDelta = $derived(hoverRatingDelta ?? 0);
  const displayScore = $derived(Math.max(0, Math.round(baseScore + effectiveHoverDelta)));
  const baseProgress = $derived(baseScore > 0 ? nextRankProgress(baseScore) : null);
  const displayProgress = $derived(displayScore > 0 ? nextRankProgress(displayScore) : null);
  const ratingPreviewFillPct = $derived.by(() => {
    if (!baseProgress || !displayProgress || effectiveHoverDelta <= 0) return 0;
    if (displayProgress.nextRankLabel !== baseProgress.nextRankLabel) {
      return displayProgress.progressPct;
    }
    return Math.max(baseProgress.progressPct, displayProgress.progressPct);
  });
  const ratingBaseFillPct = $derived.by(() => {
    if (!baseProgress || !displayProgress) return 0;
    if (effectiveHoverDelta > 0 && displayProgress.nextRankLabel !== baseProgress.nextRankLabel) {
      return 0;
    }
    return effectiveHoverDelta < 0 ? displayProgress.progressPct : baseProgress.progressPct;
  });
  const ratingTooltip = $derived.by(() => {
    const parts = [`Current rating ${baseScore.toLocaleString('en-US')}`];
    if (effectiveHoverDelta !== 0) {
      const signed =
        effectiveHoverDelta > 0 ? `+${effectiveHoverDelta}` : String(effectiveHoverDelta);
      parts.push(`Hover preview ${displayScore.toLocaleString('en-US')} (${signed})`);
    }
    if (spPlan && spPlan.ceilingScore > baseScore) {
      parts.push(`After spending banked SP ${spPlan.ceilingScore.toLocaleString('en-US')}`);
    }
    return parts.join(', ');
  });
  const cleanCalendar = $derived(calendarLabel.replace(' (Pre-Debut)', ''));

  const endingBreakdownSummary = $derived(
    endingBonus && endingBonus.breakdown.length > 0
      ? endingBonus.breakdown.map((b) => `${b.label} +${b.rawGain}`).join(', ')
      : ''
  );

  function statCellMetrics(
    bar: CareerStatBarData,
    idx: number
  ): {
    projDelta: number;
    previewVal: number;
    previewFillPct: number;
    projectedWaste: number;
    overSafeCap: boolean;
    nearSafeCap: boolean;
    tooltip: string;
  } {
    const rawDelta = projectedRawStatDeltas?.[idx] ?? projectedStatDeltas?.[idx] ?? 0;
    const projDelta = rawDelta;
    const previewVal =
      rawDelta !== 0 ? Math.min(bar.cap, Math.max(0, bar.value + rawDelta)) : bar.value;
    const previewFillPct = Math.min(100, Math.round((previewVal / bar.cap) * 100));
    const projectedWaste = computeEndingOvercapWaste(previewVal, bar.cap, bar.endingBonusRaw);
    const overSafeCap = projectedWaste > 0;
    const nearSafeCap =
      !overSafeCap &&
      bar.endingBonusRaw > 0 &&
      (rawDelta !== 0 ? previewVal >= bar.safeCap - 25 : bar.nearOvercap);

    const parts = [
      `${bar.shortLabel}: ${bar.value.toLocaleString('en-US')} / ${bar.cap.toLocaleString('en-US')} (${bar.rank.label}, ${bar.ratingPoints} pts)`
    ];
    if (projDelta !== 0) {
      parts.push(`Preview ${projDelta > 0 ? `+${projDelta}` : projDelta}`);
    }
    if (bar.endingBonusRaw > 0) {
      const endLine = endingBreakdownSummary
        ? `Safe ceiling ${bar.safeCap.toLocaleString('en-US')} before ~+${bar.endingBonusEffective} end bonus (${endingBreakdownSummary})`
        : `Safe ceiling ${bar.safeCap.toLocaleString('en-US')} before ~+${bar.endingBonusEffective} end-of-career bonus`;
      parts.push(endLine);
      if (projectedWaste > 0) {
        parts.push(`Overcaps by ${projectedWaste} after career ending`);
      }
    }
    return {
      projDelta,
      previewVal,
      previewFillPct,
      projectedWaste,
      overSafeCap,
      nearSafeCap,
      tooltip: parts.join('\n')
    };
  }
</script>

<section
  class="cockpit-hero"
  aria-label="Live career status and stats"
>
  <div class="hero-status-bar">
    <div class="hero-status-left">
      <MoodBadge
        {mood}
        compact
      />
      {#if orderedConditions.length > 0}
        <div
          class="hero-conditions"
          aria-label="Active career conditions"
        >
          {#each orderedConditions as cond (cond.id)}
            {@const pres = conditionPresentation(cond)}
            <span
              class={`cond-chip cond-chip--${pres.kind}`}
              title={pres.tooltip}
            >
              {#if pres.useSpIcon}
                <img
                  class="cond-chip-img"
                  src={SKILL_POINTS_ICON}
                  alt=""
                  width="12"
                  height="12"
                  decoding="async"
                />
              {:else if pres.icon}
                <Icon
                  name={pres.icon}
                  size={11}
                />
              {/if}
              <span>{cond.label}</span>
              {#if pres.hint}
                <small class="cond-chip-hint">{pres.hint}</small>
              {/if}
            </span>
          {/each}
        </div>
      {:else}
        <span class="hero-quiet-cal">{cleanCalendar}</span>
      {/if}
    </div>

    <div class="hero-status-right">
      {#if endingBonus && endingBonus.rawPerStat > 0}
        <span
          class="hero-ending-tag"
          title={`Estimated career ending bonus per stat: +${endingBonus.rawPerStat} raw${endingBreakdownSummary ? ` (${endingBreakdownSummary})` : ''}. Avoid training past the amber ceiling zone on each stat bar.`}
        >
          End +{endingBonus.rawPerStat}
        </span>
      {/if}
      {#if livePaceJudge}
        <span
          class="stat-pace"
          data-tier={livePaceJudge.tier}
          title={livePaceJudge.detail}
        >
          <span class="sr-only">{livePaceJudge.detail}</span>
          <span aria-hidden="true">Stats P{livePaceJudge.parsePct}</span>
        </span>
      {/if}
      <span
        class="hero-turn-tag"
        title={`${traineeName} (${cleanCalendar}, ${scenarioName})`}
      >
        T{turn}/{maxTurns}
      </span>
      {#if actions}
        <div class="hero-actions">
          {@render actions()}
        </div>
      {/if}
    </div>
  </div>

  <div class="hero-vitals-band">
    <div
      class="vital-cell vital-energy"
      title={`Energy ${energy} / ${maxEnergy}`}
    >
      <EnergyBar
        current={energy}
        max={maxEnergy}
        projectedDelta={projectedEnergyDelta}
        thick
      />
    </div>

    <div
      class="vital-cell metric-item metric-sp"
      title={projectedSpDelta !== null && projectedSpDelta !== 0
        ? `Unspent skill points (preview ${projectedSpDelta > 0 ? `+${projectedSpDelta}` : projectedSpDelta})`
        : 'Unspent skill points'}
    >
      <span class="metric-label">
        <span>SP</span>
        <img
          class="metric-label-icon"
          src={SKILL_POINTS_ICON}
          alt=""
          width="12"
          height="12"
          decoding="async"
        />
      </span>
      <strong class="metric-val">
        <span>{skillPoints.toLocaleString('en-US')}</span>
        {#if projectedSpDelta !== null && projectedSpDelta !== 0}
          <span
            class="stat-preview"
            class:is-down={projectedSpDelta < 0}
          >
            {projectedSpDelta > 0 ? `+${projectedSpDelta}` : projectedSpDelta}
          </span>
        {/if}
      </strong>
    </div>

    <div
      class="vital-cell metric-item metric-fans"
      title={`Fans: ${fans.toLocaleString('en-US')} (${wins}W / ${races}R)`}
    >
      <span class="metric-label">
        <span>Fans</span>
        <Icon
          name="users"
          size={11}
        />
      </span>
      <strong class="metric-val">
        <span>{compactFans}</span>
      </strong>
    </div>

    <div
      class="vital-cell rating-block"
      title={ratingTooltip}
    >
      <div class="rating-top-line">
        {#if displayScore > 0}
          <RankBadge
            score={displayScore}
            size="sm"
          />
        {/if}
        <div class="rating-scores">
          <div class="rating-head-row">
            <strong
              class="rating-floor"
              class:is-gain={effectiveHoverDelta > 0}
              class:is-loss={effectiveHoverDelta < 0}
            >
              {displayScore.toLocaleString('en-US')}
            </strong>
            {#if displayProgress?.nextRankLabel}
              <span
                class="rating-to-next"
                class:is-gain={effectiveHoverDelta > 0}
              >
                <span>+{displayProgress.pointsToNext.toLocaleString('en-US')} to</span>
                <RankBadge
                  label={displayProgress.nextRankLabel}
                  size="xs"
                />
              </span>
            {/if}
          </div>
          {#if displayProgress?.nextRankLabel}
            <div class="rating-progress-row">
              <span class="rating-bar">
                {#if ratingPreviewFillPct > ratingBaseFillPct}
                  <span
                    class="rating-bar-preview"
                    style:left={`${ratingBaseFillPct}%`}
                    style:width={`${ratingPreviewFillPct - ratingBaseFillPct}%`}
                  ></span>
                {/if}
                <span
                  class="rating-bar-fill"
                  style:width={`${ratingBaseFillPct}%`}
                ></span>
              </span>
            </div>
          {/if}
        </div>
      </div>
    </div>
  </div>

  {#if statBars.length > 0}
    <div
      class="stats-strip"
      aria-label="Current trainee stats and career ending cap buffer"
    >
      {#each statBars as bar, idx (bar.key)}
        {@const m = statCellMetrics(bar, idx)}
        {@const rankSrc = statusRankIcon(bar.rank.iconIndex)}
        {@const showRankImg = !failedRankIcons.has(rankSrc)}
        {@const reserveWidthPct = Math.max(0, 100 - bar.safeCapPct)}
        <div
          class="stat-cell"
          class:is-previewing={m.projDelta !== 0}
          class:is-overcap-warn={m.nearSafeCap}
          class:is-overcap-danger={m.overSafeCap}
          style:--bar-color={`var(--stat-${bar.key})`}
          title={m.tooltip}
        >
          <div class="stat-cell-row">
            <span class="stat-cell-left">
              <img
                class="stat-icon-img"
                src={statIcon(bar.key)}
                alt=""
                width="16"
                height="16"
                decoding="async"
              />
              <strong class="stat-val">{bar.value}</strong>
              {#if m.projDelta !== 0}
                <span
                  class="stat-preview"
                  class:is-down={m.projDelta < 0}
                  class:is-waste={m.overSafeCap && m.projDelta > 0}
                >
                  {m.projDelta > 0 ? `+${m.projDelta}` : m.projDelta}
                </span>
              {/if}
            </span>

            <span class="stat-cell-right">
              {#if showRankImg}
                <img
                  class="stat-rank-img"
                  src={rankSrc}
                  alt={bar.rank.label}
                  width="18"
                  height="18"
                  decoding="async"
                  onerror={() => markRankIconFailed(rankSrc)}
                />
              {:else}
                <span
                  class="stat-rank"
                  style:color={bar.rank.colorToken}
                >
                  {bar.rank.label}
                </span>
              {/if}
            </span>
          </div>

          <div class="stat-track">
            {#if m.previewFillPct > bar.fillPct}
              <span
                class="stat-track-preview"
                class:is-waste={m.overSafeCap}
                style:left={`${bar.fillPct}%`}
                style:width={`${m.previewFillPct - bar.fillPct}%`}
              ></span>
            {/if}
            <span
              class="stat-track-fill"
              style:width={`${bar.fillPct}%`}
            ></span>
            {#if reserveWidthPct > 0}
              <span
                class="stat-ending-reserve"
                class:is-warn={m.nearSafeCap}
                class:is-danger={m.overSafeCap}
                style:width={`max(5px, ${reserveWidthPct}%)`}
              ></span>
            {/if}
          </div>

          <div class="stat-cell-foot">
            {#if m.overSafeCap}
              <span class="stat-overcap-tag">-{m.projectedWaste} overcap</span>
            {:else if m.nearSafeCap}
              <span class="stat-safe-tag">≤{bar.safeCap}</span>
            {:else}
              <span class="stat-short-label">{bar.shortLabel}</span>
            {/if}
            <span class="stat-cap-inline">/{bar.cap}</span>
          </div>
        </div>
      {/each}
    </div>
  {/if}

  {#if topAdvisory}
    <div
      class={`hero-advisory-bar hero-advisory-bar--${topAdvisory.tone}`}
      title={topAdvisory.text}
    >
      <Icon
        name={topAdvisory.tone === 'warning' ? 'warning' : 'star'}
        size={12}
      />
      <span class="hero-advisory-text">{topAdvisory.text}</span>
    </div>
  {/if}
</section>

<style>
  .cockpit-hero {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
  }

  .hero-status-bar {
    --control-height: 24px;
    box-sizing: border-box;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    min-height: 32px;
    padding: 4px 10px;
    min-width: 0;
  }

  .hero-status-left {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
    min-width: 0;
    flex: 1 1 auto;
    min-height: 24px;
  }

  .hero-status-left :global(.mood-pill.compact) {
    box-sizing: border-box;
    height: 22px;
    min-height: 22px;
    padding: 0 7px 0 4px;
    font-size: 10.5px;
  }

  .hero-quiet-cal {
    font-size: 11px;
    font-weight: 600;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .hero-conditions {
    display: contents;
  }

  .cond-chip {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 22px;
    padding: 0 7px;
    border-radius: var(--radius-pill);
    font-size: 10px;
    font-weight: 750;
    line-height: 1;
    white-space: nowrap;
    flex: none;
  }

  .cond-chip-img {
    width: 12px;
    height: 12px;
    object-fit: contain;
    flex: none;
  }

  .cond-chip-hint {
    padding-left: 5px;
    border-left: 1px solid color-mix(in srgb, currentColor 28%, transparent);
    font-size: 9.5px;
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .cond-chip--fast-learner,
  .cond-chip--practice-good {
    background: rgb(var(--accent-success-rgb) / 0.16);
    color: var(--accent-success);
  }

  .cond-chip--charming {
    background: rgb(var(--accent-pink-rgb) / 0.16);
    color: var(--accent-pink);
  }

  .cond-chip--hot-topic {
    background: rgb(var(--accent-primary-rgb) / 0.16);
    color: var(--accent-primary);
  }

  .cond-chip--bright,
  .cond-chip--warning {
    background: rgb(var(--accent-warning-rgb) / 0.16);
    color: var(--accent-warning);
  }

  .cond-chip--danger {
    background: rgb(var(--accent-error-rgb) / 0.18);
    color: var(--accent-error);
  }

  .cond-chip--neutral {
    background: var(--surface-3);
    color: var(--color-text);
  }

  .hero-status-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 24px;
    flex: none;
  }

  .stat-pace {
    font-size: var(--font-xs);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
    white-space: nowrap;
  }
  .stat-pace[data-tier='gold'] {
    color: var(--color-warning);
  }
  .stat-pace[data-tier='pink'] {
    color: light-dark(#be185d, #f472b6);
  }
  .stat-pace[data-tier='orange'] {
    color: light-dark(#c2410c, #ff8c1a);
  }
  .stat-pace[data-tier='purple'] {
    color: light-dark(#7e22ce, #be78ff);
  }
  .stat-pace[data-tier='blue'] {
    color: var(--color-accent);
  }
  .stat-pace[data-tier='green'] {
    color: var(--color-success);
  }
  .hero-turn-tag {
    font-size: 10.5px;
    font-weight: 750;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .hero-actions {
    --control-height: 24px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }

  .hero-actions :global(.trigger) {
    box-sizing: border-box;
    height: 24px;
    min-height: 24px;
    padding: 0 8px;
    font-size: 11px;
    gap: 4px;
  }

  .hero-vitals-band {
    display: grid;
    grid-template-columns: minmax(200px, 1fr) 92px 74px 214px;
    align-items: stretch;
    border-top: 1px solid var(--border-subtle);
    font-variant-numeric: tabular-nums;
    min-width: 0;
  }

  .vital-cell {
    display: flex;
    align-items: center;
    padding: 4px 10px;
    min-width: 0;
    min-height: 36px;
    box-sizing: border-box;
  }

  .vital-cell + .vital-cell {
    border-left: 1px solid var(--border-subtle);
  }

  .vital-energy {
    display: block;
    align-self: center;
  }

  .metric-item {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 3px;
    min-width: 0;
    width: 100%;
    white-space: nowrap;
  }

  .metric-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 9.5px;
    font-weight: 700;
    color: var(--color-text-subtle);
    line-height: 1;
  }

  .metric-label-icon {
    width: 12px;
    height: 12px;
    object-fit: contain;
    flex: none;
  }

  .metric-label :global(svg) {
    color: var(--color-text-muted);
    flex: none;
  }

  .metric-val {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    width: 100%;
    font-size: 13.5px;
    font-weight: 800;
    line-height: 1.1;
    color: var(--color-text);
  }

  .rating-block {
    justify-content: flex-end;
    min-width: 0;
    width: 100%;
    padding: 4px 10px 4px 8px;
  }

  .rating-top-line {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    min-width: 0;
  }

  .rating-scores {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .rating-head-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
    width: 100%;
  }

  .rating-floor {
    font-size: 15px;
    font-weight: 800;
    line-height: 1;
    color: var(--color-text);
    letter-spacing: -0.02em;
    transition: color var(--duration-fast);
  }

  .rating-floor.is-gain {
    color: #4ade80;
  }

  :global(:root[data-theme='light']) .rating-floor.is-gain {
    color: #15803d;
  }

  .rating-floor.is-loss {
    color: var(--accent-error);
  }

  .rating-progress-row {
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
  }

  .rating-bar {
    position: relative;
    width: 100%;
    height: 4px;
    overflow: hidden;
    border-radius: 0;
    background: color-mix(in srgb, var(--color-text) 12%, var(--surface-3));
  }

  .rating-bar-fill {
    position: absolute;
    inset: 0 auto 0 0;
    display: block;
    height: 100%;
    background: #22c55e;
    transition: width var(--duration-fast) cubic-bezier(0.22, 1, 0.36, 1);
  }

  .rating-bar-preview {
    position: absolute;
    top: 0;
    bottom: 0;
    display: block;
    background: #86efac;
    z-index: 2;
  }

  :global(:root[data-theme='light']) .rating-bar-fill {
    background: #16a34a;
  }

  :global(:root[data-theme='light']) .rating-bar-preview {
    background: #22c55e;
  }

  .rating-to-next {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: 10px;
    font-weight: 650;
    line-height: 1;
    color: var(--color-text-muted);
    white-space: nowrap;
    flex: none;
    margin-left: auto;
  }

  .rating-to-next.is-gain {
    color: #4ade80;
  }

  :global(:root[data-theme='light']) .rating-to-next.is-gain {
    color: #15803d;
  }

  .stats-strip {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    border-top: 1px solid var(--border-subtle);
  }

  .stat-cell {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding: 6px 9px 6px;
    font-variant-numeric: tabular-nums;
    transition: background var(--duration-fast);
  }

  .stat-cell + .stat-cell {
    border-left: 1px solid var(--border-subtle);
  }

  .stat-cell.is-previewing {
    background: color-mix(in srgb, var(--bar-color, var(--stat-speed)) 11%, transparent);
  }

  .stat-cell.is-overcap-warn {
    background: rgb(245 158 11 / 0.09);
  }

  .stat-cell.is-overcap-danger {
    background: rgb(239 68 68 / 0.11);
  }

  .stat-cell-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
    min-height: 19px;
    white-space: nowrap;
  }

  .stat-cell-left {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .stat-cell-right {
    display: inline-flex;
    align-items: center;
    flex: none;
  }

  .stat-icon-img {
    width: 16px;
    height: 16px;
    object-fit: contain;
    flex: none;
  }

  .stat-val {
    font-size: 14.5px;
    font-weight: 800;
    line-height: 1;
    color: var(--color-text);
  }

  .stat-cell-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    min-width: 0;
    line-height: 1.1;
  }

  .stat-short-label {
    font-size: 9.5px;
    font-weight: 700;
    letter-spacing: 0.03em;
    color: var(--color-text-subtle);
    white-space: nowrap;
  }

  .stat-cap-inline {
    font-size: 9.5px;
    font-weight: 600;
    color: var(--color-text-subtle);
    line-height: 1;
    white-space: nowrap;
    margin-left: auto;
  }

  .hero-advisory-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-top: 1px solid var(--border-subtle);
    font-size: 11px;
    font-weight: 650;
    line-height: 1.25;
    color: var(--color-text);
    background: var(--surface-2);
    min-width: 0;
  }

  .hero-advisory-bar :global(svg) {
    flex: none;
  }

  .hero-advisory-bar--warning {
    background: color-mix(in srgb, var(--accent-warning) 10%, var(--surface-2));
    color: var(--color-text);
  }

  .hero-advisory-bar--warning :global(svg) {
    color: var(--accent-warning);
  }

  .hero-advisory-bar--success {
    background: color-mix(in srgb, var(--accent-success) 10%, var(--surface-2));
    color: var(--color-text);
  }

  .hero-advisory-bar--success :global(svg) {
    color: var(--accent-success);
  }

  .hero-advisory-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stat-rank-img {
    width: 18px;
    height: 18px;
    object-fit: contain;
    flex: none;
  }

  .stat-rank {
    font-size: 10px;
    font-weight: 800;
    line-height: 1;
    flex: none;
  }

  .stat-preview {
    padding: 0 3px;
    border-radius: var(--radius-xs);
    background: var(--color-secondary-soft);
    color: var(--accent-success);
    font-size: 9.5px;
    font-weight: 800;
    line-height: 1.3;
  }

  .stat-preview.is-down,
  .stat-preview.is-waste {
    background: var(--color-danger-soft);
    color: var(--accent-error);
  }

  .stat-overcap-tag {
    padding: 0 3px;
    border-radius: var(--radius-xs);
    background: var(--color-danger-soft);
    color: var(--accent-error);
    font-size: 9px;
    font-weight: 800;
    line-height: 1.3;
  }

  .stat-safe-tag {
    padding: 0 3px;
    border-radius: var(--radius-xs);
    background: var(--color-warning-soft);
    color: var(--accent-warning);
    font-size: 9px;
    font-weight: 800;
    line-height: 1.3;
  }

  .hero-ending-tag {
    display: inline-flex;
    align-items: center;
    height: 18px;
    padding: 0 5px;
    border-radius: var(--radius-xs);
    background: rgb(245 158 11 / 0.14);
    color: #fbbf24;
    font-size: 9.5px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex: none;
  }

  :global(:root[data-theme='light']) .hero-ending-tag {
    background: rgb(217 119 6 / 0.12);
    color: #b45309;
  }

  .stat-track {
    position: relative;
    height: 5px;
    width: 100%;
    overflow: hidden;
    border-radius: 0;
    background: var(--surface-3);
  }

  .stat-track-fill {
    position: absolute;
    inset: 0 auto 0 0;
    background: var(--bar-color, var(--stat-speed));
    z-index: 2;
  }

  .stat-track-preview {
    position: absolute;
    top: 0;
    bottom: 0;
    background: color-mix(in srgb, #22c55e 85%, white);
    z-index: 3;
  }

  .stat-track-preview.is-waste {
    background: var(--accent-error);
  }

  .stat-ending-reserve {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    max-width: 100%;
    background: repeating-linear-gradient(
      -45deg,
      rgb(245 158 11 / 0.36) 0 3px,
      rgb(245 158 11 / 0.14) 3px 6px
    );
    border-left: 1.5px solid #f59e0b;
    z-index: 4;
    pointer-events: none;
  }

  .stat-ending-reserve.is-warn {
    background: repeating-linear-gradient(
      -45deg,
      rgb(245 158 11 / 0.5) 0 3px,
      rgb(245 158 11 / 0.22) 3px 6px
    );
    border-left-color: #fbbf24;
  }

  .stat-ending-reserve.is-danger {
    background: repeating-linear-gradient(
      -45deg,
      rgb(239 68 68 / 0.52) 0 3px,
      rgb(239 68 68 / 0.24) 3px 6px
    );
    border-left-color: #ef4444;
  }

  :global([data-stage-layout='tall']) .hero-status-bar {
    padding: 4px 8px;
    gap: 6px;
  }

  :global([data-stage-layout='tall']) .cond-chip {
    height: 20px;
    padding: 0 6px;
    gap: 3px;
    font-size: 9.5px;
  }

  :global([data-stage-layout='tall']) .hero-vitals-band {
    grid-template-columns: minmax(110px, 1fr) 82px 64px 178px;
  }

  :global([data-stage-layout='tall']) .vital-cell {
    padding: 4px 7px;
  }

  :global([data-stage-layout='tall']) .rating-block {
    padding: 4px 8px 4px 7px;
  }

  :global([data-stage-layout='tall']) .metric-item {
    min-width: 0;
  }

  :global([data-stage-layout='tall']) .rating-top-line {
    gap: 6px;
  }

  :global([data-stage-layout='tall']) .rating-head-row {
    gap: 8px;
  }

  :global([data-stage-layout='tall']) .rating-floor {
    font-size: 13.5px;
  }

  :global([data-stage-layout='tall']) .rating-progress-row {
    min-width: 0;
  }

  :global([data-stage-layout='tall']) .stat-cell {
    padding: 5px 6px 5px;
    gap: 3px;
  }

  :global([data-stage-layout='tall']) .stat-cell-row {
    gap: 4px;
    min-height: 17px;
  }

  :global([data-stage-layout='tall']) .stat-cell-left {
    gap: 4px;
  }

  :global([data-stage-layout='tall']) .stat-icon-img {
    width: 14px;
    height: 14px;
  }

  :global([data-stage-layout='tall']) .stat-val {
    font-size: 13px;
  }

  :global([data-stage-layout='tall']) .stat-short-label,
  :global([data-stage-layout='tall']) .stat-cap-inline {
    font-size: 9px;
  }

  :global([data-stage-layout='tall']) .stat-safe-tag,
  :global([data-stage-layout='tall']) .stat-overcap-tag {
    font-size: 8.5px;
    padding: 0 2.5px;
  }

  :global([data-stage-layout='tall']) .stat-rank-img {
    width: 16px;
    height: 16px;
  }
</style>
