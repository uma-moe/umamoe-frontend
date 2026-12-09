<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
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
  import CareerDraftDeclaration from './CareerDraftDeclaration.svelte';
  import CareerSchedulePicker from './CareerSchedulePicker.svelte';
  import { loadLocalMasterCatalog } from './local-master';

  interface Props {
    accountId: string;
    isSignedIn?: boolean;
    onOpenSetup?: () => void;
    session: CompanionBridgeSession;
  }

  let { accountId, isSignedIn = false, onOpenSetup, session }: Props = $props();

  let characters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let supportCards = $state.raw<ReadonlyMap<number, SupportCardData>>(new Map());
  let roster = $state.raw<SupportRosterEntry[]>([]);
  let scheduleId = $state<string | null>(null);
  let scheduleRevision = $state(0);
  let traineeCardId = $state<number | null>(null);
  let region = $state<GameRegion>(
    normalizeRegion(untrack(() => session.livePacket?.region ?? session.liveTurn?.region))
  );

  const REGION_OPTIONS = [
    { value: 'global', label: 'Global' },
    { value: 'jp', label: 'JP' }
  ];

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
          href="/login?returnTo=/companion/planner"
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
          Open Setup
        </Button>
      {/if}
    {/snippet}
  </EmptyState>
{:else}
  <div class="career-planner">
    <div class="career-planner__toolbar">
      <CareerSchedulePicker
        {accountId}
        {region}
        cardId={traineeCardId}
        bind:scheduleId
        {characterOptions}
        scenarios={scenarioCatalog}
        onsaved={() => (scheduleRevision += 1)}
      >
        {#snippet leading()}
          <SegmentedControl
            label="Game server"
            compact
            options={REGION_OPTIONS}
            value={region}
            onchange={(next) => (region = normalizeRegion(next))}
          />
        {/snippet}
      </CareerSchedulePicker>
    </div>

    <CareerDraftDeclaration
      bind:traineeCardId
      {accountId}
      {region}
      {scheduleId}
      {scheduleRevision}
      scenarios={scenarioCatalog}
      {characterOptions}
      {characterName}
      {supportCardName}
      supportCards={supportCardOptions}
      {roster}
    />
  </div>
{/if}

<style>
  @import './career-planner.css';
</style>
