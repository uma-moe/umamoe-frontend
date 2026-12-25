<script lang="ts">
  import { onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import SelectField, { type SelectOption } from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import Menu from '@/components/navigation/Menu.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import SupportCardPicker from '@/components/pickers/SupportCardPicker.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import {
    gachaCardFrame,
    skillIcon,
    statIconByName,
    supportCardFull,
    supportCardHalf,
    supportRarityIcon,
    type SupportRarity
  } from '@/lib/game-assets/art-links';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { SupportRosterEntry } from '../../companion-repository';
  import { CAREER_PLAN_NAME_MAX_LENGTH } from '../career-plan-repository';
  import {
    computeCardPassiveBonuses,
    maxSupportCardLevel,
    type SupportCardPassiveBonuses
  } from '../career-race';
  import type { MasterSupportCardEffects } from '../local-master';
  import {
    computeSetupDeckBonuses,
    deckTypeSummary,
    resolveDeckSlotLimitBreak,
    skillChipRarity,
    supportTypeToSlotKind
  } from './career-setup-state';
  import {
    buildSetupCmSelectOptions,
    loadSetupCmSnapshots,
    loadSetupCmSupportCards,
    type SetupCmDeckDataset,
    type SetupCmSnapshotOption
  } from './setup-cm-decks';
  import {
    SETUP_DISTANCES,
    SETUP_STYLES,
    type SetupDeckData,
    type SetupDeckRecord,
    type SetupDistance,
    type SetupStyle
  } from './setup-library';
  import { normalizeSkillSparkName } from './skill-sparks';
  import DeckSuggestions from './coverage/DeckSuggestions.svelte';
  import { deckCardCandidates } from './coverage/deck-suggestions';
  import DeckSkillCoverage from './DeckSkillCoverage.svelte';
  import SetupPresetField from './library/SetupPresetField.svelte';
  import type { SetupTargetCoverageItem, SetupTargetCoverageSummary } from './setup-coverage';

  interface Props {
    name: string;
    data: SetupDeckData;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    skillCatalog?: ReadonlyMap<number, SkillData> | null;
    linkedSkillIds?: readonly number[];
    defaultStyle?: SetupStyle | null;
    supportCardEffects?: ReadonlyMap<number, MasterSupportCardEffects> | null;
    supportCardHintSkills?: ReadonlyMap<number, number[]> | null;
    supportCardEventSkills?: ReadonlyMap<number, number[]> | null;
    supportCardLevels?: ReadonlyMap<number, number[]> | null;
    usageCount?: number;
    isArmed?: boolean;
    isCustomOverride?: boolean;
    stepMode?: boolean;
    deckPresets?: readonly SetupDeckRecord[];
    activeDeckPresetId?: string | null;
    liveSupportCardIds?: readonly number[];
    coverage?: SetupTargetCoverageSummary | null;
    onSelectDeckPreset?: (presetId: string | null) => void;
    onSaveDeckPreset?: () => void;
    onRename?: (name: string) => void;
    onChange: (updater: (current: SetupDeckData) => SetupDeckData) => void;
    onArmForCareer?: () => void;
    onDuplicate?: () => void;
    onDelete?: () => void;
    onPromoteToReusable?: () => void;
  }

  let {
    name,
    data,
    supportCards,
    roster,
    skillCatalog = null,
    linkedSkillIds = [],
    defaultStyle = null,
    supportCardEffects = null,
    supportCardHintSkills = null,
    supportCardEventSkills = null,
    supportCardLevels = null,
    usageCount = 0,
    isArmed = false,
    isCustomOverride = false,
    stepMode = false,
    deckPresets = [],
    activeDeckPresetId = null,
    liveSupportCardIds = [],
    coverage = null,
    onSelectDeckPreset,
    onSaveDeckPreset,
    onRename,
    onChange,
    onArmForCareer,
    onDuplicate,
    onDelete,
    onPromoteToReusable
  }: Props = $props();

  const liveSupportSet = $derived(new Set(liveSupportCardIds));
  const hasDeck = $derived(activeDeckPresetId !== null || isCustomOverride);
  const deckPresetOptions = $derived(
    deckPresets.map((item) => ({ value: item.id, label: item.name }))
  );

  const limitBreaks = [0, 1, 2, 3, 4];

  const STYLE_SEGMENTS: Segment[] = [
    { value: 'all', label: 'All' },
    ...SETUP_STYLES.map((style) => ({ value: style.id, label: style.short }))
  ];

  const DISTANCE_SEGMENTS: Segment[] = [
    { value: 'all', label: 'All' },
    ...SETUP_DISTANCES.map((dist) => ({
      value: dist.id,
      label: dist.id === 'sprint' ? 'Spr' : dist.short
    }))
  ];

  const RARITY_RANK: Record<string, 1 | 2 | 3> = { SSR: 3, SR: 2, R: 1 };

  let pickerOpen = $state(false);
  let pickerSlot = $state(0);
  let pickerMode = $state<'primary' | 'substitute'>('primary');
  let selectedCmId = $state('all');
  let cmSnapshots = $state.raw<SetupCmSnapshotOption[]>([]);
  let cmStyle = $state<SetupStyle | 'all'>('all');
  let cmDistance = $state<SetupDistance | 'all'>('all');
  let seededDefaultStyle = false;
  let loadedSnapshots = false;
  let ownedOnly = $state(false);
  let cmDeckData = $state.raw<SetupCmDeckDataset>({
    metrics: new Map(),
    deckCount: 0,
    sourceLabel: '',
    source: 'none'
  });
  let loadingCmDecks = $state(false);

  $effect(() => {
    if (!seededDefaultStyle && defaultStyle) {
      seededDefaultStyle = true;
      cmStyle = defaultStyle;
    }
  });

  onMount(() => {
    if (!loadedSnapshots) {
      loadedSnapshots = true;
      void loadSetupCmSnapshots().then((list) => {
        cmSnapshots = list;
      });
    }
  });

  $effect(() => {
    if (!pickerOpen) return;
    const style = cmStyle;
    const dist = cmDistance;
    const snapId = selectedCmId;
    let cancelled = false;
    loadingCmDecks = true;
    void loadSetupCmSupportCards(style, dist, snapId)
      .then((dataset) => {
        if (!cancelled) cmDeckData = dataset;
      })
      .finally(() => {
        if (!cancelled) loadingCmDecks = false;
      });
    return () => {
      cancelled = true;
    };
  });

  const cmSelectOptions = $derived<SelectOption[]>(buildSetupCmSelectOptions(cmSnapshots));

  const rosterById = $derived(new Map(roster.map((entry) => [entry.support_card_id, entry])));
  const cardById = $derived(new Map(supportCards.map((card) => [Number(card.id), card])));
  const wantedSkillSet = $derived(new Set(linkedSkillIds));

  const hasTargets = $derived((coverage?.totalCount ?? wantedSkillSet.size) > 0);
  const hasRoster = $derived(roster.length > 0);
  const hasEffects = $derived(Boolean(supportCardEffects && supportCardEffects.size > 0));
  const hasLinkedSkillMatches = $derived(
    wantedSkillSet.size > 0 && Boolean(supportCardHintSkills && supportCardHintSkills.size > 0)
  );

  const filledCount = $derived(data.slots.filter((slot) => slot.supportCardId !== null).length);

  const typeCounts = $derived(deckTypeSummary(data.slots, cardById));

  const deckBonuses = $derived(
    computeSetupDeckBonuses({
      slots: data.slots,
      roster,
      draft: null,
      supportCardEffects,
      supportCardLevels
    })
  );

  const suggestions = $derived(
    deckCardCandidates({
      targets: coverage?.items ?? [],
      slots: data.slots,
      hints: supportCardHintSkills,
      events: supportCardEventSkills,
      skills: skillCatalog,
      cards: cardById,
      roster: rosterById,
      passivesFor: catalogCardPassives
    })
  );

  const pickerSlotData = $derived(data.slots[pickerSlot] ?? data.slots[0]);

  function cardRarityOf(card: SupportCardPickerOption | undefined): SupportRarity {
    if (card?.rarity === 'SSR' || card?.rarity === 'SR' || card?.rarity === 'R') {
      return card.rarity;
    }
    return 'SSR';
  }

  function cardRarityTier(rarity: SupportRarity): 1 | 2 | 3 {
    return RARITY_RANK[rarity] ?? 3;
  }

  function catalogCardPassives(supportCardId: number): SupportCardPassiveBonuses | null {
    const eff = supportCardEffects?.get(supportCardId);
    if (!eff) return null;
    const owned = rosterById.get(supportCardId);
    const limitBreak = owned ? owned.limit_break : 4;
    return computeCardPassiveBonuses({
      supportCardId,
      effectsData: eff,
      limitBreak,
      exp: owned ? owned.experience : null,
      levelsMap: supportCardLevels ?? undefined
    });
  }

  function slotForCard(supportCardId: number): number {
    return data.slots.findIndex((slot) => slot.supportCardId === supportCardId);
  }

  function cardShortName(supportCardId: number): string {
    const card = cardById.get(supportCardId);
    return card?.character || card?.title || `Support ${supportCardId}`;
  }

  function cardSubTitle(title: string, character?: string): string {
    const bracketed = /^\[([^\]]+)\]/.exec(title.trim());
    if (bracketed?.[1]) return bracketed[1].trim();
    const cleaned = title.replace(/^\[|\]$/g, '').trim();
    if (character && cleaned.endsWith(character) && cleaned.length > character.length) {
      return cleaned.slice(0, -character.length).trim();
    }
    return cleaned;
  }

  function hintSkillsFor(supportCardId: number): number[] {
    return supportCardHintSkills?.get(supportCardId) ?? [];
  }

  function eventSkillsFor(supportCardId: number): number[] {
    return supportCardEventSkills?.get(supportCardId) ?? [];
  }

  function splitTargetSkills(
    skillIds: readonly number[],
    matches: readonly SetupTargetCoverageItem[]
  ) {
    const target: number[] = [];
    const other: number[] = [];

    for (const id of skillIds) {
      const label = skillCatalog?.get(id)?.name;
      const match = matches.find(
        (item) =>
          item.skillId === id ||
          (label && normalizeSkillSparkName(item.label) === normalizeSkillSparkName(label))
      );

      if (match || (!coverage && wantedSkillSet.has(id))) target.push(id);
      else other.push(id);
    }

    return { target, other };
  }

  function slotSkills(cardId: number) {
    const matches = coverage?.items.filter((item) => item.deckCardIds.includes(cardId)) ?? [];
    const hints = splitTargetSkills(hintSkillsFor(cardId), matches);
    const events = splitTargetSkills(eventSkillsFor(cardId), matches);
    const targetCount = hints.target.length + events.target.length;

    let count: number | null = targetCount + hints.other.length + events.other.length;
    if (hasTargets) count = coverage ? matches.length : targetCount;
    if (!supportCardHintSkills?.size) count = null;

    return { hints, events, targetCount, count };
  }

  function handleSlotAction(index: number, action: string) {
    switch (action) {
      case 'swap':
        openSlotPicker(index, 'primary');
        break;
      case 'substitutes':
        openSlotPicker(index, 'substitute');
        break;
      case 'left':
        moveSlot(index, -1);
        break;
      case 'right':
        moveSlot(index, 1);
        break;
      case 'remove':
        clearSlot(index);
        break;
    }
  }

  function matchedHintSkills(supportCardId: number): number[] {
    if (wantedSkillSet.size === 0) return [];
    return hintSkillsFor(supportCardId).filter((skillId) => wantedSkillSet.has(skillId));
  }

  interface CatalogCardMeta {
    id: number;
    rarityRank: number;
    cmUsagePct: number;
    cmAvgLb: number;
    raceBonus: number;
    hintMatches: number;
    matchedSkillNames: string[];
    ownedRank: number;
    limitBreak: number;
    image: string;
    passive: SupportCardPassiveBonuses | null;
  }

  const catalogEntries = $derived.by(() => {
    const entries: Array<{ option: SupportCardPickerOption; meta: CatalogCardMeta }> = [];
    for (const card of supportCards) {
      const id = Number(card.id);
      if (!Number.isFinite(id) || id <= 0) continue;
      const owned = rosterById.get(id);
      if (ownedOnly && !owned) continue;
      const rarity = (card.rarity ?? 'R') as SupportRarity;
      const rarityRank = RARITY_RANK[rarity] ?? 1;
      const ownedRank = owned ? 100 + owned.limit_break * 10 + rarityRank : rarityRank;
      const passive = hasEffects ? catalogCardPassives(id) : null;
      const matchedIds = matchedHintSkills(id);
      const matchedSkillNames = matchedIds.map(
        (skillId) => skillCatalog?.get(skillId)?.name ?? `Skill ${skillId}`
      );
      const cmMetric = cmDeckData.metrics.get(id);
      entries.push({
        option: {
          ...card,
          image: card.image || supportCardHalf(id)
        },
        meta: {
          id,
          rarityRank,
          cmUsagePct: cmMetric ? cmMetric.usagePct : -1,
          cmAvgLb: cmMetric ? cmMetric.avgLb : -1,
          raceBonus: passive ? passive.raceBonusPct : -1,
          hintMatches: matchedIds.length,
          matchedSkillNames,
          ownedRank,
          limitBreak: owned ? owned.limit_break : -1,
          image: card.image || supportCardHalf(id),
          passive
        }
      });
    }

    entries.sort((a, b) => {
      if (b.meta.cmUsagePct !== a.meta.cmUsagePct) return b.meta.cmUsagePct - a.meta.cmUsagePct;
      if (hasRoster && b.meta.ownedRank !== a.meta.ownedRank)
        return b.meta.ownedRank - a.meta.ownedRank;
      if (b.meta.rarityRank !== a.meta.rarityRank) return b.meta.rarityRank - a.meta.rarityRank;
      if (b.meta.raceBonus !== a.meta.raceBonus) return b.meta.raceBonus - a.meta.raceBonus;
      return (a.option.character || a.option.title).localeCompare(
        b.option.character || b.option.title
      );
    });

    return {
      options: entries.map((entry) => entry.option),
      metaById: new Map(entries.map((entry) => [entry.option.id, entry.meta]))
    };
  });

  function openSlotPicker(index: number, mode: 'primary' | 'substitute' = 'primary'): void {
    pickerSlot = index;
    pickerMode =
      mode === 'substitute' && data.slots[index]?.supportCardId ? 'substitute' : 'primary';
    pickerOpen = true;
  }

  function setSlotLimitBreak(index: number, limitBreak: number | null): void {
    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, limitBreak } : slot
      )
    }));
  }

  function assignCard(supportCardId: number): void {
    if (pickerMode === 'substitute' && pickerSlotData?.supportCardId !== null) {
      toggleSubstitute(pickerSlot, supportCardId);
      return;
    }

    placeCard(pickerSlot, supportCardId);
    pickerOpen = false;
  }

  function placeCard(targetIndex: number, supportCardId: number): void {
    const card = cardById.get(supportCardId);
    if (!card || !data.slots[targetIndex]) return;

    const existingIndex = slotForCard(supportCardId);
    if (existingIndex === targetIndex) {
      clearSlot(targetIndex);
      return;
    }

    const slotKind = supportTypeToSlotKind(card.type);

    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot, index) => {
        if (index === targetIndex) {
          return {
            ...slot,
            supportCardId,
            kind: slotKind,
            limitBreak: null,
            substitutes: slot.substitutes.filter((id) => id !== supportCardId)
          };
        }
        if (existingIndex >= 0 && index === existingIndex) {
          return { ...slot, supportCardId: null, limitBreak: null };
        }
        return slot;
      })
    }));
  }

  function toggleSubstitute(slotIndex: number, supportCardId: number): void {
    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot, index) => {
        if (index !== slotIndex || slot.supportCardId === supportCardId) return slot;
        const exists = slot.substitutes.includes(supportCardId);
        return {
          ...slot,
          substitutes: exists
            ? slot.substitutes.filter((id) => id !== supportCardId)
            : [...slot.substitutes, supportCardId]
        };
      })
    }));
  }

  function moveSlot(index: number, direction: -1 | 1): void {
    const target = index + direction;
    if (target < 0 || target >= data.slots.length) return;
    onChange((current) => {
      const next = current.slots.map((slot) => ({ ...slot }));
      const a = next[index]!;
      const b = next[target]!;
      next[index] = {
        ...a,
        kind: b.kind,
        supportCardId: b.supportCardId,
        limitBreak: b.limitBreak ?? null,
        substitutes: [...b.substitutes],
        why: b.why
      };
      next[target] = {
        ...b,
        kind: a.kind,
        supportCardId: a.supportCardId,
        limitBreak: a.limitBreak ?? null,
        substitutes: [...a.substitutes],
        why: a.why
      };
      return { ...current, slots: next };
    });
  }

  function clearSlot(index: number): void {
    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index
          ? { ...slot, supportCardId: null, limitBreak: null, substitutes: [], why: null }
          : slot
      )
    }));
  }

  function clearAllSlots(): void {
    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot) => ({
        ...slot,
        supportCardId: null,
        limitBreak: null,
        substitutes: [],
        why: null
      }))
    }));
  }

  function updateSlotWhy(index: number, next: string): void {
    onChange((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, why: next } : slot
      )
    }));
  }

  function formatUsage(pct: number): string {
    return pct >= 10 ? `${pct.toFixed(0)}%` : `${pct.toFixed(1)}%`;
  }
