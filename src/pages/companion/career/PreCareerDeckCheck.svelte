<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import {
    gachaCardFrame,
    statIconByName,
    supportCardFull,
    supportRarityIcon,
    type SupportRarity
  } from '@/lib/game-assets/art-links';
  import type { SupportRosterEntry } from '../companion-repository';
  import type { MasterSupportCardEffects } from './local-master';
  import {
    computeSetupDeckBonuses,
    deckTypeSummary,
    resolveDeckSlotLimitBreak
  } from './setup/career-setup-state';
  import type { SetupDeckData } from './setup/setup-library';

  interface Props {
    deckData: SetupDeckData | null;
    supportCards: readonly SupportCardPickerOption[];
    roster: readonly SupportRosterEntry[];
    supportCardName: (supportCardId: number) => string;
    supportCardEffects?: ReadonlyMap<number, MasterSupportCardEffects> | null;
    supportCardLevels?: ReadonlyMap<number, number[]> | null;
    liveSupportCardIds?: readonly number[];
    onEditSetup?: () => void;
    library?: boolean;
  }

  let {
    deckData,
    supportCards,
    roster,
    supportCardName,
    supportCardEffects = null,
    supportCardLevels = null,
    liveSupportCardIds = [],
    onEditSetup,
    library = false
  }: Props = $props();

  const RARITY_TIER: Record<SupportRarity, 1 | 2 | 3> = { SSR: 3, SR: 2, R: 1 };

  const cardById = $derived(new Map(supportCards.map((card) => [Number(card.id), card])));
  const rosterById = $derived(new Map(roster.map((entry) => [entry.support_card_id, entry])));
  const liveSet = $derived(new Set(liveSupportCardIds.filter((id) => id > 0)));
  const hasLiveDeck = $derived(liveSet.size > 0);

  const slots = $derived(deckData?.slots ?? []);
  const filledCount = $derived(slots.filter((slot) => slot.supportCardId !== null).length);
  const typeCounts = $derived(library ? [] : deckTypeSummary(slots, cardById));

  const bonuses = $derived(
    deckData
      ? computeSetupDeckBonuses({
          slots: deckData.slots,
          roster,
          draft: null,
          supportCardEffects,
          supportCardLevels
        })
      : null
  );

  const matchedCount = $derived(
    hasLiveDeck
      ? slots.filter((s) => s.supportCardId !== null && liveSet.has(s.supportCardId)).length
      : 0
  );

  const slotsWithSubstitutes = $derived(
    slots
      .map((slot, index) => ({ slot, index }))
      .filter((entry) => entry.slot.supportCardId !== null && entry.slot.substitutes.length > 0)
  );

  function shortCardLabel(supportCardId: number): string {
    const card = cardById.get(supportCardId);
    return card?.character || supportCardName(supportCardId);
  }

  function rarityFor(supportCardId: number): SupportRarity {
    const rarity = cardById.get(supportCardId)?.rarity;
    if (rarity === 'SR' || rarity === 'R') return rarity;
    return 'SSR';
  }
</script>

<div
  class="pre-deck"
  class:library
