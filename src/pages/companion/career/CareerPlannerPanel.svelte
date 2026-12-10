<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import type {
    CharacterPickerOption,
    SupportCardPickerOption
  } from '@/components/pickers/picker-types';
  import { supportCardHalf, umaPortrait } from '@/lib/game-assets/art-links';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
  import { scenarios as scenarioCatalog } from '@/lib/game-data/scenarios';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import {
    supportTypeName,
    type SupportCardData
  } from '@/lib/game-data/support-cards/support-card-details';
  import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
  import type { CompanionBridgeSession } from '../companion-bridge.svelte';
  import { normalizeRegion, type GameRegion } from '../companion-live-state';
  import { companionRepository, type SupportRosterEntry } from '../companion-repository';
  import { loadLocalMasterCatalog, type MasterSupportCardEffects } from './local-master';
  import CareerSetupShell from './setup/CareerSetupShell.svelte';

  interface Props {
    accountId: string;
    isSignedIn?: boolean;
    onOpenSetup?: () => void;
    session: CompanionBridgeSession;
  }

  let { accountId, isSignedIn = false, onOpenSetup, session }: Props = $props();

  let characters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let supportCards = $state.raw<ReadonlyMap<number, SupportCardData>>(new Map());
  let localSkills = $state.raw<ReadonlyMap<number, SkillData> | null>(null);
  let localPrograms = $state.raw<ReadonlyMap<number, RaceProgramEntry> | null>(null);
  let localSupportEffects = $state.raw<ReadonlyMap<number, MasterSupportCardEffects> | null>(null);
  let localSupportHints = $state.raw<ReadonlyMap<number, number[]> | null>(null);
  let localSupportLevels = $state.raw<ReadonlyMap<number, number[]> | null>(null);
  let roster = $state.raw<SupportRosterEntry[]>([]);
  let region = $state<GameRegion>(
    normalizeRegion(untrack(() => session.livePacket?.region ?? session.liveTurn?.region))
  );

  const characterOptions = $derived<CharacterPickerOption[]>(
    [...characters.entries()]
      .map(([cardId, character]) => ({
        id: String(cardId),
        name: character.name,
        subtitle: character.subtitle || undefined,
        image: umaPortrait(cardId)
      }))
      .sort((left, right) => left.name.localeCompare(right.name))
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
    const origin = session.companionHttpOrigin;
    const catalogRegion = region;
    if (!origin) return;

    let cancelled = false;
    void loadLocalMasterCatalog(origin, catalogRegion).then((local) => {
      if (cancelled || !local) return;
      if (local.characters.size > 0) characters = local.characters;
      if (local.supportCards.size > 0) supportCards = local.supportCards;
      if (local.skills.size > 0) localSkills = local.skills;
      if (local.racePrograms.size > 0) localPrograms = local.racePrograms;
      if (local.supportCardEffects.size > 0) localSupportEffects = local.supportCardEffects;
      if (local.supportCardHintSkills.size > 0) localSupportHints = local.supportCardHintSkills;
      if (local.supportCardLevels.size > 0) localSupportLevels = local.supportCardLevels;
    });
    return () => {
      cancelled = true;
    };
  });

  onMount(() => {
    let active = true;
    void loadCharacters()
      .then((loaded) => {
        if (active && characters.size === 0 && loaded.size > 0) characters = loaded;
      })
      .catch(() => undefined);
    void loadSupportCards()
      .then((loaded) => {
        if (active && supportCards.size === 0 && loaded.length > 0) {
          supportCards = new Map(loaded.map((card) => [Number(card.id), card]));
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

{#if !accountId}
  <EmptyState
    icon="book"
    title="Verified trainer account required"
    description="Sign in and verify a linked trainer account to build career plans, resolve your deck against owned cards, and save race schedules."
  >
    {#snippet actions()}
      {#if !isSignedIn}
        <Button
          variant="primary"
          size="sm"
          href="/login?returnTo=/companion/setup"
        >
          Sign In
        </Button>
      {:else}
        <Button
          variant="primary"
          size="sm"
          href="/settings"
        >
          Link Trainer ID
        </Button>
      {/if}
      {#if onOpenSetup}
        <Button
          variant="secondary"
          size="sm"
          onclick={onOpenSetup}
        >
          Open Settings
        </Button>
      {/if}
    {/snippet}
  </EmptyState>
{:else}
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
      {localSkills}
      {localPrograms}
      {localSupportEffects}
      {localSupportHints}
      {localSupportLevels}
    />
  </div>
{/if}

<style>
  .career-planner {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }
</style>
