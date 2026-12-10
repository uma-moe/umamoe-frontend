<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import FileDrop from '@/components/controls/FileDrop.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import FilterChip from '@/components/filters/FilterChip.svelte';
  import RaceSchedule from '@/components/game/RaceSchedule.svelte';
  import type { RaceBadgeData, RaceScheduleYear } from '@/components/game/race-types';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import {
    importRaceHistory,
    mergeScheduleEntries
  } from '@/lib/game-data/racing/race-schedule-import';
  import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
  import RunBar from '@/pages/simulator/shell/RunBar.svelte';
  import {
    CAREER_PLAN_STYLE_OPTIONS,
    type CareerPlanStyle,
    type CareerPlanVisibility
  } from '../career-plan-repository';
  import type { RaceScheduleRecord } from '../race-schedule-repository';
  import {
    SCHEDULE_ROUTE_PRESETS,
    resolveScheduleRoutePreset,
    scheduleSelectedKeys,
    toggleCalendarScheduleEntry,
    traineeGoalRaces,
    type ScheduleRoutePreset,
    type SetupScheduleDraft
  } from './career-setup-state';

  interface Props {
    schedules: RaceScheduleRecord[];
    activeScheduleId: string | null;
    scheduleDraft: SetupScheduleDraft;
    traineeCardId?: number | null;
    characterOptions: CharacterPickerOption[];
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    programs: ReadonlyMap<number, RaceProgramEntry> | null;
    scheduleYears: RaceScheduleYear[];
    catalogError?: string;
    saving?: boolean;
    shareBusy?: boolean;
    deleting?: boolean;
    copied?: boolean;
    error?: string;
    notice?: string;
    onSelectSchedule: (scheduleId: string | null) => void;
    onStartNewSchedule: () => void;
    onUpdateScheduleDraft: (updater: (current: SetupScheduleDraft) => SetupScheduleDraft) => void;
    onSave: () => void;
    onToggleShare: (visibility: CareerPlanVisibility) => void;
    onCopyLink: () => void;
    onDelete: () => void;
  }

  let {
    schedules,
    activeScheduleId,
    scheduleDraft,
    traineeCardId = null,
    characterOptions,
    scenarios,
    programs,
    scheduleYears,
    catalogError = '',
    saving = false,
    shareBusy = false,
    deleting = false,
    copied = false,
    error = '',
    notice = '',
    onSelectSchedule,
    onStartNewSchedule,
    onUpdateScheduleDraft,
    onSave,
    onToggleShare,
    onCopyLink,
    onDelete
  }: Props = $props();

  interface HistoryImportResult {
    added: number;
    unmatched: string[];
  }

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
  let historyResult = $state<HistoryImportResult | null>(null);
  let historyError = $state('');

  const selectedSchedule = $derived(
    scheduleDraft.creatingNew
      ? null
      : (schedules.find((record) => record.schedule_id === activeScheduleId) ?? null)
  );

  const scheduleSelectOptions = $derived([
    { value: '', label: 'New draft schedule' },
    ...schedules.map((record) => ({
      value: record.schedule_id,
      label: record.name
    }))
  ]);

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

  const effectiveGoalCardId = $derived(scheduleDraft.cardId ?? traineeCardId);
  const goalRaces = $derived(traineeGoalRaces(effectiveGoalCardId));

  const selectedKeys = $derived(scheduleSelectedKeys(scheduleDraft.entries, programs));

  const filteredScheduleYears = $derived.by<RaceScheduleYear[]>(() => {
    const query = search.trim().toLowerCase();
    if (!query && gradeFilter === 'all') return scheduleYears;
    return scheduleYears.map((year) => ({
      ...year,
      slots: year.slots.map((slot) => ({
        ...slot,
        races: slot.races.filter((race) => {
          if (selectedKeys.includes(`${slot.id}:${race.id}`)) return true;
          if (gradeFilter !== 'all' && race.grade !== gradeFilter) return false;
          if (!query) return true;
          return `${race.name} ${race.shortName ?? ''} ${race.grade}`.toLowerCase().includes(query);
        })
      }))
    }));
  });

  const historySummary = $derived.by(() => {
    if (!historyResult) return '';
    const added = `Added ${historyResult.added} ${historyResult.added === 1 ? 'race' : 'races'}`;
    return `${added}, ${historyResult.unmatched.length} unmatched.`;
  });

  function parseOptionalId(value: string): number | null {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }

  function pickStyle(value: string): CareerPlanStyle | null {
    return CAREER_PLAN_STYLE_OPTIONS.find((option) => option.id === value)?.id ?? null;
  }

  function handleCalendarSelect(race: RaceBadgeData, slotId: string, yearId: string): void {
    onUpdateScheduleDraft((current) => ({
      ...current,
      creatingNew: current.selectedScheduleId === null ? true : current.creatingNew,
      entries: toggleCalendarScheduleEntry(current.entries, race, slotId, yearId, programs),
      dirty: true
    }));
  }

  function applyRoutePreset(preset: ScheduleRoutePreset): void {
    const resolved = resolveScheduleRoutePreset(preset, programs);
    if (resolved.length === 0) return;
    onUpdateScheduleDraft((current) => ({
      ...current,
      creatingNew: current.selectedScheduleId === null ? true : current.creatingNew,
      name: current.name.trim() ? current.name : preset.label,
      entries: mergeScheduleEntries(current.entries, resolved),
      dirty: true
    }));
  }

  function clearRaces(): void {
    onUpdateScheduleDraft((current) => ({
      ...current,
      entries: [],
      dirty: true
    }));
  }

  function mergeHistory(text: string): void {
    historyResult = null;
    historyError = '';
    if (!programs) {
      historyError = 'The race catalog is still loading.';
      return;
    }
    try {
      const imported = importRaceHistory(JSON.parse(text), programs);
      const before = scheduleDraft.entries.length;
      const merged = mergeScheduleEntries(scheduleDraft.entries, imported.entries);
      onUpdateScheduleDraft((current) => ({
        ...current,
        creatingNew: current.selectedScheduleId === null ? true : current.creatingNew,
        entries: merged,
        dirty: true
      }));
      historyResult = { added: merged.length - before, unmatched: imported.unmatched };
    } catch (reason: unknown) {
      if (reason instanceof SyntaxError) historyError = 'Invalid JSON.';
      else historyError = reason instanceof Error ? reason.message : 'Could not read export.';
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

<div class="setup-schedules">
  <div class="setup-panel">
    <div class="setup-schedules__bar">
      <div class="setup-schedules__picker">
        <div class="setup-schedules__select">
          <SelectField
            id="setup-schedule-select"
            label="Saved race schedule"
            hideLabel
            options={scheduleSelectOptions}
            value={scheduleDraft.creatingNew ? '' : (activeScheduleId ?? '')}
            onchange={(next) => onSelectSchedule(next || null)}
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon="add"
          onclick={onStartNewSchedule}
        >
          New schedule
        </Button>
      </div>

      {#if selectedSchedule}
        <div class="setup-schedules__bar-actions">
          {#if selectedSchedule.visibility !== 'private' && selectedSchedule.share_id}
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
          <Button
            variant="ghost"
            size="sm"
            disabled={deleting}
            onclick={onDelete}
          >
            Delete
          </Button>
        </div>
      {/if}
    </div>

    <section class="setup-schedules__section">
      <div class="setup-schedules__fields">
        <TextField
          id="setup-schedule-name"
          label="Name"
          maxlength={64}
          placeholder="Mile G1 Core"
          value={scheduleDraft.name}
          oninput={(event) => {
            const value = (event.currentTarget as HTMLInputElement).value;
            onUpdateScheduleDraft((current) => ({
              ...current,
              creatingNew: current.selectedScheduleId === null ? true : current.creatingNew,
              name: value,
              dirty: true
            }));
          }}
        />
        <SelectField
          id="setup-schedule-trainee"
          label="Trainee"
          options={traineeSelectOptions}
          value={scheduleDraft.cardId === null ? '' : String(scheduleDraft.cardId)}
          onchange={(next) =>
            onUpdateScheduleDraft((current) => ({
              ...current,
              creatingNew: current.selectedScheduleId === null ? true : current.creatingNew,
              cardId: parseOptionalId(next),
              dirty: true
            }))}
        />
        <SelectField
          id="setup-schedule-scenario"
          label="Scenario"
          options={scenarioSelectOptions}
          value={scheduleDraft.scenarioId === null ? '' : String(scheduleDraft.scenarioId)}
          onchange={(next) =>
            onUpdateScheduleDraft((current) => ({
              ...current,
              creatingNew: current.selectedScheduleId === null ? true : current.creatingNew,
              scenarioId: parseOptionalId(next),
              dirty: true
            }))}
        />
        <SelectField
          id="setup-schedule-style"
          label="Style"
          options={styleSelectOptions}
          value={scheduleDraft.style ?? ''}
          onchange={(next) =>
            onUpdateScheduleDraft((current) => ({
              ...current,
              creatingNew: current.selectedScheduleId === null ? true : current.creatingNew,
              style: pickStyle(next),
              dirty: true
            }))}
        />
      </div>

      {#if goalRaces.length > 0}
        <div
          class="setup-schedules__goals"
          aria-label="Trainee mandatory career goals"
        >
          <div class="setup-schedules__goals-head">
            <span class="setup-schedules__goals-label">Mandatory Career Goals</span>
            <Badge tone="neutral">{goalRaces.length} races</Badge>
          </div>
          <ul class="setup-schedules__goal-list">
            {#each goalRaces as goal (`${goal.turn}:${goal.raceName}`)}
              <li class="setup-schedules__goal-pill">
                <span class="setup-schedules__goal-when">{goal.whenLabel}</span>
                <span class="setup-schedules__goal-name">{goal.raceName}</span>
                <span class="setup-schedules__goal-grade">{goal.grade}</span>
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      <div class="setup-schedules__filter-row">
        <div class="setup-schedules__search">
          <TextField
            id="setup-schedule-search"
            label="Filter races"
            hideLabel
            type="search"
            prefixIcon="search"
            placeholder="Filter races by name or grade"
            bind:value={search}
          />
        </div>
        <div
          class="setup-schedules__grades"
          role="group"
          aria-label="Filter races by grade"
        >
          {#each GRADE_FILTERS as item (item.id)}
            <FilterChip
              label={item.label}
              selected={gradeFilter === item.id}
              onclick={() => (gradeFilter = item.id)}
            />
          {/each}
        </div>
        <span class="setup-schedules__count">
          {scheduleDraft.entries.length}
          {scheduleDraft.entries.length === 1 ? 'race' : 'races'}
        </span>
        {#if scheduleDraft.entries.length > 0}
          <Button
            variant="ghost"
            size="sm"
            onclick={clearRaces}
          >
            Clear races
          </Button>
        {/if}
      </div>

      <div
        class="setup-schedules__preset-row"
        aria-label="Quick G1 route presets"
      >
        <span class="setup-schedules__preset-label">Quick routes</span>
        <div class="setup-schedules__presets">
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
      </div>

      {#if catalogError}
        <Banner
          title={catalogError}
          tone="danger"
          reportable={false}
        />
      {:else if scheduleYears.length > 0}
        <div class="setup-schedules__calendar">
          <RaceSchedule
            years={filteredScheduleYears}
            label="Career race schedule"
            selectable
            {selectedKeys}
            onselect={handleCalendarSelect}
          />
        </div>
      {:else}
        <p class="setup-schedules__muted">Loading race catalog...</p>
      {/if}
    </section>

    <section class="setup-schedules__section">
      <Disclosure
        id="setup-schedule-import"
        title="Import Race History JSON"
        description="Upload or paste an exported race list"
      >
        <div class="setup-schedules__import">
          <FileDrop
            id="setup-schedule-import-file"
            accept=".json,application/json"
            label="Drop or select a race history JSON file"
            description="Matches each race by name, year, and half-month turn"
            onfiles={(files) => void loadHistoryFiles(files)}
          />
          <textarea
            class="setup-schedules__textarea"
            rows="3"
            placeholder="Paste exported JSON here"
            bind:value={historyText}></textarea>
          <div class="setup-schedules__import-actions">
            <Button
              variant="secondary"
              size="sm"
              disabled={!historyText.trim() || !programs}
              onclick={() => mergeHistory(historyText)}
            >
              Merge pasted races
            </Button>
          </div>
          {#if historyResult}
            <Banner
              title={historySummary}
              tone={historyResult.unmatched.length > 0 ? 'warning' : 'success'}
              reportable={false}
            >
              {#if historyResult.unmatched.length > 0}
                Unmatched: {historyResult.unmatched.join(', ')}
              {/if}
            </Banner>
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
  </div>

  {#if error}
    <Banner
      title={error}
      tone="danger"
      reportable={false}
    />
  {/if}
  {#if notice}
    <Banner
      title={notice}
      tone="success"
      reportable={false}
    />
  {/if}

  <RunBar
    label="Save race schedule"
    tone={scheduleDraft.dirty ? 'warn' : undefined}
    busy={saving}
  >
    {#snippet summary()}
      <strong>{scheduleDraft.name.trim() || 'New schedule'}</strong>
      {#if scheduleDraft.dirty}
        <span class="blocked">Unsaved schedule changes</span>
      {:else}
        <span>
          {scheduleDraft.entries.length}
          {scheduleDraft.entries.length === 1 ? 'race' : 'races'}
        </span>
      {/if}
    {/snippet}

    <Button
      variant="primary"
      size="sm"
      disabled={saving}
      loading={saving}
      onclick={onSave}
    >
      Save schedule
    </Button>
  </RunBar>
</div>

<style>
  @import './career-setup-schedules.css';
</style>
