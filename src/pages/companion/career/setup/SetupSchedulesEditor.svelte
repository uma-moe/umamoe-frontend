<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import FileDrop from '@/components/controls/FileDrop.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import RaceBadge from '@/components/game/RaceBadge.svelte';
  import RaceSchedule from '@/components/game/RaceSchedule.svelte';
  import type { RaceBadgeData, RaceScheduleYear } from '@/components/game/race-types';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import {
    importRaceHistory,
    mergeScheduleEntries
  } from '@/lib/game-data/racing/race-schedule-import';
  import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
  import {
    CAREER_PLAN_NAME_MAX_LENGTH,
    CAREER_PLAN_STYLE_OPTIONS,
    type CareerPlanStyle,
    type CareerPlanVisibility
  } from '../career-plan-repository';
  import {
    SCHEDULE_ROUTE_PRESETS,
    normalizeRaceGrade,
    resolveScheduleEntryProgram,
    resolveScheduleRoutePreset,
    scheduleSelectedKeys,
    toggleCalendarScheduleEntry,
    traineeGoalRaces,
    type ScheduleRoutePreset
  } from './career-setup-state';
  import type { SetupScheduleData } from './setup-library';

  interface Props {
    name: string;
    data: SetupScheduleData;
    traineeCardId?: number | null;
    characterOptions: CharacterPickerOption[];
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    programs: ReadonlyMap<number, RaceProgramEntry> | null;
    scheduleYears: RaceScheduleYear[];
    catalogError?: string;
    usageCount?: number;
    isArmed?: boolean;
    isCustomOverride?: boolean;
    canShareRemote?: boolean;
    isShared?: boolean;
    shareBusy?: boolean;
    copied?: boolean;
    onRename?: (name: string) => void;
    onChange: (updater: (current: SetupScheduleData) => SetupScheduleData) => void;
    onArmForCareer?: () => void;
    onToggleShare?: (visibility: CareerPlanVisibility) => void;
    onCopyShareLink?: () => void;
    onDuplicate?: () => void;
    onDelete?: () => void;
    onPromoteToReusable?: () => void;
  }

  let {
    name,
    data,
    traineeCardId = null,
    characterOptions,
    scenarios,
    programs,
    scheduleYears,
    catalogError = '',
    usageCount = 0,
    isArmed = false,
    isCustomOverride = false,
    canShareRemote = false,
    isShared = false,
    shareBusy = false,
    copied = false,
    onRename,
    onChange,
    onArmForCareer,
    onToggleShare,
    onCopyShareLink,
    onDuplicate,
    onDelete,
    onPromoteToReusable
  }: Props = $props();

  type GradeFilter = 'all' | 'G1' | 'G2' | 'G3';

  const GRADE_FILTERS: ReadonlyArray<{ id: GradeFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'G1', label: 'G1' },
    { id: 'G2', label: 'G2' },
    { id: 'G3', label: 'G3' }
  ];

  let search = $state('');
  let gradeFilter = $state<GradeFilter>('all');
  let historyText = $state('');
  let historyNotice = $state('');
  let historyError = $state('');

  const traineeSelectOptions = $derived([
    { value: '', label: 'Any trainee' },
    ...characterOptions.map((option) => ({ value: option.id, label: option.name }))
  ]);

  const scenarioSelectOptions = $derived([
    { value: '', label: 'Any scenario' },
    ...scenarios.map((scenario) => ({ value: String(scenario.id), label: scenario.label }))
  ]);

  const styleSelectOptions = [
    { value: '', label: 'Any style' },
    ...CAREER_PLAN_STYLE_OPTIONS.map((option) => ({ value: option.id, label: option.label }))
  ];

  const effectiveGoalCardId = $derived(data.cardId ?? traineeCardId);
  const goalRaces = $derived(traineeGoalRaces(effectiveGoalCardId));
  const selectedKeys = $derived(scheduleSelectedKeys(data.entries, programs));

  const filteredScheduleYears = $derived.by<RaceScheduleYear[]>(() => {
    const q = search.trim().toLowerCase();
    if (!q && gradeFilter === 'all') return scheduleYears;
    return scheduleYears.map((year) => ({
      ...year,
      slots: year.slots.map((slot) => ({
        ...slot,
        races: slot.races.filter((race) => {
          if (selectedKeys.includes(`${slot.id}:${race.id}`)) return true;
          if (gradeFilter !== 'all' && race.grade !== gradeFilter) return false;
          if (!q) return true;
          return `${race.name} ${race.shortName ?? ''} ${race.grade}`.toLowerCase().includes(q);
        })
      }))
    }));
  });

  function parseOptionalId(value: string): number | null {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }

  function handleCalendarSelect(race: RaceBadgeData, slotId: string, yearId: string): void {
    onChange((current) => ({
      ...current,
      entries: toggleCalendarScheduleEntry(current.entries, race, slotId, yearId, programs)
    }));
  }

  function applyRoutePreset(preset: ScheduleRoutePreset): void {
    const resolved = resolveScheduleRoutePreset(preset, programs);
    if (resolved.length === 0) return;
    onChange((current) => ({
      ...current,
      entries: mergeScheduleEntries(current.entries, resolved)
    }));
  }

  function clearRaces(): void {
    onChange((current) => ({ ...current, entries: [] }));
  }

  function removePlannedEntry(year: number, programId: number): void {
    onChange((current) => ({
      ...current,
      entries: current.entries.filter(
        (entry) => !(entry.year === year && entry.program_id === programId)
      )
    }));
  }

  function plannedEntryBadge(entry: SetupScheduleData['entries'][number]): RaceBadgeData {
    const program = resolveScheduleEntryProgram(entry, programs);
    return {
      id: String(program?.raceInstanceId ?? entry.program_id),
      name: entry.name,
      shortName: program?.shortName ?? entry.name,
      grade: normalizeRaceGrade(entry.grade),
      image: program?.image
    };
  }

  function mergeHistory(text: string): void {
    historyNotice = '';
    historyError = '';
    if (!programs) {
      historyError = 'Race catalog is still loading.';
      return;
    }
    try {
      const imported = importRaceHistory(JSON.parse(text), programs);
      const before = data.entries.length;
      const merged = mergeScheduleEntries(data.entries, imported.entries);
      onChange((current) => ({ ...current, entries: merged }));
      const added = merged.length - before;
      historyNotice = `Added ${added} ${added === 1 ? 'race' : 'races'}, ${imported.unmatched.length} unmatched.`;
    } catch (reason: unknown) {
      historyError =
        reason instanceof SyntaxError
          ? 'Invalid JSON.'
          : reason instanceof Error
            ? reason.message
            : 'Could not read export.';
    }
  }

  async function loadHistoryFiles(files: FileList): Promise<void> {
    const file = files[0];
    if (!file) return;
    try {
      historyText = await file.text();
      mergeHistory(historyText);
    } catch {
      historyError = 'Could not read that file.';
    }
  }
