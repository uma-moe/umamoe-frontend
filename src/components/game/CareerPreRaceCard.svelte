<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import { SKILL_POINTS_ICON } from '@/lib/game-assets/art-links';
  import type { LiveCareerRacePreviewPayload } from '@/pages/companion/companion-live-state';
  import {
    aptitudeNumberToGrade,
    runningStyleLabel,
    type PreRaceAnalysisResult,
    type PreRaceSkillOption,
    type PreRaceStyleOption
  } from '@/pages/companion/career/career-race-odds';

  interface Props {
    preview: LiveCareerRacePreviewPayload;
    analysis: PreRaceAnalysisResult | null;
    loading?: boolean;
    error?: string;
    selectedStyle: number;
    targetRank: number;
    goalRankTarget: number | null;
    goalRequirementLabel?: string | null;
    spBudget: number;
    availableHintCount: number;
    actualResultRank?: number | null;
    simHandoffBusy?: boolean;
    compact?: boolean;
    onchangestyle: (style: number) => void;
    onchangetarget: (targetRank: number) => void;
    onscanskillbuys: () => void;
    onopenracesim: () => void;
    ondismiss?: () => void;
  }

  let {
    preview,
    analysis,
    loading = false,
    error = '',
    selectedStyle,
    targetRank,
    goalRankTarget,
    goalRequirementLabel = null,
    spBudget,
    availableHintCount,
    actualResultRank = null,
    simHandoffBusy = false,
    compact = false,
    onchangestyle,
    onchangetarget,
    onscanskillbuys,
    onopenracesim,
    ondismiss
  }: Props = $props();

  const WEATHER_LABELS: Record<number, string> = {
    1: 'Sunny',
    2: 'Cloudy',
    3: 'Rainy',
    4: 'Snowy'
  };

  const GROUND_COND_LABELS: Record<number, string> = {
    1: 'Firm',
    2: 'Good',
    3: 'Soft',
    4: 'Heavy'
  };

  const SEASON_LABELS: Record<number, string> = {
    1: 'Spring',
    2: 'Summer',
    3: 'Autumn',
    4: 'Winter',
    5: 'Spring'
  };

  const playerRunner = $derived(preview.runners[preview.player_index] ?? null);

  const gradeBadgeText = $derived.by(() => {
    if (preview.grade === 100) return 'G1';
    if (preview.grade === 200) return 'G2';
    if (preview.grade === 300) return 'G3';
    if (preview.grade === 400) return 'OP';
    if (preview.grade === 800) return 'Maiden';
    if (preview.grade === 900) return 'Debut';
    if (preview.grade === 999) return 'EX';
    return preview.grade > 0 ? 'Pre-OP' : '';
  });

  const gradeClass = $derived.by(() => {
    if (preview.grade === 100) return 'grade--g1';
    if (preview.grade === 200) return 'grade--g2';
    if (preview.grade === 300) return 'grade--g3';
    return 'grade--op';
  });

  const raceMetaText = $derived.by(() => {
    const parts: string[] = [];
    if (preview.distance > 0) {
      const surface = preview.ground === 2 ? 'Dirt' : 'Turf';
      parts.push(`${preview.distance}m ${surface}`);
    }
    const groundCond = GROUND_COND_LABELS[preview.ground_condition];
    if (groundCond) parts.push(groundCond);
    const weather = WEATHER_LABELS[preview.weather];
    if (weather) parts.push(weather);
    const season = SEASON_LABELS[preview.season];
    if (season) parts.push(season);
    if (preview.stage === 'projected') {
      parts.push(`${preview.runners.length} runners`);
    } else if (playerRunner) {
      parts.push(`Gate ${playerRunner.frame_order}/${preview.runners.length}`);
    }
    return parts.join(', ');
  });

  const targetOptions = $derived.by(() => {
    if (!goalRankTarget || goalRankTarget <= 1) return [];
    return [
      {
        value: String(goalRankTarget),
        label: 'Goal',
        title: `Clear career goal (Top ${goalRankTarget})`
      },
      {
        value: '1',
        label: 'Win',
        title: 'Win 1st place'
      }
    ];
  });

  const baseline = $derived(analysis?.baseline ?? null);
  const recommendation = $derived(analysis?.recommendation ?? null);

  const recToneClass = $derived.by(() => {
    if (!recommendation) return '';
    if (recommendation.tone === 'success') return 'is-safe';
    if (recommendation.tone === 'info') return 'is-pick';
    if (recommendation.tone === 'danger') return 'is-bad';
    return 'is-warn';
  });

  const recBadgeLabel = $derived.by(() => {
    if (!recommendation) return '';
    if (recommendation.kind === 'save_already_safe') return 'Save SP';
    if (recommendation.kind === 'switch_style_free') return '0 SP Fix';
    if (recommendation.kind === 'buy_min_sp_safe') return 'Least SP';
    if (recommendation.kind === 'buy_best_boost') return 'Boost';
    return 'Hold SP';
  });

  const normalizedSelectedStyle = $derived(selectedStyle === 5 ? 1 : selectedStyle);

  const styleItems = $derived.by(() => {
    const apts = playerRunner?.aptitudes.style ?? [1, 1, 1, 1];
    const byCode = new Map<number, PreRaceStyleOption>();
    for (const opt of analysis?.styleOptions ?? []) {
      const slot = opt.runningStyle === 5 ? 1 : opt.runningStyle;
      byCode.set(slot, opt);
    }
    const safePct = analysis?.safeTargetPct ?? 85;
    const basePct = baseline?.targetPassPct ?? 0;
    let bestAltCode: number | null = null;
    let bestAltPct = basePct;
    for (const opt of analysis?.styleOptions ?? []) {
      const slot = opt.runningStyle === 5 ? 1 : opt.runningStyle;
      if (slot === normalizedSelectedStyle) continue;
      if (opt.summary.targetPassPct > bestAltPct) {
        bestAltPct = opt.summary.targetPassPct;
        bestAltCode = slot;
      }
    }

    return ([1, 2, 3, 4] as const).map((code) => {
      const isSelected = normalizedSelectedStyle === code;
      const effectiveCode = isSelected && selectedStyle === 5 ? 5 : code;
      const option = byCode.get(code) ?? null;
      const grade = aptitudeNumberToGrade(apts[code - 1] ?? 1);
      const passPct = option ? option.summary.targetPassPct : null;
      return {
        code: effectiveCode,
        slot: code,
        label: runningStyleLabel(effectiveCode),
        grade,
        isSelected,
        option,
        passPct,
        meetsSafe: passPct !== null && passPct >= safePct,
        isBestAlt: bestAltCode === code && passPct !== null && passPct > basePct
      };
    });
  });

  function aptitudeGradeClass(grade: string): string {
    if (grade === 'S') return 'apt-s';
    if (grade === 'A') return 'apt-a';
    if (grade === 'B') return 'apt-b';
    if (grade === 'C') return 'apt-c';
    return 'apt-low';
  }

  const winToneClass = $derived.by(() => {
    if (!baseline) return '';
    const pass = baseline.targetPassPct;
    if (pass >= (analysis?.safeTargetPct ?? 85)) return 'is-good';
    if (pass >= 65) return 'is-warn';
    return 'is-bad';
  });

  const failToneClass = $derived.by(() => {
    if (!baseline) return '';
    const maxSafeFail = Math.max(1, 100 - (analysis?.safeTargetPct ?? 85));
    if (baseline.failPct <= maxSafeFail) return 'is-good';
    if (baseline.failPct <= 35) return 'is-warn';
    return 'is-bad';
  });

  const visibleSkillOptions = $derived<PreRaceSkillOption[]>(
    (analysis?.skillOptions ?? []).slice(0, 4)
  );

  const histogramSegments = $derived.by(() => {
    if (!baseline || baseline.runs <= 0) return [];
    const labels = ['1st', '2nd', '3rd', '4th to 5th', '6th+'];
    const classes = ['seg-1', 'seg-2', 'seg-3', 'seg-4', 'seg-5'];
    return baseline.finishHistogram
      .map((count, idx) => ({
        label: labels[idx]!,
        cls: classes[idx]!,
        count,
        pct: (count / baseline.runs) * 100
      }))
      .filter((seg) => seg.count > 0);
  });

  const fourthFifthCount = $derived(baseline?.finishHistogram[3] ?? 0);
  const sixthPlusCount = $derived(baseline?.finishHistogram[4] ?? 0);

  function formatPct(value: number): string {
    return `${Math.round(value)}%`;
  }

  function isRecommendedOption(opt: PreRaceSkillOption): boolean {
    return recommendation?.recommendedBuy?.id === opt.id;
  }

  function failTextTone(failPct: number): string {
    const maxSafeFail = Math.max(1, 100 - (analysis?.safeTargetPct ?? 85));
    if (failPct <= maxSafeFail) return 'is-good';
    if (failPct <= 25) return 'is-warn';
    return 'is-bad';
  }
