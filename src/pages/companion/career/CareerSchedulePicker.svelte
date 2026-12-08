<script lang="ts">
  import { raceScheduleRepository, type RaceScheduleRecord } from './race-schedule-repository';

  interface Props {
    accountId: string;
    cardId?: number | null;
    scheduleId: string | null;
  }

  let { accountId, cardId = null, scheduleId = $bindable() }: Props = $props();

  // The plan does not carry a schedule, so the browser remembers the last pick (contract D3).
  const STORAGE_KEY = 'uma:career-schedule-id';

  let schedules = $state.raw<RaceScheduleRecord[]>([]);
  let loadError = $state('');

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

  $effect(() => {
    const account = accountId;
    const scopeCardId = cardId ?? undefined;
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
        const stored = readStoredScheduleId();
        if (scheduleId === null && records.some((record) => record.schedule_id === stored)) {
          scheduleId = stored;
        }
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

<label class="career-schedule-picker">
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
  {#if loadError}
    <span class="career-schedule-picker__error">{loadError}</span>
  {/if}
</label>

<style>
  .career-schedule-picker {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    max-width: 20rem;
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
    color: var(--color-danger);
  }
</style>
