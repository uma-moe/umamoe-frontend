<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import type {
    CharacterPickerOption,
    SupportCardPickerOption
  } from '@/components/pickers/picker-types';
  import { supportCardHalf, umaPortrait } from '@/lib/game-assets/art-links';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { scenarios as scenarioCatalog } from '@/lib/game-data/scenarios';
  import {
    supportTypeName,
    type SupportCardData
  } from '@/lib/game-data/support-cards/support-card-details';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import type { CompanionBridgeSession } from '../companion-bridge.svelte';
  import { normalizeRegion, type GameRegion } from '../companion-live-state';
  import { companionRepository, type SupportRosterEntry } from '../companion-repository';
  import {
    loadSetupCatalog,
    loadSupportCardSkills,
    supportEventSkills,
    type SetupCatalog
  } from './setup/setup-catalog';
  import type { SetupStepId, SetupUmaRecord } from './setup/setup-library';
  import CareerSetupShell from './setup/CareerSetupShell.svelte';

  interface Props {
    accountId: string;
    isSignedIn?: boolean;
    region?: GameRegion;
    initialStep?: SetupStepId | null;
    initialDraft?: SetupUmaRecord | null;
    signInHref?: string;
    onOpenSetup?: () => void;
    onOpenCareerHelper?: () => void;
    session?: CompanionBridgeSession | null;
  }

  let {
    accountId,
    isSignedIn = false,
    session = null,
    region = $bindable<GameRegion>(
      normalizeRegion(untrack(() => session?.livePacket?.region ?? session?.liveTurn?.region))
    ),
    initialStep = null,
    initialDraft = null,
    signInHref = '/login?returnTo=/companion/setup',
    onOpenSetup,
    onOpenCareerHelper
  }: Props = $props();

  let baseCharacters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let baseSupportCards = $state.raw<ReadonlyMap<number, SupportCardData>>(new Map());
  let catalog = $state.raw<SetupCatalog | null>(null);
  let supportCardSkills = $state.raw<ReadonlyMap<number, number[]> | null>(null);
  let roster = $state.raw<SupportRosterEntry[]>([]);

  const local = $derived(catalog?.local);
  const localSupportHints = $derived(catalog?.supports?.supportCardHintSkills ?? null);
  const localSupportEvents = $derived(supportEventSkills(supportCardSkills, localSupportHints));
  const characters = $derived(
    local?.characters.size ? mergeCharacters(local.characters, baseCharacters) : baseCharacters
  );
  const supportCards = $derived(local?.supportCards.size ? local.supportCards : baseSupportCards);
  const characterOptions = $derived<CharacterPickerOption[]>(
    [...characters.entries()]
      // The master catalog also contains NPC copies with the same name and outfit.
      .filter(([id]) => Number.isInteger(id) && id >= 100000 && id < 200000 && id % 100 > 0)
      .map(([cardId, character]) => ({
        id: String(cardId),
        name: character.name,
        subtitle: character.subtitle
          ? character.subtitle.replace(/^\[|\]$/g, '').trim()
          : undefined,
        image: umaPortrait(cardId)
      }))
      .sort(
        (left, right) => left.name.localeCompare(right.name) || Number(left.id) - Number(right.id)
      )
  );

  const supportCardOptions = $derived<SupportCardPickerOption[]>(
    [...supportCards.values()].map((card) => ({
      id: String(card.id),
      title: card.cardFullName ?? card.cardName ?? card.name,
      character: card.name,
      type: supportTypeName(card.type),
      rarity: supportRarity(card.rarity),
      image: supportCardHalf(card.id)
    }))
  );

  function mergeCharacters(
    primary: ReadonlyMap<number, CharacterData>,
    fallback: ReadonlyMap<number, CharacterData>
  ): Map<number, CharacterData> {
    const merged = new Map<number, CharacterData>(fallback);
    for (const [id, entry] of primary) {
      const prev = merged.get(id);
      merged.set(id, {
        ...prev,
        ...entry,
        subtitle: entry.subtitle || prev?.subtitle
      });
    }
    return merged;
  }

  function supportRarity(rarity: number): SupportCardPickerOption['rarity'] {
    if (rarity >= 3) return 'SSR';
    if (rarity === 2) return 'SR';
    return 'R';
  }

  function characterName(cardId: number): string {
    return characters.get(cardId)?.name ?? `Trainee ${cardId}`;
  }

  function supportCardName(supportCardId: number): string {
    const card = supportCards.get(supportCardId);
    return card?.cardFullName ?? card?.cardName ?? card?.name ?? `Support ${supportCardId}`;
  }

  $effect(() => {
    let cancelled = false;
    catalog = null;
    void loadSetupCatalog(session?.companionHttpOrigin ?? '', region).then((loaded) => {
      if (!cancelled) catalog = loaded;
    });

    return () => {
      cancelled = true;
    };
  });

  onMount(() => {
    let active = true;
    void loadCharacters()
      .then((loaded) => {
        if (active) baseCharacters = loaded;
      })
      .catch(() => undefined);
    void loadSupportCardSkills()
      .then((loaded) => {
        if (active) supportCardSkills = loaded;
      })
      .catch(() => undefined);
    void loadSupportCards()
      .then((loaded) => {
        if (active) {
          baseSupportCards = new Map(loaded.map((card) => [Number(card.id), card]));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  });

  $effect(() => {
    const target = accountId;
    const rosterRegion = region;
    if (!target) {
      roster = [];
      return;
    }
    let cancelled = false;
    void companionRepository
      .getSupportRoster(target, rosterRegion)
      .then((entries) => {
        if (!cancelled) roster = entries;
      })
      .catch(() => {
        if (!cancelled) roster = [];
      });
    return () => {
      cancelled = true;
    };
  });
</script>

<div class="career-planner">
  <CareerSetupShell
    {accountId}
    bind:region
    scenarios={scenarioCatalog}
    {characterOptions}
    {characterName}
    {supportCardName}
    supportCards={supportCardOptions}
    {roster}
    localSkills={local?.skills}
    localPrograms={local?.racePrograms}
    localRoutes={local?.routes}
    localSupportEffects={catalog?.supports?.supportCardEffects}
    {localSupportHints}
    {localSupportEvents}
    localSupportLevels={catalog?.supports?.supportCardLevels}
    {session}
    {initialStep}
    {initialDraft}
    {onOpenCareerHelper}
  />

  {#if !isSignedIn || !accountId}
    <div class="career-planner__sync-note">
      {#if !isSignedIn}
        <span>Local storage</span>
        <Button
          variant="ghost"
          size="sm"
          href={signInHref}
        >
          Sign in to sync
        </Button>
      {:else}
        <span>Link a trainer account to sync plans and show owned support cards.</span>
        {#if onOpenSetup}
          <Button
            variant="ghost"
            size="sm"
            onclick={onOpenSetup}
          >
            Open Settings
          </Button>
        {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .career-planner {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }

  .career-planner__sync-note {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: nowrap;
    gap: var(--space-2);
    padding: 0 var(--space-1);
    font-size: var(--font-xs);
    color: var(--color-text-muted);
  }
</style>
