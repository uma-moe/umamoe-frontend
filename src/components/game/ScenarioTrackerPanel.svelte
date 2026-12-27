<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { characterIcon, itemIcon, statIcon } from '@/lib/game-assets/art-links';
  import BondMeter from './BondMeter.svelte';
  import ScenarioAtlasIcon from './ScenarioAtlasIcon.svelte';
  import {
    CAREER_STAT_KEYS,
    CAREER_STAT_LABELS,
    type GrandLiveTokenEntry,
    type GrandMastersColor,
    type ScenarioTrackerData
  } from './career-types';

  interface Props {
    tracker: ScenarioTrackerData;
    scenarioImage?: string;
  }

  let { tracker, scenarioImage }: Props = $props();

  let failedUrls = $state.raw<Set<string>>(new Set());
  let scenarioLogoFailed = $state(false);
  let duelOpen = $state(false);

  $effect(() => {
    scenarioImage;
    scenarioLogoFailed = false;
  });

  const GM_ORDER: readonly { color: GrandMastersColor; name: string; charaId: number }[] = [
    { color: 'red', name: 'Darley', charaId: 9040 },
    { color: 'blue', name: 'Godolphin', charaId: 9041 },
    { color: 'yellow', name: 'Byerley', charaId: 9042 }
  ];

  const GM_LINE_STROKE: Record<GrandMastersColor | 'empty' | 'tie', string> = {
    red: 'var(--gm-red)',
    blue: 'var(--gm-blue)',
    yellow: 'var(--gm-yellow)',
    tie: 'var(--gm-tie)',
    empty: 'currentColor'
  };

  const GM_VIEW_OPTIONS = [
    { value: 'tree', label: 'Tree' },
    { value: 'duel', label: 'Duel' }
  ];

  const GM_BASE_PAIRS: readonly {
    l2Idx: number;
    leftIdx: number;
    rightIdx: number;
    xL: number;
    xR: number;
    xM: number;
  }[] = [
    { l2Idx: 0, leftIdx: 0, rightIdx: 1, xL: 20, xR: 60, xM: 40 },
    { l2Idx: 1, leftIdx: 2, rightIdx: 3, xL: 100, xR: 140, xM: 120 },
    { l2Idx: 2, leftIdx: 4, rightIdx: 5, xL: 180, xR: 220, xM: 200 },
    { l2Idx: 3, leftIdx: 6, rightIdx: 7, xL: 260, xR: 300, xM: 280 }
  ];

  const GM_L2_PAIRS: readonly {
    l3Idx: number;
    leftL2: number;
    rightL2: number;
    xL: number;
    xR: number;
    xM: number;
  }[] = [
    { l3Idx: 0, leftL2: 0, rightL2: 1, xL: 40, xR: 120, xM: 80 },
    { l3Idx: 1, leftL2: 2, rightL2: 3, xL: 200, xR: 280, xM: 240 }
  ];

  function bracketColor(color: GrandMastersColor | 'empty' | 'tie' | undefined): string {
    return GM_LINE_STROKE[color ?? 'empty'];
  }

  function bracketActive(color: GrandMastersColor | 'empty' | 'tie' | undefined): boolean {
    return Boolean(color && color !== 'empty');
  }

  const GM_CHARA_ID: Record<GrandMastersColor, number> = {
    red: 9040,
    blue: 9041,
    yellow: 9042
  };

  const GL_TOKEN_COLOR: Record<GrandLiveTokenEntry['key'], string> = {
    dance: '#38bdf8',
    passion: '#f59e0b',
    vocal: '#f472b6',
    visual: '#34d399',
    mental: '#a78bfa'
  };

  function markUrlFailed(url: string): void {
    if (failedUrls.has(url)) return;
    const next = new Set(failedUrls);
    next.add(url);
    failedUrls = next;
  }

  function resolveGoddessPortrait(
    color: GrandMastersColor | 'empty' | null | undefined,
    override?: string
  ): string | undefined {
    if (!color || color === 'empty') return undefined;
    if (override && !failedUrls.has(override)) return override;
    const fallback = characterIcon(GM_CHARA_ID[color]);
    return failedUrls.has(fallback) ? undefined : fallback;
  }

  function resolveItemImg(itemId: number): string | undefined {
    if (itemId <= 0) return undefined;
    const url = itemIcon(itemId);
    return failedUrls.has(url) ? undefined : url;
  }

  function worthTone(worth: string | null): 'success' | 'accent' | 'warning' | 'neutral' {
    if (!worth) return 'neutral';
    const upper = worth.toUpperCase();
    if (upper.startsWith('S') || upper === 'MUSTBUY' || upper === 'HIGH') return 'success';
    if (upper.startsWith('A') || upper === 'GOOD') return 'accent';
    if (upper.startsWith('B') || upper === 'OK') return 'warning';
    return 'neutral';
  }

  function goddessLevel(
    levels: { red: number; blue: number; yellow: number },
    color: GrandMastersColor
  ): number {
    return levels[color];
  }

  function isGrandMastersColor(value: string | null | undefined): value is GrandMastersColor {
    return value === 'red' || value === 'blue' || value === 'yellow';
  }

  function facilityIconForIndex(index: number | null): string | undefined {
    if (index === null || index < 0 || index >= CAREER_STAT_KEYS.length) return undefined;
    const key = CAREER_STAT_KEYS[index];
    return key ? statIcon(key) : undefined;
  }

  const EMPTY_LAYER3: readonly 'empty'[] = ['empty', 'empty'];
  const EMPTY_LAYER2: readonly 'empty'[] = ['empty', 'empty', 'empty', 'empty'];

  function goddessName(color: string): string {
    if (color === 'red') return 'Darley';
    if (color === 'blue') return 'Godolphin';
    if (color === 'yellow') return 'Byerley';
    return 'Empty';
  }

  function compactDuelOutcome(label: string): string {
    const trimmed = label.trim();
    if (/^Slot 1 sets/i.test(trimmed)) return 'Slot 1';
    const coinMatch = /^50\/50 coin flip\s*\([^)]*?(\d+)\s+vs\s+\S+\s+(\d+)\)/i.exec(trimmed);
    if (coinMatch) return `50/50 ${coinMatch[1]}-${coinMatch[2]}`;
    if (/^50\/50/i.test(trimmed)) return '50/50';
    const vsSlotMatch = /^(\w+)\s+vs\s+Slot\s+(\d+)/i.exec(trimmed);
    if (vsSlotMatch) return `${vsSlotMatch[1]}/S${vsSlotMatch[2]}`;
    const guarScoreMatch = /^(\w+)\s+guaranteed\s*\((\d+-\d+)\)/i.exec(trimmed);
    if (guarScoreMatch) {
      const shortName = guarScoreMatch[1] === 'Godolphin' ? 'Godol.' : guarScoreMatch[1];
      return `${shortName} ${guarScoreMatch[2]}`;
    }
    const guarMatch = /^(\w+)\s+guaranteed$/i.exec(trimmed);
    if (guarMatch) return guarMatch[1]!;
    const leadsMatch = /^(\w+)\s+leads\s+(\d+-\d+)\s+vs\s+\w+/i.exec(trimmed);
    if (leadsMatch) {
      const shortName = leadsMatch[1] === 'Godolphin' ? 'Godol.' : leadsMatch[1];
      return `${shortName} ${leadsMatch[2]}`;
    }
    return trimmed;
  }
