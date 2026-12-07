<script
  lang="ts"
  module
>
  export type GainDisplayMode = 'raw' | 'compensated' | 'both';

  export interface FacilityTableRowPrefs {
    currentStats: boolean;
    totalGain: boolean;
    statBreakdown: boolean;
    skillPoints: boolean;
    energy: boolean;
    failRate: boolean;
    rainbows: boolean;
    usefulBond: boolean;
    evScore: boolean;
    partners: boolean;
  }

  export const DEFAULT_FACILITY_ROW_PREFS: FacilityTableRowPrefs = {
    currentStats: true,
    totalGain: true,
    statBreakdown: true,
    skillPoints: true,
    energy: true,
    failRate: true,
    rainbows: true,
    usefulBond: true,
    evScore: true,
    partners: true
  };
</script>

<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { SKILL_POINTS_ICON, statIcon } from '@/lib/game-assets/art-links';
  import type {
    CareerDeckBonuses,
    CareerOptionalRaceToday
  } from '@/pages/companion/career/career-race';
  import ScenarioAtlasIcon from './ScenarioAtlasIcon.svelte';
  import SkillPoints from './SkillPoints.svelte';
  import {
    CAREER_STAT_KEYS,
    type CareerFacilityColumn,
    type CareerScheduledRace
  } from './career-types';

  interface Props {
    columns: CareerFacilityColumn[];
    gainMode?: GainDisplayMode;
    rows?: FacilityTableRowPrefs;
    selectedFacility?: number | null;
    liveSelectedFacility?: number | null;
    hoveredFacility?: number | null;
    currentStats?: readonly [number, number, number, number, number] | null;
    statCaps?: readonly [number, number, number, number, number] | null;
    energy?: number | null;
    maxEnergy?: number | null;
    mood?: number | null;
    consecutiveRaces?: number;
    hasNegativeCondition?: boolean;
    deckBonuses?: CareerDeckBonuses | null;
    bestRaceToday?: CareerOptionalRaceToday | null;
    goalRaceToday?: CareerScheduledRace | null;
    onselectfacility?: (facilityIndex: number | null) => void;
    onhoverfacility?: (facilityIndex: number | null) => void;
    ongainmodechange?: (mode: GainDisplayMode) => void;
    onrowschange?: (next: FacilityTableRowPrefs) => void;
    onopenraces?: () => void;
  }

  let {
    columns,
    gainMode = $bindable<GainDisplayMode>('compensated'),
    rows = $bindable<FacilityTableRowPrefs>({ ...DEFAULT_FACILITY_ROW_PREFS }),
    selectedFacility = null,
    liveSelectedFacility = null,
    hoveredFacility = null,
    consecutiveRaces = 0,
    hasNegativeCondition = false,
    bestRaceToday = null,
    goalRaceToday = null,
    onselectfacility,
    onhoverfacility,
    ongainmodechange,
    onrowschange,
    onopenraces
  }: Props = $props();

  const VIEW_STORAGE_KEY = 'uma:companion-training-view-v1';

  function loadStoredViewMode(): 'matrix' | 'tiles' {
    if (typeof localStorage === 'undefined') return 'matrix';
    try {
      const raw = localStorage.getItem(VIEW_STORAGE_KEY);
      if (raw === 'matrix' || raw === 'tiles') return raw;
    } catch {
      return 'matrix';
    }
    return 'matrix';
  }

  let displayMode = $state<'matrix' | 'tiles'>(loadStoredViewMode());
  let rowsPopoverOpen = $state(false);
  let failedImages = $state.raw<Set<string>>(new Set());

  const gainModeOptions = [
    { value: 'compensated', label: 'Overcap' },
    { value: 'raw', label: 'Raw' }
  ];

  const viewModeOptions = [
    { value: 'matrix', label: 'Matrix' },
    { value: 'tiles', label: 'Cards' }
  ];

  const rowToggles: Array<{ key: keyof FacilityTableRowPrefs; label: string }> = [
    { key: 'evScore', label: 'EV score' },
    { key: 'totalGain', label: 'Total gain' },
    { key: 'statBreakdown', label: 'Stat split' },
    { key: 'skillPoints', label: 'Skill points' },
    { key: 'energy', label: 'Energy delta' },
    { key: 'failRate', label: 'Fail %' },
    { key: 'rainbows', label: 'Bonus / Shard' },
    { key: 'usefulBond', label: 'Useful bond' },
    { key: 'partners', label: 'Partners' }
  ];

  const visibleRowCount = $derived(rowToggles.filter((item) => rows[item.key]).length);

  const maxEvScore = $derived(Math.max(1, ...columns.map((c) => Math.max(0, c.evScore))));

  function saveDisplayMode(next: 'matrix' | 'tiles'): void {
    displayMode = next;
    if (next !== 'matrix') rowsPopoverOpen = false;
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      return;
    }
  }

  function evTier(col: CareerFacilityColumn): 'best' | 'high' | 'mid' | 'low' {
    if (col.isRecommended) return 'best';
    const ratio = maxEvScore > 0 ? Math.max(0, col.evScore) / maxEvScore : 0;
    if (ratio >= 0.92) return 'best';
    if (ratio >= 0.72) return 'high';
    if (ratio >= 0.45) return 'mid';
    return 'low';
  }

  function evBarPct(col: CareerFacilityColumn): number {
    if (col.evScore <= 0) return 0;
    return Math.max(6, Math.min(100, Math.round((col.evScore / maxEvScore) * 100)));
  }

  function statColorVar(col: CareerFacilityColumn): string {
    return col.statKey === 'ss' ? 'var(--color-accent)' : `var(--stat-${col.statKey})`;
  }

  function toggleRow(key: keyof FacilityTableRowPrefs, checked: boolean): void {
    if (!checked && visibleRowCount <= 1) return;
    rows = { ...rows, [key]: checked };
    onrowschange?.(rows);
  }

  function resetRows(): void {
    rows = { ...DEFAULT_FACILITY_ROW_PREFS };
    onrowschange?.(rows);
  }

  function handleSelectColumn(facilityIndex: number): void {
    const next = selectedFacility === facilityIndex ? null : facilityIndex;
    onselectfacility?.(next);
  }

  function markImageFailed(src: string): void {
    if (failedImages.has(src)) return;
    const next = new Set(failedImages);
    next.add(src);
    failedImages = next;
  }

  function activeGains(
    col: CareerFacilityColumn
  ): readonly [number, number, number, number, number] {
    return gainMode === 'raw' ? col.rawGains : col.compensatedGains;
  }

  function activeTotalGain(col: CareerFacilityColumn): number {
    return gainMode === 'raw' ? col.totalRawGain : col.totalCompensatedGain;
  }

  function primaryStatGain(col: CareerFacilityColumn): number {
    const gains = activeGains(col);
    if (col.facilityIndex >= 0 && col.facilityIndex < 5) {
      return gains[col.facilityIndex] ?? 0;
    }
    return activeTotalGain(col);
  }

  function secondaryGains(
    col: CareerFacilityColumn
  ): Array<{ key: (typeof CAREER_STAT_KEYS)[number]; val: number }> {
    const gains = activeGains(col);
    const out: Array<{ key: (typeof CAREER_STAT_KEYS)[number]; val: number }> = [];
    for (let i = 0; i < 5; i += 1) {
      if (col.facilityIndex === i) continue;
      const val = gains[i] ?? 0;
      if (val !== 0) {
        out.push({ key: CAREER_STAT_KEYS[i]!, val });
      }
    }
    return out;
  }

  function formatCompactFans(fans: number): string {
    if (fans >= 1000) return `+${(fans / 1000).toFixed(1)}k`;
    return `+${fans}`;
  }

  function failClass(rate: number | null): string {
    if (rate === null || rate <= 0) return 'is-safe';
    if (rate >= 15) return 'is-danger';
    return 'is-warn';
  }

  function hasScenarioVisual(col: CareerFacilityColumn): boolean {
    return Boolean(
      col.gmShardColor ||
      (col.glTokens && col.glTokens.length > 0) ||
      col.uafSport ||
      col.aoharuBurstCount ||
      col.aoharuSpiritCount ||
      col.scenarioNote
    );
  }