</script>

<div class="setup-sheet">
  <div class="setup-sheet__head">
    <div class="setup-sheet__identity">
      <div class="setup-sheet__name-field">
        <TextField
          id="schedule-setup-name"
          label="Schedule name"
          hideLabel
          maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
          placeholder="Schedule name"
          value={name}
          oninput={(event) => onRename?.((event.currentTarget as HTMLInputElement).value)}
        />
      </div>
      {#if isCustomOverride}
        <Badge tone="warning">Uma override</Badge>
      {:else if usageCount > 0}
        <Badge tone="neutral">
          Used by {usageCount} {usageCount === 1 ? 'Uma' : 'Umas'}
        </Badge>
      {/if}
      <span class="setup-sheet__meta-text">
        {data.entries.length} {data.entries.length === 1 ? 'race' : 'races'}
      </span>
    </div>

    <div class="setup-sheet__head-actions">
      {#if isCustomOverride && onPromoteToReusable}
        <Button
          variant="secondary"
          size="sm"
          onclick={onPromoteToReusable}
        >
          Save as reusable
        </Button>
      {/if}
      {#if onArmForCareer}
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

  <div class="setup-sheet__meta-bar">
    <div class="setup-sheet__select">
      <SelectField
        id="schedule-filter-trainee"
        label="Trainee"
        hideLabel
        options={traineeSelectOptions}
        value={data.cardId ? String(data.cardId) : ''}
        onchange={(next) => onChange((current) => ({ ...current, cardId: parseOptionalId(next) }))}
      />
    </div>
    <div class="setup-sheet__select">
      <SelectField
        id="schedule-filter-scenario"
        label="Scenario"
        hideLabel
        options={scenarioSelectOptions}
        value={data.scenarioId ? String(data.scenarioId) : ''}
        onchange={(next) =>
          onChange((current) => ({ ...current, scenarioId: parseOptionalId(next) }))}
      />
    </div>
    <div class="setup-sheet__select">
      <SelectField
        id="schedule-filter-style"
        label="Style"
        hideLabel
        options={styleSelectOptions}
        value={data.style ?? ''}
        onchange={(next) => {
          const matched = CAREER_PLAN_STYLE_OPTIONS.find((opt) => opt.id === next)?.id ?? null;
          onChange((current) => ({ ...current, style: matched as CareerPlanStyle | null }));
        }}
      />
    </div>
  </div>

  {#if goalRaces.length > 0}
    <section class="setup-sheet__section">
      <div class="setup-sheet__section-head">
        <div class="setup-sheet__section-title">
          <h3>Mandatory Career Goals</h3>
          <Badge tone="neutral">{goalRaces.length}</Badge>
        </div>
      </div>
      <ul class="schedule-goals-list">
        {#each goalRaces as goal (`${goal.turn}:${goal.raceName}`)}
          <li class="schedule-goal-pill">
            <span class="schedule-goal-when">{goal.whenLabel}</span>
            <span class="schedule-goal-name">{goal.raceName}</span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  <section class="setup-sheet__section">
    <div class="filter-toolbar">
      <div class="filter-toolbar__search">
        <TextField
          id="schedule-race-search"
          label="Filter races"
          hideLabel
          type="search"
          prefixIcon="search"
          placeholder="Filter races by name"
          bind:value={search}
        />
      </div>
      <SegmentedControl
        compact
        label="Filter races by grade"
        options={GRADE_FILTERS.map((item) => ({ value: item.id, label: item.label }))}
        value={gradeFilter}
        onchange={(next) => (gradeFilter = next as typeof gradeFilter)}
      />
      {#if data.entries.length > 0}
        <Button
          variant="ghost"
          size="sm"
          onclick={clearRaces}
        >
          Clear races
        </Button>
      {/if}
    </div>

    <div class="recipe-chips">
      <span class="setup-sheet__meta-text">Quick routes</span>
      {#each SCHEDULE_ROUTE_PRESETS as preset (preset.id)}
        <Button
          variant="secondary"
          size="sm"
          disabled={!programs}
          onclick={() => applyRoutePreset(preset)}
        >
          + {preset.label}
        </Button>
      {/each}
    </div>

    {#if data.entries.length > 0}
      <div class="recipe-chips">
        <span class="setup-sheet__meta-text">Planned</span>
        {#each data.entries as entry (`${entry.year}:${entry.program_id}`)}
          <RaceBadge
            race={plannedEntryBadge(entry)}
            compact
            presentation="inline"
            removable
            onremove={() => removePlannedEntry(entry.year, entry.program_id)}
          />
        {/each}
      </div>
    {/if}

    {#if catalogError}
      <Banner
        title={catalogError}
        tone="danger"
        reportable={false}
      />
    {:else if scheduleYears.length > 0}
      <RaceSchedule
        years={filteredScheduleYears}
        label="Career race schedule"
        selectable
        {selectedKeys}
        onselect={handleCalendarSelect}
      />
    {:else}
      <span class="setup-empty-cell">Loading race catalog...</span>
    {/if}
  </section>

  <section class="setup-sheet__section">
    <Disclosure
      id="schedule-import-json"
      title="Import Race History JSON"
      description="Upload or paste an exported race list"
    >
      <div class="white-spark-stack">
        <FileDrop
          id="schedule-import-file"
          accept=".json,application/json"
          label="Drop or select a race history JSON file"
          description="Matches races by name, year, and half-month turn"
          onfiles={(files) => void loadHistoryFiles(files)}
        />
        <textarea
          class="schedule-textarea"
          rows="3"
          placeholder="Paste exported JSON here"
          bind:value={historyText}></textarea>
        <div class="setup-code-row">
          <Button
            variant="secondary"
            size="sm"
            disabled={!historyText.trim() || !programs}
            onclick={() => mergeHistory(historyText)}
          >
            Merge pasted races
          </Button>
        </div>
        {#if historyNotice}
          <Banner
            title={historyNotice}
            tone="success"
            reportable={false}
          />
        {/if}
        {#if historyError}
          <Banner
            title={historyError}
            tone="danger"
            reportable={false}
          />
        {/if}
      </div>
    </Disclosure>
  </section>

  {#if !isCustomOverride}
    <div class="setup-sheet__foot">
      <span class="setup-sheet__foot-left">Feeds Career Helper race schedule</span>
      <div class="setup-sheet__foot-actions">
        {#if canShareRemote && onToggleShare}
          {#if isShared && onCopyShareLink}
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
              disabled={shareBusy}
              onclick={() => onToggleShare('private')}
            >
              Stop sharing
            </Button>
          {:else}
            <Button
              variant="ghost"
              size="sm"
              disabled={shareBusy}
              onclick={() => onToggleShare('unlisted')}
            >
              Share
            </Button>
          {/if}
        {/if}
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
