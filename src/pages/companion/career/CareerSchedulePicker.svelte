<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import CareerScheduleEditor from './CareerScheduleEditor.svelte';
  import { raceScheduleRepository, type RaceScheduleRecord } from './race-schedule-repository';

  interface Props {
    accountId: string;
    cardId?: number | null;
    scheduleId: string | null;
    characterOptions: CharacterPickerOption[];
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    onsaved?: (schedule: RaceScheduleRecord) => void;
  }

  let {
    accountId,
    cardId = null,
    scheduleId = $bindable(),
    characterOptions,
    scenarios,
    onsaved
  }: Props = $props();

  type ScheduleEditorState =
    { kind: 'closed' } | { kind: 'new' } | { kind: 'edit'; schedule: RaceScheduleRecord };

  // The plan does not carry a schedule, so the browser remembers the last pick (contract D3).
  const STORAGE_KEY = 'uma:career-schedule-id';

  let schedules = $state.raw<RaceScheduleRecord[]>([]);
  let loadError = $state('');
  let listRevision = $state(0);
  let editor = $state.raw<ScheduleEditorState>({ kind: 'closed' });

  const pickedSchedule = $derived(
    schedules.find((schedule) => schedule.schedule_id === scheduleId) ?? null
  );

  function readStoredScheduleId(): string | null {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
  }

  function pickSchedule(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    scheduleId = value || null;
    try {
      if (scheduleId) localStorage.setItem(STORAGE_KEY, scheduleId);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* Ignore storage quota errors. */
    }
  }

  // Saving refreshes the list but never changes the pick, the player still chooses explicitly.
  function handleSaved(schedule: RaceScheduleRecord): void {
    editor = { kind: 'closed' };
    listRevision += 1;
    onsaved?.(schedule);
  }

  $effect(() => {
    const account = accountId;
    const scopeCardId = cardId ?? undefined;
    void listRevision;
    if (!account) {
      schedules = [];
      return;
    }

    let cancelled = false;
    raceScheduleRepository
      .list(account, { cardId: scopeCardId })
      .then((records) => {
        if (cancelled) return;
        schedules = records;
        loadError = '';
        const listed = (id: string | null) => records.some((record) => record.schedule_id === id);
        // A pick for another trainee would still shape the draft while hidden from the list.
        if (scheduleId !== null && !listed(scheduleId)) scheduleId = null;

        const stored = readStoredScheduleId();
        if (scheduleId === null && listed(stored)) scheduleId = stored;
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        schedules = [];
        loadError =
          reason instanceof Error ? reason.message : 'Could not load your race schedules.';
      });

    return () => {
      cancelled = true;
    };
  });
</script>

<div class="career-schedule-picker">
  <div class="career-schedule-picker__bar">
    <label class="career-schedule-picker__field">
      Race schedule
      <select
        value={scheduleId ?? ''}
        onchange={pickSchedule}
      >
        <option value="">No schedule picked</option>
        {#each schedules as schedule (schedule.schedule_id)}
          <option value={schedule.schedule_id}>{schedule.name}</option>
        {/each}
      </select>
    </label>
    <Button
      variant="secondary"
      size="sm"
      onclick={() => (editor = { kind: 'new' })}
    >
      New schedule
    </Button>
    {#if pickedSchedule}
      {@const schedule = pickedSchedule}
      <Button
        variant="secondary"
        size="sm"
        onclick={() => (editor = { kind: 'edit', schedule })}
      >
        Edit schedule
      </Button>
    {/if}
  </div>
  {#if loadError}
    <span class="career-schedule-picker__error">{loadError}</span>
  {/if}

  {#if editor.kind !== 'closed'}
    {#key editor.kind === 'edit' ? editor.schedule.schedule_id : 'new'}
      <CareerScheduleEditor
        {accountId}
        existing={editor.kind === 'edit' ? editor.schedule : null}
        defaultCardId={cardId}
        {characterOptions}
        {scenarios}
        onclose={() => (editor = { kind: 'closed' })}
        onsaved={handleSaved}
      />
    {/key}
  {/if}
</div>

<style>
  .career-schedule-picker {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .career-schedule-picker__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: var(--space-2);
  }

  .career-schedule-picker__field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    width: 20rem;
    max-width: 100%;
    font-size: var(--font-xs);
    color: var(--text-muted);
  }

  .career-schedule-picker select {
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--bg-tertiary);
    color: var(--text-primary);
    font-size: var(--font-sm);
  }

  .career-schedule-picker__error {
    font-size: var(--font-xs);
    color: var(--color-danger);
  }
</style>
