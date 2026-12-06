<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Artwork from './Artwork.svelte';
  import BondMeter from './BondMeter.svelte';
  import LimitBreak from './LimitBreak.svelte';
  import { statIcon } from '@/lib/game-assets/art-links';
  import type { CareerDeckBonuses } from '@/pages/companion/career/career-race';
  import { CAREER_STAT_KEYS, CAREER_STAT_LABELS, type CareerDeckPartner } from './career-types';

  interface Props {
    partners: CareerDeckPartner[];
    highlightedFacility?: number | null;
    eventBondPreview?: ReadonlyMap<number, number> | null;
    deckBonuses?: CareerDeckBonuses | null;
    hideMaxed?: boolean;
    onhidemaxedchange?: (hide: boolean) => void;
  }

  let {
    partners,
    highlightedFacility = null,
    eventBondPreview = null,
    deckBonuses = null,
    hideMaxed = $bindable(false),
    onhidemaxedchange
  }: Props = $props();

  const visiblePartners = $derived(
    hideMaxed ? partners.filter((partner) => partner.bond < 100) : partners
  );

  const deckCards = $derived(visiblePartners.filter((partner) => !partner.isSpecialNpc));
  const specialNpcs = $derived(visiblePartners.filter((partner) => partner.isSpecialNpc));
  const allDeckCards = $derived(partners.filter((partner) => !partner.isSpecialNpc));
  const rainbowReadyCount = $derived(
    allDeckCards.filter((partner) => partner.isRainbowReady).length
  );
  const maxedCount = $derived(partners.filter((partner) => partner.bond >= 100).length);

  let failedNpcImages = $state.raw<Set<string>>(new Set());

  function markNpcImageFailed(src: string): void {
    if (failedNpcImages.has(src)) return;
    const next = new Set(failedNpcImages);
    next.add(src);
    failedNpcImages = next;
  }

  function facilityStatKey(index: number | null): (typeof CAREER_STAT_KEYS)[number] | null {
    if (index === null) return null;
    return CAREER_STAT_KEYS[index] ?? null;
  }
</script>

<section
  class="deck-card"
  aria-label="Support deck and partner bonds"
