<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { LiveCareerFactorsPayload } from '@/pages/companion/companion-live-state';
  import {
    compareFactorRolls,
    computeSparkRerollOdds,
    PINK_APTITUDE_LABELS,
    type DecodedSparkFactor,
    type PinkAptitudeKey,
    type SparkPriorityMode
  } from '@/pages/companion/career/career-sparks';
  import type { MasterFactorEntry } from '@/pages/companion/career/local-master';
  import { statIcon } from '@/lib/game-assets/art-links';
  import { CAREER_STAT_KEYS } from './career-types';
  import Artwork from './Artwork.svelte';

  interface Props {
    factors: LiveCareerFactorsPayload;
    traineeName?: string;
    traineeImage?: string;
    factorsCatalog?: ReadonlyMap<number, MasterFactorEntry>;
    skillsCatalog?: ReadonlyMap<number, SkillData>;
    g1SaddleGroups?: ReadonlyMap<number, number>;
    isSample?: boolean;
    ondismiss?: () => void;
  }

  let {
    factors,
    traineeName,
    traineeImage,
    factorsCatalog,
    skillsCatalog,
    g1SaddleGroups,
    isSample = false,
    ondismiss
  }: Props = $props();

  const STAT_SHORT = ['SPD', 'STA', 'PWR', 'GUT', 'WIT'] as const;
  const PRIORITY_OPTIONS = [
    { value: 'balanced', label: 'Balanced' },
    { value: 'blue', label: 'Blue' },
    { value: 'pink', label: 'Pink' },
    { value: 'whites', label: 'Whites' }
  ];

  let priority = $state<SparkPriorityMode>('balanced');
  let wantedBlueStats = $state.raw<Set<number>>(new Set());
  let wantedPinkKeys = $state.raw<Set<PinkAptitudeKey>>(new Set());
  let failedIcons = $state.raw<Set<string>>(new Set());

  function markIconFailed(src: string): void {
    if (failedIcons.has(src)) return;
    const next = new Set(failedIcons);
    next.add(src);
    failedIcons = next;
  }

  const targets = $derived({
    priority,
    wantedBlueStats,
    wantedPinkKeys
  });

  const odds = $derived(
    computeSparkRerollOdds({
      factors,
      targets,
      factorsCatalog,
      skillsCatalog,
      g1SaddleGroups
    })
  );

  const comparison = $derived(
    factors.candidate_factors.length > 0
      ? compareFactorRolls({
          originalIds: factors.factors,
          rerollIds: factors.candidate_factors,
          targets,
          factorsCatalog,
          skillsCatalog
        })
      : null
  );

  function toggleBlueTarget(idx: number): void {
    const next = new Set(wantedBlueStats);
    if (next.has(idx)) next.delete(idx);
    else next.add(idx);
    wantedBlueStats = next;
  }

  function togglePinkTarget(key: PinkAptitudeKey): void {
    const next = new Set(wantedPinkKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    wantedPinkKeys = next;
  }

  function clearTargets(): void {
    wantedBlueStats = new Set();
    wantedPinkKeys = new Set();
  }

  function starsText(stars: 1 | 2 | 3): string {
    return '★'.repeat(stars);
  }

  function formatPct(val: number): string {
    return val >= 10 || val === 0 ? `${Math.round(val)}%` : `${val.toFixed(1)}%`;
  }

  const maxBucketPct = $derived(Math.max(1, ...odds.whiteCountBuckets.map((bucket) => bucket.pct)));

  function formatBucketPct(val: number): string {
    if (val >= 10) return `${Math.round(val)}%`;
    return `${val.toFixed(1)}%`;
  }

  function chipTitle(f: DecodedSparkFactor): string {
    return `${f.name} (${f.stars}★ ${f.color})`;
  }
</script>

<section
  class="spark-card"
  data-companion-overlay
  aria-label="Post-career spark reroll odds"
>
  <header class="spark-head">
    <div class="spark-title-group">
      {#if traineeImage}
        <Artwork
          src={traineeImage}
          alt={traineeName ?? 'Trainee'}
          kind="character"
          size="xs"
        />
      {/if}
      <div class="spark-title-row">
        <h3>Spark Reroll Odds</h3>
        {#if traineeName}
          <span class="spark-trainee-name">{traineeName}</span>
        {/if}
        {#if factors.reroll_count > 0}
          <Badge tone="neutral">
            Reroll {factors.reroll_count}{#if factors.max_reroll_count}/{factors.max_reroll_count}{/if}
          </Badge>
        {:else if factors.max_reroll_count}
          <Badge tone="neutral">
            {factors.max_reroll_count}
            {factors.max_reroll_count === 1 ? 'reroll' : 'rerolls'} left
          </Badge>
        {/if}
        {#if isSample}
          <Badge tone="neutral">Sample</Badge>
        {/if}
      </div>
    </div>

    <div class="spark-controls">
      <SegmentedControl
        label="Parent priority"
        compact
        options={PRIORITY_OPTIONS}
        value={priority}
        onchange={(next) => (priority = next as SparkPriorityMode)}
      />
      {#if ondismiss}
        <IconButton
          icon="close"
          size="sm"
          label="Dismiss spark reroll panel"
          onclick={ondismiss}
        />
      {/if}
    </div>
  </header>

  <div class="spark-body">
    <div class="spark-verdict-pane">
      <div class="spark-headline-row">
        <strong class={`spark-big-pct is-${odds.verdict}`}>
          {formatPct(odds.betterOverallPct)}
        </strong>
        <div class="spark-headline-copy">
          <div class="spark-verdict-line">
            <span class="spark-chance-label">a better parent than the original</span>
            <span class={`verdict-badge verdict-badge--${odds.verdict}`}>
              {odds.verdictLabel}
            </span>
          </div>
          <div class="spark-kpi-inline">
            <span
              title="Probability that rerolling yields a strictly better Blue spark under your selected stat targets"
            >
              Blue <strong>{formatPct(odds.betterBluePct)}</strong>
            </span>
            <span
              title={`Any 3★ Blue: ${odds.any3StarBluePct.toFixed(1)}%${wantedBlueStats.size > 0 ? `, Target 3★ Blue: ${odds.wanted3StarBluePct.toFixed(1)}%` : ''}`}
            >
              {wantedBlueStats.size > 0 ? 'Target 3★' : '3★ Blue'}
              <strong>
                {(wantedBlueStats.size > 0
                  ? odds.wanted3StarBluePct
                  : odds.any3StarBluePct
                ).toFixed(1)}%
              </strong>
            </span>
            <span
              title={wantedPinkKeys.size > 0
                ? `Chance to hit selected Pink aptitude(s) out of ${odds.eligiblePinkKeys.length} eligible A/S aptitudes`
                : `Chance to upgrade Pink spark stars (${odds.eligiblePinkKeys.length} eligible A/S aptitudes)`}
            >
              {wantedPinkKeys.size > 0 ? 'Target Pink' : 'Pink'}
              <strong>
                {formatPct(wantedPinkKeys.size > 0 ? odds.targetPinkHitPct : odds.betterPinkPct)}
              </strong>
            </span>
            <span
              title={`Currently ${odds.current.whiteCount} whites (${odds.current.whiteStarTotal}★). Expected reroll avg: ${odds.expectedWhites} whites.`}
            >
              More whites <strong>{formatPct(odds.moreWhitesPct)}</strong>
            </span>
          </div>
        </div>
      </div>

      {#if odds.whiteCountBuckets.length > 0}
        <div
          class="spark-hist"
          aria-label="Reroll white spark count distribution"
        >
          <div class="spark-hist-head">
            <span class="spark-hist-title">New roll white sparks</span>
            <span class="spark-hist-avg">
              of {odds.whiteCandidateCount} candidates, {odds.expectedWhites.toFixed(1)} on average
            </span>
          </div>
          <div class="spark-hist-bars">
            {#each odds.whiteCountBuckets as bucket (bucket.label)}
              {@const barHeightPct = Math.max(4, Math.round((bucket.pct / maxBucketPct) * 100))}
              <div
                class="hist-col"
                class:is-original={bucket.isOriginal}
                title={`${bucket.label} white sparks: ${bucket.pct.toFixed(1)}%${bucket.isOriginal ? ' (original roll)' : ''}`}
              >
                <span class="hist-pct">{formatBucketPct(bucket.pct)}</span>
                <div class="hist-track">
                  <span
                    class="hist-bar"
                    style:height={`${barHeightPct}%`}
                  ></span>
                </div>
                <span class="hist-count">{bucket.label}</span>
                {#if bucket.isOriginal}
                  <span class="hist-orig">orig</span>
                {/if}
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>

    <div class="spark-details-pane">
      <div class="spark-roll-row">
        <span class="spark-sub-label">Rolled</span>
        <div class="spark-chips">
          {#if odds.current.blue}
            {@const blueStatKey =
              odds.current.blue.statIndex !== undefined
                ? CAREER_STAT_KEYS[odds.current.blue.statIndex]
                : undefined}
            <span
              class="spark-chip spark-chip--blue"
              title={chipTitle(odds.current.blue)}
            >
              {#if blueStatKey}
                <img
                  class="spark-stat-icon"
                  src={statIcon(blueStatKey)}
                  alt=""
                  width="12"
                  height="12"
                  decoding="async"
                />
              {/if}
              <span>{odds.current.blue.name}</span>
              <span class="spark-stars">{starsText(odds.current.blue.stars)}</span>
            </span>
          {/if}
          {#if odds.current.pink}
            <span
              class="spark-chip spark-chip--pink"
              title={chipTitle(odds.current.pink)}
            >
              <span>{odds.current.pink.name}</span>
              <span class="spark-stars">{starsText(odds.current.pink.stars)}</span>
            </span>
          {/if}
          {#if odds.current.green}
            <span
              class="spark-chip spark-chip--green"
              title={chipTitle(odds.current.green)}
            >
              {#if odds.current.green.icon && !failedIcons.has(odds.current.green.icon)}
                <img
                  class="spark-skill-icon"
                  src={odds.current.green.icon}
                  alt=""
                  width="13"
                  height="13"
                  decoding="async"
                  onerror={() => markIconFailed(odds.current.green!.icon!)}
                />
              {/if}
              <span>{odds.current.green.name}</span>
              <span class="spark-stars">{starsText(odds.current.green.stars)}</span>
            </span>
          {/if}
          {#each odds.current.whites.slice(0, 5) as white (`w-${white.id}`)}
            <span
              class="spark-chip spark-chip--white"
              title={chipTitle(white)}
            >
              {#if white.icon && !failedIcons.has(white.icon)}
                <img
                  class={white.whiteKind === 'scenario'
                    ? 'spark-scenario-icon'
                    : 'spark-skill-icon'}
                  src={white.icon}
                  alt=""
                  width="13"
                  height="13"
                  decoding="async"
                  onerror={() => markIconFailed(white.icon!)}
                />
              {/if}
              <span>{white.name}</span>
              <span class="spark-stars">{starsText(white.stars)}</span>
            </span>
          {/each}
          {#if odds.current.whites.length > 5}
            <span class="spark-chip spark-chip--more">+{odds.current.whites.length - 5} more</span>
          {/if}
        </div>
      </div>

      <div class="spark-filter-row">
        <span class="spark-sub-label">Target Blue</span>
        <div class="spark-filter-pills">
          {#each STAT_SHORT as label, idx (label)}
            {@const statVal = factors.stats[idx] ?? 0}
            {@const statKey = CAREER_STAT_KEYS[idx]}
            {@const active = wantedBlueStats.has(idx)}
            <button
              type="button"
              class="spark-target-chip"
              class:is-active={active}
              aria-pressed={active}
              onclick={() => toggleBlueTarget(idx)}
              title={`${label}: ${statVal} (${statVal >= 1100 ? '10% 3★ tier' : statVal >= 600 ? '5% 3★ tier' : '0% 3★ tier'})`}
            >
              {#if statKey}
                <img
                  class="spark-stat-icon"
                  src={statIcon(statKey)}
                  alt=""
                  width="12"
                  height="12"
                  decoding="async"
                />
              {/if}
              <span>{label} {statVal}</span>
            </button>
          {/each}
          {#if wantedBlueStats.size > 0 || wantedPinkKeys.size > 0}
            <Button
              variant="ghost"
              size="sm"
              onclick={clearTargets}
            >
              Reset
            </Button>
          {/if}
        </div>
      </div>

      <div class="spark-filter-row">
        <span class="spark-sub-label">Target Pink</span>
        <div class="spark-filter-pills">
          {#each odds.eligiblePinkKeys as key (key)}
            {@const active = wantedPinkKeys.has(key)}
            <button
              type="button"
              class="spark-target-chip"
              class:is-active={active}
              aria-pressed={active}
              onclick={() => togglePinkTarget(key)}
              title={`Eligible A/S Pink pool (${(100 / odds.eligiblePinkKeys.length).toFixed(1)}% each)`}
            >
              {PINK_APTITUDE_LABELS[key]}
            </button>
          {/each}
        </div>
      </div>
    </div>
  </div>

  {#if comparison}
    <div
      class="spark-compare"
      aria-label="Original vs Reroll spark comparison"
    >
      <div
        class="compare-col"
        class:is-winner={comparison.winner === 'original'}
      >
        <div class="compare-head">
          <strong>Original</strong>
          <span>{comparison.originalScore} pts / {comparison.original.whiteCount}W</span>
        </div>
        <div class="spark-chips">
          {#if comparison.original.blue}
            {@const origBlueKey =
              comparison.original.blue.statIndex !== undefined
                ? CAREER_STAT_KEYS[comparison.original.blue.statIndex]
                : undefined}
            <span class="spark-chip spark-chip--blue">
              {#if origBlueKey}
                <img
                  class="spark-stat-icon"
                  src={statIcon(origBlueKey)}
                  alt=""
                  width="12"
                  height="12"
                  decoding="async"
                />
              {/if}
              <span>{comparison.original.blue.name}</span>
              <span class="spark-stars">{starsText(comparison.original.blue.stars)}</span>
            </span>
          {/if}
          {#if comparison.original.pink}
            <span class="spark-chip spark-chip--pink">
              <span>{comparison.original.pink.name}</span>
              <span class="spark-stars">{starsText(comparison.original.pink.stars)}</span>
            </span>
          {/if}
          {#if comparison.original.green}
            <span class="spark-chip spark-chip--green">
              {#if comparison.original.green.icon && !failedIcons.has(comparison.original.green.icon)}
                <img
                  class="spark-skill-icon"
                  src={comparison.original.green.icon}
                  alt=""
                  width="13"
                  height="13"
                  decoding="async"
                  onerror={() => markIconFailed(comparison.original.green!.icon!)}
                />
              {/if}
              <span>{comparison.original.green.name}</span>
              <span class="spark-stars">{starsText(comparison.original.green.stars)}</span>
            </span>
          {/if}
          {#each comparison.original.whites.slice(0, 3) as white (`orig-w-${white.id}`)}
            <span
              class="spark-chip spark-chip--white"
              title={chipTitle(white)}
            >
              {#if white.icon && !failedIcons.has(white.icon)}
                <img
                  class={white.whiteKind === 'scenario'
                    ? 'spark-scenario-icon'
                    : 'spark-skill-icon'}
                  src={white.icon}
                  alt=""
                  width="13"
                  height="13"
                  decoding="async"
                  onerror={() => markIconFailed(white.icon!)}
                />
              {/if}
              <span>{white.name}</span>
              <span class="spark-stars">{starsText(white.stars)}</span>
            </span>
          {/each}
          {#if comparison.original.whites.length > 3}
            <span class="spark-chip spark-chip--more">
              +{comparison.original.whites.length - 3} more ({comparison.original.whiteStarTotal}★)
            </span>
          {/if}
        </div>
      </div>

      <div
        class="compare-col"
        class:is-winner={comparison.winner === 'reroll'}
      >
        <div class="compare-head">
          <strong>Reroll</strong>
          <span>{comparison.rerollScore} pts / {comparison.reroll.whiteCount}W</span>
        </div>
        <div class="spark-chips">
          {#if comparison.reroll.blue}
            {@const rerBlueKey =
              comparison.reroll.blue.statIndex !== undefined
                ? CAREER_STAT_KEYS[comparison.reroll.blue.statIndex]
                : undefined}
            <span class="spark-chip spark-chip--blue">
              {#if rerBlueKey}
                <img
                  class="spark-stat-icon"
                  src={statIcon(rerBlueKey)}
                  alt=""
                  width="12"
                  height="12"
                  decoding="async"
                />
              {/if}
              <span>{comparison.reroll.blue.name}</span>
              <span class="spark-stars">{starsText(comparison.reroll.blue.stars)}</span>
            </span>
          {/if}
          {#if comparison.reroll.pink}
            <span class="spark-chip spark-chip--pink">
              <span>{comparison.reroll.pink.name}</span>
              <span class="spark-stars">{starsText(comparison.reroll.pink.stars)}</span>
            </span>
          {/if}
          {#if comparison.reroll.green}
            <span class="spark-chip spark-chip--green">
              {#if comparison.reroll.green.icon && !failedIcons.has(comparison.reroll.green.icon)}
                <img
                  class="spark-skill-icon"
                  src={comparison.reroll.green.icon}
                  alt=""
                  width="13"
                  height="13"
                  decoding="async"
                  onerror={() => markIconFailed(comparison.reroll.green!.icon!)}
                />
              {/if}
              <span>{comparison.reroll.green.name}</span>
              <span class="spark-stars">{starsText(comparison.reroll.green.stars)}</span>
            </span>
          {/if}
          {#each comparison.reroll.whites.slice(0, 3) as white (`rer-w-${white.id}`)}
            <span
              class="spark-chip spark-chip--white"
              title={chipTitle(white)}
            >
              {#if white.icon && !failedIcons.has(white.icon)}
                <img
                  class={white.whiteKind === 'scenario'
                    ? 'spark-scenario-icon'
                    : 'spark-skill-icon'}
                  src={white.icon}
                  alt=""
                  width="13"
                  height="13"
                  decoding="async"
                  onerror={() => markIconFailed(white.icon!)}
                />
              {/if}
              <span>{white.name}</span>
              <span class="spark-stars">{starsText(white.stars)}</span>
            </span>
          {/each}
          {#if comparison.reroll.whites.length > 3}
            <span class="spark-chip spark-chip--more">
              +{comparison.reroll.whites.length - 3} more ({comparison.reroll.whiteStarTotal}★)
            </span>
          {/if}
        </div>
      </div>

      <div class="compare-verdict">{comparison.summary}</div>
    </div>
  {/if}
</section>

<style>
  .spark-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 9px;
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
    min-width: 0;
  }

  .spark-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .spark-title-group {
    display: flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .spark-title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .spark-title-row h3 {
    margin: 0;
    font-size: 12.5px;
    font-weight: 750;
    color: var(--color-text);
    white-space: nowrap;
  }

  .spark-trainee-name {
    font-size: 11.5px;
    font-weight: 600;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .spark-controls {
    --segmented-compact-height: 24px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }

  .spark-controls :global(.icon-button--sm) {
    width: 24px;
    height: 24px;
  }

  .spark-body {
    display: grid;
    grid-template-columns: minmax(300px, 1.15fr) minmax(0, 1fr);
    gap: 12px;
    padding-top: 6px;
    border-top: 1px solid var(--border-subtle);
    align-items: start;
  }

  :global([data-stage-layout='tall']) .spark-body {
    grid-template-columns: minmax(0, 1fr);
  }

  .spark-verdict-pane,
  .spark-details-pane {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .spark-details-pane {
    padding-left: 12px;
    border-left: 1px solid var(--border-subtle);
  }

  :global([data-stage-layout='tall']) .spark-details-pane {
    padding-left: 0;
    padding-top: 7px;
    border-left: 0;
    border-top: 1px solid var(--border-subtle);
  }

  .spark-headline-row {
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
  }

  .spark-big-pct {
    font-size: 22px;
    font-weight: 850;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    flex: none;
  }

  .spark-big-pct.is-reroll {
    color: var(--color-success);
  }

  .spark-big-pct.is-borderline {
    color: var(--color-warning);
  }

  .spark-big-pct.is-keep {
    color: var(--stat-speed);
  }

  .spark-headline-copy {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .spark-verdict-line {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .verdict-badge {
    padding: 1px 6px;
    border-radius: var(--radius-xs);
    font-size: 9px;
    font-weight: 850;
    letter-spacing: 0.05em;
    white-space: nowrap;
  }

  .verdict-badge--reroll {
    background: color-mix(in srgb, var(--color-success) 20%, transparent);
    color: var(--color-success);
  }

  .verdict-badge--borderline {
    background: color-mix(in srgb, var(--color-warning) 20%, transparent);
    color: var(--color-warning);
  }

  .verdict-badge--keep {
    background: color-mix(in srgb, var(--stat-speed) 20%, transparent);
    color: var(--stat-speed);
  }

  .spark-chance-label {
    font-size: 11.5px;
    font-weight: 650;
    color: var(--color-text);
  }

  .spark-kpi-inline {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 10px;
    font-size: 10.5px;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .spark-kpi-inline strong {
    color: var(--color-text);
    font-weight: 750;
  }

  .spark-hist {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding-top: 6px;
    border-top: 1px solid color-mix(in srgb, var(--border-subtle) 75%, transparent);
    font-variant-numeric: tabular-nums;
  }

  .spark-hist-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .spark-hist-title {
    font-size: 10px;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-subtle);
  }

  .spark-hist-avg {
    font-size: 10px;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .spark-hist-bars {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(0, 1fr);
    gap: 5px;
    align-items: end;
  }

  .hist-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-width: 0;
  }

  .hist-pct {
    font-size: 9.5px;
    font-weight: 750;
    color: var(--color-text);
    line-height: 1;
    white-space: nowrap;
  }

  .hist-track {
    width: 100%;
    height: 36px;
    display: flex;
    align-items: flex-end;
  }

  .hist-bar {
    width: 100%;
    border-radius: 2px 2px 0 0;
    background: color-mix(in srgb, var(--color-warning) 72%, var(--surface-3));
  }

  .hist-col.is-original .hist-bar {
    background: var(--color-warning);
  }

  .hist-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 16px;
    padding: 0 3px;
    border-radius: var(--radius-xs);
    font-size: 10px;
    font-weight: 700;
    color: var(--color-text-muted);
    line-height: 1;
  }

  .hist-col.is-original .hist-count {
    border: 1px solid var(--border-secondary);
    background: var(--surface-2);
    color: var(--color-text);
    font-weight: 800;
  }

  .hist-orig {
    font-size: 8.5px;
    font-weight: 650;
    color: var(--color-text-subtle);
    line-height: 1;
  }

  .spark-roll-row,
  .spark-filter-row {
    display: grid;
    grid-template-columns: 62px minmax(0, 1fr);
    align-items: center;
    gap: 6px;
  }

  .spark-sub-label {
    font-size: 10px;
    font-weight: 650;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .spark-chips,
  .spark-filter-pills {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .spark-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1.5px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    background: var(--surface-1);
    font-size: 10.5px;
    font-weight: 700;
    white-space: nowrap;
  }

  .spark-chip--blue {
    border-color: transparent;
    background: color-mix(in srgb, var(--stat-speed) 14%, var(--surface-1));
    color: var(--stat-speed);
  }

  .spark-chip--pink {
    border-color: transparent;
    background: rgb(var(--accent-pink-rgb) / 0.16);
    color: var(--accent-pink);
  }

  .spark-chip--green {
    border-color: transparent;
    background: color-mix(in srgb, var(--color-success) 14%, var(--surface-1));
    color: var(--color-success);
  }

  .spark-chip--white {
    color: var(--color-text);
  }

  .spark-chip--more {
    color: var(--color-text-muted);
  }

  .spark-stars {
    color: var(--color-warning);
    font-size: 9.5px;
    letter-spacing: -0.04em;
  }

  .spark-stat-icon,
  .spark-skill-icon {
    width: 12px;
    height: 12px;
    object-fit: contain;
    flex: none;
  }

  .spark-scenario-icon {
    height: 12px;
    width: auto;
    max-width: 28px;
    object-fit: contain;
    flex: none;
  }

  .spark-target-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 22px;
    padding: 0 8px;
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-pill);
    background: var(--factor-field-bg);
    color: var(--color-text-muted);
    font: inherit;
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    font-variant-numeric: tabular-nums;
    transition:
      background-color var(--duration-fast),
      color var(--duration-fast);
  }

  .spark-target-chip:hover {
    color: var(--color-text);
    background: var(--surface-3);
  }

  .spark-target-chip.is-active {
    background: var(--color-accent-soft);
    color: var(--color-accent);
  }

  .spark-target-chip:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: 1px;
  }

  .spark-filter-pills :global(.ui-button--sm) {
    min-height: 22px;
    height: 22px;
    padding: 0 7px;
    font-size: 10px;
  }

  .spark-compare {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0;
    padding-top: 6px;
    border-top: 1px solid var(--border-subtle);
    min-width: 0;
  }

  :global([data-stage-layout='tall']) .spark-compare {
    grid-template-columns: minmax(0, 1fr);
  }

  .compare-col {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 4px 8px;
    min-width: 0;
  }

  .compare-col:first-child {
    padding-left: 0;
  }

  .compare-col + .compare-col {
    border-left: 1px solid var(--border-subtle);
  }

  :global([data-stage-layout='tall']) .compare-col + .compare-col {
    border-left: 0;
    border-top: 1px solid var(--border-subtle);
    padding-left: 0;
  }

  .compare-col.is-winner {
    background: color-mix(in srgb, var(--accent-success) 9%, transparent);
    border-radius: var(--radius-xs);
  }

  .compare-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 10.5px;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .compare-head strong {
    color: var(--color-text);
  }

  .compare-verdict {
    grid-column: 1 / -1;
    padding-top: 5px;
    border-top: 1px solid var(--border-subtle);
    font-size: 10.5px;
    font-weight: 700;
    color: var(--accent-success);
  }
</style>
