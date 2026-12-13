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
    usefulBond?: boolean;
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
    type CareerScheduledRace,
    type GrandMastersActionHint,
    type GrandMastersActionShard,
    type GrandMastersColor
  } from './career-types';

  interface Props {
    columns: CareerFacilityColumn[];
    gainMode?: GainDisplayMode;
    rows?: FacilityTableRowPrefs;
    selectedFacility?: number | null;
    liveSelectedFacility?: number | null;
    hoveredFacility?: number | null;
    turnKey?: number;
    gmActionShards?: GrandMastersActionShard[];
    gmActionHints?: {
      rest?: GrandMastersActionHint;
      rec?: GrandMastersActionHint;
      race?: GrandMastersActionHint;
    } | null;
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
    turnKey = undefined,
    gmActionShards = [],
    gmActionHints = null,
    energy = null,
    maxEnergy = null,
    mood = null,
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

  function findActionShard(key: 'rest' | 'rec' | 'race'): GrandMastersActionShard | null {
    for (const shard of gmActionShards) {
      const lower = shard.label.toLowerCase();
      if (key === 'rest' && lower.includes('rest')) return shard;
      if (key === 'rec' && (lower.includes('rec') || lower.includes('infirm'))) return shard;
      if (key === 'race' && lower.includes('race')) return shard;
    }
    return null;
  }

  const footerActions = $derived.by(() => {
    const restShard = findActionShard('rest');
    const recShard = findActionShard('rec');
    const raceShard = findActionShard('race');

    const restHint = gmActionHints?.rest ?? null;
    const recHint = gmActionHints?.rec ?? null;
    const raceHint = gmActionHints?.race ?? null;

    const headroomNote =
      energy !== null && maxEnergy !== null
        ? ` (${Math.max(0, maxEnergy - energy)} E headroom)`
        : '';
    const restTooltip = [
      `Rest: Sleep-Deprived +30 E (Night Owl risk), Normal +50 E, Well-Rested +70 E${headroomNote}`,
      restShard
        ? `Grants ${goddessName(restShard.color)}${restShard.doubled ? ' x2' : ''} fragment`
        : null,
      restHint?.note ?? null
    ]
      .filter(Boolean)
      .join('. ');

    const isMaxMood = mood !== null && mood >= 5;
    const recOutcome = isMaxMood ? 'Max mood, +20/+40 E' : 'Mood +1/+2, +20/+40 E';
    const recTooltip = [
      isMaxMood
        ? 'Recreation: Mood already Great, Shrine +40 E or Karaoke +20 E'
        : 'Recreation: Mood +1 or +2, Shrine +40 E or Karaoke +20 E',
      hasNegativeCondition ? 'Infirmary cures negative condition (+20 E)' : null,
      recShard
        ? `Grants ${goddessName(recShard.color)}${recShard.doubled ? ' x2' : ''} fragment`
        : null,
      recHint?.note ?? null
    ]
      .filter(Boolean)
      .join('. ');

    const raceReward = goalRaceToday?.rewardEstimate ?? bestRaceToday?.reward ?? null;
    const raceOutcome = raceReward
      ? `${raceReward.energyDelta} E, +${raceReward.totalStats} stat, +${raceReward.spGain} SP`
      : '-15 E, Stats + SP';
    const raceName = goalRaceToday?.badge.name ?? bestRaceToday?.name ?? null;
    const raceTooltip = [
      raceName ? `Race: ${raceName}` : 'Race: open schedule for available races',
      raceReward?.fanGain ? `Est. +${raceReward.fanGain.toLocaleString('en-US')} fans` : null,
      consecutiveRaces >= 2
        ? `Warning: ${consecutiveRaces} consecutive races (fatigue risk)`
        : null,
      raceShard
        ? `Grants ${goddessName(raceShard.color)}${raceShard.doubled ? ' x2' : ''} fragment`
        : null,
      raceHint?.note ?? null
    ]
      .filter(Boolean)
      .join('. ');

    return [
      {
        key: 'rest' as const,
        label: 'Rest',
        outcome: '+30 / +50 / +70 E',
        tooltip: restTooltip,
        shard: restShard,
        clickable: false,
        badge: restHint?.badge ?? null,
        badgeTone: restHint?.tone ?? 'success'
      },
      {
        key: 'rec' as const,
        label: 'Rec',
        outcome: recOutcome,
        tooltip: recTooltip,
        shard: recShard,
        clickable: false,
        badge: recHint?.badge ?? null,
        badgeTone: recHint?.tone ?? 'accent'
      },
      {
        key: 'race' as const,
        label: 'Race',
        outcome: raceOutcome,
        tooltip: raceTooltip,
        shard: raceShard,
        clickable: Boolean(onopenraces),
        badge: goalRaceToday ? 'Goal' : (raceHint?.badge ?? null),
        badgeTone: goalRaceToday ? 'success' : (raceHint?.tone ?? 'success')
      }
    ];
  });

  let displayMode = $state<'matrix' | 'tiles'>(loadStoredViewMode());
  let rowsPopoverOpen = $state(false);
  let failedImages = $state.raw<Set<string>>(new Set());
  let refreshPhase = $state<0 | 1 | 2>(0);
  let initializedOfferMotion = false;
  let nextRefreshPhase: 1 | 2 = 1;
  let prevTurnKey: number | undefined;
  let prevSelectedFacility: number | null = null;
  let prevLiveSelectedFacility: number | null = null;

  $effect(() => {
    const currentTurn = turnKey;
    const currentSelected = selectedFacility;
    const currentLive = liveSelectedFacility;
    if (!initializedOfferMotion) {
      initializedOfferMotion = true;
      prevTurnKey = currentTurn;
      prevSelectedFacility = currentSelected;
      prevLiveSelectedFacility = currentLive;
      return;
    }
    if (
      currentTurn !== prevTurnKey ||
      currentSelected !== prevSelectedFacility ||
      currentLive !== prevLiveSelectedFacility
    ) {
      prevTurnKey = currentTurn;
      prevSelectedFacility = currentSelected;
      prevLiveSelectedFacility = currentLive;
      const phase = nextRefreshPhase;
      nextRefreshPhase = phase === 1 ? 2 : 1;
      refreshPhase = phase;
    }
  });

  const gainModeOptions = [
    { value: 'compensated', label: 'Overcap' },
    { value: 'raw', label: 'Raw' }
  ];

  const viewModeOptions = [
    { value: 'matrix', label: 'Matrix' },
    { value: 'tiles', label: 'Cards' }
  ];

  type MatrixRowKey = Exclude<keyof FacilityTableRowPrefs, 'usefulBond'>;

  const rowToggles: Array<{ key: MatrixRowKey; label: string }> = [
    { key: 'evScore', label: 'EV score' },
    { key: 'totalGain', label: 'Total gain' },
    { key: 'statBreakdown', label: 'Stat split' },
    { key: 'skillPoints', label: 'Skill points' },
    { key: 'energy', label: 'Energy delta' },
    { key: 'failRate', label: 'Fail %' },
    { key: 'rainbows', label: 'Bonus / Shard' },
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

  function toggleRow(key: MatrixRowKey, checked: boolean): void {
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

  function goddessName(color: GrandMastersColor): string {
    if (color === 'red') return 'Darley';
    if (color === 'blue') return 'Godolphin';
    return 'Byerley';
  }

  function hasScenarioVisual(col: CareerFacilityColumn): boolean {
    return Boolean(
      col.gmShardColor ||
      col.gmVerdictTag ||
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
        class:is-refresh-1={refreshPhase === 1}
        class:is-refresh-2={refreshPhase === 2}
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
            title={`${col.label} Level ${col.level ?? '-'}: +${activeTotalGain(col)} total stats, EV ${Math.round(col.evScore)}${col.usefulBondGain > 0 ? `, +${col.usefulBondGain} useful bond` : ''}${col.gmTooltipDetail ? `. ${col.gmTooltipDetail}` : ''}`}
            onclick={() => handleSelectColumn(col.facilityIndex)}
            onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
            onfocus={() => onhoverfacility?.(col.facilityIndex)}
            onblur={() => onhoverfacility?.(null)}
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
                <span class="tile-lv">Level {col.level}</span>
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
              {#if col.gmVerdictTag}
                <span
                  class={`gm-verdict-tag gm-verdict-tag--${col.gmVerdictTone ?? 'neutral'}`}
                  title={col.gmTooltipDetail ?? col.gmVerdictTag}
                >
                  {col.gmVerdictTag}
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
              {#if (col.skillPointGain !== null && col.skillPointGain > 0) || col.gmBonusSp}
                <span
                  class="tile-sp"
                  title={col.gmBonusSp
                    ? `+${col.skillPointGain ?? 0} base SP, +${col.gmBonusSp} Blue Burst SP`
                    : `+${col.skillPointGain} Skill Points`}
                >
                  <img
                    src={SKILL_POINTS_ICON}
                    alt=""
                    width="12"
                    height="12"
                    decoding="async"
                  />
                  <span>+{(col.skillPointGain ?? 0) + (col.gmBonusSp ?? 0)}</span>
                </span>
              {/if}
            </div>

            <div class="tile-partners">
              {#if col.partners.length > 0}
                {#each col.partners as partner (`p-${col.id}-${partner.id}`)}
                  {@const showImg = Boolean(partner.image && !failedImages.has(partner.image))}
                  {@const crossesOrange =
                    partner.bond < 80 && partner.bond + partner.bondGain >= 80}
                  <span
                    class="tile-partner"
                    class:is-rainbow={partner.isRainbow}
                    title={`${partner.name}: Bond ${partner.bond}${partner.bondGain > 0 ? ` (+${partner.bondGain})` : ''}${partner.hasHint ? (partner.allHintsMaxed ? ' (All hints maxed)' : ' (Skill Hint)') : ''}${partner.isRainbow ? ' (Rainbow)' : ''}`}
                  >
                    <span class="partner-art-frame">
                      {#if showImg && partner.image}
                        <img
                          class:is-npc-art={partner.isSpecialNpc}
                          src={partner.image}
                          alt={partner.name}
                          width="30"
                          height="32"
                          decoding="async"
                          onerror={() => markImageFailed(partner.image!)}
                        />
                      {:else}
                        <span class="tile-partner-init">
                          {partner.initials ?? partner.name.slice(0, 2).toUpperCase()}
                        </span>
                      {/if}
                    </span>
                    <span class="partner-meta-line">
                      <span
                        class="partner-bond-val"
                        class:is-useful={partner.bond < 80 && partner.bondGain > 0}
                        class:is-orange={crossesOrange}
                        class:is-max={partner.bond >= 100}
                      >
                        {partner.bond >= 100
                          ? 'MAX'
                          : partner.bondGain > 0
                            ? `+${partner.bondGain}`
                            : partner.bond}
                      </span>
                      {#if partner.hasHint}
                        <span
                          class="partner-hint-pill"
                          class:is-maxed={partner.allHintsMaxed}
                        >
                          !
                        </span>
                      {/if}
                      {#if partner.isRainbow}
                        <span
                          class="partner-rainbow-star"
                          aria-hidden="true"
                        >
                          <Icon
                            name="star"
                            size={8}
                          />
                        </span>
                      {/if}
                    </span>
                  </span>
                {/each}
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
        class:is-refresh-1={refreshPhase === 1}
        class:is-refresh-2={refreshPhase === 2}
        onmouseleave={() => onhoverfacility?.(null)}
      >
        <thead>
          <tr>
            <th
              scope="col"
              onmouseenter={() => onhoverfacility?.(null)}
            >
              Metric
            </th>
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
                  title={`${col.label} Level ${col.level ?? '-'}: +${activeTotalGain(col)} total stats, EV ${Math.round(col.evScore)}${col.gmTooltipDetail ? `. ${col.gmTooltipDetail}` : ''}${isLive ? ' (Selected in game)' : ''}`}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onfocus={() => onhoverfacility?.(col.facilityIndex)}
                  onblur={() => onhoverfacility?.(null)}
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
                      <small class="col-level">Level {col.level}</small>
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
              <th
                scope="row"
                onmouseenter={() => onhoverfacility?.(null)}
              >
                EV
              </th>
              {#each columns as col (col.id)}
                {@const tier = evTier(col)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class={`ev-cell ev-cell--${tier}`}
                  class:is-best={col.isRecommended}
                  class:is-rainbow={col.rainbowCount > 0}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  title={`${col.label}: EV ${Math.round(col.evScore)} (${evBarPct(col)}% of best offer this turn)${col.gmTooltipDetail ? `. ${col.gmTooltipDetail}` : ''}`}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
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
              <th
                scope="row"
                onmouseenter={() => onhoverfacility?.(null)}
              >
                Total
              </th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-rainbow={col.rainbowCount > 0}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  <strong class="matrix-total-val">+{activeTotalGain(col)}</strong>
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.statBreakdown}
            <tr>
              <th
                scope="row"
                onmouseenter={() => onhoverfacility?.(null)}
              >
                Stats
              </th>
              {#each columns as col (col.id)}
                {@const gains = activeGains(col)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-rainbow={col.rainbowCount > 0}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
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
              <th
                scope="row"
                onmouseenter={() => onhoverfacility?.(null)}
              >
                SP
              </th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-rainbow={col.rainbowCount > 0}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  {#if col.skillPointGain || col.gmBonusSp}
                    <span
                      class="matrix-sp-wrap"
                      title={col.gmBonusSp
                        ? `+${col.skillPointGain ?? 0} base SP, +${col.gmBonusSp} Blue Burst SP`
                        : undefined}
                    >
                      <SkillPoints value={(col.skillPointGain ?? 0) + (col.gmBonusSp ?? 0)} />
                      {#if col.gmBonusSp}
                        <span class="gm-bonus-sp">+{col.gmBonusSp}</span>
                      {/if}
                    </span>
                  {:else}
                    <span class="matrix-dash">-</span>
                  {/if}
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.energy}
            <tr>
              <th
                scope="row"
                onmouseenter={() => onhoverfacility?.(null)}
              >
                Energy
              </th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-rainbow={col.rainbowCount > 0}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  class:is-gain={(col.energyDelta ?? 0) > 0}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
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
              <th
                scope="row"
                onmouseenter={() => onhoverfacility?.(null)}
              >
                Fail %
              </th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class={`matrix-fail ${failClass(col.failRate)}`}
                  class:is-best={col.isRecommended}
                  class:is-rainbow={col.rainbowCount > 0}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  {col.failRate ?? 0}%
                </td>
              {/each}
            </tr>
          {/if}
          {#if rows.rainbows}
            <tr>
              <th
                scope="row"
                onmouseenter={() => onhoverfacility?.(null)}
              >
                Bonus
              </th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-rainbow={col.rainbowCount > 0}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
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
                      {#if col.gmVerdictTag}
                        <span
                          class={`gm-verdict-tag gm-verdict-tag--${col.gmVerdictTone ?? 'neutral'}`}
                          title={col.gmTooltipDetail ?? col.gmVerdictTag}
                        >
                          {col.gmVerdictTag}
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
          {#if rows.partners}
            <tr>
              <th
                scope="row"
                onmouseenter={() => onhoverfacility?.(null)}
              >
                Partners
              </th>
              {#each columns as col (col.id)}
                <td
                  style:--col-stat={statColorVar(col)}
                  class:is-best={col.isRecommended}
                  class:is-rainbow={col.rainbowCount > 0}
                  class:is-active={hoveredFacility === col.facilityIndex ||
                    selectedFacility === col.facilityIndex}
                  class:is-hovered={hoveredFacility === col.facilityIndex}
                  class:is-live={liveSelectedFacility === col.facilityIndex}
                  onmouseenter={() => onhoverfacility?.(col.facilityIndex)}
                  onclick={() => handleSelectColumn(col.facilityIndex)}
                >
                  {#if col.partners.length > 0}
                    <div class="matrix-partners-cell">
                      <span class="matrix-partners">
                        {#each col.partners as partner (`mp-${col.id}-${partner.id}`)}
                          {@const showImg = Boolean(
                            partner.image && !failedImages.has(partner.image)
                          )}
                          {@const crossesOrange =
                            partner.bond < 80 && partner.bond + partner.bondGain >= 80}
                          <span
                            class="matrix-partner"
                            class:is-rainbow={partner.isRainbow}
                            title={`${partner.name}: Bond ${partner.bond}${partner.bondGain > 0 ? ` (+${partner.bondGain})` : ''}${partner.hasHint ? (partner.allHintsMaxed ? ' (All hints maxed)' : ' (Hint)') : ''}${partner.isRainbow ? ' (Rainbow)' : ''}`}
                          >
                            <span class="partner-art-frame">
                              {#if showImg && partner.image}
                                <img
                                  class:is-npc-art={partner.isSpecialNpc}
                                  src={partner.image}
                                  alt={partner.name}
                                  width="36"
                                  height="38"
                                  decoding="async"
                                  onerror={() => markImageFailed(partner.image!)}
                                />
                              {:else}
                                <span class="tile-partner-init">
                                  {partner.initials ?? partner.name.slice(0, 2).toUpperCase()}
                                </span>
                              {/if}
                            </span>
                            <span class="partner-meta-line">
                              <span
                                class="partner-bond-val"
                                class:is-useful={partner.bond < 80 && partner.bondGain > 0}
                                class:is-orange={crossesOrange}
                                class:is-max={partner.bond >= 100}
                              >
                                {partner.bond >= 100
                                  ? 'MAX'
                                  : partner.bondGain > 0
                                    ? `+${partner.bondGain}`
                                    : partner.bond}
                              </span>
                              {#if partner.hasHint}
                                <span
                                  class="partner-hint-pill"
                                  class:is-maxed={partner.allHintsMaxed}
                                >
                                  !
                                </span>
                              {/if}
                              {#if partner.isRainbow}
                                <span
                                  class="partner-rainbow-star"
                                  aria-hidden="true"
                                >
                                  <Icon
                                    name="star"
                                    size={8}
                                  />
                                </span>
                              {/if}
                            </span>
                          </span>
                        {/each}
                      </span>
                    </div>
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

  <footer
    class="training-action-shards"
    aria-label="Rest, Recreation, and Race actions"
  >
    <div class="action-shards-list">
      {#each footerActions as act (act.key)}
        {#if act.clickable}
          <button
            type="button"
            class="action-shard-item is-clickable"
            title={act.tooltip}
            onclick={() => onopenraces?.()}
          >
            <span class="action-shard-top">
              <span class="action-shard-name">{act.label}</span>
              {#if act.badge}
                <span class={`action-goal-tag action-goal-tag--${act.badgeTone}`}>
                  {act.badge}
                </span>
              {/if}
              {#if act.shard}
                <ScenarioAtlasIcon
                  kind="gm-fragment"
                  src={act.shard.image}
                  color={act.shard.color}
                  spiritId={act.shard.spiritId}
                  size={14}
                />
                {#if act.shard.doubled}
                  <span class="shard-x2">x2</span>
                {/if}
              {/if}
            </span>
            <span class="action-shard-outcome">{act.outcome}</span>
          </button>
        {:else}
          <div
            class="action-shard-item"
            title={act.tooltip}
          >
            <span class="action-shard-top">
              <span class="action-shard-name">{act.label}</span>
              {#if act.badge}
                <span class={`action-goal-tag action-goal-tag--${act.badgeTone}`}>
                  {act.badge}
                </span>
              {/if}
              {#if act.shard}
                <ScenarioAtlasIcon
                  kind="gm-fragment"
                  src={act.shard.image}
                  color={act.shard.color}
                  spiritId={act.shard.spiritId}
                  size={14}
                />
                {#if act.shard.doubled}
                  <span class="shard-x2">x2</span>
                {/if}
              {/if}
            </span>
            <span class="action-shard-outcome">{act.outcome}</span>
          </div>
        {/if}
      {/each}
    </div>
  </footer>
</section>

<style>
  @import './facility-training-table.css';
</style>
