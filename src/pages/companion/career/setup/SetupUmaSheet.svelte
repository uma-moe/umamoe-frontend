<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import RaceBadge from '@/components/game/RaceBadge.svelte';
  import type { RaceBadgeData } from '@/components/game/race-types';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import SparkRow, { type SparkRecord } from '@/components/sparks/SparkRow.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import {
    skillIcon,
    statIcon,
    statusRankIcon,
    supportCardHalf,
    umaPortrait
  } from '@/lib/game-assets/art-links';
  import { factorMetadata } from '@/lib/game-data/factors/factors';
  import type { RaceScheduleEntry } from '@/lib/game-data/racing/race-schedule-import';
  import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
  import { skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import { getStatRankInfo } from '@/lib/rank';
  import type { SupportRosterEntry } from '../../companion-repository';
  import {
    CAREER_PLAN_NAME_MAX_LENGTH,
    CAREER_PLAN_STYLE_OPTIONS,
    type CareerPlanStyle,
    type CareerPlanVisibility
  } from '../career-plan-repository';
  import type { MasterSupportCardEffects } from '../local-master';
  import {
    STAT_SPECS,
    computeSetupDeckBonuses,
    deckSkillHintCarriers,
    deckTypeSummary,
    normalizeRaceGrade,
    parseStatTarget,
    resolveScheduleEntryProgram,
    skillChipRarity,
    traineeGoalRaces,
    type StatTargetKey
  } from './career-setup-state';
  import {
    createDefaultStatTargets,
    resolveSlot,
    type SetupDeckRecord,
    type SetupParentRecord,
    type SetupScheduleRecord,
    type SetupSkillListRecord,
    type SetupSlotKind,
    type SetupUmaRecord
  } from './setup-library';

  interface Props {
    uma: SetupUmaRecord;
    decks: readonly SetupDeckRecord[];
    skillLists: readonly SetupSkillListRecord[];
    parents: readonly SetupParentRecord[];
    schedules: readonly SetupScheduleRecord[];
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    programs: ReadonlyMap<number, RaceProgramEntry> | null;
    supportCardEffects?: ReadonlyMap<number, MasterSupportCardEffects> | null;
    supportCardHintSkills?: ReadonlyMap<number, number[]> | null;
    supportCardLevels?: ReadonlyMap<number, number[]> | null;
    characterName: (cardId: number) => string;
    supportCardName: (supportCardId: number) => string;
    isArmed: boolean;
    canSyncRemote: boolean;
    syncBusy?: boolean;
    pricingBusy?: boolean;
    copied?: boolean;
    error?: string;
    notice?: string;
    onOpenTraineePicker: () => void;
    onUpdateUma: (updater: (current: SetupUmaRecord) => SetupUmaRecord) => void;
    onLinkSlot: (kind: SetupSlotKind, refId: string) => void;
    onCreateSlotSetup: (kind: SetupSlotKind) => void;
    onEditSlot: (kind: SetupSlotKind) => void;
    onDetachSlot: (kind: SetupSlotKind) => void;
    onPromoteSlot: (kind: SetupSlotKind) => void;
    onClearSlot: (kind: SetupSlotKind) => void;
    onArmForCareer: () => void;
    onPriceInSimulator: () => void;
    onToggleShare: (visibility: CareerPlanVisibility) => void;
    onCopyShareLink: () => void;
    onDuplicateUma: () => void;
    onDeleteUma: () => void;
  }

  let {
    uma,
    decks,
    skillLists,
    parents,
    schedules,
    scenarios,
    supportCards,
    roster,
    skillCatalog,
    programs,
    supportCardEffects = null,
    supportCardHintSkills = null,
    supportCardLevels = null,
    characterName,
    supportCardName,
    isArmed,
    canSyncRemote,
    syncBusy = false,
    pricingBusy = false,
    copied = false,
    error = '',
    notice = '',
    onOpenTraineePicker,
    onUpdateUma,
    onLinkSlot,
    onCreateSlotSetup,
    onEditSlot,
    onDetachSlot,
    onPromoteSlot,
    onClearSlot,
    onArmForCareer,
    onPriceInSimulator,
    onToggleShare,
    onCopyShareLink,
    onDuplicateUma,
    onDeleteUma
  }: Props = $props();

  const rosterById = $derived(new Map(roster.map((entry) => [entry.support_card_id, entry])));
  const cardById = $derived(new Map(supportCards.map((card) => [Number(card.id), card])));

  const scenarioOptions = $derived([
    { value: '', label: 'Any scenario' },
    ...scenarios.map((scenario) => ({ value: String(scenario.id), label: scenario.label }))
  ]);

  const styleOptions = [
    { value: '', label: 'Any style' },
    ...CAREER_PLAN_STYLE_OPTIONS.map((option) => ({ value: option.id, label: option.label }))
  ];

  const resolvedDeck = $derived(resolveSlot(uma.deck, decks));
  const resolvedSkills = $derived(resolveSlot(uma.skills, skillLists));
  const resolvedParents = $derived(resolveSlot(uma.parents, parents));
  const resolvedSchedule = $derived(resolveSlot(uma.schedule, schedules));

  const deckOptions = $derived([
    { value: '', label: decks.length > 0 ? 'Link a saved deck...' : 'No saved decks yet' },
    ...decks.map((d) => ({
      value: d.id,
      label: `${d.name} (${d.slots.filter((s) => s.supportCardId !== null).length}/6)`
    }))
  ]);

  const skillListOptions = $derived([
    {
      value: '',
      label: skillLists.length > 0 ? 'Link a saved skill list...' : 'No saved skill lists yet'
    },
    ...skillLists.map((s) => ({
      value: s.id,
      label: `${s.name} (${s.core.length} Core, ${s.bonus.length} Bonus)`
    }))
  ]);

  const parentOptions = $derived([
    { value: '', label: parents.length > 0 ? 'Link saved parents...' : 'No saved parents yet' },
    ...parents.map((p) => ({
      value: p.id,
      label: `${p.name} (${p.blue.length}B / ${p.pink.length}P / ${p.white.length}W)`
    }))
  ]);

  const scheduleOptions = $derived([
    {
      value: '',
      label: schedules.length > 0 ? 'Link a saved schedule...' : 'No saved schedules yet'
    },
    ...schedules.map((s) => ({
      value: s.id,
      label: `${s.name} (${s.entries.length} ${s.entries.length === 1 ? 'race' : 'races'})`
    }))
  ]);

  const filledDeckSlots = $derived(
    (resolvedDeck?.data?.slots ?? []).filter((slot) => slot.supportCardId !== null)
  );

  const deckTypeCounts = $derived(
    resolvedDeck?.data ? deckTypeSummary(resolvedDeck.data.slots, supportCards) : []
  );

  const deckBonuses = $derived(
    resolvedDeck?.data
      ? computeSetupDeckBonuses({
          slots: resolvedDeck.data.slots,
          roster,
          draft: null,
          supportCardEffects,
          supportCardLevels
        })
      : null
  );

  const hintCarriers = $derived(
    resolvedDeck?.data
      ? deckSkillHintCarriers(resolvedDeck.data.slots, supportCardHintSkills)
      : new Map<number, number[]>()
  );

  const wantedSkillIds = $derived(
    resolvedSkills?.data
      ? [...new Set([...resolvedSkills.data.core, ...resolvedSkills.data.bonus])]
      : []
  );

  const wantedSkillPoints = $derived(
    skillCatalog && wantedSkillIds.length > 0 ? skillPointTotal(skillCatalog, wantedSkillIds) : null
  );

  const coveredSkillCount = $derived(
    wantedSkillIds.filter((id) => hintCarriers.has(id)).length
  );

  function factorRecord(factorId: number): SparkRecord {
    return {
      id: String(factorId),
      name: factorMetadata(factorId)?.text ?? `Factor ${factorId}`,
      level: 3
    };
  }

  const blueRecords = $derived((resolvedParents?.data?.blue ?? []).map(factorRecord));
  const pinkRecords = $derived((resolvedParents?.data?.pink ?? []).map(factorRecord));
  const whiteRecords = $derived((resolvedParents?.data?.white ?? []).map(factorRecord));

  const goalCount = $derived(traineeGoalRaces(uma.cardId).length);

  const linkedModuleCount = $derived(
    [resolvedDeck?.data, resolvedSkills?.data, resolvedParents?.data, resolvedSchedule?.data].filter(
      Boolean
    ).length
  );

  function entryBadge(entry: RaceScheduleEntry): RaceBadgeData {
    const program = resolveScheduleEntryProgram(entry, programs);
    return {
      id: String(program?.raceInstanceId ?? entry.program_id),
      name: entry.name,
      shortName: program?.shortName ?? entry.name,
      grade: normalizeRaceGrade(entry.grade),
      image: program?.image
    };
  }

  const deckSwapItems = $derived<MenuItem[]>([
    ...decks.map((item) => ({
      id: item.id,
      label: item.name,
      checked: resolvedDeck?.mode === 'linked' && resolvedDeck.refId === item.id
    })),
    { id: '__new__', label: 'New deck', icon: 'add' as const, separator: decks.length > 0 }
  ]);

  const skillSwapItems = $derived<MenuItem[]>([
    ...skillLists.map((item) => ({
      id: item.id,
      label: item.name,
      checked: resolvedSkills?.mode === 'linked' && resolvedSkills.refId === item.id
    })),
    {
      id: '__new__',
      label: 'New skill list',
      icon: 'add' as const,
      separator: skillLists.length > 0
    }
  ]);

  const parentSwapItems = $derived<MenuItem[]>([
    ...parents.map((item) => ({
      id: item.id,
      label: item.name,
      checked: resolvedParents?.mode === 'linked' && resolvedParents.refId === item.id
    })),
    { id: '__new__', label: 'New parents', icon: 'add' as const, separator: parents.length > 0 }
  ]);

  const scheduleSwapItems = $derived<MenuItem[]>([
    ...schedules.map((item) => ({
      id: item.id,
      label: item.name,
      checked: resolvedSchedule?.mode === 'linked' && resolvedSchedule.refId === item.id
    })),
    {
      id: '__new__',
      label: 'New schedule',
      icon: 'add' as const,
      separator: schedules.length > 0
    }
  ]);

  function handleSwapSelect(slot: SetupSlotKind, id: string): void {
    if (id === '__new__') {
      onCreateSlotSetup(slot);
      return;
    }
    onLinkSlot(slot, id);
  }

  function updateStat(key: StatTargetKey, raw: string): void {
    const value = parseStatTarget(raw);
    onUpdateUma((current) => ({
      ...current,
      statTargets: {
        ...(current.statTargets ?? createDefaultStatTargets()),
        [key]: value
      }
    }));
  }

  function shortCardLabel(supportCardId: number): string {
    const card = cardById.get(supportCardId);
    return card?.character || supportCardName(supportCardId);
  }
</script>

<div class="setup-sheet">
  <div class="setup-sheet__head">
    <div class="setup-sheet__identity">
      <button
        type="button"
        class="uma-picker-btn"
        onclick={onOpenTraineePicker}
      >
        {#if uma.cardId}
          <img
            class="uma-picker-btn__img"
            src={umaPortrait(uma.cardId)}
            alt=""
            width="22"
            height="22"
          />
          <span class="uma-picker-btn__name">{characterName(uma.cardId)}</span>
        {:else}
          <Icon
            name="user"
            size={14}
          />
          <span class="uma-picker-btn__name">Pick Uma</span>
        {/if}
        <Icon
          name="chevron"
          size={12}
        />
      </button>

      <div class="setup-sheet__name-field">
        <TextField
          id="uma-setup-name"
          label="Setup name"
          hideLabel
          maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
          placeholder="Setup name"
          value={uma.name}
          oninput={(event) => {
            const value = (event.currentTarget as HTMLInputElement).value;
            onUpdateUma((current) => ({ ...current, name: value }));
          }}
        />
      </div>
    </div>

    <div class="setup-sheet__head-actions">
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
    </div>
  </div>

  <div class="setup-sheet__meta-bar">
    <div class="setup-sheet__select">
      <SelectField
        id="uma-setup-scenario"
        label="Scenario"
        hideLabel
        options={scenarioOptions}
        value={uma.scenarioId ? String(uma.scenarioId) : ''}
        onchange={(value) => {
          const parsed = Number(value);
          onUpdateUma((current) => ({
            ...current,
            scenarioId: Number.isInteger(parsed) && parsed > 0 ? parsed : null
          }));
        }}
      />
    </div>
    <div class="setup-sheet__select">
      <SelectField
        id="uma-setup-style"
        label="Style"
        hideLabel
        options={styleOptions}
        value={uma.style ?? ''}
        onchange={(value) => {
          const found = CAREER_PLAN_STYLE_OPTIONS.find((opt) => opt.id === value)?.id ?? null;
          onUpdateUma((current) => ({ ...current, style: found as CareerPlanStyle | null }));
        }}
      />
    </div>
    <div class="setup-sheet__select">
      <TextField
        id="uma-setup-note"
        label="Note"
        hideLabel
        maxlength={240}
        placeholder="Optional run note"
        value={uma.note}
        oninput={(event) => {
          const value = (event.currentTarget as HTMLInputElement).value;
          onUpdateUma((current) => ({ ...current, note: value }));
        }}
      />
    </div>
  </div>

  <table
    class="recipe-table"
    aria-label="Uma setup modules"
  >
    <tbody>
      <tr class="recipe-table__row">
        <td class="recipe-table__cell">
          <div class="recipe-slot">
            <div class="recipe-slot__top">
              <span class="recipe-slot__kind">Deck</span>
              {#if resolvedDeck && !resolvedDeck.brokenLink}
                <span class="recipe-slot__title">{resolvedDeck.label}</span>
                <Badge tone={resolvedDeck.mode === 'linked' ? 'accent' : 'warning'}>
                  {resolvedDeck.mode === 'linked' ? 'Linked' : 'Custom'}
                </Badge>
                <div class="recipe-slot__actions">
                  <Menu
                    label="Swap"
                    ariaLabel="Swap deck"
                    menuLabel="Choose a deck"
                    items={deckSwapItems}
                    onselect={(id) => handleSwapSelect('deck', id)}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onclick={() => onEditSlot('deck')}
                  >
                    Edit
                  </Button>
                  {#if resolvedDeck.mode === 'linked'}
                    <Button
                      variant="ghost"
                      size="sm"
                      onclick={() => onDetachSlot('deck')}
                    >
                      Detach
                    </Button>
                  {:else}
                    <Button
                      variant="ghost"
                      size="sm"
                      onclick={() => onPromoteSlot('deck')}
                    >
                      Save reusable
                    </Button>
                  {/if}
                  <IconButton
                    icon="close"
                    size="sm"
                    label="Remove deck from Uma"
                    onclick={() => onClearSlot('deck')}
                  />
                </div>
              {:else}
                <div class="recipe-slot__link-select">
                  <SelectField
                    id="uma-link-deck"
                    label="Link deck"
                    hideLabel
                    options={deckOptions}
                    value=""
                    onchange={(id) => {
                      if (id) onLinkSlot('deck', id);
                    }}
                  />
                </div>
                <div class="recipe-slot__actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="add"
                    onclick={() => onCreateSlotSetup('deck')}
                  >
                    New deck
                  </Button>
                </div>
              {/if}
            </div>

            {#if resolvedDeck && !resolvedDeck.brokenLink}
              <div class="recipe-slot__preview">
                <div class="recipe-slot__meta-row">
                  <span class="setup-sheet__meta-text">{filledDeckSlots.length}/6</span>
                  {#if deckTypeCounts.length > 0}
                    <span class="setup-type-strip">
                      {#each deckTypeCounts as entry (entry.kind)}
                        <span class="setup-type-pill">
                          {#if entry.icon}
                            <img
                              src={entry.icon}
                              alt=""
                              width="13"
                              height="13"
                            />
                          {/if}
                          {entry.count}
                        </span>
                      {/each}
                    </span>
                  {/if}
                  {#if deckBonuses?.hasMasterData}
                    <span class="setup-sheet__meta-text">
                      Race +{deckBonuses.raceBonusPct}% / Fan +{deckBonuses.fanBonusPct}%
                    </span>
                  {/if}
                </div>
                {#if filledDeckSlots.length > 0}
                  <div class="recipe-deck-strip">
                    {#each resolvedDeck.data?.slots ?? [] as slot, idx (idx)}
                      {#if slot.supportCardId}
                        {@const owned = rosterById.get(slot.supportCardId)}
                        <span
                          class="recipe-deck-pill"
                          title={supportCardName(slot.supportCardId)}
                        >
                          <img
                            class="recipe-deck-pill__art"
                            src={supportCardHalf(slot.supportCardId)}
                            alt=""
                            width="20"
                            height="20"
                            loading="lazy"
                          />
                          <span>{shortCardLabel(slot.supportCardId)}</span>
                          {#if owned}
                            <LimitBreak value={owned.limit_break} />
                          {:else if slot.role === 'friend'}
                            <span class="recipe-deck-pill__meta">Borrow</span>
                          {/if}
                        </span>
                      {/if}
                    {/each}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        </td>
      </tr>

      <tr class="recipe-table__row">
        <td class="recipe-table__cell">
          <div class="recipe-slot">
            <div class="recipe-slot__top">
              <span class="recipe-slot__kind">Skills</span>
              {#if resolvedSkills && !resolvedSkills.brokenLink}
                <span class="recipe-slot__title">{resolvedSkills.label}</span>
                <Badge tone={resolvedSkills.mode === 'linked' ? 'accent' : 'warning'}>
                  {resolvedSkills.mode === 'linked' ? 'Linked' : 'Custom'}
                </Badge>
                <div class="recipe-slot__actions">
                  <Menu
                    label="Swap"
                    ariaLabel="Swap skill list"
                    menuLabel="Choose a skill list"
                    items={skillSwapItems}
                    onselect={(id) => handleSwapSelect('skills', id)}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onclick={() => onEditSlot('skills')}
                  >
                    Edit
                  </Button>
                  {#if resolvedSkills.mode === 'linked'}
                    <Button
                      variant="ghost"
                      size="sm"
                      onclick={() => onDetachSlot('skills')}
                    >
                      Detach
                    </Button>
                  {:else}
                    <Button
                      variant="ghost"
                      size="sm"
                      onclick={() => onPromoteSlot('skills')}
                    >
                      Save reusable
                    </Button>
                  {/if}
                  <IconButton
                    icon="close"
                    size="sm"
                    label="Remove skill list from Uma"
                    onclick={() => onClearSlot('skills')}
                  />
                </div>
              {:else}
                <div class="recipe-slot__link-select">
                  <SelectField
                    id="uma-link-skills"
                    label="Link skill list"
                    hideLabel
                    options={skillListOptions}
                    value=""
                    onchange={(id) => {
                      if (id) onLinkSlot('skills', id);
                    }}
                  />
                </div>
                <div class="recipe-slot__actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="add"
                    onclick={() => onCreateSlotSetup('skills')}
                  >
                    New skills
                  </Button>
                </div>
              {/if}
            </div>

            {#if resolvedSkills?.data}
              <div class="recipe-slot__preview">
                <div class="recipe-slot__meta-row">
                  <span class="setup-sheet__meta-text">
                    Core {resolvedSkills.data.core.length}, Bonus {resolvedSkills.data.bonus.length},
                    Block {resolvedSkills.data.block.length}
                  </span>
                  {#if wantedSkillPoints !== null}
                    <SkillPoints value={wantedSkillPoints} />
                  {/if}
                  {#if hintCarriers.size > 0 && wantedSkillIds.length > 0}
                    <Badge tone="neutral">
                      {coveredSkillCount}/{wantedSkillIds.length} in deck
                    </Badge>
                  {/if}
                </div>
                {#if resolvedSkills.data.core.length > 0}
                  <div class="recipe-chips">
                    <span class="recipe-skill-tier-tag">Core</span>
                    {#each resolvedSkills.data.core.slice(0, 6) as skillId (skillId)}
                      {@const skill = skillCatalog?.get(skillId)}
                      <SkillChip
                        name={skill?.name ?? `Skill ${skillId}`}
                        icon={skillIcon(skill?.icon)}
                        rarity={skillChipRarity(skill)}
                        compact
                      />
                    {/each}
                    {#if resolvedSkills.data.core.length > 6}
                      <span class="setup-sheet__meta-text">
                        +{resolvedSkills.data.core.length - 6}
                      </span>
                    {/if}
                  </div>
                {/if}
                {#if resolvedSkills.data.bonus.length > 0}
                  <div class="recipe-chips">
                    <span class="recipe-skill-tier-tag">Bonus</span>
                    {#each resolvedSkills.data.bonus.slice(0, 4) as skillId (skillId)}
                      {@const skill = skillCatalog?.get(skillId)}
                      <SkillChip
                        name={skill?.name ?? `Skill ${skillId}`}
                        icon={skillIcon(skill?.icon)}
                        rarity={skillChipRarity(skill)}
                        compact
                      />
                    {/each}
                    {#if resolvedSkills.data.bonus.length > 4}
                      <span class="setup-sheet__meta-text">
                        +{resolvedSkills.data.bonus.length - 4}
                      </span>
                    {/if}
                  </div>
                {/if}
              </div>
            {/if}
          </div>
        </td>
      </tr>

      <tr class="recipe-table__row">
        <td class="recipe-table__cell">
          <div class="recipe-slot">
            <div class="recipe-slot__top">
              <span class="recipe-slot__kind">Parents</span>
              {#if resolvedParents && !resolvedParents.brokenLink}
                <span class="recipe-slot__title">{resolvedParents.label}</span>
                <Badge tone={resolvedParents.mode === 'linked' ? 'accent' : 'warning'}>
                  {resolvedParents.mode === 'linked' ? 'Linked' : 'Custom'}
                </Badge>
                <span class="setup-sheet__meta-text">
                  {blueRecords.length}B / {pinkRecords.length}P / {whiteRecords.length}W
                </span>
                <div class="recipe-slot__actions">
                  <Menu
                    label="Swap"
                    ariaLabel="Swap parents"
                    menuLabel="Choose a parents setup"
                    items={parentSwapItems}
                    onselect={(id) => handleSwapSelect('parents', id)}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onclick={() => onEditSlot('parents')}
                  >
                    Edit
                  </Button>
                  {#if resolvedParents.mode === 'linked'}
                    <Button
                      variant="ghost"
                      size="sm"
                      onclick={() => onDetachSlot('parents')}
                    >
                      Detach
                    </Button>
                  {:else}
                    <Button
                      variant="ghost"
                      size="sm"
                      onclick={() => onPromoteSlot('parents')}
                    >
                      Save reusable
                    </Button>
                  {/if}
                  <IconButton
                    icon="close"
                    size="sm"
                    label="Remove parents from Uma"
                    onclick={() => onClearSlot('parents')}
                  />
                </div>
              {:else}
                <div class="recipe-slot__link-select">
                  <SelectField
                    id="uma-link-parents"
                    label="Link parents"
                    hideLabel
                    options={parentOptions}
                    value=""
                    onchange={(id) => {
                      if (id) onLinkSlot('parents', id);
                    }}
                  />
                </div>
                <div class="recipe-slot__actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="add"
                    onclick={() => onCreateSlotSetup('parents')}
                  >
                    New parents
                  </Button>
                </div>
              {/if}
            </div>

            {#if resolvedParents?.data && (blueRecords.length > 0 || pinkRecords.length > 0 || whiteRecords.length > 0)}
              <div class="recipe-slot__preview">
                {#if blueRecords.length > 0}
                  <SparkRow
                    tone="blue"
                    items={blueRecords}
                    compact
                  />
                {/if}
                {#if pinkRecords.length > 0}
                  <SparkRow
                    tone="pink"
                    items={pinkRecords}
                    compact
                  />
                {/if}
                {#if whiteRecords.length > 0}
                  <SparkRow
                    tone="white"
                    items={whiteRecords.slice(0, 8)}
                    compact
                  />
                {/if}
              </div>
            {/if}
          </div>
        </td>
      </tr>

      <tr class="recipe-table__row">
        <td class="recipe-table__cell">
          <div class="recipe-slot">
            <div class="recipe-slot__top">
              <span class="recipe-slot__kind">Schedule</span>
              {#if resolvedSchedule && !resolvedSchedule.brokenLink}
                <span class="recipe-slot__title">{resolvedSchedule.label}</span>
                <Badge tone={resolvedSchedule.mode === 'linked' ? 'accent' : 'warning'}>
                  {resolvedSchedule.mode === 'linked' ? 'Linked' : 'Custom'}
                </Badge>
                <span class="setup-sheet__meta-text">
                  {resolvedSchedule.data?.entries.length ?? 0}
                  {(resolvedSchedule.data?.entries.length ?? 0) === 1 ? 'race' : 'races'}
                  {#if goalCount > 0}
                    ({goalCount} goals)
                  {/if}
                </span>
                <div class="recipe-slot__actions">
                  <Menu
                    label="Swap"
                    ariaLabel="Swap schedule"
                    menuLabel="Choose a schedule"
                    items={scheduleSwapItems}
                    onselect={(id) => handleSwapSelect('schedule', id)}
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onclick={() => onEditSlot('schedule')}
                  >
                    Edit
                  </Button>
                  {#if resolvedSchedule.mode === 'linked'}
                    <Button
                      variant="ghost"
                      size="sm"
                      onclick={() => onDetachSlot('schedule')}
                    >
                      Detach
                    </Button>
                  {:else}
                    <Button
                      variant="ghost"
                      size="sm"
                      onclick={() => onPromoteSlot('schedule')}
                    >
                      Save reusable
                    </Button>
                  {/if}
                  <IconButton
                    icon="close"
                    size="sm"
                    label="Remove schedule from Uma"
                    onclick={() => onClearSlot('schedule')}
                  />
                </div>
              {:else}
                <div class="recipe-slot__link-select">
                  <SelectField
                    id="uma-link-schedule"
                    label="Link schedule"
                    hideLabel
                    options={scheduleOptions}
                    value=""
                    onchange={(id) => {
                      if (id) onLinkSlot('schedule', id);
                    }}
                  />
                </div>
                {#if goalCount > 0}
                  <span class="setup-sheet__meta-text">{goalCount} career goals</span>
                {/if}
                <div class="recipe-slot__actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="add"
                    onclick={() => onCreateSlotSetup('schedule')}
                  >
                    New schedule
                  </Button>
                </div>
              {/if}
            </div>

            {#if resolvedSchedule?.data && resolvedSchedule.data.entries.length > 0}
              <div class="recipe-slot__preview">
                <div class="recipe-chips">
                  {#each resolvedSchedule.data.entries.slice(0, 6) as entry (`${entry.year}:${entry.program_id}`)}
                    <RaceBadge
                      race={entryBadge(entry)}
                      compact
                      presentation="inline"
                    />
                  {/each}
                  {#if resolvedSchedule.data.entries.length > 6}
                    <span class="setup-sheet__meta-text">
                      +{resolvedSchedule.data.entries.length - 6} more
                    </span>
                  {/if}
                </div>
              </div>
            {/if}
          </div>
        </td>
      </tr>

      <tr class="recipe-table__row">
        <td class="recipe-table__cell">
          <div class="recipe-slot">
            <div class="recipe-slot__top">
              <span class="recipe-slot__kind">Targets</span>
              {#if uma.statTargets}
                <span class="recipe-slot__title">Minimum Stats</span>
                <Badge tone="neutral">Optional</Badge>
                <div class="recipe-slot__actions">
                  <Button
                    variant="ghost"
                    size="sm"
                    onclick={() => onUpdateUma((current) => ({ ...current, statTargets: null }))}
                  >
                    Clear targets
                  </Button>
                </div>
              {:else}
                <span class="setup-empty-cell">No stat targets set</span>
                <div class="recipe-slot__actions">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="add"
                    onclick={() =>
                      onUpdateUma((current) => ({
                        ...current,
                        statTargets: createDefaultStatTargets()
                      }))}
                  >
                    Add stat targets
                  </Button>
                </div>
              {/if}
            </div>

            {#if uma.statTargets}
              <div class="recipe-slot__preview">
                <div class="recipe-stats-grid">
                  {#each STAT_SPECS as spec (spec.key)}
                    {@const numeric = uma.statTargets[spec.key]}
                    {@const rank = getStatRankInfo(numeric)}
                    <TextField
                      id={`uma-stat-${spec.key}`}
                      label={spec.shortLabel}
                      type="number"
                      min={0}
                      max={2000}
                      step={50}
                      labelImage={statIcon(spec.id)}
                      prefixImage={statusRankIcon(rank.iconIndex)}
                      value={String(numeric)}
                      oninput={(event) =>
                        updateStat(spec.key, (event.currentTarget as HTMLInputElement).value)}
                    />
                  {/each}
                </div>
              </div>
            {/if}
          </div>
        </td>
      </tr>
    </tbody>
  </table>

  {#if error}
    <div class="setup-sheet__section">
      <Banner
        title={error}
        tone="danger"
        reportable={false}
      />
    </div>
  {/if}
  {#if notice}
    <div class="setup-sheet__section">
      <Banner
        title={notice}
        tone="success"
        reportable={false}
      />
    </div>
  {/if}

  <div class="setup-sheet__foot">
    <span class="setup-sheet__foot-left">
      {linkedModuleCount}/4 modules attached
      {#if !canSyncRemote}
        (saved locally)
      {/if}
    </span>
    <div class="setup-sheet__foot-actions">
      {#if canSyncRemote && uma.remotePlanId}
        {#if uma.visibility !== 'private' && uma.shareId}
          <Button
            variant="secondary"
            size="sm"
            onclick={onCopyShareLink}
          >
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={syncBusy}
            onclick={() => onToggleShare('private')}
          >
            Stop sharing
          </Button>
        {:else}
          <Button
            variant="ghost"
            size="sm"
            disabled={syncBusy}
            onclick={() => onToggleShare('public')}
          >
            Share
          </Button>
        {/if}
      {/if}
      {#if uma.cardId && uma.statTargets}
        <Button
          variant="secondary"
          size="sm"
          disabled={pricingBusy}
          loading={pricingBusy}
          onclick={onPriceInSimulator}
        >
          Price in sim
        </Button>
      {/if}
      <Button
        variant="ghost"
        size="sm"
        onclick={onDuplicateUma}
      >
        Duplicate
      </Button>
      <Button
        variant="ghost"
        size="sm"
        onclick={onDeleteUma}
      >
        Delete
      </Button>
    </div>
  </div>
</div>
