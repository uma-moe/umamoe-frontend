<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import FileDrop from '@/components/controls/FileDrop.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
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
    scheduleSelectedKeys,
    toggleCalendarScheduleEntry,
    type SetupScheduleDraft
  } from './career-setup-state';

  interface Props {
    schedules: RaceScheduleRecord[];
    activeScheduleId: string | null;
    scheduleDraft: SetupScheduleDraft;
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

  let search = $state('');
  let historyText = $state('');
  let historyResult = $state<HistoryImportResult | null>(null);
  let historyError = $state('');

  const selectedSchedule = $derived(
    scheduleDraft.creatingNew
      ? null
      : (schedules.find((record) => record.schedule_id === activeScheduleId) ?? null)
  );

  const scheduleSelectOptions = $derived([
    { value: '', label: 'No schedule' },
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

  const selectedKeys = $derived(scheduleSelectedKeys(scheduleDraft.entries, programs));

  const filteredScheduleYears = $derived.by<RaceScheduleYear[]>(() => {
    const query = search.trim().toLowerCase();
    if (!query) return scheduleYears;
    return scheduleYears.map((year) => ({
      ...year,
      slots: year.slots.map((slot) => ({
        ...slot,
        races: slot.races.filter(
          (race) =>
            selectedKeys.includes(`${slot.id}:${race.id}`) ||
            `${race.name} ${race.shortName ?? ''} ${race.grade}`.toLowerCase().includes(query)
        )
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
      entries: toggleCalendarScheduleEntry(current.entries, race, slotId, yearId, programs),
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
          New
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

    {#if !scheduleDraft.creatingNew && !selectedSchedule}
      <div class="setup-schedules__section">
        <EmptyState
          icon="trophy"
          title="No active race schedule"
          description="Select a saved schedule above or create a new schedule to track target races for this region."
        >
          {#snippet actions()}
            <Button
              variant="primary"
              size="sm"
              onclick={onStartNewSchedule}
            >
              New schedule
            </Button>
          {/snippet}
        </EmptyState>
      </div>
    {:else}
      <section class="setup-schedules__section">
        <div class="setup-schedules__meta-grid">
          <TextField
            id="setup-schedule-name"
            label="Name"
            placeholder="Mile G1 Core"
            readonly={!scheduleDraft.creatingNew && selectedSchedule !== null}
            value={scheduleDraft.name}
            oninput={(event) => {
              const nextName = (event.currentTarget as HTMLInputElement).value;
              onUpdateScheduleDraft((current) => ({
                ...current,
                name: nextName,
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
                style: pickStyle(next),
                dirty: true
              }))}
          />
        </div>

        <div class="setup-schedules__search-row">
          <div class="setup-schedules__search-field">
            <TextField
              id="setup-schedule-search"
              label="Search race calendar"
              hideLabel
              type="search"
              prefixIcon="search"
              placeholder="Filter races by name or grade"
              bind:value={search}
            />
          </div>
          <span class="setup-schedules__count">
            {scheduleDraft.entries.length}
            {scheduleDraft.entries.length === 1 ? 'race' : 'races'}
          </span>
        </div>

        {#if catalogError}
          <Banner
            title={catalogError}
            tone="danger"
            reportable={false}
          />
        {:else if scheduleYears.length === 0 || !programs}
          <p class="setup-schedules__muted">Loading race schedule...</p>
        {:else}
          <div class="setup-schedules__calendar">
            <RaceSchedule
              years={filteredScheduleYears}
              selectable
              {selectedKeys}
              onselect={handleCalendarSelect}
            />
          </div>
        {/if}
      </section>

      <section class="setup-schedules__section">
        <Disclosure
          id="setup-schedule-import-disclosure"
          title="Import Race History JSON"
          description="Merge races from a career export file or pasted JSON"
          icon="upload"
          compact
        >
          <div class="setup-schedules__import">
            <FileDrop
              id="setup-schedule-history-file"
              label="Import race history JSON"
              description="Drop a JSON export or choose a file"
              accept=".json,application/json"
              disabled={!programs}
              onfiles={(files) => void loadHistoryFiles(files)}
            />
            <label class="setup-schedules__textarea">
              <span>Or paste JSON</span>
              <textarea
                rows="3"
                placeholder="Paste exported career race history JSON"
                bind:value={historyText}></textarea>
            </label>
            <div class="setup-schedules__import-actions">
              <Button
                variant="secondary"
                size="sm"
                disabled={!historyText.trim() || !programs}
                onclick={() => mergeHistory(historyText)}
              >
                Import races
              </Button>
              {#if historySummary}
                <span class="setup-schedules__muted">{historySummary}</span>
              {/if}
            </div>
            {#if historyError}
              <Banner
                title={historyError}
                tone="danger"
                reportable={false}
              />
            {/if}
            {#if historyResult && historyResult.unmatched.length > 0}
              <p class="setup-schedules__muted">
                Unmatched: {historyResult.unmatched.join(', ')}
              </p>
            {/if}
          </div>
        </Disclosure>
      </section>
    {/if}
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

  {#if scheduleDraft.creatingNew || selectedSchedule}
    <RunBar
      label="Save race schedule"
      tone={scheduleDraft.dirty ? 'warn' : undefined}
      busy={saving}
    >
      {#snippet summary()}
        <strong>{scheduleDraft.name.trim() || 'New schedule'}</strong>
        <span>
          {scheduleDraft.entries.length}
          {scheduleDraft.entries.length === 1 ? 'race' : 'races'}
        </span>
        {#if scheduleDraft.dirty}
          <span class="blocked">Unsaved schedule changes</span>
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
  {/if}
</div>

<style>
  @import './career-setup-schedules.css';
</style>
