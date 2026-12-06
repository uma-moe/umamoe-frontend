<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import BondMeter from './BondMeter.svelte';
  import { CAREER_STAT_KEYS, CAREER_STAT_LABELS, type ScenarioTrackerData } from './career-types';

  interface Props {
    tracker: ScenarioTrackerData;
  }

  let { tracker }: Props = $props();

  let failedSpriteUrls = $state.raw<Set<string>>(new Set());
  let ownedStripEl = $state<HTMLDivElement | null>(null);
  let ownedFadeLeft = $state(false);
  let ownedFadeRight = $state(false);

  function markSpriteFailed(url: string): void {
    if (failedSpriteUrls.has(url)) return;
    const next = new Set(failedSpriteUrls);
    next.add(url);
    failedSpriteUrls = next;
  }

  function updateOwnedScrollFade(): void {
    const el = ownedStripEl;
    if (!el) {
      ownedFadeLeft = false;
      ownedFadeRight = false;
      return;
    }
    ownedFadeLeft = el.scrollLeft > 2;
    ownedFadeRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
  }

  function handleOwnedWheel(event: WheelEvent): void {
    const el = ownedStripEl;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
      event.preventDefault();
      el.scrollLeft += event.deltaY;
      updateOwnedScrollFade();
    }
  }

  function nudgeOwnedScroll(dir: 1 | -1): void {
    const el = ownedStripEl;
    if (!el) return;
    el.scrollBy({ left: dir * 140, behavior: 'smooth' });
  }

  $effect(() => {
    const el = ownedStripEl;
    const sig =
      tracker.kind === 'trackblazer'
        ? tracker.owned.map((o) => `${o.itemId}:${o.count}:${o.name}`).join('|')
        : '';
    if (!el || !sig) {
      ownedFadeLeft = false;
      ownedFadeRight = false;
      return;
    }
    updateOwnedScrollFade();
    const raf = requestAnimationFrame(() => updateOwnedScrollFade());
    const ro = new ResizeObserver(() => updateOwnedScrollFade());
    ro.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  });

  function worthTone(worth: string | null): 'success' | 'accent' | 'warning' | 'neutral' {
    if (!worth) return 'neutral';
    const upper = worth.toUpperCase();
    if (upper.startsWith('S') || upper === 'MUSTBUY' || upper === 'HIGH') return 'success';
    if (upper.startsWith('A') || upper === 'GOOD') return 'accent';
    if (upper.startsWith('B') || upper === 'OK') return 'warning';
    return 'neutral';
  }
</script>

<section
  class="scenario-card"
  aria-label="Scenario tracker"
