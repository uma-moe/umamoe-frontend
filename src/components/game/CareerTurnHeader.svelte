<script lang="ts">
  import type { Snippet } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type {
    CareerAdvisory,
    CareerStatBarData,
    SpPlannerResult
  } from '@/pages/companion/career/career-planner';
  import Artwork from './Artwork.svelte';
  import EnergyBar from './EnergyBar.svelte';
  import MoodBadge from './MoodBadge.svelte';
  import RankBadge from './RankBadge.svelte';
  import SkillPoints from './SkillPoints.svelte';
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
    projectedStatDeltas?: readonly [number, number, number, number, number] | null;
    skillPoints: number;
    fans: number;
    wins: number;
    races: number;
    evaluationValue?: number | null;
    conditions?: CareerConditionBadge[];
    statBars?: CareerStatBarData[];
    spPlan?: SpPlannerResult | null;
    livePaceJudge?: CareerLivePaceJudge | null;
    advisories?: CareerAdvisory[];
    isSample?: boolean;
    actions?: Snippet;
  }

  let {
    traineeName,
    traineeSubtitle,
    traineeImage,
    scenarioName,
    scenarioImage,
    turn,
    maxTurns,
    calendarLabel,
    mood,
    energy,
    maxEnergy,
    projectedEnergyDelta = null,
    projectedStatDeltas = null,
    skillPoints,
    fans,
    wins,
    races,
    evaluationValue = null,
    conditions = [],
    statBars = [],
    spPlan = null,
    livePaceJudge = null,
    advisories = [],
    isSample = false,
    actions
  }: Props = $props();

  let scenarioLogoFailed = $state(false);

  $effect(() => {
    scenarioImage;
    scenarioLogoFailed = false;
  });

  const formattedFans = $derived(fans.toLocaleString('en-US'));
  const hasRankJump = $derived(Boolean(spPlan));

  function advisoryTag(tone: CareerAdvisory['tone']): string {
    if (tone === 'warning') return 'Alert';
    if (tone === 'success') return 'Bonus';
    return 'Tip';
  }
</script>

<section
  class="cockpit-hero"
  aria-label="Live career overview"
