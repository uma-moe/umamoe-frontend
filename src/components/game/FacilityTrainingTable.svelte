<script lang="ts">
  import { trainingModes, gainModes } from '@/pages/companion/career/display/hud-options';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import TrainingEvDialog from '@/pages/companion/career/display/TrainingEvDialog.svelte';
  import type {
    CareerDeckBonuses,
    CareerOptionalRaceToday
  } from '@/pages/companion/career/career-race';
  import {
    DEFAULT_FACILITY_ROW_PREFS,
    type HudDisplay,
    type FacilityTableRowPrefs
  } from '@/pages/companion/career/display/training-display';
  import { offerPart } from '@/pages/companion/career/display/hud-parts';
  import {
    describeTurnAction,
    type TurnAction
  } from '@/pages/companion/career/turn-action/turn-action';
  import ScenarioAtlasIcon from './ScenarioAtlasIcon.svelte';
  import SkillPoints from './SkillPoints.svelte';
  import TrainingPartnerRow from './TrainingPartnerRow.svelte';
  import { DEFAULT_LOOK, failTone, type HudLook } from '@/pages/companion/career/display/hud-look';
  import { MATRIX_LABELS, type HudNumbers } from '@/pages/companion/career/display/hud-numbers';
  import {
    CAREER_STAT_KEYS,
    CAREER_STAT_LABELS,
    type CareerFacilityColumn,
    type CareerPartnerPresence,
    type CareerScheduledRace,
    type GrandMastersActionHint,
    type GrandMastersActionShard,
    type GrandMastersColor
  } from './career-types';

  interface Props {
    columns: CareerFacilityColumn[];
    rows?: FacilityTableRowPrefs;
    hud: HudDisplay;
    look?: HudLook;
    matrix: HudNumbers['matrix'];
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
    isSummerCamp?: boolean;
    consecutiveRaces?: number;
    hasNegativeCondition?: boolean;
    deckBonuses?: CareerDeckBonuses | null;
    bestRaceToday?: CareerOptionalRaceToday | null;
    goalRaceToday?: CareerScheduledRace | null;
    turnAction?: TurnAction | null;
    onselectfacility?: (facilityIndex: number | null) => void;
    onhoverfacility?: (facilityIndex: number | null) => void;
    ongainmodechange: (mode: HudDisplay['gains']) => void;
    onviewchange: (mode: HudDisplay['training']) => void;
    onopenraces?: () => void;
    /** Draws one piece without the rest of the panel. Offers are always drawn as a card. */
    only?: 'actions' | 'raceCallout' | { offer: CareerFacilityColumn };
    /** Offers that stand alone elsewhere on the HUD. They still count for the comparison. */
    withoutOffers?: ReadonlySet<string>;
  }

  const CAMP_REST_HEALS =
    'Practice Poor, Slacker, Slow Metabolism, Migraine, Skin Outbreak, and Night Owl';

  let {
    columns,
    rows = DEFAULT_FACILITY_ROW_PREFS,
    hud,
    look = DEFAULT_LOOK,
    matrix,
    selectedFacility = null,
    liveSelectedFacility = null,
    hoveredFacility = null,
    turnKey = undefined,
    gmActionShards = [],
    gmActionHints = null,
    energy = null,
    maxEnergy = null,
    mood = null,
    isSummerCamp = false,
    consecutiveRaces = 0,
    hasNegativeCondition = false,
    bestRaceToday = null,
    goalRaceToday = null,
    turnAction = null,
    onselectfacility,
    onhoverfacility,
    ongainmodechange,
    onviewchange,
    onopenraces,
    only,
    withoutOffers
  }: Props = $props();

  const gainMode = $derived(hud.gains);
  const displayMode = $derived(typeof only === 'object' ? 'tiles' : hud.training);
  const shownColumns = $derived(
    withoutOffers ? columns.filter((column) => !withoutOffers.has(column.statKey)) : columns
  );
  let explainedId = $state<string | null>(null);
  const explained = $derived(columns.find((column) => column.id === explainedId));
  let failedImages = $state.raw<Set<string>>(new Set());
  let refreshPhase = $state<0 | 1 | 2>(0);
  let initializedOfferMotion = false;
  let nextRefreshPhase: 1 | 2 = 1;
  let prevTurnKey: number | undefined;
  let prevSelectedFacility: number | null = null;
  let prevLiveSelectedFacility: number | null = null;

  const isGoalTurn = $derived(goalRaceToday !== null && only === undefined);
  // The goal race is the main action, so the trainings keep only what a quick check needs.
  const offerRows = $derived<FacilityTableRowPrefs>(
    isGoalTurn ? { ...rows, totalGain: false, skillPoints: false, rainbows: false } : rows
  );
  const visibleMetrics = $derived(matrix.order.filter((key) => offerRows[key]));
  const trainingIsBestAction = $derived(
    rows.recommendation && (turnAction === null || turnAction.kind === 'train')
  );
  const maxEvScore = $derived(Math.max(1, ...columns.map((c) => Math.max(0, c.evScore))));

  const footerActions = $derived.by(() => {
    const restShard = findActionShard('rest');
    const recShard = findActionShard('rec');
    const raceShard = findActionShard('race');

    const hints = rows.recommendation && rows.rainbows ? gmActionHints : null;
    const restHint = hints?.rest;
    const recHint = hints?.rec;
    const raceHint = hints?.race;

    const suggestedAction = rows.recommendation && turnAction?.kind !== 'train' ? turnAction : null;
    const suggestedReason = suggestedAction ? describeTurnAction(suggestedAction).reason : null;
    const suggestsRest = suggestedAction?.kind === 'rest';
    const suggestsRec = suggestedAction?.kind === 'rec' || suggestedAction?.kind === 'date';
    const suggestsRace = suggestedAction?.kind === 'race';

    const headroomNote =
      energy !== null && maxEnergy !== null
        ? ` (${Math.max(0, maxEnergy - energy)} E headroom)`
        : '';
    const restTooltip = [
      suggestsRest ? `Suggested: ${suggestedReason}` : null,
      `Rest: Sleep-Deprived +30 E (Night Owl risk), Normal +50 E, Well-Rested +70 E${headroomNote}`,
      restShard ? describeShardGrant(restShard) : null,
      restHint?.note ?? null
    ]
      .filter(Boolean)
      .join('. ');

    const isMaxMood = mood !== null && mood >= 5;
    const recOutcome = isMaxMood ? 'Max mood, +20/+40 E' : 'Mood +1/+2, +20/+40 E';
    const recTooltip = [
      suggestsRec ? `Suggested: ${suggestedReason}` : null,
      isMaxMood
        ? 'Recreation: Mood already Great, Shrine +40 E or Karaoke +20 E'
        : 'Recreation: Mood +1 or +2, Shrine +40 E or Karaoke +20 E',
      hasNegativeCondition ? 'Infirmary cures negative condition (+20 E)' : null,
      recShard ? describeShardGrant(recShard) : null,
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
      suggestsRace ? `Suggested: ${suggestedReason}` : null,
      raceName ? `Race: ${raceName}` : 'Race: open schedule for available races',
      raceReward?.fanGain ? `Est. +${raceReward.fanGain.toLocaleString('en-US')} fans` : null,
      consecutiveRaces >= 2
        ? `Warning: ${consecutiveRaces} consecutive races (fatigue risk)`
        : null,
      raceShard ? describeShardGrant(raceShard) : null,
      raceHint?.note ?? null
    ]
      .filter(Boolean)
      .join('. ');

    const raceAction = {
      key: 'race' as const,
      label: 'Race',
      outcome: raceOutcome,
      tooltip: raceTooltip,
      shard: raceShard,
      clickable: Boolean(onopenraces),
      isGoal: goalRaceToday !== null,
      // The Goal tag already marks a goal race as the pick.
      isBest: suggestsRace && !goalRaceToday,
      badge: goalRaceToday ? 'Goal' : (raceHint?.badge ?? null),
      badgeTone: goalRaceToday ? 'success' : (raceHint?.tone ?? 'success')
    };

    if (isSummerCamp) {
      const suggestsRestAndRec = suggestedAction?.kind === 'restAndRec';
      const restAndRecHint = restHint ?? recHint;
      const restAndRecTooltip = [
        suggestsRestAndRec ? `Suggested: ${suggestedReason}` : null,
        `Rest & Rec: +40 E and Mood +1${headroomNote}`,
        `Can heal ${CAMP_REST_HEALS}`,
        recShard ? describeShardGrant(recShard) : null,
        restAndRecHint?.note ?? null
      ]
        .filter(Boolean)
        .join('. ');

      return [
        {
          key: 'restAndRec' as const,
          label: 'Rest & Rec',
          outcome: isMaxMood ? 'Max mood, +40 E' : 'Mood +1, +40 E',
          tooltip: restAndRecTooltip,
          shard: recShard,
          clickable: false,
          isGoal: false,
          isBest: suggestsRestAndRec,
          badge: restAndRecHint?.badge ?? null,
          badgeTone: restAndRecHint?.tone ?? 'accent'
        },
        raceAction
      ];
    }

    return [
      {
        key: 'rest' as const,
        label: 'Rest',
        outcome: '+30 / +50 / +70 E',
        tooltip: restTooltip,
        shard: restShard,
        clickable: false,
        isGoal: false,
        isBest: suggestsRest,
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
        isGoal: false,
        isBest: suggestsRec,
        badge: recHint?.badge ?? null,
        badgeTone: recHint?.tone ?? 'accent'
      },
      raceAction
    ];
  });

  function describeShardGrant(shard: GrandMastersActionShard): string {
    return `Grants ${goddessName(shard.color)}${shard.doubled ? ' x2' : ''} fragment`;
  }

  function findActionShard(key: 'rest' | 'rec' | 'race'): GrandMastersActionShard | null {
    if (!rows.rainbows) return null;

    for (const shard of gmActionShards) {
      const lower = shard.label.toLowerCase();
      if (key === 'rest' && lower.includes('rest')) return shard;
      if (key === 'rec' && (lower.includes('rec') || lower.includes('infirm'))) return shard;
      if (key === 'race' && lower.includes('race')) return shard;
    }
    return null;
  }

  function changeGainMode(value: string) {
    if (value !== 'raw' && value !== 'compensated') return;

    ongainmodechange(value);
  }

  function saveDisplayMode(next: string): void {
    if (next === 'matrix' || next === 'tiles') onviewchange(next);
  }

  function evTier(col: CareerFacilityColumn) {
    if (!rows.recommendation) return 'neutral';
    if (col.isRecommended) return 'best';
    const ratio = maxEvScore > 0 ? Math.max(0, col.evScore) / maxEvScore : 0;
    if (ratio >= 0.92) return 'best';
    if (ratio >= 0.72) return 'high';
    if (ratio >= 0.45) return 'mid';
    return 'low';
  }

  function isBestPick(col: CareerFacilityColumn): boolean {
    return trainingIsBestAction && col.isRecommended;
  }

  function evBarPct(col: CareerFacilityColumn): number {
    if (col.evScore <= 0) return 0;
    return Math.max(6, Math.min(100, Math.round((col.evScore / maxEvScore) * 100)));
  }

  function statColorVar(col: CareerFacilityColumn): string {
    return col.statKey === 'ss' ? 'var(--color-accent)' : `var(--stat-${col.statKey})`;
  }

  function handleSelectColumn(facilityIndex: number): void {
    const next = selectedFacility === facilityIndex ? null : facilityIndex;
    onselectfacility?.(next);
  }

  function explainEv(event: MouseEvent, col: CareerFacilityColumn) {
    event.stopPropagation();
    explainedId = col.id;
  }

  function previewColumn(event: PointerEvent, index: number) {
    if (event.pointerType === 'mouse' || event.pointerType === 'pen') onhoverfacility?.(index);
  }

  function selectFromCell(event: MouseEvent, column: CareerFacilityColumn) {
    if (event.target instanceof Element && event.target.closest('.inspect, .ev-trigger')) return;

    handleSelectColumn(column.facilityIndex);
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

  function signedGain(amount: number | null): string {
    if (amount === null) return '-';

    return amount > 0 ? `+${amount}` : String(amount);
  }

  function offerTitle(col: CareerFacilityColumn): string {
    const details = [col.label];
    if (rows.levels && col.level !== null) details.push(`Level ${col.level}`);
    if (rows.totalGain) details.push(`${signedGain(activeTotalGain(col))} total stats`);
    if (rows.evScore) details.push(`EV ${Math.round(col.evScore)}`);
    if (isBestPick(col)) details.push('Best');
    if (rows.partners && col.usefulBondGain > 0) details.push(`+${col.usefulBondGain} useful bond`);
    if (rows.rainbows && rows.recommendation && col.gmTooltipDetail) {
      details.push(col.gmTooltipDetail);
    }

    if (liveSelectedFacility === col.facilityIndex) details.push('Selected in game');

    return details.join(', ');
  }

  function partnerTitle(partner: CareerPartnerPresence): string {
    let title = `${partner.name}, bond ${partner.bond}`;
    if (partner.bondGain > 0) title += ` (+${partner.bondGain})`;
    if (partner.reachesCutoff) title += `, reaches ${partner.bond + partner.usefulBondGain} bond`;
    if (partner.hasHint) title += partner.allHintsMaxed ? ' (All hints maxed)' : ' (Skill Hint)';
    if (rows.rainbows && partner.isRainbow) title += ' (Rainbow)';

    return title;
  }

  function formatCompactFans(fans: number): string {
    if (fans >= 1000) return `+${(fans / 1000).toFixed(1)}k`;
    return `+${fans}`;
  }

  function optionalRaceTitle(race: CareerOptionalRaceToday) {
    const { reward } = race;
    const gains = [
      reward.statLabel,
      `+${reward.spGain} SP`,
      `${signedGain(reward.energyDelta)} energy`
    ];
    if (reward.fanGain !== null) gains.push(`${formatCompactFans(reward.fanGain)} fans`);

    const warning =
      consecutiveRaces >= 2 ? ` Fatigue risk after ${consecutiveRaces + 1} consecutive races.` : '';
    return `Optional ${race.grade} ${race.name}. A win is worth about ${gains.join(', ')}.${warning} Open Schedule to see all races this turn.`;
  }

  function failClass(rate: number | null): string {
    return `is-${failTone(rate, look)}`;
  }

  function goddessName(color: GrandMastersColor): string {
    if (color === 'red') return 'Darley';
    if (color === 'blue') return 'Godolphin';
    return 'Byerley';
  }

  function hasBonus(col: CareerFacilityColumn): boolean {
    return Boolean(
      (hud.show.rainbowMarkers && col.rainbowCount > 0) ||
      col.gmShardColor ||
      (rows.recommendation && col.gmVerdictTag) ||
      (col.glTokens && col.glTokens.length > 0) ||
      col.uafSport ||
      col.aoharuBurstCount ||
      col.aoharuSpiritCount ||
      col.scenarioNote
    );
  }

  $effect(() => {
    const currentTurn = turnKey;
    if (currentTurn !== prevTurnKey) explainedId = null;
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
</script>

{#snippet evScore(col: CareerFacilityColumn)}
  {@const tier = evTier(col)}
  <button
    type="button"
    class="ev-trigger"
    aria-label={`Explain ${col.label} EV`}
    aria-haspopup="dialog"
    title={`${col.label} EV ${Math.round(col.evScore)}. Show the score breakdown${rows.recommendation ? ' and compare training options' : ''}.`}
    onclick={(event) => explainEv(event, col)}
  >
    <span
      class:matrix-ev-top={displayMode === 'matrix'}
      class:tile-ev-head={displayMode === 'tiles'}
    >
      {#if displayMode === 'tiles'}
        <span class="tile-ev-label">EV</span>
      {/if}
      <strong
        class={`ev-val ev-val--${tier}`}
        style:--digits={String(Math.round(col.evScore)).length}
      >
        {Math.round(col.evScore)}
      </strong>
      {#if isBestPick(col)}
        <span class="ev-best-tag">Best</span>
      {/if}
    </span>
    {#if rows.recommendation && hud.show.evBars}
      <span class="ev-bar-track">
        <span
          class={`ev-bar-fill ev-bar-fill--${tier}`}
          style:width={`${evBarPct(col)}%`}
        ></span>
      </span>
    {/if}
  </button>
{/snippet}

{#snippet offerIcon(col: CareerFacilityColumn, size: number)}
  {@const icon = col.icon && statIcon(col.icon)}
  {#if hud.show.offerIcons && icon && !failedImages.has(icon)}
    <img
      src={icon}
      onerror={() => markImageFailed(icon)}
      alt=""
      width={size}
      height={size}
      decoding="async"
    />
  {/if}
{/snippet}

{#snippet offerName(col: CareerFacilityColumn)}
  {@const icon = col.icon && statIcon(col.icon)}
  {#if hud.offerNames === 'full'}
    <strong class="offer-name">{col.label}</strong>
  {:else if hud.offerNames !== 'hidden' || !icon || failedImages.has(icon)}
    <strong class="offer-name">{col.shortLabel}</strong>
  {/if}
{/snippet}

{#snippet stats(col: CareerFacilityColumn)}
  {@const gains = activeGains(col)}
  {#if gains.some((gain) => gain !== 0)}
    {#each CAREER_STAT_KEYS as key, index (key)}
      {@const gain = gains[index] ?? 0}
      {#if gain !== 0}
        {@const icon = statIcon(key)}
        <span class="matrix-stat-chip">
          {#if hud.show.trainingIcons && !failedImages.has(icon)}
            <img
              src={icon}
              onerror={() => markImageFailed(icon)}
              alt={key}
              width="12"
              height="12"
              decoding="async"
            />
          {:else}
            <span style:color={`var(--stat-${key})`}>{CAREER_STAT_LABELS[key].short}</span>
          {/if}
          <span>{displayMode === 'tiles' ? signedGain(gain) : gain}</span>
        </span>
      {/if}
    {/each}
  {:else}
    <span class="matrix-dash">-</span>
  {/if}
{/snippet}

{#snippet skillPoints(col: CareerFacilityColumn)}
  {@const bonus = col.gmBonusSp ?? 0}
  {@const showBonus = rows.rainbows && bonus > 0}
  {@const total = col.skillPointGain === null && !bonus ? null : (col.skillPointGain ?? 0) + bonus}
  <span class="matrix-sp-wrap">
    <SkillPoints
      value={total}
      note={showBonus ? `+${col.skillPointGain ?? 0} base SP, +${bonus} Blue Burst SP` : undefined}
    />
    {#if showBonus && displayMode === 'matrix'}
      <span class="gm-bonus-sp">+{bonus}</span>
    {/if}
  </span>
{/snippet}

{#snippet bonuses(col: CareerFacilityColumn)}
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
        size={displayMode === 'tiles' ? 16 : 19}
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
  {#if hud.show.rainbowMarkers && col.rainbowCount > 0}
    <span
      class="rainbow-count"
      title="Rainbow training"
    >
      Rainbow {col.rainbowCount}
    </span>
  {/if}
  {#if rows.recommendation && col.gmVerdictTag}
    <span
      class={`gm-verdict-tag gm-verdict-tag--${col.gmVerdictTone ?? 'neutral'}`}
      title={col.gmTooltipDetail ?? col.gmVerdictTag}
    >
      {col.gmVerdictTag}
    </span>
  {/if}
{/snippet}

{#snippet portrait(partner: CareerPartnerPresence)}
  {@const image = partner.image}
  {@const rainbow = rows.rainbows && hud.show.rainbowMarkers && partner.isRainbow}
  <span
    class:tile-partner={displayMode === 'tiles'}
    class:matrix-partner={displayMode === 'matrix'}
    class:initials={hud.partners === 'initials'}
    class:is-rainbow={rainbow}
    title={partnerTitle(partner)}
  >
    <span class="partner-art-frame">
      {#if hud.partners !== 'initials' && image && !failedImages.has(image)}
        <img
          class:is-npc-art={partner.isSpecialNpc}
          src={image}
          alt={partner.name}
          width={displayMode === 'tiles' ? 30 : 36}
          height={displayMode === 'tiles' ? 32 : 38}
          decoding="async"
          onerror={() => markImageFailed(image)}
        />
      {:else}
        <span class="tile-partner-init">
          {partner.initials ?? partner.name.slice(0, 2).toUpperCase()}
        </span>
      {/if}
    </span>
    <span class="partner-meta-line">
      {#if hud.show.partnerBonds}
        <span
          class="partner-bond-val"
          class:is-useful={partner.usefulBondGain > 0}
          class:is-orange={partner.reachesCutoff}
          class:is-max={partner.bond >= 100}
        >
          {#if partner.bond >= 100}
            MAX
          {:else if partner.bondGain > 0}
            +{partner.bondGain}
          {:else}
            {partner.bond}
          {/if}
        </span>
      {/if}
      {#if hud.show.hintMarkers && partner.hasHint}
        <span
          class="partner-hint-pill"
          class:is-maxed={partner.allHintsMaxed}
        >
          !
        </span>
      {/if}
      {#if rainbow}
        <span class="sr-only">Rainbow training</span>
      {/if}
    </span>
  </span>
{/snippet}

{#snippet raceShortcut()}
  {#if goalRaceToday}
    {@const image = goalRaceToday.badge.image}
    <div
      data-part="raceCallout"
      class="training-callout-btn"
    >
      <Button
        variant="primary"
        size="sm"
        title={`Goal race today, ${goalRaceToday.badge.name}. Open Schedule.`}
        onclick={() => onopenraces?.()}
      >
        <span class="callout-race-inner">
          {#if image && !failedImages.has(image)}
            <img
              class="callout-race-banner"
              src={image}
              alt=""
              width="24"
              height="12"
              decoding="async"
              onerror={() => markImageFailed(image)}
            />
          {/if}
          <span>Goal {goalRaceToday.badge.shortName || goalRaceToday.badge.name}</span>
        </span>
      </Button>
    </div>
  {:else if bestRaceToday}
    {@const image = bestRaceToday.image}
    {@const rw = bestRaceToday.reward}
    {@const description = optionalRaceTitle(bestRaceToday)}
    <div
      data-part="raceCallout"
      class="training-callout-btn"
    >
      <Button
        variant="secondary"
        size="sm"
        title={description}
        ariaLabel={description}
        onclick={() => onopenraces?.()}
      >
        <span class="callout-race-inner">
          {#if image && !failedImages.has(image)}
            <img
              class="callout-race-banner"
              src={image}
              alt=""
              width="24"
              height="12"
              decoding="async"
              onerror={() => markImageFailed(image)}
            />
          {/if}
          <span class="race-kind">Optional {bestRaceToday.grade}</span>
          <span>{bestRaceToday.shortName || bestRaceToday.name}</span>
          {#if rw.fanGain !== null}
            <span class="race-fans">{formatCompactFans(rw.fanGain)} fans</span>
          {/if}
        </span>
      </Button>
    </div>
  {/if}
{/snippet}

{#snippet offerCard(col: CareerFacilityColumn)}
  {@const isHovered = hoveredFacility === col.facilityIndex}
  {@const isSelected = selectedFacility === col.facilityIndex}
  {@const isLive = liveSelectedFacility === col.facilityIndex}
  {@const statVar = statColorVar(col)}
  <div
    role="presentation"
    class="offer-col"
    data-part={offerPart(col.statKey)}
    class:is-best={isBestPick(col)}
    class:is-rainbow={hud.show.rainbowMarkers && offerRows.rainbows && col.rainbowCount > 0}
    class:is-active={isHovered || isSelected}
    class:is-hovered={isHovered}
    class:is-live={isLive}
    style:--tile-stat={statVar}
    title={offerTitle(col)}
    onclick={(event) => selectFromCell(event, col)}
    onpointerenter={(event) => previewColumn(event, col.facilityIndex)}
  >
    <button
      type="button"
      class="tile-top"
      aria-label={offerTitle(col)}
      aria-pressed={isSelected}
      onfocus={() => onhoverfacility?.(col.facilityIndex)}
      onblur={() => onhoverfacility?.(null)}
    >
      <span class="tile-primary">
        {@render offerIcon(col, 16)}
        {@render offerName(col)}
        {#if isLive}
          <span
            class="live-dot"
            title="Currently selected in game"
          ></span>
        {/if}
      </span>

      {#if rows.levels && col.level !== null}
        <span class="tile-lv">{hud.offerNames === 'full' ? 'Lv.' : 'Level '}{col.level}</span>
      {/if}
      {#if hud.offerNames === 'both'}
        <span class="offer-subname">{col.label}</span>
      {/if}
    </button>
    {#if rows.evScore}
      <div class={`tile-ev-block ev-tier--${evTier(col)}`}>
        {@render evScore(col)}
      </div>
    {:else if isBestPick(col)}
      <span class="ev-best-tag">Best</span>
    {/if}

    {#if offerRows.totalGain}
      <div class="tile-total">
        Total
        <strong>{signedGain(activeTotalGain(col))}</strong>
      </div>
    {/if}

    {#if offerRows.rainbows && hasBonus(col)}
      <div class="tile-badges">
        {@render bonuses(col)}
      </div>
    {:else if offerRows.rainbows && visibleMetrics.length === 1}
      <span class="tile-empty">No bonus</span>
    {/if}

    {#if rows.statBreakdown || offerRows.skillPoints}
      <div class="tile-secondary">
        {#if rows.statBreakdown}
          {@render stats(col)}
        {/if}
        {#if offerRows.skillPoints}
          {@render skillPoints(col)}
        {/if}
      </div>
    {/if}

    {#if rows.partners}
      {#if col.partners.length && hud.partners === 'count'}
        <TrainingPartnerRow
          facility={col.label}
          hovered={isHovered}
          countOnly
          partners={col.partners}
          {portrait}
        />
      {:else if col.partners.length}
        <div class="tile-partners">
          {#each col.partners as partner (partner.id)}
            {@render portrait(partner)}
          {/each}
        </div>
      {:else}
        <span class="tile-empty">Solo</span>
      {/if}
    {/if}

    {#if rows.energy || rows.failRate}
      <div class="tile-foot">
        {#if rows.energy}
          <span
            class="tile-energy"
            class:is-gain={(col.energyDelta ?? 0) > 0}
          >
            {signedGain(col.energyDelta)} EN
          </span>
        {/if}
        {#if rows.failRate}
          <span class={`tile-fail ${failClass(col.failRate)}`}>
            {col.failRate === null ? '-' : `${col.failRate}%`} fail
          </span>
        {/if}
      </div>
    {/if}
  </div>
{/snippet}

{#snippet actionBar()}
  <footer
    data-part="actions"
    class="training-action-shards"
    aria-label="Rest, Recreation, and Race actions"
  >
    <div class="action-shards-list">
      {#each footerActions as act (act.key)}
        {#snippet actionContent()}
          <span class="action-shard-top">
            <span class="action-shard-name">{act.label}</span>
            {#if act.isBest}
              <span class="action-goal-tag action-goal-tag--success">Best</span>
            {/if}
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
        {/snippet}
        {#if act.clickable}
          <button
            type="button"
            class="action-shard-item is-clickable"
            class:is-goal={act.isGoal}
            title={act.tooltip}
            onclick={() => onopenraces?.()}
          >
            {@render actionContent()}
          </button>
        {:else}
          <div
            class="action-shard-item"
            class:is-goal={act.isGoal}
            title={act.tooltip}
          >
            {@render actionContent()}
          </div>
        {/if}
      {/each}
    </div>
  </footer>
{/snippet}

{#if only === 'actions'}
  <section
    class="training-band"
    aria-label="Other actions"
  >
    {@render actionBar()}
  </section>
{:else if only === 'raceCallout'}
  <section
    class="training-band shortcut"
    aria-label="Race shortcut"
  >
    {@render raceShortcut()}
    {#if !goalRaceToday && !bestRaceToday}
      <span class="tile-empty">No race this turn</span>
    {/if}
  </section>
{:else if only}
  <section
    class="training-band single-offer"
    aria-label={`${only.offer.label} training`}
    onmouseleave={() => onhoverfacility?.(null)}
  >
    {@render offerCard(only.offer)}
  </section>
{:else}
  <section
    class="training-band"
    aria-label="Training offers"
  >
    <header class="training-head hud-panel-head">
      <div class="training-head-left">
        <h3>Training</h3>
        {#if rows.raceCallout}
          {@render raceShortcut()}
        {/if}
        {#if hasNegativeCondition && !isSummerCamp}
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

      {#if rows.viewSwitches}
        <div class="training-controls">
          {#if rows.totalGain || rows.statBreakdown}
            <SegmentedControl
              options={gainModes}
              value={gainMode}
              compact
              label="Stat gain display mode"
              onchange={changeGainMode}
            />
          {/if}
          <SegmentedControl
            options={trainingModes}
            value={displayMode}
            compact
            label="Training view layout"
            onchange={saveDisplayMode}
          />
        </div>
      {/if}
    </header>

    {#if isGoalTurn && rows.hideOnGoalTurns}
      <p class="offers-hidden">Trainings are hidden on goal race turns.</p>
    {:else if displayMode === 'tiles'}
      <div class="offer-strip-scroll">
        <div
          class="offer-strip"
          class:has-extra-col={shownColumns.length > 5}
          class:is-refresh-1={refreshPhase === 1}
          class:is-refresh-2={refreshPhase === 2}
          style:--tile-count={shownColumns.length}
          role="group"
          aria-label="Facility training offers"
          onmouseleave={() => onhoverfacility?.(null)}
        >
          {#each shownColumns as col (col.id)}
            {@render offerCard(col)}
          {/each}
        </div>
      </div>
    {:else}
      <div class="matrix-scroll">
        <table
          class="matrix-table"
          style:--ev-scale={matrix.evScore / 100}
          style:--total-scale={matrix.totalGain / 100}
          style:--sp-scale={matrix.skillPoints / 100}
          style:--energy-scale={matrix.energy / 100}
          style:--failure-scale={matrix.failRate / 100}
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
              {#each shownColumns as col (col.id)}
                {@const isLive = liveSelectedFacility === col.facilityIndex}
                {@const isSelected = selectedFacility === col.facilityIndex}
                {@const isHovered = hoveredFacility === col.facilityIndex}
                {@const statVar = statColorVar(col)}
                <th
                  scope="col"
                  data-part={offerPart(col.statKey)}
                  style:--col-stat={statVar}
                  class:is-best={isBestPick(col)}
                  class:is-rainbow={hud.show.rainbowMarkers &&
                    rows.rainbows &&
                    col.rainbowCount > 0}
                  class:is-active={isHovered || isSelected}
                  class:is-hovered={isHovered}
                  class:is-live={isLive}
                >
                  <button
                    type="button"
                    class="matrix-col-btn"
                    aria-pressed={isSelected}
                    title={offerTitle(col)}
                    onpointerenter={(event) => previewColumn(event, col.facilityIndex)}
                    onfocus={() => onhoverfacility?.(col.facilityIndex)}
                    onblur={() => onhoverfacility?.(null)}
                    onclick={() => handleSelectColumn(col.facilityIndex)}
                  >
                    <span class="matrix-col-head">
                      {@render offerIcon(col, 14)}
                      {@render offerName(col)}
                      {#if rows.levels && col.level !== null}
                        <small class="col-level">Lv.{col.level}</small>
                      {/if}
                      {#if isLive}
                        <span
                          class="live-dot"
                          title="Selected in game"
                          aria-label="Selected in game"
                        ></span>
                      {/if}
                      {#if hud.offerNames === 'both'}
                        <span class="offer-subname">{col.label}</span>
                      {/if}
                    </span>
                    {#if !rows.evScore && isBestPick(col)}
                      <span class="ev-best-tag">Best</span>
                    {/if}
                  </button>
                </th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each visibleMetrics as metric (metric)}
              <tr class:matrix-ev-row={metric === 'evScore'}>
                <th
                  scope="row"
                  onmouseenter={() => onhoverfacility?.(null)}
                >
                  {MATRIX_LABELS[metric]}
                </th>
                {#each shownColumns as col (col.id)}
                  <td
                    style:--col-stat={statColorVar(col)}
                    class:partners-cell={metric === 'partners'}
                    class={metric === 'evScore' ? `ev-cell ev-cell--${evTier(col)}` : undefined}
                    class:is-best={isBestPick(col)}
                    class:is-rainbow={hud.show.rainbowMarkers &&
                      rows.rainbows &&
                      col.rainbowCount > 0}
                    class:is-active={hoveredFacility === col.facilityIndex ||
                      selectedFacility === col.facilityIndex}
                    class:is-hovered={hoveredFacility === col.facilityIndex}
                    class:is-live={liveSelectedFacility === col.facilityIndex}
                    class:is-gain={metric === 'energy' && (col.energyDelta ?? 0) > 0}
                    onpointerenter={(event) => previewColumn(event, col.facilityIndex)}
                    onclick={(event) => selectFromCell(event, col)}
                  >
                    {#if metric === 'evScore'}
                      <div class="matrix-ev-cell">
                        {@render evScore(col)}
                      </div>
                    {:else if metric === 'totalGain'}
                      <span class="matrix-reading">
                        <strong class="matrix-total-val">{signedGain(activeTotalGain(col))}</strong>
                      </span>
                    {:else if metric === 'statBreakdown'}
                      <span class="matrix-stat-list">
                        {@render stats(col)}
                      </span>
                    {:else if metric === 'skillPoints'}
                      <span class="matrix-reading">
                        {@render skillPoints(col)}
                      </span>
                    {:else if metric === 'energy'}
                      <span class="matrix-reading">
                        <span class="matrix-energy">{signedGain(col.energyDelta)}</span>
                      </span>
                    {:else if metric === 'failRate'}
                      <span class="matrix-reading">
                        <span class={`matrix-fail ${failClass(col.failRate)}`}>
                          {col.failRate === null ? '-' : `${col.failRate}%`}
                        </span>
                      </span>
                    {:else if metric === 'rainbows' && hasBonus(col)}
                      <span class="matrix-bonus-cell">
                        {@render bonuses(col)}
                      </span>
                    {:else if metric === 'partners' && col.partners.length}
                      <TrainingPartnerRow
                        facility={col.label}
                        hovered={hoveredFacility === col.facilityIndex}
                        countOnly={hud.partners === 'count'}
                        partners={col.partners}
                        {portrait}
                      />
                    {:else}
                      <span class="matrix-dash">-</span>
                    {/if}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {/if}

    {#if rows.actions}
      {@render actionBar()}
    {/if}
  </section>
{/if}

{#if explained && rows.evScore}
  <TrainingEvDialog
    selected={explained}
    {columns}
    compare={rows.recommendation}
    onclose={() => (explainedId = null)}
  />
{/if}

<style>
  @import './facility-training-table.css';
</style>
