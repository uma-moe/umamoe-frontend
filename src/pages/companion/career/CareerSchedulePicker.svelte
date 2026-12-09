<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import type { GameRegion } from '../companion-live-state';
  import CareerScheduleEditor from './CareerScheduleEditor.svelte';
  import type { CareerPlanVisibility } from './career-plan-repository';
  import { raceScheduleRepository, type RaceScheduleRecord } from './race-schedule-repository';

  interface Props {
    accountId: string;
    region: GameRegion;
    cardId?: number | null;
    scheduleId: string | null;
    characterOptions: CharacterPickerOption[];
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    leading?: Snippet;
    onsaved?: (schedule: RaceScheduleRecord) => void;
  }

  let {
    accountId,
    region,
    cardId = null,
    scheduleId = $bindable(),
    characterOptions,
    scenarios,
    leading,
    onsaved
  }: Props = $props();

  type ScheduleEditorState =
    | { kind: 'closed' }
    | { kind: 'new' }
    | { kind: 'edit'; schedule: RaceScheduleRecord };

  const STORAGE_KEY_PREFIX = 'uma:career-schedule-id:';

  let schedules = $state.raw<RaceScheduleRecord[]>([]);
  let loadError = $state('');
  let shareBusy = $state(false);
  let copied = $state(false);
  let listRevision = $state(0);
  let editor = $state.raw<ScheduleEditorState>({ kind: 'closed' });

  const pickedSchedule = $derived(
    schedules.find((schedule) => schedule.schedule_id === scheduleId) ?? null
  );

  const scheduleOptions = $derived([
    { value: '', label: 'No schedule' },
    ...schedules.map((schedule) => ({
      value: schedule.schedule_id,
      label: schedule.name
    }))
  ]);

  function storageKey(currentRegion: GameRegion): string {
    return `${STORAGE_KEY_PREFIX}${currentRegion}`;
  }

  function readStoredScheduleId(currentRegion: GameRegion): string | null {
    try {
      return localStorage.getItem(storageKey(currentRegion));
    } catch {
      return null;
    }
  }

  function pickSchedule(value: string): void {
    scheduleId = value || null;
    try {
      const key = storageKey(region);
      if (scheduleId) localStorage.setItem(key, scheduleId);
      else localStorage.removeItem(key);
    } catch {
      return;
    }
  }

  function handleSaved(schedule: RaceScheduleRecord): void {
    editor = { kind: 'closed' };
    listRevision += 1;
    onsaved?.(schedule);
  }

  async function toggleScheduleShare(
    schedule: RaceScheduleRecord,
    visibility: CareerPlanVisibility
  ): Promise<void> {
    if (shareBusy) return;
    shareBusy = true;
    loadError = '';
    try {
      const updated = await raceScheduleRepository.setVisibility(
        accountId,
        schedule.schedule_id,
        visibility
      );
      schedules = schedules.map((item) =>
        item.schedule_id === updated.schedule_id ? updated : item
      );
    } catch (reason: unknown) {
      loadError = reason instanceof Error ? reason.message : 'Could not update schedule sharing.';
    } finally {
      shareBusy = false;
    }
  }

  function copyScheduleLink(schedule: RaceScheduleRecord): void {
    if (!schedule.share_id) return;
    const url = new URL(
      schedule.share_path ?? `/race-schedules/${schedule.share_id}`,
      location.origin
    ).href;
    void navigator.clipboard
      ?.writeText(url)
      .then(() => {
        copied = true;
        setTimeout(() => {
          copied = false;
        }, 1800);
      })
      .catch(() => undefined);
  }

  $effect(() => {
    const account = accountId;
    const scopeRegion = region;
    const scopeCardId = cardId ?? undefined;
    void listRevision;
    if (!account) {
      schedules = [];
      return;
    }

    let cancelled = false;
    raceScheduleRepository
      .list(account, { region: scopeRegion, cardId: scopeCardId })
      .then((records) => {
        if (cancelled) return;
        schedules = records;
        loadError = '';
        const listed = (id: string | null) => records.some((record) => record.schedule_id === id);
        if (scheduleId !== null && !listed(scheduleId)) scheduleId = null;

        const stored = readStoredScheduleId(scopeRegion);
        if (scheduleId === null && listed(stored)) scheduleId = stored;
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        schedules = [];
        loadError = reason instanceof Error ? reason.message : 'Could not load race schedules.';
      });

    return () => {
      cancelled = true;
    };
  });
</script>

<div class="career-schedule-picker">
  <div class="career-schedule-picker__bar">
    {#if leading}
      <div class="career-schedule-picker__leading">
        {@render leading()}
      </div>
    {/if}
    <div class="career-schedule-picker__controls">
      <span class="career-schedule-picker__label">Schedule</span>
      <div class="career-schedule-picker__select">
        <SelectField
          id="career-schedule-select"
          label="Race schedule"
          hideLabel
          options={scheduleOptions}
          value={scheduleId ?? ''}
          onchange={pickSchedule}
        />
      </div>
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
          Edit
        </Button>
        {#if schedule.visibility !== 'private' && schedule.share_id}
          <Button
            variant="secondary"
            size="sm"
            onclick={() => copyScheduleLink(schedule)}
          >
            {copied ? 'Copied' : 'Copy link'}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={shareBusy}
            onclick={() => void toggleScheduleShare(schedule, 'private')}
          >
            Stop sharing
          </Button>
        {:else}
          <Button
            variant="ghost"
            size="sm"
            disabled={shareBusy}
            onclick={() => void toggleScheduleShare(schedule, 'unlisted')}
          >
            Share
          </Button>
        {/if}
      {/if}
    </div>
  </div>

  {#if loadError}
    <Banner
      title={loadError}
      tone="danger"
      reportable={false}
    />
  {/if}

  {#if editor.kind !== 'closed'}
    {#key editor.kind === 'edit' ? editor.schedule.schedule_id : `new:${region}`}
      <CareerScheduleEditor
        {accountId}
        {region}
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
    flex: 1 1 auto;
    min-width: 0;
  }

  .career-schedule-picker__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .career-schedule-picker__leading {
    display: flex;
    align-items: center;
    flex: none;
  }

  .career-schedule-picker__controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
    margin-left: auto;
    min-width: 0;
  }

  .career-schedule-picker__label {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--text-muted);
    white-space: nowrap;
  }

  .career-schedule-picker__select {
    width: 14rem;
    max-width: 100%;
  }

  .career-schedule-picker__select :global(.control) {
    min-height: 32px;
    height: 32px;
  }

  .career-schedule-picker :global(.ui-button--sm) {
    min-height: 32px;
    height: 32px;
    padding-block: 0;
    white-space: nowrap;
  }
</style>
