<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import RankBadge from './RankBadge.svelte';
  import SkillChip from './SkillChip.svelte';
  import SkillPoints from './SkillPoints.svelte';
  import type { CareerSkillBadgeData } from '@/pages/companion/career/career-helper';
  import type {
    SpPlannerResult,
    SpPlannerSort,
    SpPlannerStrategy
  } from '@/pages/companion/career/career-planner';

  interface Props {
    plan: SpPlannerResult;
    learnedSkills: CareerSkillBadgeData[];
    hasFastLearner?: boolean;
    strategy: SpPlannerStrategy;
    sortBy: SpPlannerSort;
    onstrategychange: (next: SpPlannerStrategy) => void;
    onsortchange: (next: SpPlannerSort) => void;
    ontoggleskill: (skillId: number) => void;
    onresetoverrides: () => void;
    hasOverrides?: boolean;
    highlightedSkillIds?: ReadonlySet<number> | null;
  }

  let {
    plan,
    learnedSkills,
    hasFastLearner = false,
    strategy,
    sortBy,
    onstrategychange,
    onsortchange,
    ontoggleskill,
    onresetoverrides,
    hasOverrides = false,
    highlightedSkillIds = null
  }: Props = $props();

  const HINT_DISCOUNT_PCT = [0, 10, 20, 30, 35, 40] as const;

  const strategyOptions = [
    { value: 'rating', label: 'Rating', title: 'Maximize aptitude-weighted rating points' },
    { value: 'race', label: 'Her Race', title: 'Prioritize skills matching A/S aptitudes' },
    { value: 'gold', label: 'Gold', title: 'Prioritize gold & evolved upgrades' }
  ];

  const sortOptions = [
    { value: 'efficiency', label: 'pts/SP' },
    { value: 'cost', label: 'Cost' },
    { value: 'spark', label: 'Spark' }
  ];

  function totalDiscountPct(hintLevel: number): number {
    const clamped = Math.max(0, Math.min(5, Math.trunc(hintLevel)));
    return Math.min(50, (HINT_DISCOUNT_PCT[clamped] ?? 0) + (hasFastLearner ? 10 : 0));
  }

  let learnedChipsEl = $state<HTMLDivElement | null>(null);
  let learnedFadeLeft = $state(false);
  let learnedFadeRight = $state(false);

  function updateLearnedScrollFade(): void {
    const el = learnedChipsEl;
    if (!el) {
      learnedFadeLeft = false;
      learnedFadeRight = false;
      return;
    }
    learnedFadeLeft = el.scrollLeft > 2;
    learnedFadeRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
  }

  function handleLearnedWheel(event: WheelEvent): void {
    const el = learnedChipsEl;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      el.scrollLeft += event.deltaY;
      updateLearnedScrollFade();
    }
  }

  function nudgeLearnedScroll(dir: 1 | -1): void {
    const el = learnedChipsEl;
    if (!el) return;
    el.scrollBy({ left: dir * 140, behavior: 'smooth' });
  }

  $effect(() => {
    const el = learnedChipsEl;
    const sig = learnedSkills.map((s) => `${s.skillId}:${s.level}:${s.name}`).join('|');
    if (!el || !sig) {
      learnedFadeLeft = false;
      learnedFadeRight = false;
      return;
    }
    updateLearnedScrollFade();
    const raf = requestAnimationFrame(() => updateLearnedScrollFade());
    const ro = new ResizeObserver(() => updateLearnedScrollFade());
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  });
</script>

<section
  class="sp-card"
  aria-label="SP Knapsack Planner and skills"
