<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import RaceBadge from '@/components/game/RaceBadge.svelte';
  import type { RaceBadgeData } from '@/components/game/race-types';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SkillPoints from '@/components/game/SkillPoints.svelte';
  import StatStrip, { type StatStripItem } from '@/components/game/StatStrip.svelte';
  import SparkRow, { type SparkRecord } from '@/components/sparks/SparkRow.svelte';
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
  import {
    STAT_SPECS,
    dirtySectionLabels,
    inventoryStateLabel,
    normalizeRaceGrade,
    parseStatTarget,
    skillChipRarity,
    slotKindLabel,
    type SetupPlanDraft,
    type SetupScheduleDraft,
    type SetupTabId
  } from './career-setup-state';

  interface Props {
    draft: CareerDraftRecommendation | null;
    savedPlan: CareerPlanRecord | null;
    planDraft: SetupPlanDraft;
    scheduleDraft: SetupScheduleDraft;
    roster: SupportRosterEntry[];
    programs: ReadonlyMap<number, RaceProgramEntry> | null;
    supportCardName: (supportCardId: number) => string;
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    pricingBusy?: boolean;
    pricingError?: string;
    actionBusy?: boolean;
    actionError?: string;
    copied?: boolean;
    onNavigateSection: (section: SetupTabId) => void;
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
    roster,
    programs,
    supportCardName,
    skillCatalog,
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
      return { slot, index, owned, limitBreak };
    })
  );

  const ownedCount = $derived(resolvedSlots.filter((item) => item.owned).length);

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
          <Badge tone="neutral">{ownedCount}/6 owned</Badge>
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

      <ul class="setup-overview__deck-rows">
        {#each resolvedSlots as item (item.index)}
          {@const kindKey = item.slot.kind || item.slot.role}
          {@const typeIcon = statIconByName(kindKey)}
          <li class="setup-overview__deck-row">
            <span class="setup-overview__slot-index">
              {item.slot.role === 'friend' ? 'F' : item.index + 1}
            </span>
            {#if item.slot.supportCardId}
              <img
                class="setup-overview__slot-art"
                src={supportCardHalf(item.slot.supportCardId)}
                alt=""
                loading="lazy"
                width="28"
                height="28"
              />
            {:else}
              <span
                class="setup-overview__slot-art setup-overview__slot-art--empty"
                aria-hidden="true"
              >
                {#if typeIcon}
                  <img
                    class="setup-overview__type-icon"
                    src={typeIcon}
                    alt=""
                    width="14"
                    height="14"
                  />
                {/if}
              </span>
            {/if}

            <div class="setup-overview__slot-main">
              <div class="setup-overview__slot-top">
                {#if item.slot.supportCardId}
                  {#if typeIcon}
                    <img
                      class="setup-overview__type-icon"
                      src={typeIcon}
                      alt={slotKindLabel(item.slot.kind, item.slot.role)}
                      width="14"
                      height="14"
                    />
                  {/if}
                  <span class="setup-overview__slot-name">
                    {supportCardName(item.slot.supportCardId)}
                  </span>
                  <span class="setup-overview__lb">
                    <LimitBreak value={item.limitBreak} />
                  </span>
                {:else}
                  <span class="setup-overview__slot-empty">
                    {slotKindLabel(item.slot.kind, item.slot.role)}
                  </span>
                {/if}
              </div>
              {#if item.slot.why}
                <span class="setup-overview__slot-why">{item.slot.why}</span>
              {/if}
            </div>

            <div class="setup-overview__slot-badge">
              {#if item.slot.supportCardId}
                {#if item.slot.role === 'friend'}
                  <Badge tone="accent">Borrow</Badge>
                {:else if item.owned}
                  <Badge tone="success">Owned</Badge>
                {:else}
                  <Badge tone="neutral">Not owned</Badge>
                {/if}
              {:else}
                <Badge tone="neutral">Empty</Badge>
              {/if}
            </div>
          </li>
        {/each}
      </ul>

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
            presentation="labels"
          />
        </div>
        <div class="setup-overview__sp-box">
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
        <h3>Skills</h3>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => onNavigateSection('skills')}
        >
          Edit skills
        </Button>
      </div>

      {#if planDraft.skills.needed.length === 0 && planDraft.skills.nice.length === 0 && planDraft.skills.avoid.length === 0}
        <p class="setup-overview__muted">No skill targets added yet.</p>
      {:else}
        <div class="setup-overview__skill-groups">
          {#if planDraft.skills.needed.length > 0}
            <div class="setup-overview__group">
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
            <div class="setup-overview__group">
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
            <div class="setup-overview__group">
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
        </div>
      {:else}
        <p class="setup-overview__muted">No parent spark targets set.</p>
      {/if}

      {#if planDraft.parentNote.trim()}
        <p class="setup-overview__muted">{planDraft.parentNote.trim()}</p>
      {/if}
    </section>

    <section class="setup-overview__section">
      <div class="setup-overview__section-head">
        <div class="setup-overview__title-row">
          <h3>Race Schedule</h3>
          {#if activeScheduleName}
            <Badge tone="neutral">{activeScheduleName}</Badge>
          {/if}
        </div>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => onNavigateSection('schedules')}
        >
          Manage
        </Button>
      </div>

      {#if activeScheduleEntries.length > 0}
        <ol class="setup-overview__schedule-grid">
          {#each activeScheduleEntries as entry (`${entry.year}:${entry.program_id}`)}
            <li class="setup-overview__schedule-item">
              <span class="setup-overview__schedule-when">{scheduleEntryWhen(entry)}</span>
              <RaceBadge
                race={entryBadgeData(entry)}
                compact
                presentation="inline"
              />
            </li>
          {/each}
        </ol>
      {:else if activeScheduleName}
        <p class="setup-overview__muted">No races added to this schedule yet.</p>
      {:else}
        <p class="setup-overview__muted">No active schedule selected.</p>
      {/if}
    </section>
  </div>

  {#if draft && draft.warnings.length > 0}
    <div class="setup-overview__warnings">
      {#each draft.warnings as warning, index (`${warning.code}:${index}`)}
        <Banner
          title={warning.message}
          tone="warning"
          reportable={false}
        />
      {/each}
    </div>
  {/if}

  {#if pricingError}
    <Banner
      title={pricingError}
      tone="warning"
      reportable={false}
    />
  {/if}

  {#if actionError}
    <Banner
      title={actionError}
      tone="danger"
      reportable={false}
    />
  {/if}

  <RunBar
    label="Career setup actions"
    tone={dirtyLabels.length > 0 ? 'warn' : undefined}
    busy={pricingBusy || actionBusy}
  >
    {#snippet summary()}
      <strong>{planDraft.name.trim() || 'default'}</strong>
      <span>{ownedCount}/6 owned</span>
      {#if dirtyLabels.length > 0}
        <span class="blocked">Unsaved changes in {dirtyLabels.join(', ')}</span>
      {:else if isShared && activeShareId}
        <span>Shared link active</span>
      {/if}
    {/snippet}

    {#if isCommunityCopyOnly}
      <Button
        variant="secondary"
        size="sm"
        disabled={actionBusy}
        loading={actionBusy}
        onclick={onCopyPlan}
      >
        Copy into my plans
      </Button>
    {:else if draft?.can_edit || savedPlan}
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
      {:else if activePlanId}
        <Button
          variant="secondary"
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
