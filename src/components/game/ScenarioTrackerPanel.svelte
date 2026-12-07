<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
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
    red: '#f43f5e',
    blue: '#3b82f6',
    yellow: '#f59e0b',
    tie: '#94a3b8',
    empty: 'currentColor'
  };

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
</script>

<section
  class="scenario-section"
  aria-label="Scenario tracker"
>
  {#if tracker.kind === 'grand_masters'}
    {@const duel = tracker.duel}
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
          <span class="gm-race-cd">
            {duel.nextRaceLabel}
            <strong>
              {duel.nextRaceTurnsUntil <= 0 ? 'now' : `in ${duel.nextRaceTurnsUntil}`}
            </strong>
          </span>
        {/if}
        {#if duel}
          <div class="gm-duel-btn">
            <Button
              variant={duelOpen ? 'primary' : 'secondary'}
              size="sm"
              ariaExpanded={duelOpen}
              onclick={() => (duelOpen = !duelOpen)}
            >
              {duelOpen ? 'Tree' : 'Duel'}
            </Button>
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
        <div
          class={`gm-goddess-cell gm-goddess-cell--${g.color}`}
          class:is-gold={lv >= 4}
          class:is-leading={isLeading}
          title={`${g.name} Knowledge Lv.${lv}${lv >= 4 ? ' (end-of-career gold skill unlocked)' : ''}`}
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
              size={16}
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
            viewBox="0 0 256 120"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <path
              d="M 16 94 V 82 H 48 V 94 M 32 82 V 68"
              class:is-lit={bracketActive(l2[0])}
              stroke={bracketColor(l2[0])}
            />
            <path
              d="M 80 94 V 82 H 112 V 94 M 96 82 V 68"
              class:is-lit={bracketActive(l2[1])}
              stroke={bracketColor(l2[1])}
            />
            <path
              d="M 144 94 V 82 H 176 V 94 M 160 82 V 68"
              class:is-lit={bracketActive(l2[2])}
              stroke={bracketColor(l2[2])}
            />
            <path
              d="M 208 94 V 82 H 240 V 94 M 224 82 V 68"
              class:is-lit={bracketActive(l2[3])}
              stroke={bracketColor(l2[3])}
            />

            <path
              d="M 32 68 V 56 H 96 V 68 M 64 56 V 42"
              class:is-lit={bracketActive(l3[0])}
              stroke={bracketColor(l3[0])}
            />
            <path
              d="M 160 68 V 56 H 224 V 68 M 192 56 V 42"
              class:is-lit={bracketActive(l3[1])}
              stroke={bracketColor(l3[1])}
            />

            <path
              d="M 64 42 V 30 H 128"
              class:is-lit={bracketActive(l3[0])}
              stroke={bracketColor(l3[0])}
            />
            <path
              d="M 192 42 V 30 H 128"
              class:is-lit={bracketActive(l3[1])}
              stroke={bracketColor(l3[1])}
            />
            <path
              d="M 128 30 V 16"
              class:is-lit={bothL3Filled && bracketActive(apexState)}
              class:is-projected={apexProjected}
              stroke={bothL3Filled || apexProjected
                ? bracketColor(apexState)
                : bracketColor('empty')}
            />
          </svg>

          <span
            class="gm-node gm-node--apex"
            class:is-ready={tracker.readyToAbsorb}
            class:is-projected={apexProjected}
            title={duel ? `Goddess Wisdom: ${duel.summary}` : 'Goddess Wisdom'}
          >
            {#if apexPortrait}
              <span class="gm-apex-medallion">
                <img
                  class="gm-goddess-portrait"
                  src={apexPortrait}
                  alt={apexColor ? goddessName(apexColor) : ''}
                  width="24"
                  height="24"
                  decoding="async"
                  onerror={() => markUrlFailed(apexPortrait)}
                />
              </span>
            {:else}
              <ScenarioAtlasIcon
                kind="gm-crystal"
                src={duel?.apexImage}
                color={apexState}
                size={22}
                alt={apexColor ? goddessName(apexColor) : ''}
              />
            {/if}
          </span>

          {#each l3 as c, idx (`l3-${idx}`)}
            <span
              class={`gm-node gm-node--l3-${idx}`}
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
                size={16}
                alt={c !== 'empty' ? goddessName(c) : ''}
              />
            </span>
          {/each}

          {#each l2 as c, idx (`l2-${idx}`)}
            <span
              class={`gm-node gm-node--l2-${idx}`}
              title={c === 'empty'
                ? `Tier 2 crystal ${idx + 1}`
                : `Tier 2 crystal ${idx + 1}: ${goddessName(c)}`}
            >
              <ScenarioAtlasIcon
                kind="gm-crystal"
                src={duel?.layer2Images?.[idx]}
                color={c}
                size={13}
              />
            </span>
          {/each}

          {#each tracker.fragments as slot (slot.index)}
            <span
              class={`gm-node gm-node--b-${slot.index}`}
              class:is-anchor={slot.index === 0 || slot.index === 4}
              title={slot.label}
            >
              <span class="gm-frag-socket">
                <ScenarioAtlasIcon
                  kind="gm-fragment"
                  src={slot.image}
                  color={slot.color}
                  spiritId={slot.spiritId}
                  size={20}
                />
              </span>
              {#if slot.index === 0 || slot.index === 4}
                <span class="gm-anchor-num">{slot.index + 1}</span>
              {/if}
            </span>
          {/each}
        </div>

        <div class="gm-tablet-foot">
          <div class="gm-verdict-row">
            {#if tracker.readyToAbsorb}
              <span class="gm-status-pill is-ready">Wisdom Ready</span>
            {:else if tracker.activeEffectLabel}
              <span class="gm-status-pill is-active">{tracker.activeEffectLabel}</span>
            {/if}
            {#if duel}
              <strong
                class="gm-duel-text"
                class:is-coin={duel.status === 'coin_flip'}
              >
                {duel.summary}
              </strong>
              <span class="gm-slot-count">{duel.filledCount}/8</span>
            {/if}
          </div>

          {#if duel && duel.actionShards.length > 0}
            <div class="gm-action-shards">
              {#each duel.actionShards as act (`act-${act.label}`)}
                <span
                  class="gm-mini-opt"
                  title={`${act.label} grants ${goddessName(act.color)}${act.doubled ? ' x2' : ''} shard`}
                >
                  <span>{act.label}</span>
                  <ScenarioAtlasIcon
                    kind="gm-fragment"
                    src={act.image}
                    color={act.color}
                    spiritId={act.spiritId}
                    size={13}
                  />
                  {#if act.doubled}
                    <span class="gm-mini-x2">x2</span>
                  {/if}
                </span>
              {/each}
            </div>
          {/if}
        </div>
      </div>
    {:else if duel}
      <div class="gm-duel-panel">
        <div class="gm-goddess-rules">
          {#each GM_ORDER as g (g.color)}
            {@const note = duel.goddessNotes[g.color]}
            {@const img = resolveGoddessPortrait(g.color, tracker.goddessImages?.[g.color])}
            <div
              class="gm-rule-row"
              class:is-eliminated={note.eliminated}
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
                    size={13}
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
            <span class="gm-sim-heading">This turn</span>
            <div class="gm-sim-grid">
              {#each duel.turnOptions as opt (`opt-${opt.label}-${opt.addedColor}`)}
                {@const facIcon = facilityIconForIndex(opt.facilityIndex)}
                <div class="gm-sim-row">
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
                      size={14}
                    />
                    {#if opt.count === 2}
                      <span class="gm-mini-x2">x2</span>
                    {/if}
                  </span>
                  <span class="gm-sim-arrow">→</span>
                  <span
                    class="gm-sim-outcome"
                    class:is-tie={opt.outcomeTone === 'tie'}
                  >
                    {opt.outcomeLabel}
                  </span>
                </div>
              {/each}
            </div>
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
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 0;
    flex: 1 1 auto;
    min-width: 0;
  }

  .scenario-head {
    --control-height: 24px;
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
    font-size: 12px;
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
    padding: 4px 6px;
    font-size: 10.5px;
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
    border-radius: 50%;
    overflow: hidden;
    background: #eef2f7;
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
    object-position: center 54%;
    transform: scale(1.22);
    display: block;
  }

  .gm-race-cd {
    font-size: 10px;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .gm-race-cd strong {
    color: var(--color-text);
    font-weight: 750;
  }

  .gm-duel-btn {
    --control-height: 22px;
  }

  .gm-duel-btn :global(.ui-button) {
    height: 22px;
    min-height: 22px;
    padding: 0 8px;
    border-radius: var(--radius-sm);
    font-size: 10.5px;
  }

  .gm-tablet {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 8px 8px;
    min-width: 0;
  }

  .gm-tree-stage {
    position: relative;
    width: 100%;
    max-width: 288px;
    height: 128px;
    margin-inline: auto;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--surface-2) 70%, var(--surface-1, transparent));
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
    stroke-linecap: square;
    stroke-linejoin: miter;
    opacity: 0.3;
    vector-effect: non-scaling-stroke;
  }

  .gm-tree-lines path.is-lit {
    opacity: 0.88;
    stroke-width: 2;
  }

  .gm-tree-lines path.is-projected {
    opacity: 0.58;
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

  .gm-node--apex {
    left: 50%;
    top: 13.5%;
  }

  .gm-node--apex.is-projected {
    opacity: 0.72;
  }

  .gm-apex-medallion {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    overflow: hidden;
    border: 1px solid var(--border-secondary);
    background: #eef2f7;
    display: grid;
    place-items: center;
  }

  .gm-node--apex.is-ready .gm-apex-medallion {
    box-shadow: 0 2px 8px rgb(0 0 0 / 0.38);
  }

  .gm-node--l3-0 {
    left: 25%;
    top: 35%;
  }

  .gm-node--l3-1 {
    left: 75%;
    top: 35%;
  }

  .gm-node--l2-0 {
    left: 12.5%;
    top: 56.5%;
  }

  .gm-node--l2-1 {
    left: 37.5%;
    top: 56.5%;
  }

  .gm-node--l2-2 {
    left: 62.5%;
    top: 56.5%;
  }

  .gm-node--l2-3 {
    left: 87.5%;
    top: 56.5%;
  }

  .gm-node--b-0 {
    left: 6.25%;
    top: 78.5%;
  }

  .gm-node--b-1 {
    left: 18.75%;
    top: 78.5%;
  }

  .gm-node--b-2 {
    left: 31.25%;
    top: 78.5%;
  }

  .gm-node--b-3 {
    left: 43.75%;
    top: 78.5%;
  }

  .gm-node--b-4 {
    left: 56.25%;
    top: 78.5%;
  }

  .gm-node--b-5 {
    left: 68.75%;
    top: 78.5%;
  }

  .gm-node--b-6 {
    left: 81.25%;
    top: 78.5%;
  }

  .gm-node--b-7 {
    left: 93.75%;
    top: 78.5%;
  }

  .gm-frag-socket {
    width: 22px;
    height: 22px;
    display: grid;
    place-items: center;
    border-radius: 3px;
    background: var(--surface-2);
  }

  .gm-anchor-num {
    position: absolute;
    top: calc(100% + 1px);
    font-size: 8px;
    font-weight: 800;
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
    gap: 5px;
    min-width: 0;
  }

  .gm-verdict-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }

  .gm-status-pill {
    padding: 1px 6px;
    border-radius: var(--radius-pill);
    font-size: 9.5px;
    font-weight: 750;
    flex: none;
  }

  .gm-status-pill.is-ready {
    background: var(--bond-gain-soft, rgb(34 197 94 / 0.18));
    color: var(--bond-gain, #22c55e);
  }

  .gm-status-pill.is-active {
    background: var(--surface-3);
    color: var(--color-text);
  }

  .gm-duel-text {
    font-size: 11px;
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
    font-size: 10px;
    font-weight: 700;
    color: var(--color-text-muted);
    flex: none;
  }

  .gm-action-shards {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 4px;
  }

  .gm-mini-opt {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 20px;
    padding: 0 5px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: 10px;
    font-weight: 650;
    line-height: 1;
    white-space: nowrap;
  }

  .gm-mini-x2 {
    font-size: 9px;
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
    gap: 3px;
    padding: 6px 8px;
  }

  .gm-rule-row {
    display: grid;
    grid-template-columns: 84px minmax(0, 1fr);
    align-items: center;
    gap: 6px;
    font-size: 10.5px;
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .gm-turn-sim {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 5px 8px 7px;
    border-top: 1px solid var(--border-subtle);
  }

  .gm-sim-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 3px 10px;
    min-width: 0;
  }

  :global([data-stage-layout='tall']) .gm-sim-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .gm-sim-heading {
    font-size: 9.5px;
    font-weight: 750;
    color: var(--color-text-subtle);
  }

  .gm-sim-row {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    font-size: 10px;
    font-variant-numeric: tabular-nums;
  }

  .gm-sim-fac {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    width: 40px;
    flex: none;
    font-weight: 750;
    color: var(--color-text);
  }

  .gm-sim-stat-icon {
    width: 11px;
    height: 11px;
    object-fit: contain;
    flex: none;
  }

  .gm-sim-shards {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    width: 28px;
    flex: none;
  }

  .gm-sim-arrow {
    color: var(--color-text-subtle);
    font-size: 9.5px;
  }

  .gm-sim-outcome {
    color: var(--color-text-muted);
    font-weight: 600;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .gm-sim-outcome.is-tie {
    color: var(--accent-warning);
  }

  :global([data-stage-layout='tall']) .gm-goddess-name {
    display: none;
  }

  .scenario-tag {
    font-size: 11px;
    font-weight: 650;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .scenario-muted {
    margin: 0;
    padding: 8px 10px;
    font-size: 11px;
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
    font-size: 11px;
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
    font-size: 10.5px;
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
    font-size: 10px;
    color: var(--color-text-subtle);
  }

  .metric-with-atlas {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .flat-metric strong {
    font-size: 13px;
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
    font-size: 11px;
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
    font-size: 10px;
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
    font-size: 10px;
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
    font-size: 10px;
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
    font-size: 11px;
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