>
  <header class="deck-head">
    <div class="deck-title-group">
      <h3>Deck &amp; Bonds</h3>
      <span class="deck-subtitle">80+ unlocks rainbow training</span>
    </div>
    <div class="deck-head-actions">
      {#if deckBonuses?.hasMasterData}
        <span
          class="deck-race-pill"
          title={deckBonuses.nextRaceBreakpoint
            ? `Deck Race Bonus +${deckBonuses.raceBonusPct}% (need +${deckBonuses.nextRaceBreakpoint.deficitPct}% for ${deckBonuses.nextRaceBreakpoint.targetPct}%: ${deckBonuses.nextRaceBreakpoint.benefit}). Fan Bonus +${deckBonuses.fanBonusPct}%.`
            : `Deck Race Bonus +${deckBonuses.raceBonusPct}% · Fan Bonus +${deckBonuses.fanBonusPct}%`}
        >
          Race +{deckBonuses.raceBonusPct}% · Fan +{deckBonuses.fanBonusPct}%
        </span>
      {/if}
      {#if allDeckCards.length > 0}
        <Badge tone={rainbowReadyCount === allDeckCards.length ? 'success' : 'neutral'}>
          {rainbowReadyCount}/{allDeckCards.length} Rainbow
        </Badge>
      {/if}
      {#if maxedCount > 0}
        <Button
          variant="ghost"
          size="sm"
          onclick={() => {
            hideMaxed = !hideMaxed;
            onhidemaxedchange?.(hideMaxed);
          }}
        >
          {hideMaxed ? `Show all (${partners.length})` : `Hide maxed (${maxedCount})`}
        </Button>
      {/if}
    </div>
  </header>

  {#if visiblePartners.length === 0}
    <p class="deck-empty">All tracked support partners have reached 100 bond.</p>
  {:else}
    {#if deckCards.length > 0}
      <div class="deck-grid">
        {#each deckCards as partner (`${partner.slot}-${partner.charaId}-${partner.supportCardId ?? 'card'}`)}
          {@const facKey = facilityStatKey(partner.facilityIndex)}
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
          {@const isActiveFac =
            isEventTarget ||
            (!hasEventPreview &&
              highlightedFacility !== null &&
              partner.facilityIndex === highlightedFacility)}
          {@const isDimmed = hasEventPreview
            ? !isEventTarget
            : highlightedFacility !== null && partner.facilityIndex !== highlightedFacility}
          <article
            class="deck-item"
            class:is-active-fac={isActiveFac}
            class:is-dimmed={isDimmed}
            class:is-rainbow-ready={partner.isRainbowReady}
            class:is-unlocking-rainbow={!partner.isRainbowReady && effectiveUnlocksRainbow}
          >
            <div class="deck-top">
              <Artwork
                src={partner.image}
                alt={partner.name}
                kind="card"
                size="xs"
              />
              <div class="deck-meta">
                <div class="deck-name-row">
                  <strong title={partner.title ? `${partner.name} ${partner.title}` : partner.name}>
                    {partner.name}
                  </strong>
                  {#if facKey}
                    <span
                      class="deck-loc"
                      class:is-active-fac={isActiveFac}
                      role="img"
                      aria-label={`Training at ${CAREER_STAT_LABELS[facKey].full}`}
                      title={`Currently training at ${CAREER_STAT_LABELS[facKey].full}${partner.trainingBondGain > 0 ? ` (+${partner.trainingBondGain} bond)` : ''}`}
                    >
                      <img
                        class="deck-loc-icon"
                        src={statIcon(facKey)}
                        alt=""
                        width="14"
                        height="14"
                        decoding="async"
                      />
                    </span>
                  {/if}
                </div>
                <div class="deck-sub-row">
                  {#if partner.limitBreak !== null}
                    <span class="deck-lb">
                      <LimitBreak value={partner.limitBreak} />
                    </span>
                  {/if}
                  {#if partner.isRainbowReady}
                    <span
                      class="deck-rainbow-badge"
                      title="Rainbow training possible (80+ bond)"
                    >
                      ★ Rainbow
                    </span>
                  {:else if effectiveUnlocksRainbow}
                    <span
                      class="deck-rainbow-badge is-unlocking"
                      title={hasEventPreview
                        ? 'This event choice pushes bond to 80+ and unlocks Rainbow'
                        : 'This training pushes bond to 80+ and unlocks Rainbow'}
                    >
                      →★ Rainbow
                    </span>
                  {/if}
                  {#if hasEventPreview && evBondDelta < 0}
                    <span
                      class="deck-bond-loss-badge"
                      title={`This event choice reduces bond by ${evBondDelta}`}
                    >
                      {evBondDelta}
                    </span>
                  {/if}
                  {#if partner.hasHint}
                    <span
                      class="deck-hint-badge"
                      title="Skill hint available on this training"
                    >
                      !Hint
                    </span>
                  {/if}
                </div>
              </div>
            </div>
            <BondMeter
              value={partner.bond}
              cutoff={partner.cutoff}
              projectedGain={effectiveGain}
              reachesCutoff={effectiveReachesCutoff}
              unlocksRainbow={effectiveUnlocksRainbow}
              rainbowReady={partner.isRainbowReady}
              compact
            />
          </article>
        {/each}
      </div>
    {/if}

    {#if specialNpcs.length > 0}
      <div
        class="npc-strip"
        aria-label="Special partner bonds"
      >
        {#each specialNpcs as npc, idx (`npc-${npc.charaId}-${idx}`)}
          {@const facKey = facilityStatKey(npc.facilityIndex)}
          {@const showNpcArt = Boolean(npc.image && !failedNpcImages.has(npc.image))}
          {@const evBondDelta = eventBondPreview?.get(npc.slot) ?? 0}
          {@const hasEventPreview = Boolean(eventBondPreview && eventBondPreview.size > 0)}
          {@const isEventTarget = evBondDelta !== 0}
          {@const effectiveGain = hasEventPreview ? Math.max(0, evBondDelta) : npc.trainingBondGain}
          {@const effectiveReachesCutoff = hasEventPreview
            ? npc.cutoff > 0 && npc.bond < npc.cutoff && npc.bond + effectiveGain >= npc.cutoff
            : npc.reachesCutoff}
          {@const isActiveFac =
            isEventTarget ||
            (!hasEventPreview &&
              highlightedFacility !== null &&
              npc.facilityIndex === highlightedFacility)}
          {@const isDimmed = hasEventPreview
            ? !isEventTarget
            : highlightedFacility !== null && npc.facilityIndex !== highlightedFacility}
          <div
            class="npc-row"
            class:is-active-fac={isActiveFac}
            class:is-dimmed={isDimmed}
            title={`${npc.name}: Bond ${npc.bond}/100${npc.trainingBondGain > 0 ? ` (+${npc.trainingBondGain} from training)` : ''}${npc.cutoff > 0 ? ` (target ${npc.cutoff})` : ''}`}
          >
            {#if showNpcArt && npc.image}
              <img
                class="npc-avatar"
                src={npc.image}
                alt={npc.name}
                decoding="async"
                onerror={() => markNpcImageFailed(npc.image!)}
              />
            {:else}
              <span class="npc-badge">{npc.initials ?? npc.name.slice(0, 2).toUpperCase()}</span>
            {/if}
            <span class="npc-name">{npc.name}</span>
            {#if facKey}
              <span
                class="deck-loc"
                class:is-active-fac={isActiveFac}
                role="img"
                aria-label={`Training at ${CAREER_STAT_LABELS[facKey].full}`}
                title={`Currently training at ${CAREER_STAT_LABELS[facKey].full}`}
              >
                <img
                  class="deck-loc-icon"
                  src={statIcon(facKey)}
                  alt=""
                  width="14"
                  height="14"
                  decoding="async"
                />
              </span>
            {/if}
            <div class="npc-meter">
              <BondMeter
                value={npc.bond}
                cutoff={npc.cutoff}
                projectedGain={effectiveGain}
                reachesCutoff={effectiveReachesCutoff}
                compact
              />
            </div>
          </div>
        {/each}
      </div>
    {/if}
  {/if}
</section>

<style>
  .deck-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 7px 9px;
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    background: var(--card-surface-bg);
    box-shadow: var(--card-surface-shadow);
  }

  .deck-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .deck-title-group {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }

  .deck-head h3 {
    margin: 0;
    font-size: 13px;
    font-weight: 750;
    white-space: nowrap;
  }

  .deck-subtitle {
    font-size: 10px;
    color: var(--color-text-muted);
    white-space: nowrap;
  }

  .deck-head-actions {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
  }

  .deck-race-pill {
    padding: 1px 6px;
    border: 1px solid color-mix(in srgb, var(--stat-speed) 35%, var(--border-subtle));
    border-radius: var(--radius-pill);
    background: color-mix(in srgb, var(--stat-speed) 11%, var(--surface-2));
    color: var(--stat-speed);
    font-size: 9.5px;
    font-weight: 750;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .deck-empty {
    margin: 0;
    color: var(--color-text-muted);
    font-size: var(--font-sm);
  }

  /* Fixed 3x2 deck grid keeps all 6 supports visible without vertical bloat. */
  .deck-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 5px;
  }

  .deck-item {
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    padding: 5px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    transition:
      border-color var(--duration-fast),
      opacity var(--duration-fast),
      background var(--duration-fast);
  }

  .deck-item.is-rainbow-ready::before,
  .deck-item.is-unlocking-rainbow::before {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 2px;
    background: var(--bond-rainbow, #ffad1e);
  }

  .deck-item.is-unlocking-rainbow::before {
    background: linear-gradient(
      90deg,
      var(--bond-gain, #22c55e) 0%,
      var(--bond-rainbow, #ffad1e) 100%
    );
  }

  .deck-item.is-active-fac,
  .npc-row.is-active-fac {
    border-color: color-mix(in srgb, var(--color-success) 65%, var(--border-primary));
    background: color-mix(in srgb, var(--color-success) 10%, var(--surface-2));
  }

  .deck-item.is-dimmed,
  .npc-row.is-dimmed {
    opacity: 0.55;
  }

  .deck-top {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .deck-meta {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .deck-name-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 3px;
    min-width: 0;
  }

  .deck-name-row strong {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 11px;
    font-weight: 700;
    color: var(--color-text);
  }

  .deck-sub-row {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    font-size: 10px;
    color: var(--color-text-muted);
  }

  .deck-lb {
    display: inline-flex;
    align-items: center;
    gap: 1px;
    font-size: 8px;
  }

  .deck-loc {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    flex: none;
  }

  .deck-loc-icon {
    width: 14px;
    height: 14px;
    display: block;
    object-fit: contain;
  }

  .deck-loc.is-active-fac .deck-loc-icon {
    filter: drop-shadow(0 0 3px color-mix(in srgb, var(--color-success) 75%, transparent));
  }

  .deck-rainbow-badge {
    display: inline-flex;
    align-items: center;
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--bond-rainbow, #ffad1e) 20%, transparent);
    color: var(--bond-rainbow, #ffad1e);
    font-size: 8.5px;
    font-weight: 800;
    line-height: 1.4;
    white-space: nowrap;
    flex: none;
  }

  .deck-rainbow-badge.is-unlocking {
    background: color-mix(in srgb, var(--bond-gain, #22c55e) 18%, transparent);
    color: var(--bond-gain, #22c55e);
  }

  .deck-hint-badge {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--stat-speed) 20%, transparent);
    color: var(--stat-speed);
    font-size: 8.5px;
    font-weight: 800;
    line-height: 1.4;
    white-space: nowrap;
    flex: none;
  }

  .deck-bond-loss-badge {
    padding: 0 4px;
    border-radius: var(--radius-xs);
    background: color-mix(in srgb, var(--color-danger) 20%, transparent);
    color: var(--color-danger);
    font-size: 8.5px;
    font-weight: 800;
    line-height: 1.4;
    white-space: nowrap;
    flex: none;
  }

  .npc-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
    gap: 5px;
  }

  .npc-row {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 3px 6px;
    border: 1px solid var(--border-subtle);
    border-radius: var(--radius-md);
    background: var(--surface-2);
    min-width: 0;
  }

  .npc-avatar {
    width: 26px;
    height: 26px;
    object-fit: contain;
    flex: none;
  }

  .npc-badge {
    display: inline-grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border: 1px solid color-mix(in srgb, var(--stat-speed) 45%, var(--color-border));
    border-radius: var(--radius-sm);
    background: color-mix(in srgb, var(--stat-speed) 16%, var(--surface-1));
    color: var(--stat-speed);
    font-size: 9px;
    font-weight: 800;
    flex: none;
  }

  .npc-name {
    font-size: 11px;
    font-weight: 650;
    color: var(--color-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .npc-meter {
    flex: 1 1 56px;
    min-width: 48px;
  }
</style>
