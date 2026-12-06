<script lang="ts">
  import Badge from '@/components/Badge.svelte';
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

  function chipTitle(f: DecodedSparkFactor): string {
    return `${f.name} (${f.stars}★ ${f.color})`;
  }
</script>

<section
  class="spark-card"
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
        <span class="spark-kicker">Spark Reroll Odds</span>
        {#if traineeName}
          <strong>{traineeName}</strong>
        {/if}
        {#if factors.reroll_count > 0}
          <Badge tone="neutral">
            Reroll {factors.reroll_count}{#if factors.max_reroll_count}/{factors.max_reroll_count}{/if}
          </Badge>
        {:else if factors.max_reroll_count}
          <Badge tone="neutral">{factors.max_reroll_count} reroll left</Badge>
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
    <div class="spark-verdict-box">
      <div class="spark-headline-row">
        <span class={`spark-big-pct is-${odds.verdict}`}>
          {odds.betterOverallPct.toFixed(1)}%
        </span>
        <div class="spark-headline-copy">
          <div class="spark-verdict-line">
            <span class={`verdict-badge verdict-badge--${odds.verdict}`}>
              {odds.verdictLabel}
            </span>
            <span class="spark-chance-label">chance to roll a better parent</span>
          </div>
          <span class="spark-summary">{odds.summary}</span>
        </div>
      </div>

      <div class="spark-kpi-row">
        <div
          class="spark-kpi"
          title="Probability that rerolling yields a strictly better Blue spark under your selected stat targets"
        >
          <span>Better Blue</span>
          <strong>{formatPct(odds.betterBluePct)}</strong>
        </div>
        <div
          class="spark-kpi"
          title={`Any 3★ Blue: ${odds.any3StarBluePct.toFixed(1)}%${wantedBlueStats.size > 0 ? ` · Target 3★ Blue: ${odds.wanted3StarBluePct.toFixed(1)}%` : ''}`}
        >
          <span>{wantedBlueStats.size > 0 ? 'Target 3★' : '3★ Blue'}</span>
          <strong>
            {(wantedBlueStats.size > 0 ? odds.wanted3StarBluePct : odds.any3StarBluePct).toFixed(
              1
            )}%
          </strong>
        </div>
        <div
          class="spark-kpi"
          title={wantedPinkKeys.size > 0
            ? `Chance to hit selected Pink aptitude(s) out of ${odds.eligiblePinkKeys.length} eligible A/S aptitudes`
            : `Chance to upgrade Pink spark stars (${odds.eligiblePinkKeys.length} eligible A/S aptitudes)`}
        >
          <span>{wantedPinkKeys.size > 0 ? 'Target Pink' : 'Better Pink'}</span>
          <strong>
            {formatPct(wantedPinkKeys.size > 0 ? odds.targetPinkHitPct : odds.betterPinkPct)}
          </strong>
        </div>
        <div
          class="spark-kpi"
          title={`Currently ${odds.current.whiteCount} whites (${odds.current.whiteStarTotal}★). Expected reroll avg: ${odds.expectedWhites} whites.`}
        >
          <span>More Whites</span>
          <strong>{formatPct(odds.moreWhitesPct)}</strong>
        </div>
      </div>
    </div>

    <div class="spark-details-box">
      <div class="spark-roll-row">
        <span class="spark-sub-label">Rolled</span>
        <div class="spark-chips">
          {#if odds.current.blue}
            <span
              class="spark-chip spark-chip--blue"
              title={chipTitle(odds.current.blue)}
            >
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
              <span>{odds.current.green.name}</span>
              <span class="spark-stars">{starsText(odds.current.green.stars)}</span>
            </span>
          {/if}
          {#each odds.current.whites.slice(0, 5) as white (`w-${white.id}`)}
            <span
              class="spark-chip spark-chip--white"
              title={chipTitle(white)}
            >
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
            {@const active = wantedBlueStats.has(idx)}
            <button
              type="button"
              class="filter-chip"
              class:is-active={active}
              class:is-blue={active}
              onclick={() => toggleBlueTarget(idx)}
              title={`${label}: ${statVal} (${statVal >= 1100 ? '10% 3★ tier' : statVal >= 600 ? '5% 3★ tier' : '0% 3★ tier'})`}
            >
              <span>{label}</span>
              <small>{statVal}</small>
            </button>
          {/each}
          {#if wantedBlueStats.size > 0 || wantedPinkKeys.size > 0}
            <button
              type="button"
              class="filter-clear-btn"
              onclick={clearTargets}
            >
              Any
            </button>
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
              class="filter-chip"
              class:is-active={active}
              class:is-pink={active}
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
          <span>{comparison.originalScore} pts · {comparison.original.whiteCount}W</span>
        </div>
        <div class="spark-chips">
          {#if comparison.original.blue}
            <span class="spark-chip spark-chip--blue">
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
              <span>{comparison.original.green.name}</span>
              <span class="spark-stars">{starsText(comparison.original.green.stars)}</span>
            </span>
          {/if}
          {#each comparison.original.whites.slice(0, 3) as white (`orig-w-${white.id}`)}
            <span
              class="spark-chip spark-chip--white"
              title={chipTitle(white)}
            >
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
          <span>{comparison.rerollScore} pts · {comparison.reroll.whiteCount}W</span>
        </div>
        <div class="spark-chips">
          {#if comparison.reroll.blue}
            <span class="spark-chip spark-chip--blue">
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
              <span>{comparison.reroll.green.name}</span>
              <span class="spark-stars">{starsText(comparison.reroll.green.stars)}</span>
            </span>
          {/if}
          {#each comparison.reroll.whites.slice(0, 3) as white (`rer-w-${white.id}`)}
            <span
              class="spark-chip spark-chip--white"
              title={chipTitle(white)}
            >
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
    border: 1px solid color-mix(in srgb, var(--stat-speed) 42%, var(--card-surface-border));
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

  .spark-kicker {
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--stat-speed) 18%, transparent);
    color: var(--stat-speed);
    font-size: 9.5px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    white-space: nowrap;
  }

  .spark-title-row strong {
    font-size: 12.5px;
    font-weight: 750;
    color: var(--color-text);
    white-space: nowrap;
  }

  .spark-controls {
    --segmented-compact-height: 24px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }

  .spark-body {
    display: grid;
    grid-template-columns: minmax(260px, 1.05fr) minmax(0, 1.35fr);
    gap: 7px;
    align-items: stretch;
  }

  :global([data-stage-layout='tall']) .spark-body {
    grid-template-columns: minmax(0, 1fr);
  }

  .spark-verdict-box,
  .spark-details-box {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 5px;
    padding: 6px 8px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    min-width: 0;
  }

  .spark-headline-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .spark-big-pct {
    font-size: 24px;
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
    gap: 2px;
    min-width: 0;
  }

  .spark-verdict-line {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }

  .verdict-badge {
    padding: 1px 6px;
    border-radius: var(--radius-xs);
    font-size: 9.5px;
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
    font-size: 11px;
    font-weight: 700;
    color: var(--color-text);
  }

  .spark-summary {
    font-size: 10px;
    color: var(--color-text-muted);
    line-height: 1.25;
  }

  .spark-kpi-row {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
  }

  .spark-kpi {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding: 3px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-1);
    font-variant-numeric: tabular-nums;
  }

  .spark-kpi span {
    font-size: 8.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .spark-kpi strong {
    font-size: 12px;
    font-weight: 800;
    color: var(--color-text);
    white-space: nowrap;
  }

  .spark-roll-row,
  .spark-filter-row {
    display: grid;
    grid-template-columns: 62px minmax(0, 1fr);
    align-items: center;
    gap: 6px;
  }

  .spark-sub-label {
    font-size: 9px;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.04em;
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
    border-color: color-mix(in srgb, var(--stat-speed) 50%, var(--border-subtle));
    background: color-mix(in srgb, var(--stat-speed) 14%, var(--surface-1));
    color: var(--stat-speed);
  }

  .spark-chip--pink {
    border-color: color-mix(in srgb, #ec4899 50%, var(--border-subtle));
    background: color-mix(in srgb, #ec4899 14%, var(--surface-1));
    color: #f472b6;
  }

  :global(:root[data-theme='light']) .spark-chip--pink {
    color: #be185d;
  }

  .spark-chip--green {
    border-color: color-mix(in srgb, var(--color-success) 50%, var(--border-subtle));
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

  .filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
    background: var(--surface-1);
    color: var(--color-text-muted);
    font-size: 10px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    white-space: nowrap;
  }

  .filter-chip small {
    font-size: 9px;
    opacity: 0.78;
  }

  .filter-chip:hover {
    color: var(--color-text);
    border-color: var(--border-secondary);
  }

  .filter-chip.is-active.is-blue {
    border-color: color-mix(in srgb, var(--stat-speed) 60%, var(--border-primary));
    background: color-mix(in srgb, var(--stat-speed) 18%, var(--surface-1));
    color: var(--stat-speed);
  }

  .filter-chip.is-active.is-pink {
    border-color: color-mix(in srgb, #ec4899 60%, var(--border-primary));
    background: color-mix(in srgb, #ec4899 18%, var(--surface-1));
    color: #f472b6;
  }

  :global(:root[data-theme='light']) .filter-chip.is-active.is-pink {
    color: #be185d;
  }

  .filter-clear-btn {
    padding: 1px 5px;
    border: 0;
    background: transparent;
    color: var(--color-text-muted);
    font-size: 9.5px;
    font-weight: 700;
    cursor: pointer;
    text-decoration: underline;
  }

  .spark-compare {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    padding: 5px 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    min-width: 0;
  }

  :global([data-stage-layout='tall']) .spark-compare {
    grid-template-columns: minmax(0, 1fr);
  }

  .compare-col {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 4px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-1);
    min-width: 0;
  }

  .compare-col.is-winner {
    border-color: color-mix(in srgb, var(--color-success) 55%, var(--border-primary));
    background: color-mix(in srgb, var(--color-success) 8%, var(--surface-1));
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
    font-size: 10.5px;
    font-weight: 700;
    color: var(--color-success);
  }
</style>