</script>

{#snippet cardBonuses(passive: SupportCardPassiveBonuses)}
  <div class="setup-inspect-stats">
    <span class="setup-inspect-stat">
      <small>Race</small>
      <strong>+{passive.raceBonusPct}%</strong>
    </span>
    <span class="setup-inspect-stat">
      <small>Fan</small>
      <strong>+{passive.fanBonusPct}%</strong>
    </span>
    <span class="setup-inspect-stat">
      <small>Training</small>
      <strong>+{passive.trainingEffectPct}%</strong>
    </span>
    <span class="setup-inspect-stat">
      <small>Hint Lv</small>
      <strong>+{passive.hintLevelBonus}</strong>
    </span>
  </div>
{/snippet}

{#snippet skillSection(label: string, skillIds: number[])}
  <div class="setup-inspect-section">
    <span class="setup-inspect-section__label">
      {label} ({skillIds.length})
    </span>
    <div class="recipe-chips">
      {#each skillIds as skillId (skillId)}
        {@const skill = skillCatalog?.get(skillId)}
        <SkillChip
          name={skill?.name ?? `Skill ${skillId}`}
          icon={skillIcon(skill?.icon)}
          rarity={skillChipRarity(skill)}
          compact
        />
      {/each}
    </div>
  </div>
{/snippet}

{#snippet limitBreakMenu(index: number, slot: SetupDeckData['slots'][number], cardId: number)}
  {@const name = cardShortName(cardId)}
  {@const rarity =
    supportCardEffects?.get(cardId)?.rarity ?? cardRarityTier(cardRarityOf(cardById.get(cardId)))}
  {@const owned = rosterById.get(cardId)}
  {@const effective = resolveDeckSlotLimitBreak(slot, owned)}
  {@const level = deckBonuses.perCard.get(cardId)?.level ?? maxSupportCardLevel(rarity, effective)}
  <div class="card-level">
    <Menu
      label={'Limit break for ' + name}
      ariaLabel={'Limit break for ' + name + ', ' + effective + ' of 4, level ' + level}
      items={[
        ...(owned
          ? [
              {
                id: 'owned',
                label: 'Use owned card',
                description: owned.limit_break + ' LB',
                checked: slot.limitBreak == null
              }
            ]
          : []),
        ...limitBreaks.map((lb) => ({
          id: String(lb),
          label: (lb === 4 ? 'Max LB' : lb + ' LB') + ' / Lv ' + maxSupportCardLevel(rarity, lb),
          checked: lb === effective && (!owned || slot.limitBreak != null)
        }))
      ]}
      onselect={(id) => setSlotLimitBreak(index, id === 'owned' ? null : Number(id))}
    >
      {#snippet trigger()}
        <span>Lv {level}</span>
        <LimitBreak value={effective} />
        <Icon
          name="chevron"
          size={13}
        />
      {/snippet}
      {#snippet header()}
        <strong>{name}</strong>
      {/snippet}
    </Menu>
  </div>
{/snippet}

{#snippet deckStats()}
  <div class="bonuses">
    <span>
      Race <strong>+{deckBonuses.raceBonusPct}%</strong>
    </span>
    <span>
      Fan <strong>+{deckBonuses.fanBonusPct}%</strong>
    </span>
    <span>
      Train <strong>+{deckBonuses.trainingEffectPct}%</strong>
    </span>
  </div>
{/snippet}

<div
  class="setup-sheet"
  class:setup-sheet--step={stepMode}
>
  <section
    class="setup-form-section"
    class:setup-form-section--step={stepMode}
  >
    <div
      class="setup-form-head deck-header"
      class:editing={stepMode}
    >
      <div class="setup-form-head__title">
        <div class="composition">
          {#if !stepMode}
            <span class="setup-step-badge">1</span>
          {/if}
          <h3>Support deck</h3>
          <span class="setup-sheet__meta-text">{filledCount}/6</span>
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
        </div>
        {#if stepMode && deckBonuses.hasMasterData}
          <div class="deck-totals">{@render deckStats()}</div>
          <div class="compact-totals">
            <InspectPopover label="Deck bonuses">
              {#snippet trigger()}<Icon
                  name="info"
                  size={16}
                />{/snippet}
              {@render deckStats()}
            </InspectPopover>
          </div>
        {/if}
      </div>

      <div class="setup-form-head__actions">
        {#if stepMode && onSelectDeckPreset}
          {#if deckPresets.length || hasDeck}
            <div class="cw-inline-preset">
              <SetupPresetField
                id="cw-deck-preset-select"
                label="Deck preset"
                emptyLabel="Load deck preset..."
                custom={isCustomOverride}
                presetId={activeDeckPresetId}
                options={deckPresetOptions}
                onselect={onSelectDeckPreset}
              />
            </div>
          {/if}
          {#if onSaveDeckPreset && filledCount > 0}
            <Button
              variant="ghost"
              size="sm"
              ariaLabel="Save preset"
              title="Save preset"
              onclick={onSaveDeckPreset}
            >
              <span class="deck-icon">
                <Icon
                  name="save"
                  size={15}
                />
              </span>
              <span class="deck-text">Save preset</span>
            </Button>
          {/if}
        {/if}
        {#if !stepMode && isCustomOverride && onPromoteToReusable}
          <Button
            variant="secondary"
            size="sm"
            onclick={onPromoteToReusable}
          >
            Save as reusable
          </Button>
        {/if}
        {#if filledCount > 0}
          <Button
            variant="ghost"
            size="sm"
            onclick={clearAllSlots}
            ariaLabel="Clear deck"
            title="Clear deck"
          >
            <span class="deck-icon">
              <Icon
                name="trash"
                size={15}
              />
            </span>
            <span class="deck-text">Clear deck</span>
          </Button>
        {/if}
        {#if !stepMode && onArmForCareer}
          <Button
            variant={isArmed ? 'secondary' : 'primary'}
            size="sm"
            onclick={onArmForCareer}
          >
            {#if isArmed}
              <span
                class="setup-binder__active-dot"
                aria-hidden="true"
              ></span>
              Active in Career
            {:else}
              Use in Career
            {/if}
          </Button>
        {/if}
      </div>
    </div>

    {#if !stepMode}
      <div class="deck-name-bar">
        <div class="deck-name-bar__input">
          <TextField
            id="deck-setup-name"
            label="Deck name"
            maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
            placeholder="Deck name"
            value={name}
            oninput={(event) => onRename?.((event.currentTarget as HTMLInputElement).value)}
          />
        </div>
        <div class="deck-name-bar__meta">
          {#if isCustomOverride}
            <Badge tone="warning">Uma override</Badge>
          {:else if usageCount > 0}
            <Badge tone="neutral">
              Used by {usageCount}
              {usageCount === 1 ? 'Uma' : 'Umas'}
            </Badge>
          {/if}
          {#if deckBonuses.hasMasterData}
            <span class="deck-telemetry-strip">
              <Badge tone="neutral">Race +{deckBonuses.raceBonusPct}%</Badge>
              <Badge tone="neutral">Fan +{deckBonuses.fanBonusPct}%</Badge>
              {#if deckBonuses.trainingEffectPct > 0}
                <Badge tone="neutral">Train +{deckBonuses.trainingEffectPct}%</Badge>
              {/if}
              {#if deckBonuses.nextRaceBreakpoint}
                <span
                  class="setup-sheet__meta-text"
                  title={deckBonuses.nextRaceBreakpoint.benefit}
                >
                  Next RB {deckBonuses.nextRaceBreakpoint.targetPct}% (-{deckBonuses
                    .nextRaceBreakpoint.deficitPct}%)
                </span>
              {/if}
            </span>
          {/if}
        </div>
      </div>
    {/if}

    <div
      class="deck-full-row"
      class:empty-deck={filledCount === 0}
      role="listbox"
      aria-label="Support deck slots"
    >
      {#each data.slots as slot, index (index)}
        {@const cardId = slot.supportCardId}
        {@const borrowed = slot.role === 'friend'}
        {@const slotLabel = borrowed ? 'Borrow' : 'Slot ' + (index + 1)}
        <div
          class="deck-full-slot"
          class:is-filled={cardId !== null}
          class:is-borrow={borrowed}
        >
          {#if cardId !== null}
            {@const card = cardById.get(cardId)}
            {@const name = cardShortName(cardId)}
            {@const rarity = cardRarityOf(card)}
            {@const typeIcon = card?.type ? statIconByName(card.type) : undefined}
            {@const passive = deckBonuses.perCard.get(cardId)}
            {@const skills = slotSkills(cardId)}
            {@const live = liveSupportSet.has(cardId)}
            <div class="card-art">
              <div class="card-options">
                <Menu
                  iconOnly
                  label={'Card actions for ' + name}
                  ariaLabel={slotLabel + ' actions for ' + name}
                  items={[
                    { id: 'swap', label: 'Swap card', icon: 'swap' },
                    {
                      id: 'substitutes',
                      label: 'Substitutes (' + slot.substitutes.length + ')',
                      icon: 'cards'
                    },
                    { id: 'left', label: 'Move left', icon: 'arrow-left', disabled: index === 0 },
                    {
                      id: 'right',
                      label: 'Move right',
                      icon: 'arrow-right',
                      disabled: index === data.slots.length - 1
                    },
                    {
                      id: 'remove',
                      label: 'Remove card',
                      icon: 'trash',
                      separator: true,
                      danger: true
                    }
                  ]}
                  onselect={(action) => handleSlotAction(index, action)}
                >
                  {#snippet trigger()}<Icon
                      name="more"
                      size={20}
                    />{/snippet}
                  {#snippet header()}
                    <strong>{name}</strong>
                    {#if live}
                      <span>Set in game</span>
                    {/if}
                  {/snippet}
                </Menu>
              </div>
              <button
                type="button"
                class="deck-card-surface"
                role="option"
                aria-selected={pickerOpen && pickerSlot === index}
                aria-label={(borrowed ? 'Borrow slot' : 'Slot #' + (index + 1)) +
                  ': ' +
                  name +
                  ', swap card'}
                title={'Swap ' + name}
                style:--card-frame={'url(' + gachaCardFrame(cardRarityTier(rarity)) + ')'}
                onclick={() => openSlotPicker(index, 'primary')}
              >
                <img
                  class="deck-card-art"
                  src={supportCardFull(cardId)}
                  alt=""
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
                  />
                </span>
                {#if typeIcon}
                  <span class="deck-card-type">
                    <img
                      src={typeIcon}
                      alt={card?.type ?? ''}
                      title={card?.type ?? ''}
                    />
                  </span>
                {/if}
                {#if borrowed || live || slot.substitutes.length}
                  <span class="card-state">
                    {#if borrowed}<span>Borrow</span>{/if}
                    {#if live}<span
                        class="live"
                        title="Set in game"
                      >
                        <Icon
                          name="check"
                          size={14}
                        />
                      </span>{/if}
                    {#if slot.substitutes.length}<span title="Substitutes">
                        +{slot.substitutes.length}
                      </span>{/if}
                  </span>
                {/if}
                <span class="swap-label">
                  <Icon
                    name="swap"
                    size={14}
                  /> Swap
                </span>
              </button>
            </div>
            <InspectPopover
              label={'Inspect ' + name}
              align={index < 3 ? 'start' : 'end'}
            >
              {#snippet trigger()}
                <span class="card-summary">
                  <span
                    class="card-title"
                    title={card?.title ?? name}
                  >
                    <strong>{name}</strong>
                    <Icon
                      name="info"
                      size={13}
                    />
                  </span>
                </span>
              {/snippet}
              {#snippet children()}
                <div class="setup-inspect-card slot-details">
                  <div class="setup-inspect-card__head">
                    <img
                      class="setup-inspect-card__art"
                      src={supportCardHalf(cardId)}
                      alt=""
                      width="44"
                      height="44"
                    />
                    <div class="setup-inspect-card__copy">
                      <strong>{name}</strong>
                      {#if card?.title && card.character && card.title !== card.character}
                        <small>{cardSubTitle(card.title, card.character)}</small>
                      {/if}
                      <small>
                        {[rarity, card?.type, passive && 'Lv ' + passive.level]
                          .filter(Boolean)
                          .join(' / ')}
                      </small>
                    </div>
                  </div>
                  {#if passive}
                    {@render cardBonuses(passive)}
                  {/if}
                  {#if skills.hints.target.length}
                    {@render skillSection('Target hints', skills.hints.target)}
                  {/if}
                  {#if skills.events.target.length}
                    {@render skillSection('Target event skills', skills.events.target)}
                  {/if}
                  {#if skills.hints.other.length}
                    {@render skillSection(
                      skills.hints.target.length ? 'Other hints' : 'Hint skills',
                      skills.hints.other
                    )}
                  {/if}
                  {#if skills.events.other.length}
                    {@render skillSection(
                      skills.events.target.length ? 'Other event skills' : 'Event skills',
                      skills.events.other
                    )}
                  {/if}
                </div>
              {/snippet}
            </InspectPopover>
            {@render limitBreakMenu(index, slot, cardId)}
            <span class="card-metrics">
              <span title="Training effect">
                Train <strong>{passive ? '+' + passive.trainingEffectPct + '%' : '-'}</strong>
              </span>
              <span title="Race bonus">
                Race <strong>{passive ? '+' + passive.raceBonusPct + '%' : '-'}</strong>
              </span>
              <span
                class:matched={skills.targetCount > 0}
                title={hasTargets
                  ? 'Target skills from hints and events'
                  : 'All skills from hints and events'}
              >
                Skills <strong>{skills.count ?? '-'}</strong>
              </span>
            </span>
          {:else}
            <button
              type="button"
              class="deck-card-empty"
              role="option"
              aria-selected={pickerOpen && pickerSlot === index}
              aria-label={`${slot.role === 'friend' ? 'Borrow slot' : `Slot #${index + 1}`}: pick support card`}
              onclick={() => openSlotPicker(index, 'primary')}
            >
              <Icon
                name="add"
                size={20}
              />
              <span>{borrowed ? 'Borrow' : 'Add card'}</span>
            </button>
          {/if}
        </div>
      {/each}
    </div>

    {#if coverage && coverage.totalCount > 0}
      <DeckSkillCoverage
        {coverage}
        catalog={skillCatalog}
      />
      {#if suggestions.length}
        <DeckSuggestions
          {suggestions}
          slots={data.slots}
          {hasRoster}
          currentBonuses={deckBonuses.perCard}
          parentDataMissing={coverage.parentDataMissing}
          {cardShortName}
          onChoose={placeCard}
        />
      {/if}
    {/if}
  </section>

  {#if !stepMode && !isCustomOverride && (onDuplicate || onDelete)}
    <div class="setup-sheet__foot">
      <span class="setup-sheet__foot-left">Reusable across any Uma setup</span>
      <div class="setup-sheet__foot-actions">
        {#if onDuplicate}
          <Button
            variant="ghost"
            size="sm"
            onclick={onDuplicate}
          >
            Duplicate
          </Button>
        {/if}
        {#if onDelete}
          <Button
            variant="ghost"
            size="sm"
            onclick={onDelete}
          >
            Delete
          </Button>
        {/if}
      </div>
    </div>
  {/if}
</div>

<Dialog
  id="deck-support-picker-dialog"
  placement="top"
  bind:open={pickerOpen}
  title={pickerSlot === 5 ? 'Borrow Support Card' : `Slot #${pickerSlot + 1} Support Card`}
  description={loadingCmDecks && cmDeckData.metrics.size === 0
    ? 'Loading CM popularity...'
    : cmDeckData.source === 'cm'
      ? cmDeckData.sourceLabel
      : `${catalogEntries.options.length} support cards`}
  maxWidth="920px"
  maxHeight="86dvh"
  contentPadding="0"
  mobileContentPadding="0"
  mobileFill
  compact
>
  <div class="deck-picker-dialog">
    {#if pickerOpen}
      <SupportCardPicker
        id="deck-support-picker"
        label={pickerSlot === 5
          ? 'Pick borrow support card'
          : `Pick slot ${pickerSlot + 1} support card`}
        dense
        options={catalogEntries.options}
        value={pickerSlotData?.supportCardId ? String(pickerSlotData.supportCardId) : ''}
        loading={supportCards.length === 0}
        onselect={(id) => assignCard(Number(id))}
        optionClass={(option) => {
          const cardId = Number(option.id);
          const assignedSlot = slotForCard(cardId);
          const isSub = pickerSlotData?.substitutes.includes(cardId) ?? false;
          return [assignedSlot >= 0 ? 'is-assigned' : '', isSub ? 'is-sub' : '']
            .filter(Boolean)
            .join(' ');
        }}
        optionAriaLabel={(option) => {
          const cardId = Number(option.id);
          const assignedSlot = slotForCard(cardId);
          const isSub = pickerSlotData?.substitutes.includes(cardId) ?? false;
          if (pickerMode === 'substitute') {
            return `${isSub ? 'Remove' : 'Add'} ${option.title} as substitute`;
          }
          if (assignedSlot >= 0) {
            return `${option.title}, assigned to ${assignedSlot === 5 ? 'Borrow' : `#${assignedSlot + 1}`}`;
          }
          return `Set #${pickerSlot + 1}: ${option.title}`;
        }}
      >
        {#snippet toolbar()}
          {#if pickerSlotData && pickerSlotData.supportCardId !== null}
            <div class="deck-picker-dialog__slot-bar">
              <div class="deck-picker-dialog__mode">
                <SegmentedControl
                  compact
                  label="Selection mode"
                  options={[
                    { value: 'primary', label: 'Primary' },
                    {
                      value: 'substitute',
                      label: `Subs (${pickerSlotData.substitutes.length})`
                    }
                  ]}
                  value={pickerMode}
                  onchange={(next) => (pickerMode = next as 'primary' | 'substitute')}
                />
                {@render limitBreakMenu(pickerSlot, pickerSlotData, pickerSlotData.supportCardId)}
                <div class="deck-picker-dialog__note">
                  <TextField
                    id={`deck-slot-note-${pickerSlot}`}
                    label="Slot note"
                    hideLabel
                    maxlength={160}
                    placeholder="Slot note..."
                    value={pickerSlotData.why ?? ''}
                    oninput={(event) =>
                      updateSlotWhy(pickerSlot, (event.currentTarget as HTMLInputElement).value)}
                  />
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={() => {
                    clearSlot(pickerSlot);
                    pickerOpen = false;
                  }}
                >
                  Remove
                </Button>
              </div>

              {#if pickerSlotData.substitutes.length > 0}
                <div class="recipe-deck-strip">
                  <span class="setup-sheet__meta-text">Subs:</span>
                  {#each pickerSlotData.substitutes as subId (subId)}
                    <span class="recipe-deck-pill">
                      <img
                        class="recipe-deck-pill__art"
                        src={supportCardHalf(subId)}
                        alt=""
                        width="16"
                        height="16"
                        loading="lazy"
                      />
                      <span>{cardShortName(subId)}</span>
                      <button
                        type="button"
                        class="recipe-deck-pill__remove"
                        aria-label={`Remove substitute ${cardShortName(subId)}`}
                        onclick={() => toggleSubstitute(pickerSlot, subId)}
                      >
                        <Icon
                          name="close"
                          size={11}
                        />
                      </button>
                    </span>
                  {/each}
                </div>
              {/if}
            </div>
          {/if}

          <div class="deck-picker-dialog__cm-bar">
            <div class="setup-cm-select deck-picker-dialog__cm-select">
              <SelectField
                id="deck-picker-cm-select"
                label="Champions Meeting"
                hideLabel
                options={cmSelectOptions}
                value={selectedCmId}
                onchange={(next) => (selectedCmId = next || 'all')}
              />
            </div>
            {#if selectedCmId === 'all'}
              <SegmentedControl
                compact
                label="Common CM cards by distance"
                options={DISTANCE_SEGMENTS}
                value={cmDistance}
                onchange={(next) => (cmDistance = next as SetupDistance | 'all')}
              />
            {/if}
            <SegmentedControl
              compact
              label="Common CM cards by running style"
              options={STYLE_SEGMENTS}
              value={cmStyle}
              onchange={(next) => (cmStyle = next as SetupStyle | 'all')}
            />
          </div>
        {/snippet}

        {#snippet filterExtra()}
          {#if hasRoster}
            <Checkbox
              id="deck-owned-only"
              label="Owned"
              checked={ownedOnly}
              onchange={(checked) => (ownedOnly = checked)}
            />
          {/if}
        {/snippet}

        {#snippet cardBadge(option)}
          {@const cardId = Number(option.id)}
          {@const assignedSlot = slotForCard(cardId)}
          {@const isSub = pickerSlotData?.substitutes.includes(cardId) ?? false}
          {#if assignedSlot >= 0}
            <span class="deck-picker-slot-tag">
              {assignedSlot === 5 ? 'Borrow' : `#${assignedSlot + 1}`}
            </span>
          {:else if isSub}
            <span class="deck-picker-slot-tag deck-picker-slot-tag--sub">Sub</span>
          {/if}
        {/snippet}

        {#snippet cardTrailing(option)}
          {@const meta = catalogEntries.metaById.get(option.id)}
          {#if meta && meta.cmUsagePct >= 1}
            <span
              class="deck-picker-pop"
              title={`Popularity in selected CM (${formatUsage(meta.cmUsagePct)}, avg ${meta.cmAvgLb.toFixed(1)}LB)`}
            >
              <span>{formatUsage(meta.cmUsagePct)}</span>
              <span
                class="deck-picker-pop__bar"
                aria-hidden="true"
              >
                <span style:width={`${Math.min(100, meta.cmUsagePct)}%`}></span>
              </span>
            </span>
          {/if}
        {/snippet}

        {#snippet cardMeta(option)}
          {@const meta = catalogEntries.metaById.get(option.id)}
          {#if meta && meta.raceBonus > 0}
            <span class="deck-picker-rb">RB +{meta.raceBonus}%</span>
          {/if}
          {#if meta && hasLinkedSkillMatches && meta.hintMatches > 0}
            <span
              class="deck-picker-match"
              title={`Matches linked skill list: ${meta.matchedSkillNames.join(', ')}`}
            >
              {meta.hintMatches}
              {meta.hintMatches === 1 ? 'hint' : 'hints'}
            </span>
          {/if}
        {/snippet}

        {#snippet cardOverlay(option)}
          {@const meta = catalogEntries.metaById.get(option.id)}
          {@const cardId = Number(option.id)}
          {@const hints = hintSkillsFor(cardId)}
          {@const events = eventSkillsFor(cardId)}
          {#if hints.length > 0 || events.length > 0 || meta?.passive}
            <InspectPopover
              label={`Inspect ${option.title}`}
              align="end"
            >
              {#snippet trigger()}
                <span class="table-inspect-trigger">
                  <Icon
                    name="info"
                    size={13}
                  />
                </span>
              {/snippet}
              {#snippet children()}
                <div class="setup-inspect-card">
                  <div class="setup-inspect-card__head">
                    <img
                      class="setup-inspect-card__art"
                      src={meta?.image ?? option.image}
                      alt=""
                      width="44"
                      height="44"
                    />
                    <div class="setup-inspect-card__copy">
                      <strong>{option.character || option.title}</strong>
                      {#if option.character && option.character !== option.title}
                        <small>{option.title.replace(/^\[|\]$/g, '')}</small>
                      {/if}
                    </div>
                  </div>
                  {#if meta?.passive}
                    {@render cardBonuses(meta.passive)}
                  {/if}
                  {#if hints.length}
                    {@render skillSection('Hint skills', hints)}
                  {/if}
                  {#if events.length}
                    {@render skillSection('Event skills', events)}
                  {/if}
                </div>
              {/snippet}
            </InspectPopover>
          {/if}
        {/snippet}
      </SupportCardPicker>
    {/if}
  </div>
</Dialog>

<style>
  @import './setup-deck-editor.css';
</style>