>
  {#if tracker.kind === 'ura'}
    <header class="scenario-head">
      <div class="scenario-title-group">
        <span class="scenario-kicker">Scenario</span>
        <h3>URA Finale</h3>
      </div>
      <div class="scenario-pills">
        {#if tracker.totalGoals > 0}
          <Badge tone="neutral">Goals {tracker.completedGoals}/{tracker.totalGoals}</Badge>
        {/if}
        {#if tracker.happyMeekPresent}
          <span class="scenario-info-pill">
            Happy Meek{tracker.happyMeekFacility ? ` @ ${tracker.happyMeekFacility}` : ''}
          </span>
        {/if}
      </div>
    </header>

    <div class="ura-akikawa">
      <div class="ura-akikawa-head">
        <span>Director Akikawa (Unique Lv↑ target)</span>
        <strong class:tone-ok={tracker.akikawaBond >= tracker.akikawaTarget}>
          {tracker.akikawaBond}/{tracker.akikawaTarget}
        </strong>
      </div>
      <BondMeter
        value={tracker.akikawaBond}
        cutoff={tracker.akikawaTarget}
        compact
        hideValue
      />
    </div>

    <div class="ura-fac-grid">
      {#each CAREER_STAT_KEYS as key, idx (key)}
        {@const lv = tracker.facilityLevels[idx] ?? 1}
        <div class="ura-fac-cell">
          <img
            src={statIcon(key)}
            alt=""
            decoding="async"
          />
          <span>{CAREER_STAT_LABELS[key].short}</span>
          <strong>Lv.{lv}</strong>
        </div>
      {/each}
    </div>
  {:else if tracker.kind === 'aoharu'}
    <header class="scenario-head">
      <div class="scenario-title-group">
        <span class="scenario-kicker">Scenario</span>
        <h3>Unity Cup</h3>
      </div>
      <div class="scenario-pills">
        {#if tracker.teamRank}
          <span class="scenario-info-pill">Rank {tracker.teamRank}</span>
        {/if}
        {#if tracker.turnsUntilCup !== null}
          <Badge tone={tracker.turnsUntilCup <= 2 ? 'warning' : 'neutral'}>
            Cup in {tracker.turnsUntilCup}t
          </Badge>
        {/if}
      </div>
    </header>
    <div class="metric-grid">
      <div class="metric-cell">
        <span>Spirit Bursts Ready</span>
        <strong>{tracker.spiritExplosionCount}</strong>
      </div>
      <div class="metric-cell">
        <span>Spirit Trainings</span>
        <strong>{tracker.spiritTrainingCount}</strong>
      </div>
      {#if tracker.nextCupTurn}
        <div class="metric-cell">
          <span>Next Match</span>
          <strong>Turn {tracker.nextCupTurn}</strong>
        </div>
      {/if}
    </div>
  {:else if tracker.kind === 'trackblazer'}
    <header class="scenario-head">
      <div class="scenario-title-group">
        <span class="scenario-kicker">Scenario</span>
        <h3>Trackblazer Shop</h3>
      </div>
      <div class="scenario-pills">
        <span class="scenario-info-pill">{tracker.coins.toLocaleString('en-US')} coins</span>
        <Badge tone="neutral">{tracker.winPoints.toLocaleString('en-US')} pts</Badge>
      </div>
    </header>

    {#if tracker.items.length > 0}
      <div class="shop-list">
        {#each tracker.items as item, idx (`${item.itemId}-${item.turnsLeft}-${idx}`)}
          <div class="shop-row">
            <div class="shop-info">
              <strong>{item.name}</strong>
              {#if item.effect}
                <span>{item.effect}</span>
              {/if}
            </div>
            <div class="shop-meta">
              {#if item.worth}
                <Badge tone={worthTone(item.worth)}>{item.worth}</Badge>
              {/if}
              <span class="shop-price">{item.coins}c</span>
              <span class="shop-turns">{item.turnsLeft}t</span>
            </div>
          </div>
        {/each}
      </div>
    {:else}
      <p class="scenario-muted">Open the Trackblazer shop in game to refresh current lineup.</p>
    {/if}

    {#if tracker.owned.length > 0}
      <div
        class="owned-strip-wrap"
        class:has-fade-left={ownedFadeLeft}
        class:has-fade-right={ownedFadeRight}
      >
        {#if ownedFadeLeft}
          <button
            type="button"
            class="strip-nudge strip-nudge--left"
            aria-label="Scroll owned items left"
            onclick={() => nudgeOwnedScroll(-1)}
          >
            ‹
          </button>
        {/if}
        <div
          class="owned-strip"
          bind:this={ownedStripEl}
          onscroll={updateOwnedScrollFade}
          onwheel={handleOwnedWheel}
          title="Scroll horizontally to see all owned items"
        >
          {#each tracker.owned as owned, idx (`${owned.itemId}-${idx}`)}
            <span class="owned-chip">{owned.name} x{owned.count}</span>
          {/each}
        </div>
        {#if ownedFadeRight}
          <button
            type="button"
            class="strip-nudge strip-nudge--right"
            aria-label="Scroll owned items right"
            onclick={() => nudgeOwnedScroll(1)}
          >
            ›
          </button>
        {/if}
      </div>
    {/if}
  {:else if tracker.kind === 'grand_masters'}
    <header class="scenario-head">
      <div class="scenario-title-group">
        <span class="scenario-kicker">Scenario</span>
        <h3>Grandmasters Fragments</h3>
      </div>
      {#if tracker.readyToAbsorb}
        <Badge tone="success">Ready to absorb</Badge>
      {:else if tracker.activeEffectLabel}
        <span class="scenario-info-pill">{tracker.activeEffectLabel}</span>
      {/if}
    </header>

    <div
      class="gm-tray"
      role="list"
      aria-label="Spirit fragment slots"
    >
      {#each tracker.fragments as slot (slot.index)}
        <div
          class="gm-slot"
          class:gm-slot--art={Boolean(slot.image && !failedSpriteUrls.has(slot.image))}
          role="listitem"
          title={slot.label}
        >
          {#if slot.image && !failedSpriteUrls.has(slot.image)}
            <img
              class="gm-sprite"
              src={slot.image}
              alt=""
              decoding="async"
              onerror={() => markSpriteFailed(slot.image!)}
            />
          {:else}
            <span class={`gm-dot gm-dot--${slot.color}`}></span>
          {/if}
          <small>{slot.index + 1}</small>
        </div>
      {/each}
    </div>

    <div class="gm-levels">
      <div class="gm-level">
        {#if tracker.goddessImages?.red && !failedSpriteUrls.has(tracker.goddessImages.red)}
          <img
            class="gm-goddess-icon"
            src={tracker.goddessImages.red}
            alt=""
            decoding="async"
            onerror={() => markSpriteFailed(tracker.goddessImages!.red!)}
          />
        {:else}
          <span class="gm-dot gm-dot--red"></span>
        {/if}
        <span>Darley</span>
        <strong>Lv.{tracker.goddessLevels.red}</strong>
      </div>
      <div class="gm-level">
        {#if tracker.goddessImages?.blue && !failedSpriteUrls.has(tracker.goddessImages.blue)}
          <img
            class="gm-goddess-icon"
            src={tracker.goddessImages.blue}
            alt=""
            decoding="async"
            onerror={() => markSpriteFailed(tracker.goddessImages!.blue!)}
          />
        {:else}
          <span class="gm-dot gm-dot--blue"></span>
        {/if}
        <span>Godolphin</span>
        <strong>Lv.{tracker.goddessLevels.blue}</strong>
      </div>
      <div class="gm-level">
        {#if tracker.goddessImages?.yellow && !failedSpriteUrls.has(tracker.goddessImages.yellow)}
          <img
            class="gm-goddess-icon"
            src={tracker.goddessImages.yellow}
            alt=""
            decoding="async"
            onerror={() => markSpriteFailed(tracker.goddessImages!.yellow!)}
          />
        {:else}
          <span class="gm-dot gm-dot--yellow"></span>
        {/if}
        <span>Byerley</span>
        <strong>Lv.{tracker.goddessLevels.yellow}</strong>
      </div>
    </div>
  {:else if tracker.kind === 'grand_live'}
    <header class="scenario-head">
      <div class="scenario-title-group">
        <span class="scenario-kicker">Scenario</span>
        <h3>Grand Live Tokens</h3>
      </div>
      <div class="scenario-pills">
        {#if tracker.nextSongLabel}
          <span class="scenario-info-pill">{tracker.nextSongLabel}</span>
        {:else if tracker.ownedSongsCount > 0}
          <Badge tone="neutral">{tracker.ownedSongsCount} songs</Badge>
        {/if}
        {#if tracker.nextConcertTurn}
          <Badge tone="neutral">Live T{tracker.nextConcertTurn}</Badge>
        {/if}
      </div>
    </header>

    <div class="gl-tokens">
      {#each tracker.tokens as token (token.key)}
        {@const pct =
          token.cap > 0 ? Math.min(100, Math.round((token.value / token.cap) * 100)) : 0}
        <div class="gl-token">
          <div class="gl-token-head">
            <span>{token.label}</span>
            <strong>{token.value}/{token.cap}</strong>
          </div>
          <div class="gl-bar">
            <span
              class={`gl-fill gl-fill--${token.key}`}
              style:width={`${pct}%`}
            ></span>
          </div>
        </div>
      {/each}
    </div>
  {:else if tracker.kind === 'project_larc'}
    <header class="scenario-head">
      <div class="scenario-title-group">
        <span class="scenario-kicker">Scenario</span>
        <h3>Project L'Arc</h3>
      </div>
      {#if tracker.ssMatchReady}
        <Badge tone="success">SS Match Ready</Badge>
      {/if}
    </header>
    <div class="metric-grid">
      <div class="metric-cell">
        <span>Aptitude Pts</span>
        <strong>{tracker.aptitudePoints.toLocaleString('en-US')}</strong>
      </div>
      <div class="metric-cell">
        <span>Star Gauge</span>
        <div class="star-pips">
          {#each [1, 2, 3, 4, 5] as idx (idx)}
            <span
              class="star-pip"
              class:is-filled={idx <= tracker.starGauge}
            ></span>
          {/each}
          <strong>{tracker.starGauge}/5</strong>
        </div>
      </div>
      {#if tracker.expectationGauge !== null}
        <div class="metric-cell">
          <span>Expectation</span>
          <strong>
            {Number.isInteger(tracker.expectationGauge)
              ? tracker.expectationGauge
              : tracker.expectationGauge.toFixed(1)}%
          </strong>
        </div>
      {/if}
    </div>
  {:else if tracker.kind === 'uaf'}
    <header class="scenario-head">
      <div class="scenario-title-group">
        <span class="scenario-kicker">Scenario</span>
        <h3>U.A.F. Genres</h3>
      </div>
      <div class="scenario-pills">
        {#if tracker.targetRank}
          <Badge tone="neutral">Target {tracker.targetRank}</Badge>
        {/if}
        {#if tracker.heatCount > 0}
          <Badge tone="warning">Heat x{tracker.heatCount}</Badge>
        {/if}
      </div>
    </header>
    <div class="metric-grid">
      <div class="metric-cell">
        <span class="uaf-blue">Sphere (Blue)</span>
        <strong>Lv.{tracker.blueLevel}</strong>
      </div>
      <div class="metric-cell">
        <span class="uaf-red">Fight (Red)</span>
        <strong>Lv.{tracker.redLevel}</strong>
      </div>
      <div class="metric-cell">
        <span class="uaf-yellow">Field (Yellow)</span>
        <strong>Lv.{tracker.yellowLevel}</strong>
      </div>
    </div>
    {#if tracker.sports && tracker.sports.length > 0}
      <div
        class="uaf-grid-head"
        aria-hidden="true"
      >
        {#each CAREER_STAT_KEYS as key (key)}
          <span>{CAREER_STAT_LABELS[key].short}</span>
        {/each}
      </div>
      <div
        class="uaf-grid"
        aria-label="UAF sport ranks"
      >
        {#each tracker.sports as sport, idx (`${sport.color}-${sport.facilityIndex}-${idx}`)}
          <span
            class={`uaf-cell uaf-cell--${sport.color}`}
            class:is-met={tracker.targetRank != null && sport.rank >= tracker.targetRank}
            title={`${sport.color} ${CAREER_STAT_LABELS[CAREER_STAT_KEYS[sport.facilityIndex] ?? 'speed'].full}: Lv.${sport.rank}`}
          >
            {sport.rank}
          </span>
        {/each}
      </div>
    {/if}
  {:else}
    <header class="scenario-head">
      <div class="scenario-title-group">
        <span class="scenario-kicker">Scenario</span>
        <h3>{tracker.scenarioName}</h3>
      </div>
    </header>
    <div class="metric-grid">
      {#each tracker.metrics as metric (metric.label)}
        <div class="metric-cell">
          <span>{metric.label}</span>
          <strong>{metric.value}</strong>
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .scenario-card {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 7px 9px;
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
  }

  .scenario-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .scenario-title-group {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .scenario-kicker {
    padding: 1px 5px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: 9px;
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    flex: none;
  }

  .scenario-head h3 {
    margin: 0;
    font-size: 12px;
    font-weight: 750;
    white-space: nowrap;
  }

  .scenario-pills {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }

  .scenario-info-pill {
    display: inline-flex;
    align-items: center;
    padding: 2px 7px;
    border: 1px solid color-mix(in srgb, var(--stat-speed) 42%, var(--border-subtle));
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--stat-speed) 14%, var(--surface-2));
    color: var(--stat-speed);
    font-size: 10px;
    font-weight: 700;
    line-height: 1.25;
    white-space: nowrap;
  }

  .scenario-muted {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--font-xs);
  }

  .ura-akikawa {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 4px 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
  }

  .ura-akikawa-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 10px;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .ura-akikawa-head strong {
    color: var(--color-text);
    font-size: 11px;
  }

  .ura-akikawa-head strong.tone-ok {
    color: var(--color-success);
  }

  .ura-fac-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 4px;
  }

  .ura-fac-cell {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 3px 4px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: 10px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .ura-fac-cell img {
    width: 12px;
    height: 12px;
    object-fit: contain;
    flex: none;
  }

  .ura-fac-cell span {
    font-size: 9px;
    color: var(--color-text-muted);
    font-weight: 700;
  }

  .ura-fac-cell strong {
    font-size: 10px;
    color: var(--color-text);
  }

  .shop-list {
    display: flex;
    flex-direction: column;
    gap: 3px;
    max-height: 112px;
    overflow-y: auto;
    padding-right: 2px;
  }

  .shop-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 3px 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    flex: none;
  }

  .shop-info {
    min-width: 0;
    display: flex;
    align-items: baseline;
    gap: 5px;
  }

  .shop-info strong {
    font-size: 11px;
    white-space: nowrap;
    flex: none;
  }

  .shop-info span {
    font-size: 10px;
    color: var(--color-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .shop-meta {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .shop-price {
    font-weight: 700;
  }

  .shop-turns {
    color: var(--color-text-muted);
  }

  .owned-strip-wrap {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
  }

  .owned-strip {
    display: flex;
    flex-wrap: nowrap;
    gap: 4px;
    min-width: 0;
    flex: 1 1 auto;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .owned-strip-wrap.has-fade-right .owned-strip {
    mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 26px), transparent 100%);
    -webkit-mask-image: linear-gradient(to right, #000 0, #000 calc(100% - 26px), transparent 100%);
  }

  .owned-strip-wrap.has-fade-left .owned-strip {
    mask-image: linear-gradient(to right, transparent 0, #000 22px, #000 100%);
    -webkit-mask-image: linear-gradient(to right, transparent 0, #000 22px, #000 100%);
  }

  .owned-strip-wrap.has-fade-left.has-fade-right .owned-strip {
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

  .strip-nudge {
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

  .strip-nudge--left {
    left: 0;
  }

  .strip-nudge--right {
    right: 0;
  }

  .strip-nudge:hover {
    color: var(--color-text);
    background: var(--surface-3);
  }

  .owned-chip {
    padding: 1px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-pill);
    background: var(--surface-2);
    font-size: 10px;
    font-weight: 650;
    white-space: nowrap;
    flex: none;
  }

  .gm-tray {
    display: grid;
    grid-template-columns: repeat(8, minmax(0, 1fr));
    gap: 4px;
  }

  .gm-slot {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    padding: 5px 2px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .gm-slot--art {
    padding: 3px 2px;
  }

  .gm-sprite {
    width: 20px;
    height: 20px;
    object-fit: contain;
    display: block;
    flex: none;
  }

  .gm-goddess-icon {
    width: 15px;
    height: 15px;
    object-fit: contain;
    display: block;
    flex: none;
  }

  .gm-slot small {
    font-size: 9px;
    color: var(--color-text-subtle);
    font-variant-numeric: tabular-nums;
  }

  .gm-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }

  .gm-dot--red {
    background: #ef4444;
  }

  .gm-dot--blue {
    background: #38bdf8;
  }

  .gm-dot--yellow {
    background: #facc15;
  }

  .gm-dot--empty {
    background: var(--surface-3);
  }

  .gm-levels {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
  }

  .gm-level {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    overflow: hidden;
    padding: 5px 7px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
    font-size: var(--font-xs);
    white-space: nowrap;
  }

  .gm-level span:not(.gm-dot) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gm-level strong {
    margin-left: auto;
    flex: none;
    font-variant-numeric: tabular-nums;
  }

  .gl-tokens {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 5px;
  }

  .gl-token {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 5px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: var(--surface-2);
  }

  .gl-token-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 3px;
    font-size: 10px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .gl-token-head span {
    color: var(--color-text-muted);
    font-weight: 600;
  }

  .gl-bar {
    height: 4px;
    overflow: hidden;
    border-radius: var(--radius-pill);
    background: var(--surface-3);
  }

  .gl-fill {
    display: block;
    height: 100%;
    border-radius: var(--radius-pill);
  }

  .gl-fill--dance {
    background: #38bdf8;
  }

  .gl-fill--passion {
    background: #fb7185;
  }

  .gl-fill--vocal {
    background: #f472b6;
  }

  .gl-fill--visual {
    background: #facc15;
  }

  .gl-fill--mental {
    background: #34d399;
  }

  .metric-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
    gap: 5px;
  }

  .metric-cell {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 8px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    font-variant-numeric: tabular-nums;
  }

  .metric-cell span {
    font-size: 10px;
    color: var(--color-text-muted);
    font-weight: 600;
  }

  .metric-cell strong {
    font-size: var(--font-sm);
    color: var(--color-text);
  }

  .star-pips {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  .star-pip {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--surface-3);
  }

  .star-pip.is-filled {
    background: var(--color-warning);
  }

  .uaf-blue {
    color: #38bdf8 !important;
  }

  .uaf-red {
    color: #f87171 !important;
  }

  .uaf-yellow {
    color: #facc15 !important;
  }

  .uaf-grid-head {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 3px;
    text-align: center;
    font-size: 9px;
    font-weight: 750;
    color: var(--color-text-subtle);
    letter-spacing: 0.04em;
  }

  .uaf-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 3px;
  }

  .uaf-cell {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 2px 4px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-xs);
    background: var(--surface-2);
    font-size: 10px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .uaf-cell--blue {
    color: #38bdf8;
  }

  .uaf-cell--red {
    color: #f87171;
  }

  .uaf-cell--yellow {
    color: #facc15;
  }

  .uaf-cell.is-met {
    background: color-mix(in srgb, var(--color-success) 16%, var(--surface-2));
  }
</style>
