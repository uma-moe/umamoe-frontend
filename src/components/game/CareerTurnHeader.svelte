<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import type { IconName } from '@/components/icon-types';
  import { SKILL_POINTS_ICON } from '@/lib/game-assets/art-links';
  import {
    nextRankProgress,
    type CareerAdvisory,
    type CareerEndingBonusEstimate,
    type SpPlannerResult
  } from '@/pages/companion/career/career-planner';
  import {
    DEFAULT_TURN_HEADER_DISPLAY,
    type TurnHeaderDisplay
  } from '@/pages/companion/career/display/training-display';
  import EnergyBar from './EnergyBar.svelte';
  import type { NumberStyle } from '@/pages/companion/career/display/hud-numbers';
  import MoodBadge from './MoodBadge.svelte';
  import RankBadge from './RankBadge.svelte';
  import type { CareerConditionBadge, CareerLivePaceJudge, CareerStatKey } from './career-types';

  interface Props {
    ratingStyle: NumberStyle;
    traineeName: string;
    traineeSubtitle?: string;
    traineeImage?: string;
    scenarioName: string;
    scenarioImage?: string;
    showTurn: boolean;
    turn: number;
    maxTurns: number;
    calendarLabel: string;
    mood: number;
    energy: number;
    maxEnergy: number;
    projectedEnergyDelta?: number | null;
    projectedSpDelta?: number | null;
    skillPoints: number;
    fans: number;
    wins: number;
    races: number;
    evaluationValue?: number | null;
    conditions?: CareerConditionBadge[];
    stats: CareerStatKey[];
    statCell: Snippet<[CareerStatKey]>;
    endingBreakdownSummary: string;
    endingBonus?: CareerEndingBonusEstimate | null;
    spPlan?: SpPlannerResult | null;
    baseRatingFloor?: number | null;
    hoverRatingDelta?: number | null;
    livePaceJudge?: CareerLivePaceJudge | null;
    advisories?: CareerAdvisory[];
    isSample?: boolean;
    display?: TurnHeaderDisplay;
    actions?: Snippet;
  }

  let {
    ratingStyle,
    traineeName,
    scenarioName,
    showTurn,
    turn,
    maxTurns,
    calendarLabel,
    mood,
    energy,
    maxEnergy,
    projectedEnergyDelta = null,
    projectedSpDelta = null,
    skillPoints,
    fans,
    wins,
    races,
    evaluationValue = null,
    conditions = [],
    stats,
    statCell,
    endingBreakdownSummary,
    endingBonus = null,
    spPlan = null,
    baseRatingFloor = null,
    hoverRatingDelta = null,
    livePaceJudge,
    advisories = [],
    display = DEFAULT_TURN_HEADER_DISPLAY,
    actions
  }: Props = $props();

  const showVitalBars = $derived(display.energy || display.rating);
  const showStats = $derived(stats.length > 0);

  const topAdvisory = $derived.by(() => {
    const warn = advisories.find((a) => a.tone === 'warning');
    if (warn) return warn;
    const activeSuccess = advisories.find((a) => a.tone === 'success');
    if (activeSuccess) return activeSuccess;
    return null;
  });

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
</script>

<section
  class="cockpit-hero"
  aria-label={showStats ? 'Live career status and stats' : 'Live career status'}
>
  <div class="hero-status-bar">
    <div class="hero-status-left">
      <span
        class="hero-quiet-cal"
        title={`${traineeName} (${cleanCalendar}, ${scenarioName})`}
      >
        {cleanCalendar}
      </span>
      {#if display.mood}
        <MoodBadge
          {mood}
          compact
        />
      {/if}
      {#if !showVitalBars}
        {@render skillPointsAndFans()}
      {/if}
      {#if display.conditions && orderedConditions.length > 0}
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
      {/if}
    </div>

    <div class="hero-status-right">
      {#if display.endingBonus && endingBonus && endingBonus.rawPerStat > 0}
        <span
          class="hero-ending-tag"
          title={`Estimated career ending bonus per stat: +${endingBonus.rawPerStat} raw${endingBreakdownSummary ? ` (${endingBreakdownSummary})` : ''}.`}
        >
          End +{endingBonus.rawPerStat}
        </span>
      {/if}
      {#if display.paceBadge && livePaceJudge}
        <span
          class="stat-pace"
          data-tier={livePaceJudge.tier}
          title={livePaceJudge.detail}
        >
          <span class="sr-only">{livePaceJudge.detail}</span>
          <span aria-hidden="true">Stats P{livePaceJudge.parsePct}</span>
        </span>
      {/if}
      {#if showTurn}
        <span class="hero-turn-tag">T{turn}/{maxTurns}</span>
      {/if}
      {#if actions}
        <div class="hero-actions">
          {@render actions()}
        </div>
      {/if}
    </div>
  </div>

  {#snippet skillPointsAndFans()}
    {#if display.skillPoints}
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
    {/if}

    {#if display.fans}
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
    {/if}
  {/snippet}

  {#if showVitalBars}
    <div class="hero-vitals-band">
      {#if display.energy}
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
      {/if}

      {@render skillPointsAndFans()}

      {#if display.rating}
        <div
          class="vital-cell rating-block"
          class:fill={!display.energy}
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
              <div
                class="rating-head-row"
                class:stacked={ratingStyle.position !== 'inline'}
                class:below={ratingStyle.position === 'end'}
                class:enlarged={ratingStyle.size > 100}
              >
                <strong
                  class="rating-floor"
                  style:--score-scale={ratingStyle.size / 100}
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
      {/if}
    </div>
  {/if}

  {#if showStats}
    <div
      class="stats-strip"
      role="group"
      aria-label={display.endingBonus
        ? 'Current trainee stats and career ending cap buffer'
        : 'Current trainee stats'}
    >
      {#each stats as key (key)}
        {@render statCell(key)}
      {/each}
    </div>
  {/if}

  {#if display.advisory && topAdvisory}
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
  @import './career-turn-header.css';
</style>
