<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { InspirationRollEvaluation } from '@/pages/companion/career/career-sparks';
  import AptitudeGrade from './AptitudeGrade.svelte';
  import SkillChip from './SkillChip.svelte';
  import { CAREER_STAT_KEYS, CAREER_STAT_LABELS } from './career-types';

  interface Props {
    evaluation: InspirationRollEvaluation;
    availableTurns?: readonly number[];
    selectedTurn?: number;
    onselectturn?: (turn: number) => void;
    ondismiss?: () => void;
  }

  let { evaluation, availableTurns = [], selectedTurn, onselectturn, ondismiss }: Props = $props();

  const verdictTone = $derived<'success' | 'accent' | 'warning' | 'neutral'>(
    evaluation.verdict === 'high'
      ? 'success'
      : evaluation.verdict === 'solid'
        ? 'accent'
        : evaluation.verdict === 'average'
          ? 'warning'
          : 'neutral'
  );

  const turnOptions = $derived(
    availableTurns.map((t) => ({
      value: String(t),
      label: t >= 50 ? `T${t} Senior` : `T${t} Classic`
    }))
  );
</script>

<section
  class="insp-card"
  data-companion-overlay
  aria-label="Inspiration roll quality"
>
  <header class="insp-head">
    <div class="insp-title-group">
      <h3>{evaluation.phaseLabel}</h3>
      <span class="insp-turn-tag">T{evaluation.turn}</span>
      <Badge tone={verdictTone}>{evaluation.verdictLabel}</Badge>
      <span
        class="insp-summary-copy"
        title={evaluation.summaryLine}
      >
        {evaluation.summaryLine}
      </span>
    </div>

    <div class="insp-controls">
      {#if turnOptions.length > 1 && onselectturn}
        <SegmentedControl
          label="Inspiration year"
          compact
          options={turnOptions}
          value={String(selectedTurn ?? evaluation.turn)}
          onchange={(next) => onselectturn?.(Number(next))}
        />
      {/if}
      {#if ondismiss}
        <IconButton
          icon="close"
          size="sm"
          label="Dismiss inspiration card"
          onclick={ondismiss}
        />
      {/if}
    </div>
  </header>

  <div class="insp-body">
    {#if evaluation.hasStatDiff || evaluation.aptitudeUpgrades.length > 0}
      <div class="insp-gains-band">
        {#if evaluation.hasStatDiff}
          <div
            class="insp-stats-strip"
            aria-label="Stat gains from inspiration"
          >
            {#each CAREER_STAT_KEYS as statKey, idx (statKey)}
              {@const gain = evaluation.statGains[idx] ?? 0}
              <span
                class="insp-stat-cell"
                class:is-zero={gain === 0}
                title={`${CAREER_STAT_LABELS[statKey].full}: +${gain}`}
              >
                <img
                  src={statIcon(statKey)}
                  alt=""
                  width="12"
                  height="12"
                  decoding="async"
                />
                <span>{CAREER_STAT_LABELS[statKey].short}</span>
                <strong>{gain > 0 ? `+${gain}` : '0'}</strong>
              </span>
            {/each}
            <span class="insp-stat-total">
              Total <strong>+{evaluation.totalStatGain}</strong>
            </span>
          </div>
        {/if}

        {#if evaluation.aptitudeUpgrades.length > 0}
          <div
            class="insp-apt-list"
            aria-label="Aptitude upgrades"
          >
            {#each evaluation.aptitudeUpgrades as up (`${up.category}-${up.label}`)}
              <span
                class="insp-apt-item"
                class:is-s={up.isS}
              >
                <span class="insp-apt-name">{up.label}</span>
                <AptitudeGrade
                  grade={up.fromGrade}
                  size="xs"
                />
                <span class="insp-arrow">to</span>
                <AptitudeGrade
                  grade={up.toGrade}
                  size="xs"
                />
              </span>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    {#if evaluation.hintGains.length > 0}
      <div class="insp-row">
        <span class="insp-row-label">
          Hints
          {#if evaluation.totalSpSaved > 0}
            <strong class="insp-sp-saved">-{evaluation.totalSpSaved} SP</strong>
          {/if}
        </span>
        <div class="insp-chip-list insp-hint-chips">
          {#each evaluation.hintGains as hint (hint.skillId)}
            <span
              class="insp-hint-pill"
              title={`${hint.name}: Lv.${hint.beforeLevel} to Lv.${hint.afterLevel}${hint.spSaved > 0 ? ` (-${hint.spSaved} SP)` : ''}`}
            >
              <SkillChip
                name={hint.name}
                icon={hint.icon}
                rarity={hint.rarity}
                variant="row"
              />
              <span class="insp-hint-delta">
                Lv.{hint.beforeLevel} to Lv.{hint.afterLevel}
              </span>
              {#if hint.spSaved > 0}
                <span class="insp-hint-sp">-{hint.spSaved}</span>
              {/if}
            </span>
          {/each}
        </div>
      </div>
    {/if}

    {#if evaluation.proccedSparks.length > 0}
      <div class="insp-row">
        <span class="insp-row-label">
          Procced ({evaluation.proccedSparks.length})
        </span>
        <div class="insp-chip-list">
          {#each evaluation.proccedSparks as spark, idx (`${spark.id}-${idx}`)}
            <SparkItem
              name={spark.name}
              level={spark.stars}
              tone={spark.color}
              compact
            />
          {/each}
        </div>
      </div>
    {/if}

    {#if !evaluation.hasStatDiff && evaluation.aptitudeUpgrades.length === 0 && evaluation.hintGains.length === 0 && evaluation.proccedSparks.length === 0}
      <p class="insp-empty">No inspiration gains recorded for this turn.</p>
    {/if}
  </div>
</section>

<style>
  .insp-card {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
    min-width: 0;
    overflow: hidden;
  }

  .insp-head {
    --control-height: var(--companion-control-height);
    --segmented-compact-height: var(--companion-control-height);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 32px;
    padding: 4px 10px;
    border-bottom: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .insp-title-group {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
  }

  .insp-title-group h3 {
    margin: 0;
    font-size: var(--font-sm);
    font-weight: 750;
    color: var(--color-text);
    white-space: nowrap;
    flex: none;
  }

  .insp-turn-tag {
    font-size: var(--font-xs);
    font-weight: 750;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex: none;
  }

  .insp-title-group :global(.badge) {
    min-height: 20px;
    padding: 2px 7px;
    font-size: var(--font-xs);
    flex: none;
  }

  .insp-summary-copy {
    font-size: var(--font-sm);
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .insp-controls {
    --segmented-compact-height: var(--companion-control-height);
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    margin-left: auto;
  }

  .insp-controls :global(.icon-button--sm) {
    width: 24px;
    height: 24px;
  }

  .insp-body {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .insp-gains-band {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 12px;
    padding: 6px 10px;
    border-bottom: 1px solid var(--border-subtle);
    font-variant-numeric: tabular-nums;
  }

  .insp-stats-strip {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 10px;
  }

  .insp-stat-cell {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-size: var(--font-sm);
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .insp-stat-cell img {
    width: 12px;
    height: 12px;
    object-fit: contain;
    flex: none;
  }

  .insp-stat-cell strong {
    color: #4ade80;
    font-weight: 800;
  }

  :global(:root[data-theme='light']) .insp-stat-cell strong {
    color: #15803d;
  }

  .insp-stat-cell.is-zero {
    opacity: 0.55;
  }

  .insp-stat-cell.is-zero strong {
    color: var(--color-text-muted);
    font-weight: 600;
  }

  .insp-stat-total {
    padding-left: 8px;
    border-left: 1px solid var(--border-subtle);
    font-size: var(--font-sm);
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .insp-stat-total strong {
    color: var(--color-text);
    font-weight: 800;
  }

  .insp-apt-list {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .insp-apt-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 6px;
    border-radius: var(--radius-xs);
    background: var(--surface-2);
    font-size: var(--font-sm);
    font-weight: 700;
    color: var(--color-text);
  }

  .insp-apt-item.is-s {
    background: var(--color-accent-soft);
  }

  .insp-apt-name {
    white-space: nowrap;
  }

  .insp-arrow {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--color-text-subtle);
  }

  .insp-row {
    display: grid;
    grid-template-columns: 92px minmax(0, 1fr);
    align-items: start;
    gap: 8px;
    padding: 6px 10px;
  }

  .insp-row + .insp-row {
    border-top: 1px solid var(--border-subtle);
  }

  :global([data-stage-layout='tall']) .insp-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }

  .insp-row-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 20px;
    font-size: var(--font-xs);
    font-weight: 750;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .insp-sp-saved {
    color: var(--accent-success);
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  .insp-chip-list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .insp-hint-chips {
    --skill-row-height: var(--companion-row-height);
    --skill-row-icon: 15px;
    --skill-row-gap: 4px;
    --skill-row-pad-left: 6px;
    --skill-row-pad-right: 4px;
    --skill-row-font-size: var(--font-sm);
  }

  .insp-hint-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 6px 2px 3px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
    background: var(--surface-2);
    font-size: var(--font-xs);
    font-variant-numeric: tabular-nums;
    max-width: 100%;
  }

  .insp-hint-delta {
    font-weight: 700;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .insp-hint-sp {
    font-weight: 800;
    color: var(--accent-success);
    white-space: nowrap;
  }

  .insp-empty {
    margin: 0;
    padding: 8px 10px;
    font-size: var(--font-sm);
    color: var(--color-text-muted);
  }
</style>