</script>

<section
  class="training-band"
  aria-label="Training offers"
>
  <header class="training-head">
    <div class="training-head-left">
      <h3>Training</h3>
      {#if goalRaceToday}
        <div class="training-callout-btn">
          <Button
            variant="secondary"
            size="sm"
            title={`Goal race today: ${goalRaceToday.badge.name}`}
            onclick={() => onopenraces?.()}
          >
            <span class="callout-race-inner">
              {#if goalRaceToday.badge.image && !failedImages.has(goalRaceToday.badge.image)}
                <img
                  class="callout-race-banner"
                  src={goalRaceToday.badge.image}
                  alt=""
                  width="24"
                  height="12"
                  decoding="async"
                  onerror={() => markImageFailed(goalRaceToday.badge.image!)}
                />
              {/if}
              <span>Goal: {goalRaceToday.badge.shortName || goalRaceToday.badge.name}</span>
            </span>
          </Button>
        </div>
      {:else if bestRaceToday}
        {@const rw = bestRaceToday.reward}
        <div class="training-callout-btn">
          <Button
            variant="secondary"
            size="sm"
            title={`${bestRaceToday.name} (${bestRaceToday.grade}) ${rw.statLabel}, +${rw.spGain} SP${rw.fanGain ? `, ${formatCompactFans(rw.fanGain)} fans` : ''}${consecutiveRaces >= 2 ? `. Fatigue warning: ${consecutiveRaces + 1} consecutive races` : ''}`}
            onclick={() => onopenraces?.()}
          >
            <span class="callout-race-inner">
              {#if bestRaceToday.image && !failedImages.has(bestRaceToday.image)}
                <img
                  class="callout-race-banner"
                  src={bestRaceToday.image}
                  alt=""
                  width="24"
                  height="12"
                  decoding="async"
                  onerror={() => markImageFailed(bestRaceToday.image!)}
                />
              {/if}
              <span>
                {bestRaceToday.grade}
                {bestRaceToday.shortName || bestRaceToday.name}
                {#if rw.fanGain}
                  ({formatCompactFans(rw.fanGain)})
                {/if}
              </span>
            </span>
          </Button>
        </div>
      {/if}
      {#if hasNegativeCondition}
        <span
          class="training-debuff-tag"
          title="Active negative condition: Infirmary cures it and restores +20 energy"
        >
          <Icon
            name="warning"
            size={11}
          />
          <span>Infirmary</span>
        </span>
      {/if}
    </div>

    <div class="training-controls">
      <SegmentedControl
        options={gainModeOptions}
        value={gainMode === 'raw' ? 'raw' : 'compensated'}
        compact
        label="Stat gain display mode"
        onchange={(value) => {
          const next = value as GainDisplayMode;
          gainMode = next;
          ongainmodechange?.(next);
        }}
      />
      <SegmentedControl
        options={viewModeOptions}
        value={displayMode}
        compact
        label="Training view layout"
        onchange={(value) => saveDisplayMode(value as 'matrix' | 'tiles')}
      />
      {#if displayMode === 'matrix'}
        <InspectPopover
          label="Visible matrix rows"
          align="end"
          onopenchange={(open) => {
            rowsPopoverOpen = open;
          }}
        >
          {#snippet trigger()}
            <span
              class="rows-trigger"
              class:is-open={rowsPopoverOpen}
            >
              <Icon
                name="tune"
                size={12}
              />
              <span>Rows</span>
            </span>
          {/snippet}
          <div class="row-prefs-list">
            {#each rowToggles as item (item.key)}
              <Checkbox
                id={`matrix-row-${item.key}`}
                checked={rows[item.key]}
                disabled={rows[item.key] && visibleRowCount <= 1}
                label={item.label}
                onchange={(checked) => toggleRow(item.key, checked)}
              />
            {/each}
          </div>
        </InspectPopover>
      {/if}
    </div>
  </header>

  {#if displayMode === 'tiles'}
    <div class="offer-strip-scroll">
      <div
        class="offer-strip"
        class:has-extra-col={columns.length > 5}
        style:--tile-count={columns.length}
        role="group"
        aria-label="Facility training offers"
        onmouseleave={() => onhoverfacility?.(null)}
      >
        {#each columns as col (col.id)}
          {@const primary = primaryStatGain(col)}
          {@const secondaries = secondaryGains(col)}
          {@const isHovered = hoveredFacility === col.facilityIndex}
          {@const isSelected = selectedFacility === col.facilityIndex}
          {@const isLive = liveSelectedFacility === col.facilityIndex}
          {@const statVar = statColorVar(col)}
          {@const tier = evTier(col)}
          <button
            type="button"
            class="offer-col"
            class:is-best={col.isRecommended}
            class:is-rainbow={col.rainbowCount > 0}
            class:is-active={isHovered || isSelected}
            class:is-hovered={isHovered}
            class:is-live={isLive}
            style:--tile-stat={statVar}
            aria-pressed={isSelected}
            title={`${col.label} Lv.${col.level ?? '-'}: +${activeTotalGain(col)} total stats, EV ${Math.round(col.evScore)}${col.usefulBondGain > 0 ? `, +${col.usefulBondGain} useful bond` : ''}`}
            onclick={() => handleSelectColumn(col.facilityIndex)}
            onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
            onmouseleave={() => onhoverfacility?.(null)}
          >
            <div class="tile-top">
              <div class="tile-primary">
                {#if col.icon}
                  <img
                    src={statIcon(col.icon)}
                    alt=""
                    width="16"
                    height="16"
                    decoding="async"
                  />
                {/if}
                <strong class="tile-primary-val">
                  {primary > 0 ? `+${primary}` : primary}
                </strong>
                {#if isLive}
                  <span
                    class="live-dot"
                    title="Currently selected in game"
                  ></span>
                {/if}
              </div>

              {#if col.level !== null}
                <span class="tile-lv">Lv.{col.level}</span>
              {/if}
            </div>

            <div class={`tile-ev-block ev-tier--${tier}`}>
              <div class="tile-ev-head">
                <span class="tile-ev-label">EV</span>
                <strong class={`ev-val ev-val--${tier}`}>
                  {Math.round(col.evScore)}
                </strong>
                {#if col.isRecommended}
                  <span class="ev-best-tag">Best</span>
                {/if}
              </div>
              <div class="ev-bar-track">
                <span
                  class={`ev-bar-fill ev-bar-fill--${tier}`}
                  style:width={`${evBarPct(col)}%`}
                ></span>
              </div>
            </div>

            <div class="tile-badges">
              {#if col.gmShardColor}
                <span
                  class="tile-shard-tag"
                  title={col.scenarioNote ?? 'Grandmasters fragment'}
                >
                  <ScenarioAtlasIcon
                    kind="gm-fragment"
                    src={col.gmShardImage}
                    color={col.gmShardColor}
                    spiritId={col.gmShardSpiritId}
                    size={16}
                  />
                  {#if col.gmShardDoubled}
                    <span class="shard-x2">x2</span>
                  {/if}
                </span>
              {:else if col.glTokens && col.glTokens.length > 0}
                <span class="tile-shard-tag">
                  {#each col.glTokens as tk (tk.key)}
                    <ScenarioAtlasIcon
                      kind="gl-token"
                      tokenKey={tk.key}
                      size={14}
                    />
                  {/each}
                </span>
              {:else if col.uafSport}
                <span
                  class="tile-shard-tag"
                  title={col.scenarioNote}
                >
                  <ScenarioAtlasIcon
                    kind="uaf-genre"
                    color={col.uafSport.color}
                    uafCommandId={col.uafSport.commandId}
                    size={16}
                  />
                  {#if col.uafSport.rank !== undefined}
                    <span>{col.uafSport.rank}</span>
                  {/if}
                </span>
              {:else if col.aoharuBurstCount || col.aoharuSpiritCount}
                <span
                  class="tile-shard-tag"
                  title={col.scenarioNote}
                >
                  <ScenarioAtlasIcon
                    kind="aoharu"
                    aoharuKind={col.aoharuBurstCount ? 'burst' : 'spirit'}
                    size={14}
                  />
                  <span>{col.aoharuBurstCount || col.aoharuSpiritCount}</span>
                </span>
              {:else if col.scenarioNote}
                <span class="tile-scenario-tag">{col.scenarioNote}</span>
              {/if}
              {#if col.rainbowCount > 0}
                <span
                  class="tile-rainbow-pill"
                  title={col.rainbowCount > 1
                    ? `${col.rainbowCount}x Rainbow training`
                    : 'Rainbow training'}
                >
                  <Icon
                    name="star"
                    size={9}
                  />
                  <span>x{col.rainbowCount}</span>
                </span>
              {/if}
            </div>

            <div class="tile-secondary">
              {#each secondaries as sec (sec.key)}
                <span class="tile-sec-item">
                  <img
                    src={statIcon(sec.key)}
                    alt=""
                    width="12"
                    height="12"
                    decoding="async"
                  />
                  <span>{sec.val > 0 ? `+${sec.val}` : sec.val}</span>
                </span>
              {/each}
              {#if col.skillPointGain !== null && col.skillPointGain > 0}
                <span
                  class="tile-sp"
                  title={`+${col.skillPointGain} Skill Points`}
                >
                  <img
                    src={SKILL_POINTS_ICON}
                    alt=""
                    width="12"
                    height="12"
                    decoding="async"
                  />
                  <span>+{col.skillPointGain}</span>
                </span>
              {/if}
            </div>

            <div class="tile-partners">
              {#if col.partners.length > 0}
                {#each col.partners as partner (`p-${col.id}-${partner.id}`)}
                  {@const showImg = Boolean(partner.image && !failedImages.has(partner.image))}
                  <span
                    class="tile-partner"
                    class:is-rainbow={partner.isRainbow}
                    title={`${partner.name}: Bond ${partner.bond}${partner.bondGain > 0 ? ` (+${partner.bondGain})` : ''}${partner.hasHint ? (partner.allHintsMaxed ? ' (All hints maxed)' : ' (Skill Hint)') : ''}${partner.isRainbow ? ' (Rainbow)' : ''}`}
                  >
                    <span class="partner-art-clip">
                      {#if showImg && partner.image}
                        <img
                          class:is-npc-art={partner.isSpecialNpc}
                          src={partner.image}
                          alt={partner.name}
                          width="22"
                          height="22"
                          decoding="async"
                          onerror={() => markImageFailed(partner.image!)}
                        />
                      {:else}
                        <span class="tile-partner-init">
                          {partner.initials ?? partner.name.slice(0, 2).toUpperCase()}
                        </span>
                      {/if}
                    </span>
                    {#if partner.hasHint}
                      <span
                        class="tile-partner-hint"
                        class:is-maxed={partner.allHintsMaxed}
                      >
                        !
                      </span>
                    {/if}
                  </span>
                {/each}
                {#if col.usefulBondGain > 0}
                  <span
                    class="tile-bond-sum"
                    title={`+${col.usefulBondGain} useful bond (total +${col.totalBondGain})`}
                  >
                    <Icon
                      name="heart"
                      size={10}
                    />
                    <span>+{col.usefulBondGain}</span>
                  </span>
                {/if}
              {:else}
                <span class="tile-no-partners">Solo</span>
              {/if}
            </div>

            <div class="tile-foot">
              <span
                class="tile-energy"
                class:is-gain={(col.energyDelta ?? 0) > 0}
              >
                {#if col.energyDelta !== null}
                  {col.energyDelta > 0 ? `+${col.energyDelta}` : col.energyDelta} EN
                {:else}
                  -
                {/if}
              </span>
              <span class={`tile-fail ${failClass(col.failRate)}`}>
                {col.failRate ?? 0}% fail
              </span>
            </div>
          </button>
        {/each}
      </div>
    </div>
  {:else}
    <div class="matrix-scroll">
      <table
        class="matrix-table"
        onmouseleave={() => onhoverfacility?.(null)}
      >
        <thead>
          <tr>
            <th scope="col">Metric</th>
            {#each columns as col (col.id)}
              {@const isLive = liveSelectedFacility === col.facilityIndex}
              {@const isSelected = selectedFacility === col.facilityIndex}
              {@const isHovered = hoveredFacility === col.facilityIndex}
              {@const statVar = statColorVar(col)}
              <th
                scope="col"
                style:--col-stat={statVar}
                class:is-best={col.isRecommended}
                class:is-rainbow={col.rainbowCount > 0}
                class:is-active={isHovered || isSelected}
                class:is-hovered={isHovered}
                class:is-live={isLive}
              >
                <button
                  type="button"
                  class="matrix-col-btn"
                  aria-pressed={isSelected}
                  title={`${col.label} Lv.${col.level ?? '-'}: +${activeTotalGain(col)} total stats, EV ${Math.round(col.evScore)}${isLive ? ' (Selected in game)' : ''}`}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  <span class="matrix-col-head">
                    {#if col.icon}
                      <img
                        src={statIcon(col.icon)}
                        alt=""
                        width="14"
                        height="14"
                        decoding="async"
                      />
                    {/if}
                    <span class="matrix-col-label">{col.shortLabel}</span>
                    {#if col.level !== null}
                      <small>L{col.level}</small>
                    {/if}
                    {#if isLive}
                      <span
                        class="live-dot"
                        title="Selected in game"
                        aria-label="Selected in game"
                      ></span>
                    {/if}
                  </span>
                </button>
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#if visibleRowCount === 0}
            <tr class="matrix-empty-row">
              <td colspan={columns.length + 1}>
                <div class="matrix-empty-body">
                  <span>All rows hidden.</span>
                  <div class="matrix-reset-btn">
                    <Button
                      variant="ghost"
                      size="sm"
                      onclick={resetRows}
                    >
                      Reset rows
                    </Button>
                  </div>
                </div>
              </td>
            </tr>
          {/if}
          {#if rows.evScore}
            <tr class="matrix-ev-row">
              <th scope="row">EV</th>
              {#each columns as col (col.id)}
                {@const tier = evTier(col)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class={`ev-cell ev-cell--${tier}`}
                  class:is-best={col.isRecommended}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  title={`${col.label}: EV ${Math.round(col.evScore)} (${evBarPct(col)}% of best offer this turn)`}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  <div class="matrix-ev-cell">
                    <div class="matrix-ev-top">
                      <strong class={`ev-val ev-val--${tier}`}>
                        {Math.round(col.evScore)}
                      </strong>
                      {#if col.isRecommended}
                        <span class="ev-best-tag">Best</span>
                      {/if}
                    </div>
                    <div class="ev-bar-track">
                      <span
                        class={`ev-bar-fill ev-bar-fill--${tier}`}
                        style:width={`${evBarPct(col)}%`}
                      ></span>
                    </div>
                  </div>
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.totalGain}
            <tr>
              <th scope="row">Total</th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  <strong class="matrix-total-val">+{activeTotalGain(col)}</strong>
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.statBreakdown}
            <tr>
              <th scope="row">Stats</th>
              {#each columns as col (col.id)}
                {@const gains = activeGains(col)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  <span class="matrix-stat-list">
                    {#each CAREER_STAT_KEYS as k, idx (k)}
                      {#if (gains[idx] ?? 0) !== 0}
                        <span class="matrix-stat-chip">
                          <img
                            src={statIcon(k)}
                            alt=""
                            width="12"
                            height="12"
                            decoding="async"
                          />
                          <span>{gains[idx]}</span>
                        </span>
                      {/if}
                    {/each}
                  </span>
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.skillPoints}
            <tr>
              <th scope="row">SP</th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  {#if col.skillPointGain}
                    <SkillPoints value={col.skillPointGain} />
                  {:else}
                    <span class="matrix-dash">-</span>
                  {/if}
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.energy}
            <tr>
              <th scope="row">Energy</th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  class:is-gain={(col.energyDelta ?? 0) > 0}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  {col.energyDelta !== null
                    ? col.energyDelta > 0
                      ? `+${col.energyDelta}`
                      : col.energyDelta
                    : '-'}
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.failRate}
            <tr>
              <th scope="row">Fail %</th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class={`matrix-fail ${failClass(col.failRate)}`}
                  class:is-best={col.isRecommended}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  {col.failRate ?? 0}%
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.rainbows}
            <tr>
              <th scope="row">Bonus</th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  {#if col.rainbowCount > 0 || hasScenarioVisual(col)}
                    <span class="matrix-bonus-cell">
                      {#if col.gmShardColor}
                        <span
                          class="tile-shard-tag"
                          title={col.scenarioNote ?? 'Grandmasters fragment'}
                        >
                          <ScenarioAtlasIcon
                            kind="gm-fragment"
                            src={col.gmShardImage}
                            color={col.gmShardColor}
                            spiritId={col.gmShardSpiritId}
                            size={19}
                          />
                          {#if col.gmShardDoubled}
                            <span class="shard-x2">x2</span>
                          {/if}
                        </span>
                      {:else if col.glTokens && col.glTokens.length > 0}
                        <span class="tile-shard-tag">
                          {#each col.glTokens as tk (tk.key)}
                            <ScenarioAtlasIcon
                              kind="gl-token"
                              tokenKey={tk.key}
                              size={15}
                            />
                            <span>+{tk.delta}</span>
                          {/each}
                        </span>
                      {:else if col.uafSport}
                        <span
                          class="tile-shard-tag"
                          title={col.scenarioNote}
                        >
                          <ScenarioAtlasIcon
                            kind="uaf-genre"
                            color={col.uafSport.color}
                            uafCommandId={col.uafSport.commandId}
                            size={17}
                          />
                          {#if col.uafSport.rank !== undefined}
                            <span>{col.uafSport.rank}</span>
                          {/if}
                        </span>
                      {:else if col.aoharuBurstCount || col.aoharuSpiritCount}
                        <span
                          class="tile-shard-tag"
                          title={col.scenarioNote}
                        >
                          <ScenarioAtlasIcon
                            kind="aoharu"
                            aoharuKind={col.aoharuBurstCount ? 'burst' : 'spirit'}
                            size={15}
                          />
                          <span>{col.aoharuBurstCount || col.aoharuSpiritCount}</span>
                        </span>
                      {:else if col.scenarioNote}
                        <span class="tile-scenario-tag">{col.scenarioNote}</span>
                      {/if}
                      {#if col.rainbowCount > 0}
                        <span
                          class="tile-rainbow-pill"
                          title={col.rainbowCount > 1
                            ? `${col.rainbowCount}x Rainbow training`
                            : 'Rainbow training'}
                        >
                          <Icon
                            name="star"
                            size={9}
                          />
                          <span>x{col.rainbowCount}</span>
                        </span>
                      {/if}
                    </span>
                  {:else}
                    <span class="matrix-dash">-</span>
                  {/if}
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.usefulBond}
            <tr>
              <th scope="row">Bond</th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  class:is-gain={col.usefulBondGain > 0}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  {#if col.usefulBondGain > 0}
                    +{col.usefulBondGain}
                  {:else}
                    <span class="matrix-dash">-</span>
                  {/if}
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.partners}
            <tr>
              <th scope="row">Partners</th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onmouseleave={() => onhoverfacility?.(null)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  {#if col.partners.length > 0}
                    <span class="matrix-partners">
                      {#each col.partners as partner (`mp-${col.id}-${partner.id}`)}
                        {@const showImg = Boolean(
                          partner.image && !failedImages.has(partner.image)
                        )}
                        <span
                          class="matrix-partner"
                          class:is-rainbow={partner.isRainbow}
                          title={`${partner.name}: Bond ${partner.bond}${partner.bondGain > 0 ? ` (+${partner.bondGain})` : ''}${partner.hasHint ? (partner.allHintsMaxed ? ' (All hints maxed)' : ' (Hint)') : ''}${partner.isRainbow ? ' (Rainbow)' : ''}`}
                        >
                          <span class="partner-art-clip">
                            {#if showImg && partner.image}
                              <img
                                class:is-npc-art={partner.isSpecialNpc}
                                src={partner.image}
                                alt={partner.name}
                                width="20"
                                height="20"
                                decoding="async"
                                onerror={() => markImageFailed(partner.image!)}
                              />
                            {:else}
                              <span class="tile-partner-init">
                                {partner.initials ?? partner.name.slice(0, 2).toUpperCase()}
                              </span>
                            {/if}
                          </span>
                          {#if partner.hasHint}
                            <span
                              class="tile-partner-hint"
                              class:is-maxed={partner.allHintsMaxed}
                            >
                              !
                            </span>
                          {/if}
                        </span>
                      {/each}
                    </span>
                  {:else}
                    <span class="matrix-dash">-</span>
                  {/if}
                </td>
              {/each}
            </tr>
          {/if}
        </tbody>
      </table>
    </div>
  {/if}
</section>

<style>
  @import './facility-training-table.css';
</style>