>
  <div class="cockpit-hero-top">
    <div class="cockpit-identity">
      <Artwork
        src={traineeImage}
        alt={traineeName}
        kind="character"
        size="xs"
      />
      <div class="cockpit-name-line">
        <strong title={traineeSubtitle ? `${traineeName} (${traineeSubtitle})` : traineeName}>
          {traineeName}
        </strong>
        {#if traineeSubtitle}
          <span class="cockpit-sub">{traineeSubtitle}</span>
        {/if}
        <span
          class="cockpit-chip"
          title="Active training scenario"
        >
          {#if scenarioImage && !scenarioLogoFailed}
            <img
              src={scenarioImage}
              alt=""
              decoding="async"
              onerror={() => (scenarioLogoFailed = true)}
            />
          {/if}
          <span>{scenarioName}</span>
        </span>
        <span class="cockpit-chip cockpit-chip--num">Turn {turn}/{maxTurns}</span>
        <span class="cockpit-chip">{calendarLabel.replace(' (Pre-Debut)', '')}</span>
        <MoodBadge
          {mood}
          compact
        />
        {#if livePaceJudge}
          <span
            class={`pace-judge-pill pace-judge--${livePaceJudge.tier}`}
            title={livePaceJudge.detail}
          >
            <strong>P{livePaceJudge.parsePct}</strong>
            <span>{livePaceJudge.verdict}</span>
          </span>
        {/if}
        {#each conditions as cond (cond.id)}
          <Badge tone={cond.tone}>{cond.label}</Badge>
        {/each}
        {#if isSample}
          <Badge tone="neutral">Sample</Badge>
        {/if}
      </div>
    </div>

    {#if actions}
      <div class="cockpit-handoffs">
        {@render actions()}
      </div>
    {/if}
  </div>

  {#if statBars.length > 0}
    <div
      class="split-stats-grid"
      aria-label="Current trainee stats with 1200 overcap progress"
    >
      {#each statBars as bar, idx (bar.key)}
        {@const projDelta = projectedStatDeltas?.[idx] ?? 0}
        <div
          class="split-stat"
          class:is-previewing={projDelta !== 0}
          style:--bar-color={`var(--stat-${bar.key})`}
          title={`${bar.shortLabel}: ${bar.value} / ${bar.cap} (${bar.rank.label}, ${bar.ratingPoints} rating pts)${projDelta !== 0 ? ` · Preview ${projDelta > 0 ? `+${projDelta}` : projDelta}` : ''}`}
        >
          <div class="split-stat-head">
            <span class="split-stat-name">
              <img
                src={statIcon(bar.key)}
                alt=""
                decoding="async"
              />
              <span>{bar.shortLabel}</span>
            </span>
            <span class="split-stat-nums">
              <span
                class="split-stat-rank"
                style:color={bar.rank.colorToken}
              >
                {bar.rank.label}
              </span>
              <strong>{bar.value}</strong>
              <span class="split-stat-cap">/{bar.cap}</span>
              {#if projDelta !== 0}
                <span
                  class="stat-preview-delta"
                  class:delta-down={projDelta < 0}
                  title="Projected gain from hovered training or event choice"
                >
                  {projDelta > 0 ? `+${projDelta}` : projDelta}
                </span>
              {:else if bar.delta && bar.delta !== 0}
                <span
                  class="stat-delta"
                  class:delta-up={bar.delta > 0}
                  class:delta-down={bar.delta < 0}
                  title="Gain since previous turn"
                >
                  {bar.delta > 0 ? `+${bar.delta}` : bar.delta}
                </span>
              {/if}
            </span>
          </div>
          <div class="split-bar-track">
            <span
              class="split-bar-base"
              style:flex-grow={100 - bar.overcapRatioPct}
            >
              <span
                class="split-bar-fill"
                style:width={`${bar.baseFillPct}%`}
              ></span>
            </span>
            {#if bar.overcapRatioPct > 0}
              <span
                class="split-bar-overcap"
                style:flex-grow={bar.overcapRatioPct}
              >
                <span
                  class="split-bar-fill split-bar-fill--overcap"
                  style:width={`${bar.overcapFillPct}%`}
                ></span>
              </span>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}

  <div
    class="cockpit-vitals-strip"
    class:cockpit-vitals-strip--no-rank={!hasRankJump && !(evaluationValue && evaluationValue > 0)}
  >
    <div class="cockpit-energy-box">
      <EnergyBar
        current={energy}
        max={maxEnergy}
        projectedDelta={projectedEnergyDelta}
        compact
      />
    </div>

    <div
      class="cockpit-mini-vital"
      title="Available Skill Points"
    >
      <span>Skill Pts</span>
      <strong><SkillPoints value={skillPoints} /></strong>
    </div>
    <div
      class="cockpit-mini-vital"
      title={`Current fans, Career record ${wins}W / ${races}R`}
    >
      <span>Fans</span>
      <strong>{formattedFans}</strong>
    </div>

    {#if spPlan}
      <div
        class="cockpit-rank-box"
        title={`Current rating ${spPlan.floorScore.toLocaleString('en-US')} -> Projected rating after spending SP ${spPlan.ceilingScore.toLocaleString('en-US')}`}
      >
        <div class="cockpit-rank-head">
          <span class="cockpit-rank-label">Est. Rating (Now → With SP)</span>
          {#if spPlan.nextRank.nextRankLabel}
            <span class="cockpit-rank-to-next">
              +{spPlan.nextRank.pointsToNext} to {spPlan.nextRank.nextRankLabel}
            </span>
          {/if}
        </div>
        <div class="cockpit-rank-main">
          <div class="cockpit-rank-row">
            <RankBadge
              score={spPlan.floorScore}
              size="xs"
            />
            <span>{spPlan.floorScore.toLocaleString('en-US')}</span>
            <span class="cockpit-rank-arrow">→</span>
            <RankBadge
              score={spPlan.ceilingScore}
              size="xs"
            />
            <strong class="cockpit-rank-ceil">
              {spPlan.ceilingScore.toLocaleString('en-US')}
            </strong>
          </div>
          {#if spPlan.nextRank.nextRankLabel}
            <span class="cockpit-rank-bar">
              <span style:width={`${spPlan.nextRank.progressPct}%`}></span>
            </span>
          {/if}
        </div>
      </div>
    {:else if evaluationValue && evaluationValue > 0}
      <div class="cockpit-rank-box">
        <div class="cockpit-rank-head">
          <span class="cockpit-rank-label">Est. Rating</span>
        </div>
        <div class="cockpit-rank-row">
          <RankBadge
            score={evaluationValue}
            size="xs"
          />
          <strong class="cockpit-rank-ceil">
            {evaluationValue.toLocaleString('en-US')}
          </strong>
        </div>
      </div>
    {/if}
  </div>

  {#if advisories.length > 0}
    <div
      class="cockpit-advisories"
      aria-label="Live run advisories"
    >
      {#each advisories as adv, idx (`${adv.tone}-${idx}`)}
        <span class={`advisory-pill advisory-pill--${adv.tone}`}>
          <span class="advisory-tag">{advisoryTag(adv.tone)}</span>
          <span>{adv.text}</span>
        </span>
      {/each}
    </div>
  {/if}
</section>

<style>
  .cockpit-hero {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 6px 9px;
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
    min-width: 0;
  }

  .cockpit-hero-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .cockpit-identity {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .cockpit-name-line {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    flex-wrap: nowrap;
    overflow: hidden;
    font-size: 11px;
  }

  .cockpit-name-line strong {
    font-size: 13px;
    font-weight: 750;
    white-space: nowrap;
  }

  .cockpit-sub {
    max-width: 120px;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .cockpit-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    color: var(--color-text);
    font-size: 10.5px;
    font-weight: 600;
    white-space: nowrap;
    flex: none;
  }

  .cockpit-chip--num {
    font-variant-numeric: tabular-nums;
    font-weight: 750;
  }

  .cockpit-chip img {
    height: 14px;
    width: auto;
    max-width: 36px;
    object-fit: contain;
  }

  .cockpit-handoffs {
    --control-height: 25px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }

  .cockpit-handoffs :global(.trigger) {
    height: 25px;
    min-height: 25px;
    padding: 0 8px;
    font-size: 11px;
    gap: 4px;
  }

  .split-stats-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 5px;
  }

  .split-stat {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    min-width: 0;
    padding: 4px 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-variant-numeric: tabular-nums;
  }

  .split-stat-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    white-space: nowrap;
  }

  .split-stat-name {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: var(--color-text-muted);
    font-weight: 700;
    font-size: 10px;
  }

  .split-stat-name img {
    width: 14px;
    height: 14px;
    object-fit: contain;
  }

  .split-stat-nums {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    line-height: 1;
  }

  .split-stat-rank {
    font-size: 10px;
    font-weight: 850;
    line-height: 1;
    margin-right: 1px;
  }

  .split-stat-nums strong {
    font-size: 13px;
    font-weight: 750;
    line-height: 1;
    color: var(--color-text);
  }

  .split-stat-cap {
    font-size: 9px;
    line-height: 1;
    color: var(--color-text-subtle);
  }

  .split-stat.is-previewing {
    border-color: color-mix(
      in srgb,
      var(--bar-color, var(--stat-speed)) 65%,
      var(--border-primary)
    );
    background: color-mix(in srgb, var(--bar-color, var(--stat-speed)) 10%, var(--surface-2));
  }

  .split-stat.is-previewing .split-stat-cap {
    display: none;
  }

  .stat-preview-delta {
    margin-left: 3px;
    padding: 0 3px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--color-success) 20%, transparent);
    color: var(--color-success);
    font-size: 9.5px;
    font-weight: 800;
    line-height: 1.3;
  }

  .stat-preview-delta.delta-down {
    background: color-mix(in srgb, var(--color-danger) 20%, transparent);
    color: var(--color-danger);
  }

  .stat-delta {
    margin-left: 3px;
    font-size: 10px;
    font-weight: 750;
    line-height: 1;
  }

  .delta-up {
    color: var(--color-success);
  }

  .delta-down {
    color: var(--color-danger);
  }

  .split-bar-track {
    display: flex;
    gap: 2px;
    height: 5px;
    width: 100%;
  }

  .split-bar-base,
  .split-bar-overcap {
    position: relative;
    height: 100%;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--surface-3);
  }

  .split-bar-fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
    background: var(--bar-color, var(--stat-speed));
  }

  .split-bar-fill--overcap {
    background: var(--color-warning);
  }

  .cockpit-vitals-strip {
    display: grid;
    grid-template-columns: 230px 104px 104px minmax(0, 1fr);
    gap: 5px;
    align-items: stretch;
  }

  .cockpit-vitals-strip--no-rank {
    grid-template-columns: minmax(220px, 1.5fr) repeat(2, minmax(0, 1fr));
  }

  .cockpit-energy-box,
  .cockpit-mini-vital,
  .cockpit-rank-box {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    padding: 4px 8px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }

  .cockpit-mini-vital span {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    line-height: 1;
    color: var(--color-text-muted);
  }

  .cockpit-mini-vital strong {
    display: inline-flex;
    align-items: center;
    font-size: 12px;
    font-weight: 750;
    line-height: 1.1;
    color: var(--color-text);
    white-space: nowrap;
  }

  .cockpit-rank-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    white-space: nowrap;
    line-height: 1;
  }

  .cockpit-rank-label {
    font-size: 9px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-muted);
  }

  .cockpit-rank-to-next {
    font-size: 10px;
    font-weight: 650;
    color: var(--color-text-muted);
  }

  .cockpit-rank-main {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .cockpit-rank-row {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12px;
    line-height: 1;
    white-space: nowrap;
    flex: none;
  }

  .cockpit-rank-arrow {
    color: var(--color-text-muted);
  }

  .cockpit-rank-ceil {
    color: var(--color-success);
    font-weight: 750;
  }

  .cockpit-rank-bar {
    flex: 1 1 56px;
    height: 5px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--surface-3);
  }

  .cockpit-rank-bar span {
    display: block;
    height: 100%;
    background: var(--color-success);
  }

  .pace-judge-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 7px;
    border-radius: var(--radius-pill);
    border: 1px solid color-mix(in srgb, var(--judge-color) 45%, transparent);
    background: color-mix(in srgb, var(--judge-color) 15%, var(--surface-2));
    color: var(--judge-color);
    font-size: 10.5px;
    font-weight: 700;
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex: none;
  }

  .pace-judge-pill strong {
    font-size: 10.5px;
    font-weight: 850;
  }

  .pace-judge--gold {
    --judge-color: #e5cc80;
  }

  .pace-judge--pink {
    --judge-color: #f472b6;
  }

  .pace-judge--orange {
    --judge-color: #ff8c1a;
  }

  .pace-judge--purple {
    --judge-color: #be78ff;
  }

  .pace-judge--blue {
    --judge-color: var(--stat-speed);
  }

  .pace-judge--green {
    --judge-color: var(--color-success);
  }

  .pace-judge--gray {
    --judge-color: var(--color-text-muted);
  }

  :global(:root[data-theme='light']) .pace-judge--gold {
    --judge-color: #8a6500;
  }

  :global(:root[data-theme='light']) .pace-judge--pink {
    --judge-color: #be185d;
  }

  :global(:root[data-theme='light']) .pace-judge--orange {
    --judge-color: #c2410c;
  }

  :global(:root[data-theme='light']) .pace-judge--purple {
    --judge-color: #7e22ce;
  }

  .cockpit-advisories {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .advisory-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 2px 8px 2px 4px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: 11px;
    color: var(--color-text);
  }

  .advisory-tag {
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    font-size: 9px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    background: color-mix(in srgb, var(--stat-speed) 18%, transparent);
    color: var(--stat-speed);
    flex: none;
  }

  .advisory-pill--warning .advisory-tag {
    background: color-mix(in srgb, var(--color-warning) 20%, transparent);
    color: var(--color-warning);
  }

  .advisory-pill--success .advisory-tag {
    background: color-mix(in srgb, var(--color-success) 20%, transparent);
    color: var(--color-success);
  }

  :global([data-stage-layout='tall']) .cockpit-sub {
    display: none;
  }

  :global([data-stage-layout='tall']) .split-stat {
    padding: 4px 5px;
  }

  :global([data-stage-layout='tall']) .split-stat-cap {
    display: none;
  }

  :global([data-stage-layout='tall']) .cockpit-vitals-strip {
    grid-template-columns: minmax(156px, 1.05fr) 82px 72px minmax(0, 1.5fr);
  }

  :global([data-stage-layout='tall']) .cockpit-vitals-strip--no-rank {
    grid-template-columns: minmax(220px, 1.5fr) repeat(2, minmax(0, 1fr));
  }

  :global([data-stage-layout='tall']) .cockpit-rank-bar {
    display: none;
  }
</style>