>
  <div class="deck-summary">
    {#if typeCounts.length > 0}
      <span class="setup-type-strip">
        {#each typeCounts as entry (entry.kind)}
          <span class="setup-type-pill">
            {#if entry.icon}
              <img
                src={entry.icon}
                alt={entry.label}
                width="14"
                height="14"
              />
            {/if}
            {entry.count}
          </span>
        {/each}
      </span>
    {/if}
    {#if bonuses?.hasMasterData}
      <span class="deck-telemetry-strip">
        <Badge tone="neutral">Race +{bonuses.raceBonusPct}%</Badge>
        <Badge tone="neutral">Fan +{bonuses.fanBonusPct}%</Badge>
        {#if bonuses.trainingEffectPct > 0}
          <Badge tone="neutral">Train +{bonuses.trainingEffectPct}%</Badge>
        {/if}
      </span>
    {/if}
    {#if hasLiveDeck}
      <Badge tone={matchedCount === filledCount ? 'success' : 'accent'}>
        Matched {matchedCount}/{filledCount}
      </Badge>
    {/if}
  </div>

  <div
    class="deck-full-row"
    aria-label={library ? 'Support cards' : 'Armed support deck'}
  >
    {#each slots as slot, index (index)}
      {@const cardId = slot.supportCardId}
      {@const card = cardId ? cardById.get(cardId) : undefined}
      {@const rarity = cardId ? rarityFor(cardId) : 'SSR'}
      {@const owned = cardId ? rosterById.get(cardId) : undefined}
      {@const lb = cardId ? resolveDeckSlotLimitBreak(slot, owned) : 4}
      {@const passive = cardId ? (bonuses?.perCard.get(cardId) ?? null) : null}
      {@const matched = Boolean(cardId && hasLiveDeck && liveSet.has(cardId))}
      {@const typeIcon = card?.type ? statIconByName(card.type) : undefined}
      <div
        class="deck-full-slot deck-full-slot--static"
        class:is-filled={cardId !== null}
        class:is-borrow={slot.role === 'friend'}
        class:is-live-matched={matched}
        style:--card-frame={cardId ? `url(${gachaCardFrame(RARITY_TIER[rarity])})` : undefined}
        title={cardId ? supportCardName(cardId) : undefined}
      >
        {#if cardId}
          <div class="deck-card-surface">
            <img
              class="deck-card-art"
              src={supportCardFull(cardId)}
              alt={supportCardName(cardId)}
              loading="lazy"
            />
            <span
              class="deck-card-frame"
              aria-hidden="true"
            ></span>

            <span class="deck-card-rarity">
              <img
                src={supportRarityIcon(rarity)}
                alt={rarity}
                loading="lazy"
              />
            </span>

            {#if typeIcon}
              <span class="deck-card-type">
                <img
                  src={typeIcon}
                  alt={card?.type ?? ''}
                  title={card?.type ?? ''}
                  loading="lazy"
                />
              </span>
            {/if}

            {#if slot.role === 'friend' || slot.substitutes.length > 0 || hasLiveDeck}
              <div class="deck-card-corner-tags">
                {#if slot.role === 'friend'}
                  <span class="deck-card-pill deck-card-pill--accent">Borrow</span>
                {/if}
                {#if slot.substitutes.length > 0}
                  <span class="deck-card-pill deck-card-pill--accent">
                    +{slot.substitutes.length}
                  </span>
                {/if}
                {#if hasLiveDeck}
                  <span
                    class="deck-card-pill"
                    class:deck-card-pill--matched={matched}
                  >
                    {#if matched}
                      <Icon
                        name="check"
                        size={10}
                      />
                      Set
                    {:else}
                      Swap
                    {/if}
                  </span>
                {/if}
              </div>
            {/if}

            <div class="deck-card-hud">
              <span class="deck-card-name">{shortCardLabel(cardId)}</span>
              <span class="deck-card-lb">
                <LimitBreak value={lb} />
              </span>
              {#if passive}
                <div class="deck-card-stats-row">
                  <span>Lv{passive.level}</span>
                  {#if passive.raceBonusPct > 0}
                    <span>RB +{passive.raceBonusPct}%</span>
                  {/if}
                </div>
              {/if}
            </div>
          </div>
        {:else if library}
          <div class="empty-slot">{slot.role === 'friend' ? 'Borrow' : 'Slot ' + (index + 1)}</div>
        {:else}
          <button
            type="button"
            class="deck-card-empty"
            disabled={!onEditSetup}
            onclick={() => onEditSetup?.()}
          >
            <span class="deck-card-empty__slot">
              {slot.role === 'friend' ? 'Borrow' : `#${index + 1}`}
            </span>
            <Icon
              name="add"
              size={20}
            />
            <span>{slot.role === 'friend' ? 'Borrow' : 'Pick card'}</span>
          </button>
        {/if}
      </div>
    {/each}
  </div>

  {#if slotsWithSubstitutes.length > 0}
    <div class="pre-deck__subs">
      {#each slotsWithSubstitutes as entry (entry.index)}
        <span class="pre-deck__sub-item">
          <strong>{entry.slot.role === 'friend' ? 'Borrow' : `#${entry.index + 1}`} subs:</strong>
          {entry.slot.substitutes.map((id) => shortCardLabel(id)).join(', ')}
        </span>
      {/each}
    </div>
  {/if}
</div>

<style>
  @import './pre-career-deck-check.css';
</style>
