<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import type { HudDisplay } from '@/pages/companion/career/display/training-display';
  import type { HudNumbers, NumberStyle } from '@/pages/companion/career/display/hud-numbers';
  import Button from '@/components/controls/Button.svelte';
  import Artwork from './Artwork.svelte';
  import BondMeter from './BondMeter.svelte';
  import LimitBreak from './LimitBreak.svelte';
  import ScenarioAtlasIcon from './ScenarioAtlasIcon.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { CareerDeckBonuses } from '@/pages/companion/career/career-race';
  import {
    CAREER_STAT_KEYS,
    CAREER_STAT_LABELS,
    type CareerAkikawaFanFest,
    type CareerDeckPartner
  } from './career-types';

  interface Props {
    hud: HudDisplay;
    numbers: Pick<HudNumbers, 'bond' | 'slots'>;
    partners: CareerDeckPartner[];
    highlightedFacility?: number | null;
    selectedPartnerSlot?: number | null;
    hoveredPartnerSlot?: number | null;
    eventBondPreview?: ReadonlyMap<number, number> | null;
    deckBonuses?: CareerDeckBonuses | null;
    akikawaFanFest?: CareerAkikawaFanFest | null;
    onhidemaxedchange?: (hide: boolean) => void;
    onhoverpartner?: (slot: number | null) => void;
    onselectpartner?: (slot: number | null) => void;
    /** Leaves out the heading and empty message, for cards and staff that stand alone. */
    bare?: boolean;
    withoutSlots?: ReadonlySet<number>;
  }

  let {
    hud,
    numbers,
    partners,
    highlightedFacility = null,
    selectedPartnerSlot = null,
    hoveredPartnerSlot = null,
    eventBondPreview = null,
    deckBonuses = null,
    akikawaFanFest = null,
    onhidemaxedchange,
    onhoverpartner,
    onselectpartner,
    bare = false,
    withoutSlots
  }: Props = $props();

  const hideMaxed = $derived(hud.hideMaxed);
  const failedIcons = new SvelteSet<string>();
  const visiblePartners = $derived(
    hideMaxed ? partners.filter((partner) => partner.bond < 100) : partners
  );

  const allDeckCards = $derived(partners.filter((partner) => !partner.isSpecialNpc));
  const deckCards = $derived(
    visiblePartners.filter((partner) => !partner.isSpecialNpc && !withoutSlots?.has(partner.slot))
  );
  const largestBond = $derived.by(() => {
    if (!hud.show.bondValues) return 1;
    let size = 100;
    for (const { slot } of deckCards) {
      size = Math.max(size, numbers.slots[slot]?.size ?? numbers.bond.size);
    }

    return size / 100;
  });

  const specialNpcs = $derived(partners.filter((partner) => partner.isSpecialNpc));
  const akikawaNpc = $derived(
    specialNpcs.find((n) => n.charaId === 102 || n.charaId === 9002 || /akikawa/i.test(n.name)) ??
      null
  );
  const otherNpcs = $derived(specialNpcs.filter((n) => n !== akikawaNpc));
  const maxedCount = $derived(partners.filter((partner) => partner.bond >= 100).length);

  interface UnifiedStaffEntry {
    key: string;
    partner: CareerDeckPartner;
    isAkikawa: boolean;
    roleLabel: string;
  }

  function formatCompactCount(n: number): string {
    if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
    return String(Math.round(n));
  }

  function staffRoleLabel(partner: CareerDeckPartner, isAkikawa: boolean): string {
    if (isAkikawa) return 'Director';
    if (/etsuko|reporter|otonashi/i.test(partner.name) || partner.charaId === 9003) {
      return 'Reporter';
    }
    return 'Scenario';
  }

  const staffCards = $derived.by<UnifiedStaffEntry[]>(() => {
    const out: UnifiedStaffEntry[] = [];
    if (akikawaNpc || (akikawaFanFest && akikawaFanFest.applicable)) {
      const bond = akikawaFanFest?.bond ?? akikawaNpc?.bond ?? 0;
      const bondTarget = akikawaFanFest?.applicable ? akikawaFanFest.bondTarget : 60;
      const basePartner: CareerDeckPartner = akikawaNpc ?? {
        slot: 102,
        supportCardId: null,
        charaId: 9002,
        name: 'Director Akikawa',
        initials: 'DA',
        type: 'friend',
        limitBreak: null,
        bond,
        cutoff: bondTarget,
        trainingBondGain: 0,
        trainingUsefulBondGain: 0,
        reachesCutoff: false,
        isFriendOrGroup: true,
        isSpecialNpc: true,
        hasHint: false,
        facilityIndex: null,
        isRainbowReady: false
      };
      out.push({
        key: 'staff-akikawa',
        partner: {
          ...basePartner,
          type: basePartner.type ?? 'friend',
          bond,
          cutoff: bondTarget
        },
        isAkikawa: true,
        roleLabel: staffRoleLabel(basePartner, true)
      });
    }
    otherNpcs.forEach((npc, idx) => {
      out.push({
        key: `staff-${npc.charaId}-${idx}`,
        partner: {
          ...npc,
          type: npc.type ?? 'friend',
          cutoff: npc.cutoff > 0 ? npc.cutoff : 60
        },
        isAkikawa: false,
        roleLabel: staffRoleLabel(npc, false)
      });
    });
    return out;
  });

  function facilityStatKey(index: number | null): (typeof CAREER_STAT_KEYS)[number] | null {
    if (index === null) return null;
    return CAREER_STAT_KEYS[index] ?? null;
  }

  function isPartnerActiveRainbow(partner: CareerDeckPartner): boolean {
    if (!partner.isRainbowReady || partner.facilityIndex === null) return false;
    const facKey = facilityStatKey(partner.facilityIndex);
    return facKey !== null && partner.type === facKey;
  }

  function bondColorClass(bond: number, cutoff: number): string {
    const effective = cutoff > 0 ? cutoff : 80;
    if (bond >= 100) return 'is-max';
    if (bond >= effective) return 'is-rainbow';
    if (bond >= 60) return 'is-mid';
    return 'is-low';
  }

  function fitName(node: HTMLElement) {
    const observer = new ResizeObserver(() => {
      node.toggleAttribute('data-culled', node.scrollWidth > node.clientWidth);
    });
    observer.observe(node);

    return { destroy: () => observer.disconnect() };
  }