>
  <header class="sp-head">
    <div class="sp-title-row">
      <div class="sp-title-wrap">
        <h3>SP Planner</h3>
        {#if hasFastLearner}
          <Badge tone="success">-10% FL</Badge>
        {/if}
      </div>
      <span class="sp-subtitle">Optimal skill buys (click row to Lock / Skip)</span>
    </div>

    <div class="sp-controls-row">
      <div class="sp-control-group">
        <span class="sp-kicker">Optimize</span>
        <SegmentedControl
          label="SP planner strategy"
          compact
          options={strategyOptions}
          value={strategy}
          onchange={(next) => onstrategychange(next as SpPlannerStrategy)}
        />
      </div>
      {#if plan.rows.length > 0}
        <div class="sp-control-group">
          <span class="sp-kicker">Sort</span>
          <SegmentedControl
            label="Sort offered skills"
            compact
            options={sortOptions}
            value={sortBy}
            onchange={(next) => onsortchange(next as SpPlannerSort)}
          />
        </div>
      {/if}
    </div>
  </header>

  <div class="sp-summary-strip">
    <div class="sp-rank-jump">
      <RankBadge
        score={plan.floorScore}
        size="xs"
      />
      <strong>{plan.floorScore.toLocaleString('en-US')}</strong>
      <span class="sp-arrow">→</span>
      <RankBadge
        score={plan.ceilingScore}
        size="xs"
      />
      <strong class="sp-ceiling">{plan.ceilingScore.toLocaleString('en-US')}</strong>
      {#if plan.gainedRating > 0}
        <span class="sp-gain">
          +{plan.gainedRating.toLocaleString('en-US')}
          {plan.estimatedFromBank ? 'est' : 'pts'}
        </span>
      {/if}
    </div>
    <div class="sp-budget-meta">
      {#if plan.rows.length > 0}
        <SkillPoints
          value={plan.spentSp}
          budget={plan.budget}
        />
        <span class="sp-picks-count">
          {plan.pickedCount}
          {plan.pickedCount === 1 ? 'pick' : 'picks'}
        </span>
      {:else}
        <SkillPoints value={plan.budget} />
      {/if}
      {#if plan.nextRank.nextRankLabel}
        <span class="sp-next-rank">
          +{plan.nextRank.pointsToNext.toLocaleString('en-US')} to {plan.nextRank.nextRankLabel}
        </span>
      {/if}
    </div>
  </div>

  {#if plan.rows.length > 0}
    <div class="sp-table-scroll">
      <table class="sp-table">
        <thead>
          <tr>
            <th
              scope="col"
              class="sp-col-pick"
            >
              Pick
            </th>
            <th
              scope="col"
              class="sp-col-name"
            >
              Offered Hint
            </th>
            <th
              scope="col"
              class="sp-col-cost"
            >
              Cost
            </th>
            <th
              scope="col"
              class="sp-col-pts"
            >
              +Pts
            </th>
            <th
              scope="col"
              class="sp-col-eff"
            >
              pts/SP
            </th>
            <th
              scope="col"
              class="sp-col-spark"
            >
              Spark
            </th>
          </tr>
        </thead>
        <tbody>
          {#each plan.rows as row (row.skillId)}
            {@const discount = totalDiscountPct(row.hintLevel)}
            <tr
              class:is-picked={row.recommended}
              class:is-avoided={row.avoided || row.ratingPoints <= 0}
              class:is-event-highlighted={Boolean(highlightedSkillIds?.has(row.skillId))}
              onclick={() => ontoggleskill(row.skillId)}
              title="Click to cycle: Auto -> Lock -> Skip"
            >
              <td class="sp-col-pick">
                <span
                  class="pick-pill"
                  class:pick-pill--lock={row.locked}
                  class:pick-pill--auto={row.recommended && !row.locked}
                  class:pick-pill--skip={row.avoided}
                >
                  {row.locked ? 'LOCK' : row.avoided ? 'SKIP' : row.recommended ? 'BUY' : '-'}
                </span>
              </td>
              <td class="sp-col-name">
                <SkillChip
                  name={row.name}
                  icon={row.icon}
                  level={row.hintLevel > 0 ? `H${row.hintLevel}` : undefined}
                  rarity={row.rarity}
                  compact
                />
              </td>
              <td class="sp-col-cost">
                <span class="sp-cost-cell">
                  {#if discount > 0 && row.spCost < row.baseCost}
                    <span class="sp-saving">
                      <span class="sp-discount">−{discount}%</span>
                      <s>{row.baseCost}</s>
                    </span>
                  {/if}
                  <SkillPoints value={row.spCost} />
                </span>
              </td>
              <td
                class="sp-num sp-col-pts"
                class:sp-pts={row.ratingPoints > 0}
                class:sp-pts--neg={row.ratingPoints < 0}
              >
                {row.ratingPoints > 0 ? `+${row.ratingPoints}` : row.ratingPoints}
              </td>
              <td class="sp-num sp-col-eff">{row.ptsPerSp.toFixed(2)}</td>
              <td class="sp-num sp-muted sp-col-spark">
                {row.sparkChancePct !== null ? `${row.sparkChancePct}%` : '-'}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if hasOverrides}
      <div class="sp-foot">
        <span>Manual overrides active</span>
        <button
          type="button"
          class="sp-reset-link"
          onclick={onresetoverrides}
        >
          Reset locks
        </button>
      </div>
    {/if}
  {:else}
    <p class="sp-empty-note">
      No skill hints offered yet. Optimal picks populate automatically as hints drop.
    </p>
  {/if}

  {#if learnedSkills.length > 0}
    <div class="sp-learned-strip">
      <span class="sp-learned-label">Learned ({learnedSkills.length})</span>
      <div
        class="sp-learned-wrap"
        class:has-fade-left={learnedFadeLeft}
        class:has-fade-right={learnedFadeRight}
      >
        {#if learnedFadeLeft}
          <button
            type="button"
            class="sp-learned-nudge sp-learned-nudge--left"
            aria-label="Scroll learned skills left"
            onclick={() => nudgeLearnedScroll(-1)}
          >
            ‹
          </button>
        {/if}
        <div
          class="sp-learned-chips"
          bind:this={learnedChipsEl}
          onscroll={updateLearnedScrollFade}
          onwheel={handleLearnedWheel}
          title="Scroll horizontally to inspect all learned skills"
        >
          {#each learnedSkills as skill, idx (`learned-${skill.skillId}-${idx}`)}
            <SkillChip
              name={skill.name}
              icon={skill.icon}
              level={skill.level > 1 ? `Lv.${skill.level}` : undefined}
              rarity={skill.rarity}
              compact
            />
          {/each}
        </div>
        {#if learnedFadeRight}
          <button
            type="button"
            class="sp-learned-nudge sp-learned-nudge--right"
            aria-label="Scroll learned skills right"
            onclick={() => nudgeLearnedScroll(1)}
          >
            ›
          </button>
        {/if}
      </div>
    </div>
  {/if}
</section>

<style>
  .sp-card {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px 9px;
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
    min-width: 0;
  }

  .sp-head {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .sp-title-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 6px;
  }

  .sp-title-wrap {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }

  .sp-title-wrap h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 750;
    white-space: nowrap;
  }

  .sp-subtitle {
    font-size: 10px;
    color: var(--color-text-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sp-controls-row {
    --segmented-compact-height: 22px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .sp-control-group {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }

  .sp-kicker {
    font-size: 9px;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-subtle);
    white-space: nowrap;
  }

  .sp-summary-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 4px 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }

  .sp-rank-jump {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    white-space: nowrap;
  }

  .sp-arrow {
    color: var(--color-text-muted);
  }

  .sp-ceiling {
    color: var(--color-success);
  }

  .sp-gain {
    color: var(--color-success);
    font-weight: 700;
  }

  .sp-budget-meta {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    line-height: 1;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .sp-picks-count {
    font-size: 10px;
    color: var(--color-text-muted);
  }

  .sp-next-rank {
    color: var(--color-text);
    font-weight: 650;
  }

  .sp-table-scroll {
    max-height: 168px;
    overflow-y: auto;
    overflow-x: hidden;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-1);
  }

  .sp-table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
  }

  .sp-table th,
  .sp-table td {
    padding: 2px 4px;
    border-bottom: 1px solid var(--border-subtle);
    text-align: right;
    vertical-align: middle;
    white-space: nowrap;
  }

  .sp-table thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--surface-2);
    color: var(--color-text-muted);
    font-size: 9.5px;
    font-weight: 700;
  }

  .sp-table tbody tr {
    cursor: pointer;
  }

  .sp-table tbody tr:hover {
    background: var(--surface-2);
  }

  .sp-table tbody tr.is-picked {
    background: color-mix(in srgb, var(--color-success) 9%, transparent);
  }

  .sp-table tbody tr.is-avoided {
    opacity: 0.45;
  }

  .sp-table tbody tr.is-event-highlighted td {
    background: color-mix(in srgb, var(--stat-speed) 18%, var(--surface-2));
    box-shadow:
      inset 0 1px 0 color-mix(in srgb, var(--stat-speed) 55%, transparent),
      inset 0 -1px 0 color-mix(in srgb, var(--stat-speed) 55%, transparent);
  }

  .sp-table tbody tr:last-child td {
    border-bottom: 0;
  }

  .sp-col-pick {
    width: 34px;
    text-align: center !important;
  }

  .sp-col-name {
    text-align: left !important;
    overflow: hidden;
  }

  .sp-col-name :global(.skill-chip),
  .sp-learned-chips :global(.skill-chip) {
    max-width: 100%;
    min-height: 19px;
    font-size: 10px;
  }

  .sp-col-name :global(.skill-chip img),
  .sp-learned-chips :global(.skill-chip img) {
    width: 18px;
    height: 18px;
  }

  .sp-col-name :global(.skill-chip .skill-body),
  .sp-learned-chips :global(.skill-chip .skill-body) {
    min-height: 19px;
    align-items: center;
    padding: 1px 5px;
    gap: 4px;
  }

  .sp-col-name :global(.skill-chip .skill-level),
  .sp-learned-chips :global(.skill-chip .skill-level) {
    font-size: 8.5px;
    padding-left: 3px;
  }

  .sp-col-cost {
    width: 96px;
    text-align: right !important;
  }

  .sp-col-pts {
    width: 38px;
  }

  .sp-col-eff {
    width: 38px;
  }

  .sp-col-spark {
    width: 34px;
  }

  .sp-cost-cell {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 3px;
    line-height: 1;
  }

  .sp-saving {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    font-size: 9.5px;
    line-height: 1;
  }

  .sp-discount {
    color: var(--color-success);
    font-weight: 750;
  }

  .sp-saving s {
    color: var(--color-text-subtle);
  }

  .pick-pill {
    display: inline-block;
    min-width: 28px;
    padding: 1px 4px;
    border-radius: var(--radius-xs);
    font-size: 8.5px;
    font-weight: 800;
    line-height: 1.2;
    text-align: center;
    color: var(--color-text-subtle);
  }

  .pick-pill--auto {
    background: color-mix(in srgb, var(--color-success) 18%, transparent);
    color: var(--color-success);
  }

  .pick-pill--lock {
    background: color-mix(in srgb, var(--stat-speed) 20%, transparent);
    color: var(--stat-speed);
  }

  .pick-pill--skip {
    background: var(--surface-3);
    color: var(--color-text-muted);
  }

  .sp-pts {
    color: var(--color-success);
    font-weight: 700;
  }

  .sp-pts--neg {
    color: var(--color-danger);
    font-weight: 700;
  }

  .sp-muted {
    color: var(--color-text-muted);
  }

  .sp-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 10px;
    color: var(--color-text-muted);
  }

  .sp-reset-link {
    border: 0;
    background: transparent;
    color: var(--stat-speed);
    font-size: 10px;
    font-weight: 700;
    cursor: pointer;
    padding: 0;
  }

  .sp-empty-note {
    margin: 0;
    font-size: 11px;
    color: var(--color-text-muted);
    line-height: 1.35;
  }

  .sp-learned-strip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-top: 4px;
    border-top: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .sp-learned-label {
    font-size: 9px;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-muted);
    white-space: nowrap;
    flex: none;
  }

  .sp-learned-wrap {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
    flex: 1 1 auto;
  }

  .sp-learned-chips {
    display: flex;
    flex-wrap: nowrap;
    align-items: center;
    gap: 4px;
    min-width: 0;
    flex: 1 1 auto;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .sp-learned-wrap.has-fade-right .sp-learned-chips {
    mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 26px), transparent 100%);
    -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 26px), transparent 100%);
  }

  .sp-learned-wrap.has-fade-left .sp-learned-chips {
    mask-image: linear-gradient(to right, transparent 0, #000 22px, #000 100%);
    -webkit-mask-image: linear-gradient(to right, transparent 0, #000 22px, #000 100%);
  }

  .sp-learned-wrap.has-fade-left.has-fade-right .sp-learned-chips {
    mask-image: linear-gradient(
      to right,
      transparent 0,
      #000 22px,
      #000 calc(100% - 26px),
      transparent 100%
    );
    -webkit-mask-image: linear-gradient(
      to right,
      transparent 0,
      #000 22px,
      #000 calc(100% - 26px),
      transparent 100%
    );
  }

  .sp-learned-nudge {
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    width: 16px;
    height: 16px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 1px solid var(--border-subtle);
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--color-text-muted);
    font-size: 11px;
    line-height: 1;
    cursor: pointer;
    z-index: 2;
  }

  .sp-learned-nudge--left {
    left: 0;
  }

  .sp-learned-nudge--right {
    right: 0;
  }

  .sp-learned-nudge:hover {
    color: var(--color-text);
    background: var(--surface-3);
  }

  .sp-learned-chips :global(.skill-chip) {
    flex: none;
  }
</style>
