<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import RaceBadge from '@/components/game/RaceBadge.svelte';
  import type { RaceBadgeData } from '@/components/game/race-types';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import StatStrip, { type StatStripItem } from '@/components/game/StatStrip.svelte';
  import SparkRow, { type SparkRecord } from '@/components/sparks/SparkRow.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import { skillIcon, statIconByName, supportCardHalf } from '@/lib/game-assets/art-links';
  import { factorMetadata } from '@/lib/game-data/factors/factors';
  import {
    scheduleEntryWhen,
    type RaceScheduleEntry
  } from '@/lib/game-data/racing/race-schedule-import';
  import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
  import { skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import RunBar from '@/pages/simulator/shell/RunBar.svelte';
  import type { SupportRosterEntry } from '../../companion-repository';
  import { wantedSkillIds } from '../career-draft-pricing';
  import type { CareerDraftRecommendation } from '../career-draft-repository';
  import type { CareerPlanRecord, CareerPlanVisibility } from '../career-plan-repository';
  import type { MasterSupportCardEffects } from '../local-master';
  import {
    STAT_SPECS,
    computeSetupDeckBonuses,
    deckSkillHintCarriers,
    deckTypeSummary,
    dirtySectionLabels,
    inventoryStateLabel,
    normalizeRaceGrade,
    parseStatTarget,
    skillChipRarity,
    slotKindLabel,
    traineeGoalRaces,
    type SetupPlanDraft,
    type SetupScheduleDraft,
    type SetupTabId
  } from './career-setup-state';

  interface Props {
    draft: CareerDraftRecommendation | null;
    savedPlan: CareerPlanRecord | null;
    planDraft: SetupPlanDraft;
    scheduleDraft: SetupScheduleDraft;
    traineeCardId?: number | null;
    supportCards?: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    programs: ReadonlyMap<number, RaceProgramEntry> | null;
    supportCardName: (supportCardId: number) => string;
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    supportCardEffects?: ReadonlyMap<number, MasterSupportCardEffects> | null;
    supportCardHintSkills?: ReadonlyMap<number, number[]> | null;
    supportCardLevels?: ReadonlyMap<number, number[]> | null;
    pricingBusy?: boolean;
    pricingError?: string;
    actionBusy?: boolean;
    actionError?: string;
    copied?: boolean;
    onNavigateSection: (section: SetupTabId, deckSlotIndex?: number) => void;
    onToggleShare: (visibility: CareerPlanVisibility) => void;
    onCopyLink: () => void;
    onCopyPlan: () => void;
    onPriceInSimulator: () => void;
  }

  let {
    draft,
    savedPlan,
    planDraft,
    scheduleDraft,
    traineeCardId = null,
    supportCards = [],
    roster,
    programs,
    supportCardName,
    skillCatalog,
    supportCardEffects = null,
    supportCardHintSkills = null,
    supportCardLevels = null,
    pricingBusy = false,
    pricingError = '',
    actionBusy = false,
    actionError = '',
    copied = false,
    onNavigateSection,
    onToggleShare,
    onCopyLink,
    onCopyPlan,
    onPriceInSimulator
  }: Props = $props();

  const rosterById = $derived(new Map(roster.map((entry) => [entry.support_card_id, entry])));
  const cardById = $derived(new Map(supportCards.map((card) => [Number(card.id), card])));

  const resolvedSlots = $derived(
    planDraft.slots.map((slot, index) => {
      const rosterEntry = slot.supportCardId ? rosterById.get(slot.supportCardId) : undefined;
      const draftPick = draft?.slots[index]?.pick;
      const matchesDraft =
        slot.supportCardId !== null && draftPick?.support_card_id === slot.supportCardId;
      const owned = rosterEntry ? true : matchesDraft ? draftPick.owned : false;
      const limitBreak = rosterEntry
        ? rosterEntry.limit_break
        : matchesDraft
          ? draftPick.limit_break
          : null;
      const cardMeta = slot.supportCardId ? cardById.get(slot.supportCardId) : undefined;
      const shortName =
        cardMeta?.character || (slot.supportCardId ? supportCardName(slot.supportCardId) : 'Empty');
      return { slot, index, owned, limitBreak, shortName };
    })
  );

  const ownedCount = $derived(resolvedSlots.filter((item) => item.owned).length);
  const typeCounts = $derived(deckTypeSummary(planDraft.slots, supportCards));

  const deckBonuses = $derived(
    computeSetupDeckBonuses({
      slots: planDraft.slots,
      roster,
      draft,
      supportCardEffects,
      supportCardLevels
    })
  );

  const hintCarriers = $derived(deckSkillHintCarriers(planDraft.slots, supportCardHintSkills));

  const coveredWantedCount = $derived.by(() => {
    const wanted = [...planDraft.skills.needed, ...planDraft.skills.nice];
    return wanted.filter((id) => hintCarriers.has(id)).length;
  });

  const inventoryText = $derived(
    draft
      ? inventoryStateLabel(draft.inventory_state, draft.stale)
      : roster.length > 0
        ? 'Live roster'
        : 'No roster uploaded'
  );

  const statItems = $derived<StatStripItem[]>(
    STAT_SPECS.map((spec) => ({
      id: spec.id,
      label: spec.shortLabel,
      value: parseStatTarget(planDraft.targets[spec.key]),
      tone: spec.id,
      icon: spec.icon
    }))
  );

  const wantedSkillPoints = $derived(
    skillCatalog ? skillPointTotal(skillCatalog, wantedSkillIds(planDraft.skills)) : null
  );

  function factorRecord(factorId: number): SparkRecord {
    return {
      id: String(factorId),
      name: factorMetadata(factorId)?.text ?? `Factor ${factorId}`,
      level: 3
    };
  }

  const blueRecords = $derived(planDraft.blue.map(factorRecord));
  const pinkRecords = $derived(planDraft.pink.map(factorRecord));
  const whiteRecords = $derived(planDraft.white.map(factorRecord));

  const goalCount = $derived(traineeGoalRaces(traineeCardId).length);

  const activeScheduleName = $derived.by(() => {
    if (scheduleDraft.creatingNew || scheduleDraft.selectedScheduleId !== null) {
      return scheduleDraft.name.trim() || 'Untitled schedule';
    }
    return draft?.schedule?.name ?? '';
  });

  const activeScheduleEntries = $derived.by<RaceScheduleEntry[]>(() => {
    if (scheduleDraft.creatingNew || scheduleDraft.selectedScheduleId !== null) {
      return scheduleDraft.entries;
    }
    return draft?.schedule?.entries ?? [];
  });

  const dirtyLabels = $derived(dirtySectionLabels(planDraft, scheduleDraft));

  const activePlanId = $derived(savedPlan?.plan_id ?? (draft?.can_edit ? draft.plan_id : null));
  const activeShareId = $derived(savedPlan?.share_id ?? draft?.share_id ?? null);
  const isShared = $derived(
    savedPlan ? savedPlan.visibility !== 'private' : Boolean(draft?.can_edit && draft.share_id)
  );
  const isCommunityCopyOnly = $derived(
    Boolean(draft && draft.source === 'community' && !draft.can_edit && !savedPlan)
  );

  function entryBadgeData(entry: RaceScheduleEntry): RaceBadgeData {
    const program = programs?.get(entry.program_id);
    return {
      id: String(program?.raceInstanceId ?? entry.program_id),
      name: entry.name,
      shortName: program?.shortName ?? entry.name,
      grade: normalizeRaceGrade(entry.grade),
      image: program?.image
    };
  }
</script>

<div class="setup-overview">
  {#if planDraft.note.trim()}
    <p class="setup-overview__note">{planDraft.note.trim()}</p>
  {/if}

  <div class="setup-panel">
    <section class="setup-overview__section">
      <div class="setup-overview__section-head">
        <div class="setup-overview__title-row">
          <h3>Support Deck</h3>
          <span class="setup-overview__meta">{ownedCount}/6 owned</span>
          {#if typeCounts.length > 0}
            <div class="setup-overview__type-strip">
              {#each typeCounts as entry (entry.kind)}
                <span class="setup-overview__type-pill">
                  {#if entry.icon}
                    <img
                      src={entry.icon}
                      alt=""
                      width="14"
                      height="14"
                    />
                  {/if}
                  <span>{entry.count}</span>
                </span>
              {/each}
            </div>
          {/if}
          {#if deckBonuses.hasMasterData}
            <span class="setup-overview__meta">
              Race +{deckBonuses.raceBonusPct}% / Fan +{deckBonuses.fanBonusPct}%
            </span>
          {/if}
          <Badge tone={draft?.stale || roster.length === 0 ? 'warning' : 'neutral'}>
            {inventoryText}
          </Badge>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => onNavigateSection('deck')}
        >
          Edit deck
        </Button>
      </div>

      <div class="setup-overview__deck-cards">
        {#each resolvedSlots as item (item.index)}
          {@const kindKey = item.slot.kind || item.slot.role}
          {@const typeIcon = statIconByName(kindKey)}
          <button
            type="button"
            class="setup-overview__slot-card"
            title={item.slot.supportCardId ? supportCardName(item.slot.supportCardId) : undefined}
            onclick={() => onNavigateSection('deck', item.index)}
          >
            <div class="setup-overview__slot-top">
              <span class="setup-overview__slot-tag">
                {item.slot.role === 'friend' ? 'Borrow' : `#${item.index + 1}`}
              </span>
              {#if typeIcon}
                <img
                  src={typeIcon}
                  alt={slotKindLabel(item.slot.kind, item.slot.role)}
                  width="15"
                  height="15"
                />
              {/if}
            </div>

            <div class="setup-overview__slot-art">
              {#if item.slot.supportCardId}
                <img
                  class="setup-overview__slot-img"
                  src={supportCardHalf(item.slot.supportCardId)}
                  alt=""
                  loading="lazy"
                />
              {:else}
                <span class="setup-overview__slot-placeholder">
                  <Icon
                    name="add"
                    size={16}
                  />
                  <span>{slotKindLabel(item.slot.kind, item.slot.role)}</span>
                </span>
              {/if}
            </div>

            <span class="setup-overview__slot-name">
              {item.shortName}
            </span>

            <div class="setup-overview__slot-foot">
              {#if item.slot.supportCardId}
                {#if item.owned}
                  <span class="setup-overview__lb">
                    <LimitBreak value={item.limitBreak} />
                  </span>
                {:else if item.slot.role === 'friend'}
                  <Badge tone="accent">Borrow</Badge>
                {:else}
                  <Badge tone="neutral">Not owned</Badge>
                {/if}
              {:else}
                <span class="setup-overview__muted">Pick card</span>
              {/if}
            </div>
          </button>
        {/each}
      </div>

      {#if draft && draft.missing.length > 0}
        <p class="setup-overview__missing">
          Missing {draft.missing.length}
          {draft.missing.length === 1 ? 'recommended card' : 'recommended cards'}: {draft.missing
            .map((id) => supportCardName(id))
            .join(', ')}
        </p>
      {/if}
    </section>

    <section class="setup-overview__section">
      <div class="setup-overview__section-head">
        <h3>Minimum Targets</h3>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => onNavigateSection('deck')}
        >
          Edit stats
        </Button>
      </div>

      <div class="setup-overview__targets">
        <div class="setup-overview__stat-strip">
          <StatStrip
            items={statItems}
            label="Minimum target stats"
            presentation="tiles"
            framed
          />
        </div>
        <div class="setup-overview__sp-tile">
          <span class="setup-overview__sp-label">Wanted SP</span>
          <SkillPoints
            value={wantedSkillPoints}
            emphasis
          />
        </div>
      </div>
    </section>

    <section class="setup-overview__section">
      <div class="setup-overview__section-head">
        <div class="setup-overview__title-row">
          <h3>Skills</h3>
          {#if planDraft.skills.needed.length + planDraft.skills.nice.length + planDraft.skills.avoid.length > 0}
            <span class="setup-overview__meta">
              Needed {planDraft.skills.needed.length}, Nice {planDraft.skills.nice.length}, Avoid
              {planDraft.skills.avoid.length}
            </span>
          {/if}
          {#if hintCarriers.size > 0 && planDraft.skills.needed.length + planDraft.skills.nice.length > 0}
            <Badge tone="accent">
              {coveredWantedCount}/{planDraft.skills.needed.length + planDraft.skills.nice.length} from
              deck
            </Badge>
          {/if}
        </div>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => onNavigateSection('skills')}
        >
          Edit skills
        </Button>
      </div>

      {#if planDraft.skills.needed.length > 0 || planDraft.skills.nice.length > 0 || planDraft.skills.avoid.length > 0}
        <div class="setup-overview__skill-groups">
          {#if planDraft.skills.needed.length > 0}
            <div class="setup-overview__skill-row">
              <span class="setup-overview__group-label">Needed</span>
              <div class="setup-overview__chips">
                {#each planDraft.skills.needed as skillId (skillId)}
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
          {/if}
          {#if planDraft.skills.nice.length > 0}
            <div class="setup-overview__skill-row">
              <span class="setup-overview__group-label">Nice</span>
              <div class="setup-overview__chips">
                {#each planDraft.skills.nice as skillId (skillId)}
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
          {/if}
          {#if planDraft.skills.avoid.length > 0}
            <div class="setup-overview__skill-row">
              <span class="setup-overview__group-label">Avoid</span>
              <div class="setup-overview__chips">
                {#each planDraft.skills.avoid as skillId (skillId)}
                  {@const skill = skillCatalog?.get(skillId)}
                  <SkillChip
                    name={skill?.name ?? `Skill ${skillId}`}
                    icon={skillIcon(skill?.icon)}
                    rarity="normal"
                    compact
                  />
                {/each}
              </div>
            </div>
          {/if}
        </div>
      {:else}
        <p class="setup-overview__muted">No skill targets added yet.</p>
      {/if}
    </section>

    <section class="setup-overview__section">
      <div class="setup-overview__section-head">
        <h3>Parents</h3>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => onNavigateSection('parents')}
        >
          Edit parents
        </Button>
      </div>

      {#if blueRecords.length > 0 || pinkRecords.length > 0 || whiteRecords.length > 0}
        <div class="setup-overview__sparks">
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
              items={whiteRecords}
              compact
            />
          {/if}
          {#if planDraft.parentNote.trim()}
            <p class="setup-overview__parent-note">{planDraft.parentNote.trim()}</p>
          {/if}
        </div>
      {:else if planDraft.parentNote.trim()}
        <p class="setup-overview__parent-note">{planDraft.parentNote.trim()}</p>
      {:else}
        <p class="setup-overview__muted">No parent spark targets set.</p>
      {/if}
    </section>

    <section class="setup-overview__section">
      <div class="setup-overview__section-head">
        <div class="setup-overview__title-row">
          <h3>Race Schedule</h3>
          {#if goalCount > 0}
            <span class="setup-overview__meta">{goalCount} career goals</span>
          {/if}
          {#if activeScheduleName}
            <span class="setup-overview__meta">
              {activeScheduleName} ({activeScheduleEntries.length}
              {activeScheduleEntries.length === 1 ? 'race' : 'races'})
            </span>
          {/if}
        </div>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => onNavigateSection('schedules')}
        >
          Edit schedules
        </Button>
      </div>

      {#if activeScheduleEntries.length > 0}
        <ul class="setup-overview__schedule-list">
          {#each activeScheduleEntries.slice(0, 10) as entry (`${entry.year}:${entry.program_id}`)}
            <li class="setup-overview__schedule-item">
              <span class="setup-overview__schedule-when">{scheduleEntryWhen(entry)}</span>
              <RaceBadge
                race={entryBadgeData(entry)}
                compact
                presentation="inline"
              />
            </li>
          {/each}
          {#if activeScheduleEntries.length > 10}
            <li class="setup-overview__muted">
              +{activeScheduleEntries.length - 10} more races
            </li>
          {/if}
        </ul>
      {:else}
        <p class="setup-overview__muted">No optional race schedule selected.</p>
      {/if}
    </section>
  </div>

  {#if actionError}
    <Banner
      title={actionError}
      tone="danger"
      reportable={false}
    />
  {/if}
  {#if pricingError}
    <Banner
      title={pricingError}
      tone="warning"
      reportable={false}
    />
  {/if}

  <RunBar
    label="Career setup actions"
    tone={dirtyLabels.length > 0 ? 'warn' : undefined}
    busy={actionBusy || pricingBusy}
  >
    {#snippet summary()}
      <strong>{planDraft.name.trim() || draft?.name || 'default'}</strong>
      {#if draft && draft.source !== 'none'}
        <Badge tone={draft.source === 'own' ? 'neutral' : 'accent'}>
          {draft.source === 'own' ? 'My plan' : 'Shared plan'}
        </Badge>
      {/if}
      {#if dirtyLabels.length > 0}
        <span class="blocked">Unsaved changes in {dirtyLabels.join(', ')}</span>
      {:else}
        <span>{ownedCount}/6 owned</span>
      {/if}
    {/snippet}

    {#if isCommunityCopyOnly}
      <Button
        variant="secondary"
        size="sm"
        disabled={actionBusy}
        onclick={onCopyPlan}
      >
        Copy into my plans
      </Button>
    {:else if activePlanId}
      {#if isShared && activeShareId}
        <Button
          variant="secondary"
          size="sm"
          onclick={onCopyLink}
        >
          {copied ? 'Copied' : 'Copy link'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={actionBusy}
          onclick={() => onToggleShare('private')}
        >
          Stop sharing
        </Button>
      {:else}
        <Button
          variant="ghost"
          size="sm"
          disabled={actionBusy}
          onclick={() => onToggleShare('public')}
        >
          Share
        </Button>
      {/if}
    {/if}

    <Button
      variant="primary"
      size="sm"
      disabled={pricingBusy}
      loading={pricingBusy}
      onclick={onPriceInSimulator}
    >
      Price in simulator
    </Button>
  </RunBar>
</div>

<style>
  @import './career-setup-overview.css';
</style>