</script>

<section
  class="scenario-section"
  aria-label="Scenario tracker"
>
  {#if tracker.kind === 'grand_masters'}
    {@const duel = tracker.duel}
    {@const strategy = duel?.strategy ?? null}
    {@const apexColor = isGrandMastersColor(duel?.apex) ? duel.apex : null}
    {@const apexPortrait = resolveGoddessPortrait(
      apexColor,
      apexColor ? tracker.goddessImages?.[apexColor] : undefined
    )}
    {@const l2 = duel?.layer2 ?? EMPTY_LAYER2}
    {@const l3 = duel?.layer3 ?? EMPTY_LAYER3}
    {@const apexState = duel?.apex ?? 'empty'}
    {@const bothL3Filled = l3[0] !== 'empty' && l3[1] !== 'empty'}
    {@const apexProjected = !bothL3Filled && apexState !== 'empty'}
    <header class="scenario-head">
      <div class="scenario-head-left">
        {#if scenarioImage && !scenarioLogoFailed}
          <img
            class="scenario-logo"
            src={scenarioImage}
            alt=""
            decoding="async"
            onerror={() => (scenarioLogoFailed = true)}
          />
        {/if}
        <h3>Knowledge</h3>
      </div>

      <div class="scenario-head-right">
        {#if duel?.nextRaceLabel && duel.nextRaceTurnsUntil !== null}
          <span
            class="gm-race-cd"
            title={[strategy?.nextRaceGateStatus, strategy?.nextRaceRedPreview]
              .filter(Boolean)
              .join('. ') || undefined}
          >
            {duel.nextRaceLabel}
            <strong>
              {duel.nextRaceTurnsUntil <= 0 ? 'now' : `in ${duel.nextRaceTurnsUntil}`}
            </strong>
          </span>
        {/if}
        {#if duel}
          <div class="gm-view-switch">
            <SegmentedControl
              label="Knowledge view"
              compact
              options={GM_VIEW_OPTIONS}
              value={duelOpen ? 'duel' : 'tree'}
              onchange={(next) => (duelOpen = next === 'duel')}
            />
          </div>
        {/if}
      </div>
    </header>

    <div
      class="gm-goddess-row"
      aria-label="Three Goddesses knowledge levels"
    >
      {#each GM_ORDER as g (g.color)}
        {@const lv = goddessLevel(tracker.goddessLevels, g.color)}
        {@const img = resolveGoddessPortrait(g.color, tracker.goddessImages?.[g.color])}
        {@const isLeading = duel?.winner === g.color}
        {@const isTarget = strategy?.targetColor === g.color}
        <div
          class={`gm-goddess-cell gm-goddess-cell--${g.color}`}
          class:is-gold={lv >= 4}
          class:is-leading={isLeading}
          class:is-target={isTarget}
          title={`${g.name} Knowledge Lv.${lv}${isTarget ? ' (current strategic target)' : ''}${lv >= 4 ? ' (end-of-career gold skill unlocked)' : ''}`}
        >
          {#if img}
            <span class="gm-portrait-clip gm-portrait-clip--18">
              <img
                class="gm-goddess-portrait"
                src={img}
                alt={g.name}
                width="18"
                height="18"
                decoding="async"
                onerror={() => markUrlFailed(img)}
              />
            </span>
          {:else}
            <ScenarioAtlasIcon
              kind="gm-crystal"
              color={g.color}
              size={14}
            />
          {/if}
          <span class="gm-goddess-name">{g.name}</span>
          <strong class="gm-goddess-lv">Lv.{lv}</strong>
        </div>
      {/each}
    </div>

    {#if !duelOpen}
      <div class="gm-tablet">
        <div
          class="gm-tree-stage"
          aria-label="Knowledge tablet pedigree tree"
        >
          <svg
            class="gm-tree-lines"
            viewBox="0 0 320 114"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {#each GM_BASE_PAIRS as pair (pair.l2Idx)}
              {@const pairColor = l2[pair.l2Idx]}
              {@const pairLit = bracketActive(pairColor)}
              {@const leftSlot = tracker.fragments[pair.leftIdx]?.color ?? 'empty'}
              {@const rightSlot = tracker.fragments[pair.rightIdx]?.color ?? 'empty'}
              <path
                d={`M ${pair.xL} 95.8 V 88 Q ${pair.xL} 84 ${pair.xL + 4} 84 H ${pair.xM}`}
                class:is-lit={pairLit}
                class:is-projected={!pairLit && leftSlot !== 'empty'}
                stroke={pairLit
                  ? bracketColor(pairColor)
                  : leftSlot !== 'empty'
                    ? bracketColor(leftSlot)
                    : bracketColor('empty')}
              />
              <path
                d={`M ${pair.xR} 95.8 V 88 Q ${pair.xR} 84 ${pair.xR - 4} 84 H ${pair.xM}`}
                class:is-lit={pairLit}
                class:is-projected={!pairLit && rightSlot !== 'empty'}
                stroke={pairLit
                  ? bracketColor(pairColor)
                  : rightSlot !== 'empty'
                    ? bracketColor(rightSlot)
                    : bracketColor('empty')}
              />
              <path
                d={`M ${pair.xM} 84 V 71.8`}
                class:is-lit={pairLit}
                stroke={bracketColor(pairColor)}
              />
            {/each}

            {#each GM_L2_PAIRS as pair (pair.l3Idx)}
              {@const pairColor = l3[pair.l3Idx]}
              {@const pairLit = bracketActive(pairColor)}
              {@const leftColor = l2[pair.leftL2]}
              {@const rightColor = l2[pair.rightL2]}
              <path
                d={`M ${pair.xL} 71.8 V 63 Q ${pair.xL} 59 ${pair.xL + 5} 59 H ${pair.xM}`}
                class:is-lit={pairLit}
                class:is-projected={!pairLit && bracketActive(leftColor)}
                stroke={pairLit
                  ? bracketColor(pairColor)
                  : bracketActive(leftColor)
                    ? bracketColor(leftColor)
                    : bracketColor('empty')}
              />
              <path
                d={`M ${pair.xR} 71.8 V 63 Q ${pair.xR} 59 ${pair.xR - 5} 59 H ${pair.xM}`}
                class:is-lit={pairLit}
                class:is-projected={!pairLit && bracketActive(rightColor)}
                stroke={pairLit
                  ? bracketColor(pairColor)
                  : bracketActive(rightColor)
                    ? bracketColor(rightColor)
                    : bracketColor('empty')}
              />
              <path
                d={`M ${pair.xM} 59 V 46.7`}
                class:is-lit={pairLit}
                stroke={bracketColor(pairColor)}
              />
            {/each}

            <path
              d="M 80 46.7 V 37 Q 80 33 85 33 H 160"
              class:is-lit={bracketActive(l3[0])}
              class:is-projected={!bracketActive(l3[0]) && Boolean(duel?.slot1)}
              stroke={bracketActive(l3[0])
                ? bracketColor(l3[0])
                : duel?.slot1
                  ? bracketColor(duel.slot1)
                  : bracketColor('empty')}
            />
            <path
              d="M 240 46.7 V 37 Q 240 33 235 33 H 160"
              class:is-lit={bracketActive(l3[1])}
              class:is-projected={!bracketActive(l3[1]) && Boolean(duel?.slot5)}
              stroke={bracketActive(l3[1])
                ? bracketColor(l3[1])
                : duel?.slot5
                  ? bracketColor(duel.slot5)
                  : bracketColor('empty')}
            />
            <path
              d="M 160 33 V 17.1"
              class:is-lit={bothL3Filled && bracketActive(apexState)}
              class:is-projected={apexProjected}
              stroke={bothL3Filled || apexProjected
                ? bracketColor(apexState)
                : bracketColor('empty')}
            />
          </svg>

          <span
            class="gm-node gm-node--apex"
            class:gm-node--crystal={!apexPortrait}
            class:is-ready={tracker.readyToAbsorb}
            class:is-projected={apexProjected}
            title={duel ? `Goddess Wisdom: ${duel.summary}` : 'Goddess Wisdom'}
          >
            {#if apexPortrait}
              <span
                class={`gm-apex-medallion${apexColor ? ` gm-apex-medallion--${apexColor}` : ''}`}
              >
                <img
                  class="gm-goddess-portrait"
                  src={apexPortrait}
                  alt={apexColor ? goddessName(apexColor) : ''}
                  width="30"
                  height="30"
                  decoding="async"
                  onerror={() => markUrlFailed(apexPortrait)}
                />
              </span>
            {:else}
              <ScenarioAtlasIcon
                kind="gm-crystal"
                src={duel?.apexImage}
                color={apexState}
                size={24}
                alt={apexColor ? goddessName(apexColor) : ''}
              />
            {/if}
          </span>

          {#each l3 as c, idx (`l3-${idx}`)}
            <span
              class={`gm-node gm-node--crystal gm-node--l3-${idx}`}
              class:is-lit={c !== 'empty'}
              title={c === 'empty'
                ? idx === 0
                  ? 'Left crystal (slots 1 to 4)'
                  : 'Right crystal (slots 5 to 8)'
                : `${idx === 0 ? 'Left' : 'Right'} crystal: ${goddessName(c)}`}
            >
              <ScenarioAtlasIcon
                kind="gm-crystal"
                src={duel?.layer3Images?.[idx]}
                color={c}
                size={20}
                alt={c !== 'empty' ? goddessName(c) : ''}
              />
            </span>
          {/each}

          {#each l2 as c, idx (`l2-${idx}`)}
            <span
              class={`gm-node gm-node--crystal gm-node--l2-${idx}`}
              class:is-lit={c !== 'empty'}
              title={c === 'empty'
                ? `Tier 2 crystal ${idx + 1}`
                : `Tier 2 crystal ${idx + 1}: ${goddessName(c)}`}
            >
              <ScenarioAtlasIcon
                kind="gm-crystal"
                src={duel?.layer2Images?.[idx]}
                color={c}
                size={18}
              />
            </span>
          {/each}

          {#each tracker.fragments as slot (slot.index)}
            <span
              class={`gm-node gm-node--b-${slot.index}`}
              class:is-anchor={slot.index === 0 || slot.index === 4}
              title={slot.label}
            >
              <span
                class="gm-frag-socket"
                class:is-empty={slot.color === 'empty'}
              >
                <ScenarioAtlasIcon
                  kind="gm-fragment"
                  src={slot.image}
                  color={slot.color}
                  spiritId={slot.spiritId}
                  size={21}
                />
              </span>
              {#if slot.index === 0 || slot.index === 4}
                <span class="gm-anchor-num">{slot.index + 1}</span>
              {/if}
            </span>
          {/each}
        </div>

        {#if duel || tracker.readyToAbsorb || tracker.activeEffectLabel || strategy}
          <div class="gm-tablet-foot">
            {#if duel || tracker.readyToAbsorb || tracker.activeEffectLabel}
              <div class="gm-verdict-row">
                {#if duel}
                  <strong
                    class="gm-duel-text"
                    class:is-coin={duel.status === 'coin_flip'}
                  >
                    {duel.summary}
                  </strong>
                {/if}
                <span class="gm-verdict-right">
                  {#if tracker.readyToAbsorb}
                    <Badge tone="success">Wisdom Ready</Badge>
                  {:else if tracker.activeEffectLabel}
                    <Badge tone="accent">{tracker.activeEffectLabel}</Badge>
                  {/if}
                  {#if duel}
                    <span class="gm-slot-count">{duel.filledCount}/8</span>
                  {/if}
                </span>
              </div>
            {/if}
            {#if strategy}
              <div
                class="gm-plan-strip"
                title={strategy.nextRaceRedPreview ?? strategy.targetReason}
              >
                <div class="gm-plan-top">
                  <span
                    class={`gm-plan-target gm-plan-target--${strategy.targetColor}`}
                    class:is-critical={strategy.targetUrgency === 'critical'}
                  >
                    {strategy.targetLabel}
                  </span>
                  <span class="gm-plan-meta">
                    {#if strategy.trainingBonusPct > 0}Train +{strategy.trainingBonusPct}%{/if}
                    {#if strategy.trainingBonusPct > 0 && strategy.nextRaceGateStatus}
                      {', '}
                    {/if}
                    {#if strategy.nextRaceGateStatus}{strategy.nextRaceGateStatus}{/if}
                  </span>
                </div>
                <span class="gm-plan-reason">{strategy.targetReason}</span>
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {:else if duel}
      {@const facilityOpts = duel.turnOptions.filter((opt) => opt.facilityIndex !== null)}
      {@const actionOpts = duel.turnOptions.filter((opt) => opt.facilityIndex === null)}
      <div class="gm-duel-panel">
        {#if strategy}
          <div
            class="gm-duel-plan"
            title={[strategy.targetReason, strategy.nextRaceRedPreview, strategy.goldSkillNote]
              .filter(Boolean)
              .join(' | ')}
          >
            <div class="gm-plan-top">
              <span
                class={`gm-plan-target gm-plan-target--${strategy.targetColor}`}
                class:is-critical={strategy.targetUrgency === 'critical'}
              >
                {strategy.targetLabel}
              </span>
              <span class="gm-plan-meta">
                Train +{strategy.trainingBonusPct}%
                {#if strategy.redEnergyDiscountPct > 0}, -EN {strategy.redEnergyDiscountPct}%{/if}
                {#if strategy.blueHintRatePct > 0}, Hint +{strategy.blueHintRatePct}%{/if}
              </span>
            </div>
            <span class="gm-plan-reason">{strategy.targetReason}</span>
            {#if strategy.nextRaceRedPreview || strategy.goldSkillNote}
              <span class="gm-plan-sub">
                {strategy.nextRaceRedPreview ?? strategy.goldSkillNote}
              </span>
            {/if}
          </div>
        {/if}
        <div class="gm-goddess-rules">
          {#each GM_ORDER as g (g.color)}
            {@const note = duel.goddessNotes[g.color]}
            {@const img = resolveGoddessPortrait(g.color, tracker.goddessImages?.[g.color])}
            <div
              class="gm-rule-row"
              class:is-eliminated={note.eliminated}
              title={`${g.name}: ${note.status}`}
            >
              <span class="gm-rule-name">
                {#if img}
                  <span class="gm-portrait-clip gm-portrait-clip--14">
                    <img
                      class="gm-tiny-portrait"
                      src={img}
                      alt=""
                      width="14"
                      height="14"
                      decoding="async"
                      onerror={() => markUrlFailed(img)}
                    />
                  </span>
                {:else}
                  <ScenarioAtlasIcon
                    kind="gm-crystal"
                    color={g.color}
                    size={12}
                  />
                {/if}
                <strong>{g.name}</strong>
              </span>
              <span class="gm-rule-status">{note.status}</span>
            </div>
          {/each}
        </div>

        {#if duel.turnOptions.length > 0}
          <div class="gm-turn-sim">
            <div class="gm-sim-head">
              <span class="gm-sim-heading">This turn</span>
              <span class="gm-sim-count">{duel.filledCount}/8</span>
            </div>
            {#if facilityOpts.length > 0}
              <div
                class="gm-sim-strip"
                style={`grid-template-columns: repeat(${facilityOpts.length}, minmax(0, 1fr))`}
              >
                {#each facilityOpts as opt (`opt-${opt.label}-${opt.addedColor}`)}
                  {@const facIcon = facilityIconForIndex(opt.facilityIndex)}
                  <div
                    class="gm-sim-tile"
                    class:is-fit-target={opt.fit === 'target'}
                    class:is-fit-risk={opt.fit === 'risk'}
                    title={`${opt.label}: ${opt.addedColor} shard${opt.count === 2 ? ' x2' : ''} -> ${opt.outcomeLabel}`}
                  >
                    <div class="gm-sim-tile-top">
                      <span class="gm-sim-fac">
                        {#if facIcon}
                          <img
                            class="gm-sim-stat-icon"
                            src={facIcon}
                            alt=""
                            width="11"
                            height="11"
                            decoding="async"
                          />
                        {/if}
                        <span>{opt.label}</span>
                      </span>
                      <span class="gm-sim-shards">
                        <ScenarioAtlasIcon
                          kind="gm-fragment"
                          src={opt.image}
                          color={opt.addedColor}
                          spiritId={opt.spiritId}
                          size={13}
                        />
                        {#if opt.count === 2}
                          <span class="gm-mini-x2">x2</span>
                        {/if}
                      </span>
                    </div>
                    <span class={`gm-sim-outcome tone-${opt.outcomeTone}`}>
                      {compactDuelOutcome(opt.outcomeLabel)}
                    </span>
                  </div>
                {/each}
              </div>
            {/if}
            {#if actionOpts.length > 0}
              <div
                class="gm-sim-actions"
                style={`grid-template-columns: repeat(${actionOpts.length}, minmax(0, 1fr))`}
              >
                {#each actionOpts as opt (`act-${opt.label}-${opt.addedColor}`)}
                  <div
                    class="gm-sim-action-cell"
                    class:is-fit-target={opt.fit === 'target'}
                    class:is-fit-risk={opt.fit === 'risk'}
                    title={`${opt.label}: ${opt.addedColor} shard${opt.count === 2 ? ' x2' : ''} -> ${opt.outcomeLabel}`}
                  >
                    <span class="gm-sim-act-label">{opt.label}</span>
                    <ScenarioAtlasIcon
                      kind="gm-fragment"
                      src={opt.image}
                      color={opt.addedColor}
                      spiritId={opt.spiritId}
                      size={12}
                    />
                    <span class={`gm-sim-outcome tone-${opt.outcomeTone}`}>
                      {compactDuelOutcome(opt.outcomeLabel)}
                    </span>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  {:else if tracker.kind === 'ura'}
    <header class="scenario-head">
      <div class="scenario-head-left">
        {#if scenarioImage && !scenarioLogoFailed}
          <img
            class="scenario-logo"
            src={scenarioImage}
            alt=""
            decoding="async"
            onerror={() => (scenarioLogoFailed = true)}
          />
        {/if}
        <h3>URA Finale</h3>
      </div>
      <div class="scenario-head-right">
        {#if tracker.totalGoals > 0}
          <Badge tone="neutral">Goals {tracker.completedGoals}/{tracker.totalGoals}</Badge>
        {/if}
        {#if tracker.happyMeekPresent}
          <span class="scenario-tag">
            Meek{tracker.happyMeekFacility ? ` @ ${tracker.happyMeekFacility}` : ''}
          </span>
        {/if}
      </div>
    </header>
    <div class="ura-row">
      <div class="ura-akikawa">
        <span>Akikawa Bond</span>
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
    <div class="ura-fac-strip">
      {#each CAREER_STAT_KEYS as key, idx (key)}
        {@const lv = tracker.facilityLevels[idx] ?? 1}
        <span class="ura-fac-item">
          <img
            src={statIcon(key)}
            alt=""
            width="12"
            height="12"
            decoding="async"
          />
          <span>{CAREER_STAT_LABELS[key].short}</span>
          <strong>Lv.{lv}</strong>
        </span>
      {/each}
    </div>
  {:else if tracker.kind === 'aoharu'}
    <header class="scenario-head">
      <div class="scenario-head-left">
        {#if scenarioImage && !scenarioLogoFailed}
          <img
            class="scenario-logo"
            src={scenarioImage}
            alt=""
            decoding="async"
            onerror={() => (scenarioLogoFailed = true)}
          />
        {/if}
        <h3>Unity Cup</h3>
      </div>
      <div class="scenario-head-right">
        {#if tracker.teamRank}
          <span class="scenario-tag">Rank {tracker.teamRank}</span>
        {/if}
        {#if tracker.turnsUntilCup !== null}
          <Badge tone={tracker.turnsUntilCup <= 2 ? 'warning' : 'neutral'}>
            Cup in {tracker.turnsUntilCup}t
          </Badge>
        {/if}
      </div>
    </header>
    <div class="flat-metrics">
      <div class="flat-metric">
        <span class="metric-with-atlas">
          <ScenarioAtlasIcon
            kind="aoharu"
            aoharuKind="burst"
            size={14}
          />
          <span>Spirit Bursts</span>
        </span>
        <strong>{tracker.spiritExplosionCount}</strong>
      </div>
      <div class="flat-metric">
        <span class="metric-with-atlas">
          <ScenarioAtlasIcon
            kind="aoharu"
            aoharuKind="spirit"
            size={14}
          />
          <span>Spirit Trainings</span>
        </span>
        <strong>{tracker.spiritTrainingCount}</strong>
      </div>
      {#if tracker.nextCupTurn}
        <div class="flat-metric">
          <span>Next Match</span>
          <strong>Turn {tracker.nextCupTurn}</strong>
        </div>
      {/if}
    </div>
  {:else if tracker.kind === 'trackblazer'}
    <header class="scenario-head">
      <div class="scenario-head-left">
        {#if scenarioImage && !scenarioLogoFailed}
          <img
            class="scenario-logo"
            src={scenarioImage}
            alt=""
            decoding="async"
            onerror={() => (scenarioLogoFailed = true)}
          />
        {/if}
        <h3>Trackblazer</h3>
      </div>
      <div class="scenario-head-right">
        <span class="scenario-tag">{tracker.coins.toLocaleString('en-US')} coins</span>
        <Badge tone="neutral">{tracker.winPoints.toLocaleString('en-US')} pts</Badge>
      </div>
    </header>
    {#if tracker.items.length > 0}
      <div class="shop-list">
        {#each tracker.items as item, idx (`${item.itemId}-${item.turnsLeft}-${idx}`)}
          {@const imgSrc = resolveItemImg(item.itemId)}
          <div class="shop-row">
            <div class="shop-left">
              {#if imgSrc}
                <img
                  class="shop-item-icon"
                  src={imgSrc}
                  alt=""
                  width="20"
                  height="20"
                  decoding="async"
                  onerror={() => markUrlFailed(imgSrc)}
                />
              {/if}
              <div class="shop-info">
                <strong>{item.name}</strong>
                {#if item.effect}
                  <span>{item.effect}</span>
                {/if}
              </div>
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
      <p class="scenario-muted">Open the Trackblazer shop in game to refresh lineup.</p>
    {/if}
    {#if tracker.owned.length > 0}
      <div class="owned-strip">
        {#each tracker.owned as owned, idx (`${owned.itemId}-${idx}`)}
          {@const ownedImg = resolveItemImg(owned.itemId)}
          <span class="owned-chip">
            {#if ownedImg}
              <img
                class="owned-item-icon"
                src={ownedImg}
                alt=""
                width="14"
                height="14"
                decoding="async"
                onerror={() => markUrlFailed(ownedImg)}
              />
            {/if}
            <span>{owned.name} x{owned.count}</span>
          </span>
        {/each}
      </div>
    {/if}
  {:else if tracker.kind === 'grand_live'}
    <header class="scenario-head">
      <div class="scenario-head-left">
        {#if scenarioImage && !scenarioLogoFailed}
          <img
            class="scenario-logo"
            src={scenarioImage}
            alt=""
            decoding="async"
            onerror={() => (scenarioLogoFailed = true)}
          />
        {/if}
        <h3>Grand Live</h3>
      </div>
      <div class="scenario-head-right">
        <Badge tone="neutral">{tracker.ownedSongsCount} songs</Badge>
        {#if tracker.nextConcertTurn}
          <span class="scenario-tag">Concert T{tracker.nextConcertTurn}</span>
        {/if}
      </div>
    </header>
    <div class="token-grid">
      {#each tracker.tokens as token (token.key)}
        {@const pct = Math.min(100, Math.round((token.value / Math.max(1, token.cap)) * 100))}
        <div class="token-row">
          <span class="token-label">
            <ScenarioAtlasIcon
              kind="gl-token"
              tokenKey={token.key}
              size={16}
            />
            <span>{token.label}</span>
          </span>
          <span class="token-bar">
            <span
              style:width={`${pct}%`}
              style:background={GL_TOKEN_COLOR[token.key]}
            ></span>
          </span>
          <strong class="token-val">{token.value}</strong>
        </div>
      {/each}
    </div>
  {:else if tracker.kind === 'project_larc'}
    <header class="scenario-head">
      <div class="scenario-head-left">
        {#if scenarioImage && !scenarioLogoFailed}
          <img
            class="scenario-logo"
            src={scenarioImage}
            alt=""
            decoding="async"
            onerror={() => (scenarioLogoFailed = true)}
          />
        {/if}
        <h3>Project L'Arc</h3>
      </div>
      <div class="scenario-head-right">
        {#if tracker.ssMatchReady}
          <Badge tone="success">SS Match Ready</Badge>
        {/if}
      </div>
    </header>
    <div class="flat-metrics">
      <div class="flat-metric">
        <span>Aptitude Pts</span>
        <strong>{tracker.aptitudePoints.toLocaleString('en-US')}</strong>
      </div>
      <div class="flat-metric">
        <span>Star Gauge</span>
        <strong>{tracker.starGauge}/5</strong>
      </div>
      {#if tracker.expectationGauge !== null}
        <div class="flat-metric">
          <span>Expectation</span>
          <strong>{tracker.expectationGauge}%</strong>
        </div>
      {/if}
    </div>
  {:else if tracker.kind === 'uaf'}
    <header class="scenario-head">
      <div class="scenario-head-left">
        {#if scenarioImage && !scenarioLogoFailed}
          <img
            class="scenario-logo"
            src={scenarioImage}
            alt=""
            decoding="async"
            onerror={() => (scenarioLogoFailed = true)}
          />
        {/if}
        <h3>U.A.F.</h3>
      </div>
      <div class="scenario-head-right">
        <Badge tone="neutral">Heat {tracker.heatCount}</Badge>
        {#if tracker.targetRank}
          <span class="scenario-tag">Target Lv.{tracker.targetRank}</span>
        {/if}
      </div>
    </header>
    <div class="flat-metrics">
      <div class="flat-metric">
        <span class="metric-with-atlas">
          <ScenarioAtlasIcon
            kind="uaf-genre"
            color="blue"
            size={14}
          />
          <span>Blue</span>
        </span>
        <strong>{tracker.blueLevel}</strong>
      </div>
      <div class="flat-metric">
        <span class="metric-with-atlas">
          <ScenarioAtlasIcon
            kind="uaf-genre"
            color="red"
            size={14}
          />
          <span>Red</span>
        </span>
        <strong>{tracker.redLevel}</strong>
      </div>
      <div class="flat-metric">
        <span class="metric-with-atlas">
          <ScenarioAtlasIcon
            kind="uaf-genre"
            color="yellow"
            size={14}
          />
          <span>Yellow</span>
        </span>
        <strong>{tracker.yellowLevel}</strong>
      </div>
    </div>
  {:else}
    <header class="scenario-head">
      <div class="scenario-head-left">
        {#if scenarioImage && !scenarioLogoFailed}
          <img
            class="scenario-logo"
            src={scenarioImage}
            alt=""
            decoding="async"
            onerror={() => (scenarioLogoFailed = true)}
          />
        {/if}
        <h3>{tracker.scenarioName}</h3>
      </div>
    </header>
    <div class="flat-metrics">
      {#each tracker.metrics as metric (metric.label)}
        <div class="flat-metric">
          <span>{metric.label}</span>
          <strong>{metric.value}</strong>
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  .scenario-section {
    --gm-red: #f43f5e;
    --gm-blue: #3b82f6;
    --gm-yellow: #f59e0b;
    --gm-tie: #94a3b8;
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 0;
    flex: 1 1 auto;
    min-width: 0;
  }

  :global(:root[data-theme='light']) .scenario-section {
    --gm-red: #e11d48;
    --gm-blue: #2563eb;
    --gm-yellow: #d97706;
    --gm-tie: #64748b;
  }

  .scenario-head {
    --control-height: var(--companion-control-height);
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    height: 32px;
    min-height: 32px;
    padding: 0 10px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .scenario-head-left {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .scenario-logo {
    height: 16px;
    width: auto;
    max-width: 40px;
    object-fit: contain;
    flex: none;
  }

  .scenario-head h3 {
    margin: 0;
    font-size: var(--font-sm);
    font-weight: 750;
    color: var(--color-text);
    white-space: nowrap;
  }

  .scenario-head-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex: none;
  }

  .gm-goddess-row {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    border-bottom: 1px solid var(--border-subtle);
    font-variant-numeric: tabular-nums;
  }

  .gm-goddess-cell {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 3px 6px;
    font-size: var(--font-xs);
    color: var(--color-text);
    white-space: nowrap;
    min-width: 0;
  }

  .gm-goddess-cell + .gm-goddess-cell {
    border-left: 1px solid var(--border-subtle);
  }

  .gm-goddess-cell--red {
    background: rgb(244 63 94 / 0.08);
  }

  .gm-goddess-cell--blue {
    background: rgb(59 130 246 / 0.08);
  }

  .gm-goddess-cell--yellow {
    background: rgb(245 158 11 / 0.08);
  }

  .gm-goddess-cell--red.is-leading {
    background: rgb(244 63 94 / 0.18);
  }

  .gm-goddess-cell--blue.is-leading {
    background: rgb(59 130 246 / 0.18);
  }

  .gm-goddess-cell--yellow.is-leading {
    background: rgb(245 158 11 / 0.18);
  }

  .gm-goddess-name {
    font-weight: 650;
    color: var(--color-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gm-goddess-lv {
    font-weight: 800;
    color: var(--color-text);
    flex: none;
  }

  .gm-goddess-cell--red .gm-goddess-lv {
    color: #fda4af;
  }

  .gm-goddess-cell--blue .gm-goddess-lv {
    color: #93c5fd;
  }

  .gm-goddess-cell--yellow .gm-goddess-lv {
    color: #fcd34d;
  }

  :global(:root[data-theme='light']) .gm-goddess-cell--red .gm-goddess-lv {
    color: #be123c;
  }

  :global(:root[data-theme='light']) .gm-goddess-cell--blue .gm-goddess-lv {
    color: #1d4ed8;
  }

  :global(:root[data-theme='light']) .gm-goddess-cell--yellow .gm-goddess-lv {
    color: #b45309;
  }

  .gm-goddess-cell.is-gold .gm-goddess-lv {
    color: var(--color-gold);
  }

  .gm-portrait-clip {
    display: inline-grid;
    place-items: center;
    border-radius: 4px;
    overflow: hidden;
    background: var(--surface-3);
    flex: none;
  }

  .gm-portrait-clip--18 {
    width: 18px;
    height: 18px;
  }

  .gm-portrait-clip--14 {
    width: 14px;
    height: 14px;
  }

  .gm-goddess-portrait,
  .gm-tiny-portrait {
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: center 42%;
    transform: scale(1.12);
    display: block;
  }

  .gm-race-cd {
    font-size: var(--font-xs);
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .gm-race-cd strong {
    color: var(--color-text);
    font-weight: 750;
  }

  .gm-view-switch {
    --segmented-compact-height: var(--companion-control-height);
    display: inline-flex;
    align-items: center;
  }

  :global([data-stage-layout='tall']) .gm-view-switch {
    --segmented-compact-height: var(--companion-control-height);
  }

  .gm-view-switch :global(.segments.compact button) {
    padding-inline: 7px;
    font-size: var(--font-xs);
    font-weight: 650;
  }

  .gm-tablet {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 4px 10px 6px;
    min-width: 0;
  }

  .gm-tree-stage {
    position: relative;
    width: 100%;
    max-width: 344px;
    height: 114px;
    margin-inline: auto;
  }

  .gm-tree-lines {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    color: var(--border-secondary);
    pointer-events: none;
  }

  .gm-tree-lines path {
    fill: none;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.24;
    vector-effect: non-scaling-stroke;
  }

  .gm-tree-lines path.is-lit {
    opacity: 0.9;
    stroke-width: 2;
  }

  .gm-tree-lines path.is-projected {
    opacity: 0.62;
    stroke-width: 1.5;
    stroke-dasharray: 3 3;
  }

  .gm-node {
    position: absolute;
    transform: translate(-50%, -50%);
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    z-index: 2;
  }

  .gm-node--crystal::before {
    content: '';
    position: absolute;
    inset: 2px;
    background: var(--card-surface-bg);
    clip-path: polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);
    z-index: -1;
  }

  .gm-node--crystal.is-lit {
    filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.26));
  }

  .gm-node--apex {
    left: 50%;
    top: 15%;
  }

  .gm-apex-medallion {
    width: 30px;
    height: 30px;
    border-radius: 6px;
    overflow: hidden;
    background: var(--surface-3);
    display: grid;
    place-items: center;
    box-shadow: 0 2px 6px rgb(0 0 0 / 0.34);
  }

  .gm-apex-medallion--red {
    background: color-mix(in srgb, #f43f5e 22%, var(--surface-2));
  }

  .gm-apex-medallion--blue {
    background: color-mix(in srgb, #3b82f6 22%, var(--surface-2));
  }

  .gm-apex-medallion--yellow {
    background: color-mix(in srgb, #f59e0b 22%, var(--surface-2));
  }

  .gm-node--apex.is-ready .gm-apex-medallion {
    box-shadow: 0 3px 12px rgb(0 0 0 / 0.48);
  }

  .gm-node--l3-0 {
    left: 25%;
    top: 41%;
  }

  .gm-node--l3-1 {
    left: 75%;
    top: 41%;
  }

  .gm-node--l2-0 {
    left: 12.5%;
    top: 63%;
  }

  .gm-node--l2-1 {
    left: 37.5%;
    top: 63%;
  }

  .gm-node--l2-2 {
    left: 62.5%;
    top: 63%;
  }

  .gm-node--l2-3 {
    left: 87.5%;
    top: 63%;
  }

  .gm-node--b-0 {
    left: 6.25%;
    top: 84%;
  }

  .gm-node--b-1 {
    left: 18.75%;
    top: 84%;
  }

  .gm-node--b-2 {
    left: 31.25%;
    top: 84%;
  }

  .gm-node--b-3 {
    left: 43.75%;
    top: 84%;
  }

  .gm-node--b-4 {
    left: 56.25%;
    top: 84%;
  }

  .gm-node--b-5 {
    left: 68.75%;
    top: 84%;
  }

  .gm-node--b-6 {
    left: 81.25%;
    top: 84%;
  }

  .gm-node--b-7 {
    left: 93.75%;
    top: 84%;
  }

  .gm-frag-socket {
    position: relative;
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
  }

  .gm-frag-socket:not(.is-empty) {
    filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.28));
  }

  .gm-frag-socket.is-empty::before {
    content: '';
    position: absolute;
    inset: 2px;
    background: var(--card-surface-bg);
    clip-path: polygon(28% 4%, 96% 4%, 96% 72%, 72% 96%, 4% 96%, 4% 28%);
    z-index: -1;
  }

  .gm-anchor-num {
    position: absolute;
    top: calc(100% + 1px);
    font-size: var(--font-xs);
    font-weight: 750;
    line-height: 1;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  :global([data-stage-layout='tall']) .scenario-head {
    height: 26px;
    min-height: 26px;
  }

  :global([data-stage-layout='tall']) .scenario-head-left h3 {
    display: none;
  }

  .gm-tablet-foot {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding-top: 4px;
    border-top: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .gm-verdict-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }

  .gm-verdict-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
  }

  .gm-verdict-right :global(.badge) {
    min-height: 16px;
    padding: 0 6px;
    font-size: var(--font-xs);
  }

  .gm-duel-text {
    font-size: var(--font-sm);
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .gm-duel-text.is-coin {
    color: var(--accent-warning);
  }

  .gm-slot-count {
    font-size: var(--font-xs);
    font-weight: 750;
    color: var(--color-text-muted);
    flex: none;
  }

  .gm-plan-strip {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding-top: 3px;
    border-top: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .gm-duel-plan {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 10px;
    border-bottom: 1px solid var(--border-subtle);
    background: var(--surface-2);
    min-width: 0;
  }

  .gm-plan-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
  }

  .gm-plan-target {
    font-size: var(--font-xs);
    font-weight: 800;
    line-height: 1.15;
    white-space: nowrap;
  }

  .gm-plan-target--red {
    color: var(--gm-red);
  }

  .gm-plan-target--blue {
    color: var(--gm-blue);
  }

  .gm-plan-target--yellow {
    color: var(--gm-yellow);
  }

  .gm-plan-target.is-critical {
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .gm-plan-meta {
    font-size: var(--font-xs);
    font-weight: 650;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gm-plan-reason {
    font-size: var(--font-xs);
    line-height: 1.25;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gm-plan-sub {
    font-size: var(--font-xs);
    line-height: 1.2;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gm-sim-tile.is-fit-target,
  .gm-sim-action-cell.is-fit-target {
    background: color-mix(in srgb, var(--accent-success) 12%, transparent);
  }

  .gm-sim-tile.is-fit-risk,
  .gm-sim-action-cell.is-fit-risk {
    background: color-mix(in srgb, var(--accent-warning) 12%, transparent);
  }

  .gm-mini-x2 {
    font-size: var(--font-xs);
    font-weight: 800;
    color: var(--accent-warning);
  }

  .gm-duel-panel {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .gm-goddess-rules {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 10px;
  }

  .gm-rule-row {
    display: grid;
    grid-template-columns: 72px minmax(0, 1fr);
    align-items: center;
    gap: 6px;
    font-size: var(--font-xs);
    line-height: 1.25;
  }

  .gm-rule-row.is-eliminated {
    opacity: 0.45;
  }

  .gm-rule-row.is-eliminated .gm-rule-status {
    text-decoration: line-through;
  }

  .gm-rule-name {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
    flex: none;
  }

  .gm-rule-name strong {
    color: var(--color-text);
    font-weight: 700;
  }

  .gm-rule-status {
    color: var(--color-text-muted);
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .gm-turn-sim {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 5px 10px 6px;
    border-top: 1px solid var(--border-subtle);
  }

  .gm-sim-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    font-variant-numeric: tabular-nums;
  }

  .gm-sim-heading {
    font-size: var(--font-xs);
    font-weight: 750;
    color: var(--color-text-subtle);
  }

  .gm-sim-count {
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-subtle);
  }

  .gm-sim-strip {
    display: grid;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    overflow: hidden;
    min-width: 0;
  }

  .gm-sim-tile {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 4px 5px;
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }

  .gm-sim-tile + .gm-sim-tile {
    border-left: 1px solid var(--border-subtle);
  }

  .gm-sim-tile-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 3px;
    min-width: 0;
  }

  .gm-sim-fac {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex: none;
    font-size: var(--font-xs);
    font-weight: 750;
    color: var(--color-text);
  }

  .gm-sim-stat-icon {
    width: 10px;
    height: 10px;
    object-fit: contain;
    flex: none;
  }

  .gm-sim-shards {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    flex: none;
  }

  .gm-sim-outcome {
    font-size: var(--font-xs);
    color: var(--color-text-muted);
    font-weight: 650;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .gm-sim-actions {
    display: grid;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    overflow: hidden;
    min-width: 0;
  }

  .gm-sim-action-cell {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 3px 5px;
    min-width: 0;
    font-size: var(--font-xs);
    font-variant-numeric: tabular-nums;
  }

  .gm-sim-action-cell + .gm-sim-action-cell {
    border-left: 1px solid var(--border-subtle);
  }

  .gm-sim-act-label {
    font-weight: 700;
    color: var(--color-text);
    flex: none;
  }

  .gm-sim-outcome.tone-red {
    color: #fda4af;
  }

  .gm-sim-outcome.tone-blue {
    color: #93c5fd;
  }

  .gm-sim-outcome.tone-yellow {
    color: #fcd34d;
  }

  .gm-sim-outcome.tone-tie {
    color: var(--accent-warning);
  }

  :global(:root[data-theme='light']) .gm-sim-outcome.tone-red {
    color: #be123c;
  }

  :global(:root[data-theme='light']) .gm-sim-outcome.tone-blue {
    color: #1d4ed8;
  }

  :global(:root[data-theme='light']) .gm-sim-outcome.tone-yellow {
    color: #b45309;
  }

  :global([data-stage-layout='tall']) .gm-goddess-name {
    display: none;
  }

  .scenario-tag {
    font-size: var(--font-sm);
    font-weight: 650;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .scenario-muted {
    margin: 0;
    padding: 8px 10px;
    font-size: var(--font-sm);
    color: var(--color-text-muted);
  }

  .ura-row {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px 6px;
  }

  .ura-akikawa {
    display: flex;
    justify-content: space-between;
    font-size: var(--font-sm);
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .ura-akikawa strong {
    color: var(--color-text);
  }

  .ura-akikawa strong.tone-ok {
    color: var(--bond-gain, #22c55e);
  }

  .ura-fac-strip {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 6px 10px 8px;
    border-top: 1px solid var(--border-subtle);
    font-size: var(--font-xs);
    font-variant-numeric: tabular-nums;
  }

  .ura-fac-item {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    color: var(--color-text-muted);
  }

  .ura-fac-item strong {
    color: var(--color-text);
    font-weight: 750;
  }

  .flat-metrics {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    padding: 8px 10px;
    font-variant-numeric: tabular-nums;
  }

  .flat-metric {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .flat-metric span {
    font-size: var(--font-xs);
    color: var(--color-text-subtle);
  }

  .metric-with-atlas {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .flat-metric strong {
    font-size: var(--font-sm);
    font-weight: 750;
    color: var(--color-text);
  }

  .shop-list {
    display: flex;
    flex-direction: column;
    padding: 4px 10px 6px;
  }

  .shop-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 3px 0;
    border-bottom: 1px solid color-mix(in srgb, var(--border-subtle) 70%, transparent);
    font-size: var(--font-sm);
  }

  .shop-row:last-child {
    border-bottom: 0;
  }

  .shop-left {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .shop-item-icon {
    width: 20px;
    height: 20px;
    object-fit: contain;
    flex: none;
  }

  .shop-info {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
  }

  .shop-info strong {
    color: var(--color-text);
    font-weight: 650;
  }

  .shop-info span {
    font-size: var(--font-xs);
    color: var(--color-text-muted);
  }

  .shop-meta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    font-variant-numeric: tabular-nums;
  }

  .shop-price {
    font-weight: 700;
    color: var(--color-text);
  }

  .shop-turns {
    color: var(--color-text-muted);
    font-size: var(--font-xs);
  }

  .owned-strip {
    display: flex;
    gap: 5px;
    overflow-x: auto;
    padding: 6px 10px 8px;
    border-top: 1px solid var(--border-subtle);
    scrollbar-width: thin;
  }

  .owned-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: var(--font-xs);
    font-weight: 650;
    white-space: nowrap;
    flex: none;
  }

  .owned-item-icon {
    width: 14px;
    height: 14px;
    object-fit: contain;
    flex: none;
  }

  .token-grid {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 8px 10px;
    font-variant-numeric: tabular-nums;
  }

  .token-row {
    display: grid;
    grid-template-columns: 74px minmax(0, 1fr) 36px;
    align-items: center;
    gap: 8px;
    font-size: var(--font-sm);
  }

  .token-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    color: var(--color-text-muted);
    font-weight: 650;
    white-space: nowrap;
  }

  .token-bar {
    height: 5px;
    border-radius: 0;
    background: var(--surface-3);
    overflow: hidden;
  }

  .token-bar span {
    display: block;
    height: 100%;
  }

  .token-val {
    text-align: right;
    color: var(--color-text);
    font-weight: 750;
  }
</style>