</script>

<section
  class="prerace-card"
  class:is-compact={compact}
  aria-label="Pre-race win odds and minimum SP skill advisor"
>
  <header class="prerace-head">
    <div class="prerace-title-group">
      <span
        class={`prerace-status-dot ${winToneClass}`}
        aria-hidden="true"
      ></span>
      {#if gradeBadgeText}
        <span class={`grade-pill ${gradeClass}`}>{gradeBadgeText}</span>
      {/if}
      <h3>{preview.race_name}</h3>
      {#if goalRequirementLabel}
        <Badge tone="neutral">Goal: {goalRequirementLabel}</Badge>
      {/if}
      {#if baseline?.goalProtectionRank}
        <span
          class="prerace-badge-wrap"
          title={`Career Goal Protection active: automatically rerolls up to 2 times when failing ${baseline.goalProtectionRank === 1 ? '1st' : `Top ${baseline.goalProtectionRank}`} (triggered in ${formatPct(baseline.rerollPct)} of runs)`}
        >
          <Badge tone="accent">Goal Protect</Badge>
        </span>
      {/if}
      {#if actualResultRank && actualResultRank > 0}
        <Badge tone={actualResultRank === 1 ? 'success' : 'neutral'}>
          Finished #{actualResultRank}
        </Badge>
      {:else if preview.continue_num > 0}
        <Badge tone="warning">Retry #{preview.continue_num}</Badge>
      {:else if preview.stage === 'started'}
        <Badge tone="accent">In Race</Badge>
      {:else if preview.stage === 'analyze'}
        <span
          class="prerace-badge-wrap"
          title="Actual field from the game's Predictions data."
        >
          <Badge tone="accent">Predictions</Badge>
        </span>
      {:else if preview.stage === 'projected'}
        <span
          class="prerace-badge-wrap"
          title="Estimated field from master data. Check Predictions in game for the exact field."
        >
          <Badge tone="neutral">Est. Field</Badge>
        </span>
      {/if}
      <span
        class="prerace-meta"
        title={raceMetaText}
      >
        {raceMetaText}
      </span>
    </div>

    <div class="prerace-controls">
      {#if loading && baseline}
        <span
          class="prerace-updating"
          role="status"
        >
          Updating...
        </span>
      {/if}
      {#if targetOptions.length > 1}
        <SegmentedControl
          label="Optimization target"
          compact
          options={targetOptions}
          value={String(targetRank)}
          onchange={(next) => onchangetarget(Number(next))}
        />
      {/if}
      <span class="prerace-sim-link">
        <Button
          variant="ghost"
          size="sm"
          icon="external"
          disabled={simHandoffBusy}
          title="Open this paddock field in Race Simulator"
          onclick={onopenracesim}
        >
          Race Sim
        </Button>
      </span>
      {#if ondismiss}
        <IconButton
          icon="close"
          size="sm"
          label="Dismiss pre-race odds"
          onclick={ondismiss}
        />
      {/if}
    </div>
  </header>

  <div
    class="prerace-body"
    class:is-updating={loading && Boolean(baseline)}
  >
    {#if error}
      <div class="prerace-error-wrap">
        <Banner
          title="Could not sample pre-race odds"
          tone="warning"
          reportable={false}
        >
          {error}
        </Banner>
      </div>
    {:else if loading && !baseline}
      <div
        class="prerace-loading"
        role="status"
      >
        {#if preview.stage === 'projected'}
          Estimating 100 career races against a projected field of {preview.runners.length - 1} opponents...
        {:else}
          Running 100 career race samples against {preview.runners.length - 1} opponents...
        {/if}
      </div>
    {:else if preview.stage === 'started'}
      <div
        class="prerace-loading"
        role="status"
      >
        Pre-race odds stop once the race starts.
      </div>
    {:else if baseline && recommendation && analysis}
      <div class="prerace-grid">
        <div class="prerace-col prerace-col-verdict">
          <div class="prerace-odds-panel">
            <div class="prerace-hero-strip">
              <div class="prerace-hero-metric">
                <span class="prerace-hero-label">
                  {targetRank <= 1 ? 'Win Odds' : `Top ${targetRank} Odds`}
                </span>
                <strong class={`prerace-hero-value ${winToneClass}`}>
                  {formatPct(baseline.targetPassPct)}
                </strong>
              </div>
              <div class="prerace-hero-metric">
                <span class="prerace-hero-label">Fail Risk</span>
                <strong class={`prerace-hero-value ${failToneClass}`}>
                  {formatPct(baseline.failPct)}
                </strong>
              </div>
            </div>

            <div
              class="prerace-sub-stats"
              class:has-four={Boolean(
                baseline.goalProtectionRank && baseline.fullSpurtPct !== null
              )}
            >
              <div class="prerace-sub-stat">
                <span>{targetRank > 1 ? 'Win 1st' : 'Top 3'}</span>
                <strong>
                  {targetRank > 1 ? formatPct(baseline.winPct) : formatPct(baseline.top3Pct)}
                </strong>
              </div>
              {#if baseline.goalProtectionRank}
                <div
                  class="prerace-sub-stat"
                  title={`Attempt 0 odds before Goal Protection rerolls (${formatPct(baseline.rawFailPct)} raw fail, ${formatPct(baseline.rerollPct)} rerolled)`}
                >
                  <span>1st Try</span>
                  <strong>{formatPct(baseline.rawTargetPassPct)}</strong>
                </div>
              {/if}
              <div class="prerace-sub-stat">
                <span>Avg Place</span>
                <strong>{baseline.avgPlace.toFixed(1)}</strong>
              </div>
              {#if baseline.fullSpurtPct !== null}
                <div
                  class="prerace-sub-stat"
                  title={baseline.hpShortage
                    ? `Low stamina: full spurt in ${baseline.fullSpurtPct}% of runs${baseline.survivedPct !== null ? `, survived ${baseline.survivedPct}%` : ''}`
                    : `Full spurt in ${baseline.fullSpurtPct}% of runs`}
                >
                  <span>Full Spurt</span>
                  <strong class:is-warn={baseline.hpShortage}>
                    {formatPct(baseline.fullSpurtPct)}
                  </strong>
                </div>
              {/if}
            </div>

            {#if histogramSegments.length > 0}
              <div class="prerace-hist-block">
                <div
                  class="prerace-hist-bar"
                  role="img"
                  aria-label={`Finish distribution across ${baseline.runs} runs`}
                >
                  {#each histogramSegments as seg (seg.label)}
                    <span
                      class={`prerace-hist-seg ${seg.cls}`}
                      style={`width: ${seg.pct}%`}
                      title={`${seg.label}: ${seg.count}/${baseline.runs}`}
                    ></span>
                  {/each}
                </div>
                <div class="prerace-hist-legend">
                  <span class="prerace-hist-item">
                    <span class="prerace-hist-swatch seg-1"></span>
                    <span>1st {baseline.finishHistogram[0]}</span>
                  </span>
                  <span class="prerace-hist-item">
                    <span class="prerace-hist-swatch seg-2"></span>
                    <span>2nd {baseline.finishHistogram[1]}</span>
                  </span>
                  <span class="prerace-hist-item">
                    <span class="prerace-hist-swatch seg-3"></span>
                    <span>3rd {baseline.finishHistogram[2]}</span>
                  </span>
                  {#if fourthFifthCount > 0}
                    <span class="prerace-hist-item">
                      <span class="prerace-hist-swatch seg-4"></span>
                      <span>4-5th {fourthFifthCount}</span>
                    </span>
                  {/if}
                  {#if sixthPlusCount > 0}
                    <span class="prerace-hist-item">
                      <span class="prerace-hist-swatch seg-5"></span>
                      <span>6th+ {sixthPlusCount}</span>
                    </span>
                  {/if}
                </div>
              </div>
            {/if}
          </div>

          <div class={`prerace-verdict-bar ${recToneClass}`}>
            <div class="prerace-verdict-top">
              <span class={`prerace-tag ${recToneClass}`}>{recBadgeLabel}</span>
              {#if recommendation.recommendedBuy?.skills[0]?.icon}
                <img
                  class="prerace-skill-icon"
                  src={recommendation.recommendedBuy.skills[0].icon}
                  alt=""
                  width="16"
                  height="16"
                  decoding="async"
                />
              {/if}
              <strong
                class="prerace-verdict-headline"
                title={recommendation.headline}
              >
                {recommendation.headline}
              </strong>
              <span class="prerace-verdict-sp">
                <img
                  src={SKILL_POINTS_ICON}
                  alt=""
                  width="10"
                  height="10"
                  decoding="async"
                />
                <strong>{recommendation.spSaved}</strong>
                <span class="prerace-verdict-sp-unit">left</span>
              </span>
            </div>
            <div class="prerace-verdict-bottom">
              <span class="prerace-verdict-detail">{recommendation.detail}</span>
              {#if recommendation.kind === 'switch_style_free' && recommendation.recommendedStyle && !preview.is_force_running_style}
                <div class="prerace-verdict-end">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={loading}
                    onclick={() => onchangestyle(recommendation.recommendedStyle!.runningStyle)}
                  >
                    Use {recommendation.recommendedStyle.label}
                  </Button>
                </div>
              {:else if recommendation.kind === 'save_already_safe' && analysis.checkedSkillCount === 0 && availableHintCount > 0 && spBudget > 0}
                <div class="prerace-verdict-end">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={loading}
                    onclick={onscanskillbuys}
                  >
                    Check buys
                  </Button>
                </div>
              {/if}
            </div>
          </div>
        </div>

        <div class="prerace-col prerace-col-skills">
          {#if visibleSkillOptions.length > 0}
            <div
              class="prerace-table-head is-skills"
              aria-hidden="true"
            >
              <span>Skill</span>
              <span
                class="is-num"
                title={`Available SP: ${spBudget}`}
              >
                SP
              </span>
              <span class="is-num">Pass</span>
              <span class="is-num">Gain</span>
              <span class="is-num">Fail</span>
            </div>
            <ul class="prerace-list">
              {#each visibleSkillOptions as opt (opt.id)}
                {@const isPick = isRecommendedOption(opt)}
                <li
                  class="prerace-skill-row"
                  class:is-pick={isPick}
                >
                  <span class="prerace-skill-left">
                    {#if isPick}
                      <span class="prerace-tag is-pick">Buy</span>
                    {:else if opt.meetsSafeTarget}
                      <span class="prerace-tag is-safe">Safe</span>
                    {:else}
                      <span class="prerace-tag">Boost</span>
                    {/if}
                    {#if opt.skills[0]?.icon}
                      <img
                        class="prerace-skill-icon"
                        src={opt.skills[0].icon}
                        alt=""
                        width="16"
                        height="16"
                        decoding="async"
                      />
                    {/if}
                    <strong
                      class="prerace-skill-name"
                      title={opt.label}
                    >
                      {opt.label}
                    </strong>
                  </span>
                  <span class="prerace-cost-cell">
                    <img
                      src={SKILL_POINTS_ICON}
                      alt=""
                      width="10"
                      height="10"
                      decoding="async"
                    />
                    <strong>{opt.totalSpCost}</strong>
                  </span>
                  <span
                    class="prerace-odds-cell"
                    class:is-good={opt.meetsSafeTarget}
                  >
                    {formatPct(opt.summary.targetPassPct)}
                  </span>
                  <span
                    class="prerace-delta-cell"
                    class:is-neg={opt.targetGainPct < 0}
                  >
                    {opt.targetGainPct >= 0
                      ? `+${Math.round(opt.targetGainPct)}%`
                      : `${Math.round(opt.targetGainPct)}%`}
                  </span>
                  <span class={`prerace-fail-cell ${failTextTone(opt.summary.failPct)}`}>
                    {formatPct(opt.summary.failPct)}
                  </span>
                </li>
              {/each}
            </ul>
          {:else}
            <div class="prerace-empty-note">
              {#if recommendation.kind === 'save_already_safe'}
                <span>Current build clears target without spending SP.</span>
              {:else if spBudget <= 0}
                <span>No SP available to purchase skills.</span>
              {:else}
                <span>No affordable race-compatible skill hints available.</span>
              {/if}
            </div>
          {/if}

          <div class="prerace-styles-row">
            <span
              class="prerace-styles-label"
              title={preview.is_force_running_style
                ? 'Running style locked for this race'
                : 'Switch running style for 0 SP'}
            >
              {preview.is_force_running_style ? 'Locked' : 'Style'}
            </span>
            <div
              class="prerace-style-rail"
              role="radiogroup"
              aria-label="Running style comparison"
            >
              {#each styleItems as item (item.slot)}
                <button
                  type="button"
                  role="radio"
                  class="prerace-style-btn"
                  class:is-active={item.isSelected}
                  aria-checked={item.isSelected}
                  disabled={loading || preview.is_force_running_style}
                  title={item.option
                    ? `${item.label} (${item.grade} aptitude): ${formatPct(item.option.summary.targetPassPct)} ${targetRank <= 1 ? 'win' : `Top ${targetRank}`} (${formatPct(item.option.summary.failPct)} fail)`
                    : `${item.label} (${item.grade} aptitude): click to simulate`}
                  onclick={() => {
                    if (!item.isSelected) onchangestyle(item.slot);
                  }}
                >
                  <span class="prerace-style-id">
                    <span class="prerace-style-name">{item.label}</span>
                    <span class={`prerace-style-apt ${aptitudeGradeClass(item.grade)}`}>
                      {item.grade}
                    </span>
                  </span>
                  {#if item.passPct !== null}
                    <strong
                      class="prerace-style-pct"
                      class:is-good={item.meetsSafe || item.isBestAlt}
                    >
                      {formatPct(item.passPct)}
                    </strong>
                  {/if}
                </button>
              {/each}
            </div>
          </div>
        </div>
      </div>
    {/if}
  </div>
</section>

<style>
  .prerace-card {
    display: flex;
    flex-direction: column;
    background: var(--component-bg);
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-md);
    overflow: hidden;
    min-width: 0;
    container-type: inline-size;
    font-variant-numeric: tabular-nums;
  }

  :global(:root[data-theme='light']) .prerace-card {
    background: var(--component-bg);
  }

  .prerace-head {
    --control-height: var(--companion-control-height);
    --segmented-compact-height: var(--companion-control-height);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 12px;
    min-height: 36px;
    padding: 6px 12px;
    background: color-mix(in srgb, var(--bg-tertiary) 60%, var(--component-bg));
    border-bottom: 1px solid var(--border-primary);
    min-width: 0;
  }

  :global(:root[data-theme='light']) .prerace-head {
    background: var(--bg-tertiary);
  }

  .prerace-title-group {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
    flex: 1 1 220px;
  }

  .prerace-status-dot {
    width: 7px;
    height: 7px;
    border-radius: var(--radius-pill);
    background: var(--color-accent);
    flex: none;
  }

  .prerace-status-dot.is-good {
    background: var(--accent-success);
  }

  .prerace-status-dot.is-warn {
    background: var(--accent-warning);
  }

  .prerace-status-dot.is-bad {
    background: var(--accent-error);
  }

  .prerace-title-group h3 {
    margin: 0;
    font-size: var(--font-sm);
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
    flex: none;
  }

  .prerace-badge-wrap {
    display: inline-flex;
    align-items: center;
    flex: none;
    white-space: nowrap;
  }

  .prerace-title-group :global(.badge) {
    min-height: 19px;
    padding: 1px 7px;
    font-size: var(--font-xs);
    font-weight: 700;
    white-space: nowrap;
    flex: none;
  }

  .grade-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 24px;
    height: 18px;
    padding: 0 5px;
    border-radius: var(--radius-xs);
    font-size: var(--font-xs);
    font-weight: 700;
    line-height: 1;
    white-space: nowrap;
    flex: none;
    background: var(--surface-3);
    color: var(--color-text);
  }

  .grade--g1 {
    background: rgb(var(--grade-g1-base) / 0.22);
    color: var(--grade-g1);
  }

  .grade--g2 {
    background: rgb(var(--grade-g2-base) / 0.22);
    color: var(--grade-g2);
  }

  .grade--g3 {
    background: rgb(var(--grade-g3-base) / 0.22);
    color: var(--grade-g3);
  }

  .prerace-meta {
    font-size: var(--font-sm);
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .prerace-controls {
    --control-height: var(--companion-control-height);
    --segmented-compact-height: var(--companion-control-height);
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    flex: none;
  }

  .prerace-updating {
    font-size: var(--font-xs);
    font-weight: 650;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .prerace-sim-link {
    display: inline-flex;
    align-items: center;
    flex: none;
  }

  .prerace-sim-link :global(.ui-button--sm) {
    min-height: var(--companion-control-height);
    height: auto;
    padding: 0 8px;
    gap: 4px;
    font-size: var(--font-sm);
    font-weight: 650;
    border-radius: var(--radius-sm);
    color: var(--color-text-muted);
  }

  .prerace-sim-link :global(.ui-button--sm:hover:not(:disabled)) {
    color: var(--color-text);
  }

  .prerace-sim-link :global(.ui-button--sm > svg) {
    width: 12px;
    height: 12px;
  }

  .prerace-controls :global(.icon-button--sm) {
    width: 24px;
    height: 24px;
  }

  .prerace-body {
    display: flex;
    flex-direction: column;
    min-width: 0;
    transition: opacity var(--duration-fast) var(--easing-standard);
  }

  .prerace-body.is-updating {
    opacity: 0.72;
  }

  .prerace-error-wrap {
    padding: 8px 10px;
  }

  .prerace-loading {
    padding: 12px 10px;
    font-size: var(--font-sm);
    color: var(--color-text-muted);
  }

  .prerace-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
    min-width: 0;
  }

  .prerace-col {
    display: flex;
    flex-direction: column;
    padding: 8px 12px 10px;
    min-width: 0;
  }

  .prerace-col + .prerace-col {
    border-left: 1px solid var(--border-subtle);
  }

  .prerace-col-verdict {
    gap: 8px;
  }

  .prerace-col-skills {
    gap: 6px;
  }

  .prerace-odds-panel {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .prerace-hero-strip {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    min-height: 24px;
    align-items: end;
    padding-bottom: 6px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .prerace-hero-metric {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 0 12px;
    min-width: 0;
  }

  .prerace-hero-metric:first-child {
    padding-left: 0;
  }

  .prerace-hero-metric:last-child {
    padding-right: 0;
  }

  .prerace-hero-metric + .prerace-hero-metric {
    border-left: 1px solid var(--border-subtle);
  }

  .prerace-hero-label {
    font-size: var(--font-sm);
    font-weight: 650;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .prerace-hero-value {
    font-size: calc(var(--font-lg) + 2px);
    font-weight: 700;
    line-height: 1;
    color: var(--color-text);
    white-space: nowrap;
  }

  .prerace-hero-value.is-good,
  .prerace-odds-cell.is-good,
  .prerace-fail-cell.is-good {
    color: var(--accent-success);
  }

  .prerace-hero-value.is-warn,
  .prerace-sub-stat strong.is-warn,
  .prerace-fail-cell.is-warn {
    color: var(--accent-warning);
  }

  .prerace-hero-value.is-bad,
  .prerace-fail-cell.is-bad {
    color: var(--accent-error);
  }

  .prerace-sub-stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .prerace-sub-stats.has-four {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .prerace-sub-stat {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 4px;
    padding: 0 8px;
    min-width: 0;
    font-size: var(--font-sm);
    white-space: nowrap;
  }

  .prerace-sub-stat:first-child {
    padding-left: 0;
  }

  .prerace-sub-stat:last-child {
    padding-right: 0;
  }

  .prerace-sub-stat + .prerace-sub-stat {
    border-left: 1px solid var(--border-subtle);
  }

  .prerace-sub-stat span {
    font-size: var(--font-xs);
    color: var(--color-text-subtle);
    font-weight: 600;
  }

  .prerace-sub-stat strong {
    font-size: var(--font-sm);
    font-weight: 700;
    color: var(--color-text);
  }

  .prerace-hist-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .prerace-hist-bar {
    display: flex;
    width: 100%;
    height: 7px;
    border-radius: var(--radius-pill);
    background: var(--bg-tertiary);
    overflow: hidden;
  }

  .prerace-hist-seg {
    height: 100%;
    flex: none;
  }

  .seg-1 {
    background: var(--accent-success);
  }

  .seg-2 {
    background: var(--accent-primary);
  }

  .seg-3 {
    background: color-mix(in srgb, var(--accent-primary) 55%, var(--bg-quaternary));
  }

  .seg-4 {
    background: var(--accent-warning);
  }

  .seg-5 {
    background: var(--accent-error);
  }

  .prerace-hist-legend {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 10px;
    font-size: var(--font-xs);
    color: var(--color-text-muted);
  }

  .prerace-hist-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }

  .prerace-hist-swatch {
    width: 6px;
    height: 6px;
    border-radius: var(--radius-pill);
    flex: none;
  }

  .prerace-verdict-bar {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: auto;
    padding: 7px 8px;
    border-radius: var(--radius-sm);
    background: var(--surface-3);
    min-width: 0;
  }

  .prerace-verdict-bar.is-pick {
    background: rgb(var(--accent-primary-rgb) / 0.12);
  }

  .prerace-verdict-bar.is-safe {
    background: rgb(var(--accent-success-rgb) / 0.12);
  }

  .prerace-verdict-bar.is-warn {
    background: rgb(var(--accent-warning-rgb) / 0.12);
  }

  .prerace-verdict-bar.is-bad {
    background: rgb(var(--accent-error-rgb) / 0.12);
  }

  .prerace-verdict-top {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .prerace-verdict-headline {
    font-size: var(--font-sm);
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    flex: 1 1 auto;
  }

  .prerace-verdict-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .prerace-verdict-detail {
    font-size: var(--font-xs);
    color: var(--color-text-muted);
    line-height: 1.3;
    min-width: 0;
  }

  .prerace-verdict-end {
    --control-height: var(--companion-control-height);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }

  .prerace-verdict-end :global(.ui-button--sm) {
    min-height: var(--companion-control-height);
    height: auto;
    padding: 0 7px;
    font-size: var(--font-xs);
    border-radius: var(--radius-xs);
  }

  .prerace-verdict-sp {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
    flex: none;
  }

  .prerace-verdict-sp-unit {
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .prerace-table-head {
    display: grid;
    align-items: end;
    min-height: 24px;
    gap: 8px;
    padding: 0 8px 6px;
    border-bottom: 1px solid var(--border-subtle);
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-subtle);
  }

  .prerace-table-head.is-skills {
    grid-template-columns: minmax(0, 1fr) 54px 44px 46px 42px;
  }

  .prerace-table-head .is-num {
    text-align: right;
  }

  .prerace-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .prerace-skill-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 54px 44px 46px 42px;
    align-items: center;
    gap: 8px;
    min-height: 24px;
    padding: 2px 8px;
    border-radius: var(--radius-xs);
    font-size: var(--font-sm);
    min-width: 0;
  }

  .prerace-skill-row.is-pick {
    background: rgb(var(--accent-primary-rgb) / 0.12);
  }

  .prerace-skill-left {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    overflow: hidden;
  }

  .prerace-tag {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 34px;
    height: 17px;
    padding: 0 5px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: var(--font-xs);
    font-weight: 700;
    white-space: nowrap;
    flex: none;
  }

  .prerace-tag.is-pick {
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  .prerace-tag.is-safe {
    background: var(--color-secondary-soft);
    color: var(--accent-success);
  }

  .prerace-tag.is-warn {
    background: var(--color-warning-soft);
    color: var(--accent-warning);
  }

  .prerace-tag.is-bad {
    background: var(--color-danger-soft);
    color: var(--accent-error);
  }

  .prerace-skill-icon {
    width: 16px;
    height: 16px;
    object-fit: contain;
    flex: none;
  }

  .prerace-skill-name {
    font-weight: 650;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .prerace-cost-cell {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
    color: var(--color-text);
    white-space: nowrap;
  }

  .prerace-odds-cell {
    font-weight: 700;
    color: var(--color-text);
    text-align: right;
    white-space: nowrap;
  }

  .prerace-delta-cell {
    color: var(--accent-success);
    font-weight: 700;
    text-align: right;
    white-space: nowrap;
  }

  .prerace-delta-cell.is-neg {
    color: var(--accent-error);
  }

  .prerace-fail-cell {
    font-weight: 650;
    color: var(--color-text-muted);
    text-align: right;
    white-space: nowrap;
  }

  .prerace-empty-note {
    display: flex;
    align-items: center;
    padding: 8px 6px;
    font-size: var(--font-sm);
    color: var(--color-text-muted);
  }

  .prerace-styles-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: auto;
    padding-top: 6px;
    border-top: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .prerace-styles-label {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-muted);
    white-space: nowrap;
    flex: none;
  }

  .prerace-style-rail {
    flex: 1 1 auto;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-sm);
    background: var(--bg-secondary);
    min-width: 0;
  }

  :global(:root[data-theme='light']) .prerace-style-rail {
    background: var(--factor-field-bg);
  }

  .prerace-style-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 24px;
    padding: 2px 6px;
    border: 0;
    border-radius: calc(var(--radius-sm) - 2px);
    background: transparent;
    color: var(--color-text-muted);
    font: inherit;
    font-size: var(--font-xs);
    font-weight: 650;
    white-space: nowrap;
    cursor: pointer;
    min-width: 0;
    transition:
      background-color var(--duration-fast) var(--easing-standard),
      color var(--duration-fast) var(--easing-standard);
  }

  .prerace-style-btn:hover:not(:disabled):not(.is-active) {
    background: var(--surface-3);
    color: var(--color-text);
  }

  .prerace-style-btn.is-active {
    background: rgb(var(--accent-primary-rgb) / 0.16);
    color: var(--color-text);
  }

  .prerace-style-btn.is-active .prerace-style-name {
    color: var(--color-accent);
  }

  .prerace-style-btn:disabled {
    cursor: default;
  }

  .prerace-style-id {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-width: 0;
  }

  .prerace-style-name {
    font-weight: 700;
  }

  .prerace-style-apt {
    font-size: var(--font-xs);
    font-weight: 700;
    line-height: 1;
  }

  .prerace-style-apt.apt-s {
    color: var(--accent-warning);
  }

  .prerace-style-apt.apt-a {
    color: var(--accent-error);
  }

  .prerace-style-apt.apt-b {
    color: var(--accent-primary);
  }

  .prerace-style-apt.apt-c {
    color: var(--accent-success);
  }

  .prerace-style-apt.apt-low {
    color: var(--color-text-subtle);
  }

  .prerace-style-pct {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text);
  }

  .prerace-style-pct.is-good {
    color: var(--accent-success);
  }

  @container (max-width: 720px) {
    .prerace-style-btn {
      flex-direction: column;
      gap: 1px;
      padding: 3px 4px;
      min-height: 30px;
    }
  }

  @container (max-width: 640px) {
    .prerace-head {
      padding: 6px 10px;
    }

    .prerace-grid {
      grid-template-columns: minmax(0, 1fr);
    }

    .prerace-col {
      padding: 10px;
    }

    .prerace-col + .prerace-col {
      border-left: 0;
      border-top: 1px solid var(--border-subtle);
    }
  }

  .prerace-card.is-compact .prerace-head {
    padding: 6px 10px;
  }

  .prerace-card.is-compact .prerace-col {
    padding: 8px 10px;
  }

  /* Fail is the rest of Pass, so it goes first when names need the room. */
  @container cockpit (max-width: 35em) {
    .prerace-table-head.is-skills,
    .prerace-skill-row {
      grid-template-columns: minmax(0, 1fr) 46px 36px 40px;
      gap: 5px;
    }

    .prerace-table-head.is-skills > :last-child,
    .prerace-skill-row > :last-child,
    .prerace-tag:not(.is-pick, .is-safe) {
      display: none;
    }
  }
</style>