</script>

{#snippet partnerName(partner: CareerDeckPartner)}
  {#if hud.deckNames === 'full'}
    <strong
      class="deck-card-name full"
      title={partner.title ?? partner.name}
    >
      {partner.name}
    </strong>
  {:else if hud.deckNames === 'auto'}
    <strong
      class="deck-card-name"
      use:fitName
      title={partner.title ?? partner.name}
    >
      {partner.name}
    </strong>
  {/if}
{/snippet}

{#snippet bondAmount(partner: CareerDeckPartner, style: NumberStyle)}
  <span
    class={`deck-bond-num ${bondColorClass(partner.bond, partner.cutoff)}`}
    class:separate={style.position !== 'inline'}
    style:--bond-scale={style.size / 100}
    title={`Bond ${partner.bond} / 100`}
  >
    {partner.bond}
  </span>
{/snippet}

<section
  class="deck-section"
  class:grid={hud.deck === 'grid'}
  class:strip={hud.deck === 'strip'}
  class:bare
  class:full-names={hud.deckNames === 'full'}
  style:--deck-columns={hud.deckColumns || undefined}
  aria-label="Support deck, bonds, and chain progression"
>
  {#if !bare}
    <header class="deck-head hud-panel-head">
      <h3>Support Deck</h3>
      <div class="deck-head-right">
        {#if hud.show.deckBonuses && deckBonuses?.hasMasterData}
          <span
            class="deck-bonuses"
            title={deckBonuses.nextRaceBreakpoint
              ? `Deck Race Bonus +${deckBonuses.raceBonusPct}% (need +${deckBonuses.nextRaceBreakpoint.deficitPct}% for ${deckBonuses.nextRaceBreakpoint.targetPct}%: ${deckBonuses.nextRaceBreakpoint.benefit}). Fan Bonus +${deckBonuses.fanBonusPct}%.`
              : `Deck Race Bonus +${deckBonuses.raceBonusPct}%, Fan Bonus +${deckBonuses.fanBonusPct}%`}
          >
            Race +{deckBonuses.raceBonusPct}% / Fan +{deckBonuses.fanBonusPct}%
          </span>
        {/if}
        {#if maxedCount > 0}
          <div class="deck-maxed-btn">
            <Button
              variant="secondary"
              size="sm"
              onclick={() => onhidemaxedchange?.(!hideMaxed)}
            >
              {hideMaxed ? `All (${partners.length})` : `Hide 100 (${maxedCount})`}
            </Button>
          </div>
        {/if}
      </div>
    </header>
  {/if}

  {#if deckCards.length === 0}
    {#if !bare && !withoutSlots?.size}
      <p class="deck-empty">
        {allDeckCards.length > 0 && hideMaxed
          ? 'All support cards have reached 100 bond.'
          : 'No support cards in this snapshot yet.'}
      </p>
    {/if}
  {:else}
    <div
      class="deck-list"
      style:--largest-bond={largestBond}
      class:fixed={hud.deckColumns > 0}
      class:six-cards={deckCards.length === 6}
      role="list"
    >
      {#each deckCards as partner (`${partner.slot}-${partner.charaId}-${partner.supportCardId ?? 'card'}`)}
        {@const bondStyle = numbers.slots[partner.slot] ?? numbers.bond}
        {@const inlineBond = hud.show.bondValues && bondStyle.position === 'inline'}
        {@const facKey = facilityStatKey(partner.facilityIndex)}
        {@const facilityIcon = facKey && statIcon(facKey)}
        {@const evBondDelta = eventBondPreview?.get(partner.slot) ?? 0}
        {@const hasEventPreview = Boolean(eventBondPreview && eventBondPreview.size > 0)}
        {@const isEventTarget = evBondDelta !== 0}
        {@const effectiveGain = hasEventPreview
          ? Math.max(0, evBondDelta)
          : partner.trainingBondGain}
        {@const effectiveReachesCutoff = hasEventPreview
          ? partner.cutoff > 0 &&
            partner.bond < partner.cutoff &&
            partner.bond + effectiveGain >= partner.cutoff
          : partner.reachesCutoff}
        {@const effectiveUnlocksRainbow = hasEventPreview
          ? !partner.isFriendOrGroup && partner.bond < 80 && partner.bond + effectiveGain >= 80
          : Boolean(partner.unlocksRainbow)}
        {@const isPinned = selectedPartnerSlot === partner.slot}
        {@const isHoveredCard = hoveredPartnerSlot === partner.slot}
        {@const isActiveFac =
          isEventTarget ||
          isPinned ||
          isHoveredCard ||
          (!hasEventPreview &&
            highlightedFacility !== null &&
            partner.facilityIndex === highlightedFacility)}
        {@const showGainPreview =
          (isEventTarget ||
            (!hasEventPreview &&
              highlightedFacility !== null &&
              partner.facilityIndex === highlightedFacility)) &&
          (hasEventPreview || highlightedFacility !== null)}
        {@const displayedGain = showGainPreview ? effectiveGain : 0}
        {@const isDimmed = hasEventPreview
          ? !isEventTarget
          : highlightedFacility !== null &&
            partner.facilityIndex !== highlightedFacility &&
            !isPinned &&
            !isHoveredCard}
        {@const activeRainbow = hud.show.deckRainbows && isPartnerActiveRainbow(partner)}
        {@const typeIcon = partner.type && statIcon(partner.type)}
        {@const isGroupCard = partner.type === 'group'}
        {@const chainTotal = partner.chainTotal ?? 0}
        {@const chainStep = partner.chainStep ?? 0}
        {@const chainSteps = Array.from({ length: chainTotal }, (_, idx) => idx)}
        <div
          class="deck-row"
          data-part={`card${partner.slot}`}
          class:is-rainbow={activeRainbow}
          class:is-active-fac={isActiveFac}
          class:is-pinned={isPinned}
          class:is-dimmed={isDimmed}
          role="listitem"
        >
          <button
            type="button"
            class="deck-row-btn"
            class:large-bond={hud.show.bondValues && bondStyle.size > 175}
            aria-pressed={isPinned}
            title={`${partner.name}${partner.hintGainPerHit && partner.hintGainPerHit > 1 ? ` (Hint +${partner.hintGainPerHit} Lv per trigger)` : ''}. Click to pin hints.`}
            onmouseenter={() => onhoverpartner?.(partner.slot)}
            onmouseleave={() => onhoverpartner?.(null)}
            onclick={() => onselectpartner?.(isPinned ? null : partner.slot)}
          >
            {#if hud.show.bondValues && bondStyle.position === 'start'}
              {@render bondAmount(partner, bondStyle)}
            {/if}
            {#if hud.show.deckArt}
              <div class="deck-art-wrap">
                <Artwork
                  src={partner.image}
                  alt={partner.name}
                  kind="card"
                  size="xs"
                />
                {#if hud.show.deckHints && partner.hasHint}
                  <span
                    class="deck-hint-dot"
                    class:is-maxed={partner.allHintsMaxed}
                    title={partner.allHintsMaxed
                      ? 'Skill hint available, but all training hints on this card are maxed or owned'
                      : `Skill hint available (+${partner.hintGainPerHit ?? 1} Lv)`}
                  >
                    !
                  </span>
                {/if}
              </div>
            {/if}

            {#if !hud.show.deckArt && hud.deckNames !== 'full'}
              <span
                class="deck-slot"
                title={partner.name}
              >
                {partner.slot}
                <span class="sr-only">{partner.name}</span>
              </span>
            {/if}
            <div class="row-main">
              <div class="row-top">
                {#if !hud.show.deckArt && hud.show.deckHints && partner.hasHint}
                  <span
                    class="deck-hint-dot inline"
                    class:is-maxed={partner.allHintsMaxed}
                    title="Skill hint available"
                  >
                    !
                  </span>
                {/if}
                {#if hud.show.deckIcons && typeIcon && !failedIcons.has(typeIcon)}
                  <img
                    class="deck-type-icon"
                    src={typeIcon}
                    onerror={() => failedIcons.add(typeIcon)}
                    alt={partner.type ?? ''}
                    width="12"
                    height="12"
                    decoding="async"
                  />
                {/if}
                {@render partnerName(partner)}
                {#if hud.show.limitBreaks && partner.limitBreak !== null}
                  <span class="deck-lb">
                    <LimitBreak value={partner.limitBreak} />
                  </span>
                {/if}
                {#if displayedGain > 0}
                  <span
                    class="deck-gain-tag"
                    class:is-unlock={effectiveUnlocksRainbow}
                    title={effectiveUnlocksRainbow
                      ? `+${displayedGain} bond unlocks Rainbow`
                      : `+${displayedGain} bond`}
                  >
                    +{displayedGain}
                  </span>
                {:else if showGainPreview && hasEventPreview && evBondDelta < 0}
                  <span class="deck-loss-tag">{evBondDelta}</span>
                {/if}
                {#if hud.show.chains && chainSteps.length > 0}
                  <span
                    class="chain-pips"
                    class:is-group={isGroupCard}
                    aria-label={`Chain ${chainStep} of ${chainTotal}${partner.chainEnded ? ' (ended early)' : ''}`}
                    title={`Support event chain: ${chainStep}/${chainTotal}${partner.chainEnded ? ' (ended early)' : ''}`}
                  >
                    {#each chainSteps as idx (idx)}
                      {@const done = idx < chainStep}
                      {@const endedHere = Boolean(partner.chainEnded) && !done}
                      {@const storyState = done
                        ? isGroupCard
                          ? 'group'
                          : 'done'
                        : endedHere
                          ? 'ended'
                          : 'pending'}
                      <ScenarioAtlasIcon
                        kind="story-progress"
                        {storyState}
                        size={10}
                      />
                    {/each}
                  </span>
                {/if}
              </div>

              {#if inlineBond || hud.show.bondBars}
                <div class="row-bond-inline">
                  {#if inlineBond}
                    {@render bondAmount(partner, bondStyle)}
                  {/if}

                  {#if hud.show.bondBars}
                    <div class="deck-meter-flex">
                      <BondMeter
                        value={partner.bond}
                        cutoff={partner.cutoff}
                        projectedGain={displayedGain}
                        reachesCutoff={showGainPreview && effectiveReachesCutoff}
                        unlocksRainbow={showGainPreview && effectiveUnlocksRainbow}
                        rainbowReady={partner.isRainbowReady}
                        compact
                        hideValue
                      />
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            {#if hud.show.locations}
              <div class="deck-loc-col">
                {#if facKey}
                  <span
                    class="deck-fac-chip"
                    class:is-rainbow={activeRainbow}
                    class:is-active={isActiveFac}
                    style:--fac-color={`var(--stat-${facKey})`}
                    title={`Training at ${CAREER_STAT_LABELS[facKey].full}${activeRainbow ? ' (Active Rainbow)' : ''}`}
                  >
                    {#if hud.show.deckIcons && facilityIcon && !failedIcons.has(facilityIcon)}
                      <img
                        src={facilityIcon}
                        onerror={() => failedIcons.add(facilityIcon)}
                        alt=""
                        width="10"
                        height="10"
                        decoding="async"
                      />
                    {/if}
                    <span>{CAREER_STAT_LABELS[facKey].short}</span>
                  </span>
                {:else}
                  <span
                    class="deck-fac-empty"
                    aria-label="Not on a training facility"
                  >
                    -
                  </span>
                {/if}
              </div>
            {/if}
            {#if hud.show.bondValues && bondStyle.position === 'end'}
              {@render bondAmount(partner, bondStyle)}
            {/if}
          </button>
        </div>
      {/each}
    </div>
  {/if}

  {#if hud.show.staff && staffCards.length > 0}
    <div
      data-part="staff"
      class="deck-staff-list"
      role="list"
      aria-label="Scenario and staff supports"
    >
      {#each staffCards as entry (entry.key)}
        {@const partner = entry.partner}
        {@const facKey = facilityStatKey(partner.facilityIndex)}
        {@const facilityIcon = facKey && statIcon(facKey)}
        {@const evBondDelta = eventBondPreview?.get(partner.slot) ?? 0}
        {@const hasEventPreview = Boolean(eventBondPreview && eventBondPreview.size > 0)}
        {@const isEventTarget = evBondDelta !== 0}
        {@const effectiveGain = hasEventPreview
          ? Math.max(0, evBondDelta)
          : partner.trainingBondGain}
        {@const effectiveReachesCutoff = hasEventPreview
          ? partner.cutoff > 0 &&
            partner.bond < partner.cutoff &&
            partner.bond + effectiveGain >= partner.cutoff
          : partner.reachesCutoff}
        {@const isActiveFac =
          isEventTarget ||
          (!hasEventPreview &&
            highlightedFacility !== null &&
            partner.facilityIndex === highlightedFacility)}
        {@const isDimmed = hasEventPreview
          ? !isEventTarget
          : highlightedFacility !== null && partner.facilityIndex !== highlightedFacility}
        {@const showGainPreview =
          isEventTarget ||
          (!hasEventPreview &&
            highlightedFacility !== null &&
            partner.facilityIndex === highlightedFacility)}
        {@const displayedGain = showGainPreview ? effectiveGain : 0}
        <div
          class="deck-row deck-row--staff"
          class:is-active-fac={isActiveFac}
          class:is-dimmed={isDimmed}
          role="listitem"
          title={entry.isAkikawa && akikawaFanFest?.applicable
            ? `Director Akikawa: Bond ${partner.bond}/${akikawaFanFest.bondTarget}, Fan Fest target ${(akikawaFanFest.fanTarget / 1000).toFixed(0)}k fans (${akikawaFanFest.isDirt ? 'Dirt' : 'Turf'})`
            : `${partner.name}: Bond ${partner.bond}/100`}
        >
          <div class="deck-row-static">
            {#if !hud.show.deckArt && hud.deckNames !== 'full'}
              <span class="sr-only">{partner.name}</span>
            {/if}
            {#if hud.show.deckArt}
              <div class="deck-art-wrap is-npc-art">
                <Artwork
                  src={partner.image}
                  alt={partner.name}
                  kind="card"
                  size="xs"
                />
                {#if hud.show.deckHints && partner.hasHint}
                  <span
                    class="deck-hint-dot"
                    title="Skill hint available on this training"
                  >
                    !
                  </span>
                {/if}
              </div>
            {/if}

            <div class="row-main">
              <div class="row-top">
                {#if !hud.show.deckArt && hud.show.deckHints && partner.hasHint}
                  <span
                    class="deck-hint-dot inline"
                    title="Skill hint available"
                  >
                    !
                  </span>
                {/if}
                {@render partnerName(partner)}
                <span class="staff-role-txt">{entry.roleLabel}</span>
                {#if displayedGain > 0}
                  <span class="deck-gain-tag">+{displayedGain}</span>
                {:else if showGainPreview && hasEventPreview && evBondDelta < 0}
                  <span class="deck-loss-tag">{evBondDelta}</span>
                {/if}
                {#if hud.show.bondValues && partner.cutoff > 0 && partner.cutoff < 100}
                  <span
                    class="staff-target-tag"
                    class:is-ok={partner.bond >= partner.cutoff}
                    title={`Target bond ${partner.cutoff}`}
                  >
                    /{partner.cutoff}
                  </span>
                {/if}
              </div>

              {#if hud.show.bondValues || hud.show.bondBars}
                <div class="row-bond-inline">
                  {#if hud.show.bondValues}
                    <span class={`deck-bond-num ${bondColorClass(partner.bond, partner.cutoff)}`}>
                      {partner.bond}
                    </span>
                  {/if}

                  {#if hud.show.bondBars}
                    <div class="deck-meter-flex">
                      <BondMeter
                        value={partner.bond}
                        cutoff={partner.cutoff}
                        projectedGain={displayedGain}
                        reachesCutoff={showGainPreview && effectiveReachesCutoff}
                        rainbowReady={false}
                        compact
                        hideValue
                      />
                    </div>
                  {/if}
                </div>
              {/if}
            </div>

            {#if hud.show.locations}
              <div class="deck-loc-col">
                {#if facKey}
                  <span
                    class="deck-fac-chip"
                    class:is-active={isActiveFac}
                    style:--fac-color={`var(--stat-${facKey})`}
                    title={`Training at ${CAREER_STAT_LABELS[facKey].full}`}
                  >
                    {#if hud.show.deckIcons && facilityIcon && !failedIcons.has(facilityIcon)}
                      <img
                        src={facilityIcon}
                        onerror={() => failedIcons.add(facilityIcon)}
                        alt=""
                        width="10"
                        height="10"
                        decoding="async"
                      />
                    {/if}
                    <span>{CAREER_STAT_LABELS[facKey].short}</span>
                  </span>
                {:else}
                  <span
                    class="deck-fac-empty"
                    aria-label="Not on a training facility"
                  >
                    -
                  </span>
                {/if}
              </div>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}

  {#if hud.show.fanFest && akikawaFanFest?.applicable}
    {@const fanPct = Math.min(
      100,
      Math.round((akikawaFanFest.fans / Math.max(1, akikawaFanFest.fanTarget)) * 100)
    )}
    {@const fanDeficit = Math.max(0, akikawaFanFest.fanTarget - akikawaFanFest.fans)}
    {@const bondDeficit = Math.max(0, akikawaFanFest.bondTarget - akikawaFanFest.bond)}
    <div
      data-part="fanFest"
      class="deck-fanfest-foot"
      title={`Senior Apr Early Fan Fest (${akikawaFanFest.isDirt ? 'Dirt' : 'Turf'}): ${akikawaFanFest.fans.toLocaleString('en-US')} / ${akikawaFanFest.fanTarget.toLocaleString('en-US')} fans, Akikawa bond ${akikawaFanFest.bond}/${akikawaFanFest.bondTarget}`}
    >
      <span class="fanfest-foot-label">
        Fan Fest ({akikawaFanFest.isDirt ? 'Dirt' : 'Turf'})
      </span>
      <span class="fanfest-bar-track">
        <span
          class="fanfest-bar-fill"
          class:is-ok={fanDeficit <= 0 || akikawaFanFest.done}
          style:width={`${fanPct}%`}
        ></span>
      </span>
      <span class="fanfest-foot-metrics">
        <span>
          {formatCompactCount(akikawaFanFest.fans)}/{formatCompactCount(akikawaFanFest.fanTarget)}
        </span>
        {#if akikawaFanFest.done}
          <span class="is-ok">Done</span>
        {:else if fanDeficit > 0}
          <span class="is-warn">-{formatCompactCount(fanDeficit)}</span>
        {:else if bondDeficit > 0}
          <span class="is-warn">-{bondDeficit}b</span>
        {:else}
          <span class="is-ok">Ready</span>
        {/if}
      </span>
    </div>
  {/if}
</section>

<style>
  .deck-section {
    container: deck / inline-size;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .bare :is(.deck-staff-list, .deck-fanfest-foot) {
    border: 0;
  }

  .deck-head {
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 2px 6px;
  }

  .deck-head h3 {
    margin: 0;
    font-size: var(--font-sm);
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
  }

  .deck-head-right {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 6px;
    min-width: 0;
    max-width: 100%;
    flex: none;
  }

  .deck-bonuses {
    font-size: var(--font-xs);
    font-weight: 650;
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
    text-wrap: balance;
  }

  .deck-maxed-btn :global(.ui-button) {
    height: auto;
    min-height: var(--hud-control-height);
    padding: 0 7px;
    border-radius: var(--radius-sm);
    font-size: var(--font-xs);
  }

  .deck-empty {
    margin: 0;
    padding: 8px;
    color: var(--color-text-muted);
    font-size: var(--font-sm);
  }

  .deck-list,
  .deck-staff-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .deck-staff-list {
    border-top: 1px solid var(--border-subtle);
  }

  .deck-row {
    border-bottom: 1px solid color-mix(in srgb, var(--border-subtle) 65%, transparent);
    transition:
      background var(--duration-fast),
      opacity var(--duration-fast);
  }

  .deck-list .deck-row:last-child,
  .deck-staff-list .deck-row:last-child {
    border-bottom: 0;
  }

  :global(:where([data-highlight='all'])) .deck-row.is-rainbow {
    background: color-mix(in srgb, var(--bond-rainbow, #ffad1e) 8%, transparent);
  }

  .deck-row.is-active-fac {
    background: color-mix(in srgb, var(--hud-good) 9%, transparent);
  }

  .deck-row.is-pinned {
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  }

  .deck-row.is-dimmed {
    opacity: 0.64;
  }

  .deck-row-btn,
  .deck-row-static {
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    gap: 7px;
    padding: max(0px, calc(3px + var(--hud-spacing, 0px) / 2)) 8px;
    min-height: max(calc(40px + var(--hud-spacing, 0px)), var(--companion-control-height));
    min-width: 0;
  }

  .deck-row-btn {
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .deck-row-btn:hover {
    background: var(--surface-3);
  }

  .deck-row-btn:focus-visible {
    outline: 2px solid var(--color-accent);
    outline-offset: -2px;
  }

  .deck-list {
    --bond-space: calc(2em * var(--largest-bond) + 16px);
  }

  .grid .deck-list {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(max(144px, var(--bond-space)), 100%), 1fr));
    overflow-x: auto;
    gap: 1px;
  }

  .grid .deck-list .deck-row {
    min-width: 0;
  }

  .grid .deck-row-btn {
    flex-wrap: wrap;
    gap: 4px;
    height: 100%;
    padding: calc(6px + var(--hud-spacing, 0px) / 2) 6px;
  }

  .grid .deck-row-btn .deck-loc-col {
    margin-left: auto;
  }

  .grid .deck-row-btn .row-main {
    flex-basis: 100%;
    order: 1;
  }

  .grid .deck-row-btn > .deck-bond-num:last-child {
    order: 2;
  }

  @container deck (434px <= width < 869px) {
    .grid .deck-list.six-cards:not(.fixed) {
      grid-template-columns: repeat(3, minmax(var(--bond-space), 1fr));
    }
  }

  .grid .deck-list.fixed {
    grid-template-columns: repeat(var(--deck-columns), minmax(max(116px, var(--bond-space)), 1fr));
  }

  .strip .deck-list {
    display: grid;
    grid-auto-flow: column;
    grid-auto-columns: minmax(max(104px, 7.4em, var(--bond-space)), 1fr);
    overflow-x: auto;
  }

  .strip .deck-row-btn {
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    height: 100%;
    padding: calc(5px + var(--hud-spacing, 0px) / 2) 5px;
  }

  .strip .deck-row-btn .row-main {
    width: 100%;
    flex: none;
  }

  .strip .deck-row-btn .deck-loc-col {
    width: 100%;
  }

  .strip .row-top {
    gap: 2px;
  }

  .strip .deck-row-btn {
    position: relative;
  }

  /* The corners beside the portrait are free, and the chain needs the whole line below it. */
  .strip .deck-row-btn :is(.deck-type-icon, .deck-gain-tag, .deck-loss-tag) {
    position: absolute;
    top: 4px;
  }

  .strip .deck-row-btn .deck-type-icon {
    left: 4px;
  }

  .strip .deck-row-btn :is(.deck-gain-tag, .deck-loss-tag) {
    right: 4px;
  }

  .large-bond .row-bond-inline,
  .strip .deck-row-btn .row-bond-inline,
  .grid .deck-row-btn .row-bond-inline {
    flex-wrap: wrap;
  }

  .large-bond .row-bond-inline .deck-meter-flex {
    flex-basis: 100%;
  }

  @container deck (max-width: 25em) {
    .deck-section:not(.grid, .strip) .large-bond:has(> .deck-bond-num) {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
    }

    .deck-section:not(.grid, .strip) .large-bond:has(> .deck-bond-num) .row-main {
      grid-row: 2;
      grid-column: 1 / -1;
    }

    .deck-section:not(.grid, .strip) .large-bond:has(> .deck-bond-num) .deck-loc-col {
      justify-self: end;
    }
  }

  .deck-slot {
    font-weight: 700;
    color: var(--text-secondary);
  }

  .deck-art-wrap {
    position: relative;
    width: 30px;
    height: 30px;
    display: grid;
    place-items: center;
    flex: none;
  }

  .deck-art-wrap :global(.art--xs) {
    width: 30px;
    height: 30px;
    border-radius: var(--radius-xs);
  }

  .deck-art-wrap.is-npc-art :global(.art) {
    background: #eef2f7;
  }

  .deck-art-wrap.is-npc-art :global(.art img) {
    object-position: center 56%;
    transform: scale(1.56);
  }

  .deck-hint-dot {
    position: absolute;
    top: -3px;
    right: -3px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: var(--accent-error);
    color: #ffffff;
    font-size: var(--font-xs);
    font-weight: 700;
    line-height: 1;
    pointer-events: none;
  }

  .deck-hint-dot.is-maxed {
    background: var(--color-text-subtle);
    opacity: 0.72;
  }

  .deck-hint-dot.inline {
    position: static;
    flex: none;
  }

  .row-main {
    flex: 1 1 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .row-top {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    line-height: 1.25;
  }

  .deck-card-name {
    font-size: var(--font-sm);
    font-weight: 700;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    /* The name gives up its space before the chain does. */
    flex: 0 1000 auto;
  }

  .deck-card-name:global([data-culled]) {
    visibility: hidden;
    height: 0;
  }

  .full-names .row-top {
    flex-wrap: wrap;
  }

  .deck-card-name.full {
    white-space: normal;
    overflow-wrap: anywhere;
  }

  :is(.grid, .strip):not(.full-names) .row-top:has(.deck-card-name) {
    min-height: 1.25em;
  }

  .row-top:empty {
    display: none;
  }

  .deck-type-icon {
    width: 12px;
    height: 12px;
    object-fit: contain;
    flex: none;
  }

  .deck-lb {
    display: inline-flex;
    align-items: center;
    font-size: var(--font-xs);
    flex: none;
  }

  .staff-role-txt {
    font-size: var(--font-xs);
    font-weight: 650;
    color: var(--color-text-subtle);
    white-space: nowrap;
    flex: none;
  }

  .deck-loc-col {
    display: flex;
    justify-content: flex-end;
    align-items: center;
    width: 58px;
    flex: none;
  }

  .deck-fac-chip {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    width: 100%;
    height: 18px;
    padding: 0 5px;
    border-radius: var(--radius-xs);
    background: var(--surface-3);
    color: var(--color-text-muted);
    font-size: var(--font-xs);
    font-weight: 700;
    white-space: nowrap;
  }

  .deck-fac-chip.is-rainbow {
    background: color-mix(in srgb, var(--fac-color) 20%, var(--surface-3));
    color: var(--color-text);
  }

  .deck-fac-chip.is-active {
    background: color-mix(in srgb, var(--hud-good) 22%, var(--surface-3));
    color: var(--color-text);
  }

  .deck-fac-chip img {
    width: 10px;
    height: 10px;
    object-fit: contain;
    flex: none;
  }

  .deck-fac-empty {
    width: 100%;
    text-align: center;
    color: var(--color-text-subtle);
    font-size: var(--font-sm);
  }

  .row-bond-inline {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    min-height: 12px;
    font-variant-numeric: tabular-nums;
  }

  .deck-meter-flex {
    flex: 1 1 auto;
    min-width: 32px;
  }

  .deck-bond-num {
    font-size: calc(var(--font-sm) * var(--bond-scale, 1));
    font-weight: 700;
    line-height: 1;
    min-width: 22px;
    text-align: right;
    color: var(--color-text);
    flex: none;
  }

  .deck-bond-num.separate {
    min-width: 2ch;
    text-align: center;
  }

  .deck-bond-num.is-low {
    color: #38bdf8;
  }

  .deck-bond-num.is-mid {
    color: #38d9e8;
  }

  .deck-bond-num.is-rainbow {
    color: var(--bond-rainbow, #ffad1e);
  }

  .deck-bond-num.is-max {
    color: var(--bond-max, #ffeb78);
  }

  :global(:root[data-theme='light']) .deck-bond-num.is-low {
    color: #0284c7;
  }

  :global(:root[data-theme='light']) .deck-bond-num.is-mid {
    color: #0e7490;
  }

  :global(:root[data-theme='light']) .deck-bond-num.is-rainbow {
    color: #b45309;
  }

  :global(:root[data-theme='light']) .deck-bond-num.is-max {
    color: #a16207;
  }

  .staff-target-tag {
    margin-left: auto;
    font-size: var(--font-xs);
    font-weight: 700;
    color: var(--color-text-subtle);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex: none;
  }

  .staff-target-tag.is-ok {
    color: var(--hud-good);
  }
  .deck-gain-tag {
    padding: 0 3px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--hud-good) 16%, transparent);
    color: var(--hud-good);
    font-size: var(--font-xs);
    font-weight: 700;
    line-height: 1.25;
    flex: none;
  }

  .deck-gain-tag.is-unlock {
    background: rgb(255 173 30 / 0.2);
    color: #ffad1e;
  }

  :global(:root[data-theme='light']) .deck-gain-tag {
    background: rgb(21 128 61 / 0.13);
    color: #15803d;
  }

  .deck-loss-tag {
    padding: 0 3px;
    border-radius: var(--radius-xs);
    background: var(--color-danger-soft);
    color: var(--accent-error);
    font-size: var(--font-xs);
    font-weight: 700;
    line-height: 1.25;
    flex: none;
  }

  .chain-pips {
    display: inline-flex;
    align-items: center;
    gap: 0;
    margin-left: auto;
    flex: 0 1 auto;
    min-width: 0;
  }

  .chain-pips > :global(:is(img, svg)) {
    flex: 0 1 auto;
    min-width: 6px;
  }

  .deck-fanfest-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 7px;
    min-height: 24px;
    padding: 3px 8px;
    border-top: 1px solid var(--border-subtle);
    font-size: var(--font-xs);
    font-variant-numeric: tabular-nums;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .fanfest-foot-label {
    font-weight: 700;
    color: var(--color-text);
    flex: none;
  }

  .fanfest-bar-track {
    flex: 1 1 auto;
    min-width: 24px;
    height: 4px;
    border-radius: 0;
    background: var(--surface-3);
    overflow: hidden;
  }

  .fanfest-bar-fill {
    display: block;
    height: 100%;
    background: var(--hud-warn);
  }

  .fanfest-bar-fill.is-ok {
    background: var(--hud-good);
  }

  .fanfest-foot-metrics {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 700;
    flex: none;
  }

  .fanfest-foot-metrics .is-warn {
    color: var(--hud-warn);
  }

  .fanfest-foot-metrics .is-ok {
    color: var(--hud-good);
  }
</style>
