<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import {
    SCHEDULE_YEARS,
    importRaceHistory,
    mergeScheduleEntries,
    scheduleCatalog,
    scheduleEntryFor,
    scheduleEntryWhen,
    type RaceScheduleEntry,
    type ScheduleCatalogRace
  } from '@/lib/game-data/racing/race-schedule-import';
  import { loadRaceProgramLookup, type RaceProgramEntry } from '@/lib/game-data/racing/races';
  import { CAREER_PLAN_STYLE_OPTIONS, type CareerPlanStyle } from './career-plan-repository';
  import { raceScheduleRepository, type RaceScheduleRecord } from './race-schedule-repository';

  interface Props {
    accountId: string;
    existing?: RaceScheduleRecord | null;
    defaultCardId?: number | null;
    characterOptions: CharacterPickerOption[];
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    onclose: () => void;
    onsaved: (schedule: RaceScheduleRecord) => void;
  }

  let {
    accountId,
    existing = null,
    defaultCardId = null,
    characterOptions,
    scenarios,
    onclose,
    onsaved
  }: Props = $props();

  interface HistoryImportResult {
    added: number;
    unmatched: string[];
  }

  const seed = untrack(() => ({
    name: existing?.name ?? '',
    cardId: existing ? existing.card_id : defaultCardId,
    scenarioId: existing?.scenario_id ?? null,
    style: existing?.style ?? null,
    entries: existing?.entries ?? []
  }));

  let name = $state(seed.name);
  let cardId = $state<number | null>(seed.cardId);
  let scenarioId = $state<number | null>(seed.scenarioId);
  let style = $state<CareerPlanStyle | null>(seed.style);
  let entries = $state.raw<RaceScheduleEntry[]>(seed.entries);
  let programs = $state.raw<ReadonlyMap<number, RaceProgramEntry> | null>(null);
  let catalogError = $state('');
  let search = $state('');
  let historyText = $state('');
  let historyResult = $state<HistoryImportResult | null>(null);
  let historyError = $state('');
  let saving = $state(false);
  let error = $state('');

  const scheduledKeys = $derived(new Set(entries.map((entry) => scheduleKey(entry))));

  const catalogGroups = $derived.by(() => {
    const query = search.trim().toLowerCase();
    const races = programs ? scheduleCatalog(programs) : [];
    const matching = query ? races.filter((race) => matchesSearch(race, query)) : races;

    return SCHEDULE_YEARS.map((year) => ({
      ...year,
      races: matching.filter((race) => race.year === year.id)
    }));
  });

  const historySummary = $derived.by(() => {
    if (!historyResult) return '';

    const added = `Added ${historyResult.added} ${historyResult.added === 1 ? 'race' : 'races'}`;
    return `${added}, ${historyResult.unmatched.length} unmatched.`;
  });

  function scheduleKey(entry: Pick<RaceScheduleEntry, 'year' | 'program_id'>): string {
    return `${entry.year}:${entry.program_id}`;
  }

  function matchesSearch(race: ScheduleCatalogRace, query: string): boolean {
    const { name: raceName, shortName, grade } = race.program;
    return `${raceName} ${shortName ?? ''} ${grade}`.toLowerCase().includes(query);
  }

  function optionalId(event: Event): number | null {
    const value = Number((event.currentTarget as HTMLSelectElement).value);
    return Number.isInteger(value) && value > 0 ? value : null;
  }

  function pickStyle(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    style = CAREER_PLAN_STYLE_OPTIONS.find((option) => option.id === value)?.id ?? null;
  }

  function addRace(race: ScheduleCatalogRace): void {
    entries = mergeScheduleEntries(entries, [scheduleEntryFor(race.program, race.year)]);
  }

  function removeEntry(removed: RaceScheduleEntry): void {
    entries = entries.filter((entry) => scheduleKey(entry) !== scheduleKey(removed));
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
      const before = entries.length;
      entries = mergeScheduleEntries(entries, imported.entries);
      historyResult = { added: entries.length - before, unmatched: imported.unmatched };
    } catch (reason: unknown) {
      if (reason instanceof SyntaxError) historyError = 'That is not valid JSON.';
      else historyError = reason instanceof Error ? reason.message : 'Could not read that export.';
    }
  }

  async function loadHistoryFile(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    try {
      historyText = await file.text();
      mergeHistory(historyText);
    } catch {
      historyError = 'Could not read that file.';
    } finally {
      input.value = '';
    }
  }

  async function save(): Promise<void> {
    const scheduleName = name.trim();
    if (!scheduleName) {
      error = 'Give the schedule a name.';
      return;
    }

    saving = true;
    error = '';
    try {
      const record = await raceScheduleRepository.save(accountId, {
        name: scheduleName,
        card_id: cardId,
        scenario_id: scenarioId,
        style,
        entries,
        note: existing?.note ?? null
      });
      onsaved(record);
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not save the schedule.';
    } finally {
      saving = false;
    }
  }

  onMount(() => {
    let cancelled = false;
    loadRaceProgramLookup()
      .then((lookup) => {
        if (!cancelled) programs = lookup;
      })
      .catch((reason: unknown) => {
        if (!cancelled)
          catalogError =
            reason instanceof Error ? reason.message : 'Could not load the race catalog.';
      });

    return () => {
      cancelled = true;
    };
  });
</script>

<section class="career-schedule-editor">
  <header class="career-schedule-editor__head">
    <div>
      <h3>{existing ? 'Edit race schedule' : 'Write a race schedule'}</h3>
      <p>
        Add races for each year, or import a race history export. Saving does not pick the schedule
        for this run.
      </p>
    </div>
    <Button
      variant="secondary"
      size="sm"
      onclick={onclose}
    >
      Close
    </Button>
  </header>

  <div class="career-schedule-editor__row">
    <label>
      Name
      <input
        type="text"
        required
        readonly={existing !== null}
        title={existing ? 'The name identifies this schedule' : undefined}
        bind:value={name}
      />
    </label>
    <label>
      Trainee
      <select
        value={cardId ?? ''}
        onchange={(event) => (cardId = optionalId(event))}
      >
        <option value="">Any trainee</option>
        {#each characterOptions as option (option.id)}
          <option value={option.id}>{option.name}</option>
        {/each}
      </select>
    </label>
    <label>
      Scenario
      <select
        value={scenarioId ?? ''}
        onchange={(event) => (scenarioId = optionalId(event))}
      >
        <option value="">Any scenario</option>
        {#each scenarios as scenario (scenario.id)}
          <option value={scenario.id}>{scenario.label}</option>
        {/each}
      </select>
    </label>
    <label>
      Style
      <select
        value={style ?? ''}
        onchange={pickStyle}
      >
        <option value="">Any style</option>
        {#each CAREER_PLAN_STYLE_OPTIONS as option (option.id)}
          <option value={option.id}>{option.label}</option>
        {/each}
      </select>
    </label>
  </div>

  <fieldset class="career-schedule-editor__entries">
    <legend>Races ({entries.length})</legend>
    {#if entries.length === 0}
      <p class="career-schedule-editor__note">No races yet.</p>
    {:else}
      <ul>
        {#each entries as entry (scheduleKey(entry))}
          <li class="career-schedule-editor__race">
            <span class="career-schedule-editor__when">{scheduleEntryWhen(entry)}</span>
            <span class="career-schedule-editor__name">{entry.name}</span>
            <span class="career-schedule-editor__grade">{entry.grade}</span>
            <Button
              variant="ghost"
              size="sm"
              ariaLabel={`Remove ${entry.name}`}
              onclick={() => removeEntry(entry)}
            >
              Remove
            </Button>
          </li>
        {/each}
      </ul>
    {/if}
  </fieldset>

  <fieldset class="career-schedule-editor__catalog">
    <legend>Add from the race catalog</legend>
    <label>
      Search races
      <input
        type="search"
        placeholder="Derby, G1"
        bind:value={search}
      />
    </label>
    {#if catalogError}
      <p class="career-schedule-editor__error">{catalogError}</p>
    {:else if !programs}
      <p class="career-schedule-editor__note">Loading the race catalog.</p>
    {:else}
      <div class="career-schedule-editor__catalog-list">
        {#each catalogGroups as year (year.id)}
          <section>
            <h4>{year.label}</h4>
            {#if year.races.length === 0}
              <p class="career-schedule-editor__note">No matching races.</p>
            {:else}
              <ul>
                {#each year.races as race (race.program.programId)}
                  {@const scheduled = scheduledKeys.has(
                    scheduleKey({ year: year.value, program_id: race.program.programId })
                  )}
                  <li class="career-schedule-editor__race">
                    <span class="career-schedule-editor__when">{race.program.turnLabel}</span>
                    <span class="career-schedule-editor__name">{race.program.name}</span>
                    <span class="career-schedule-editor__grade">{race.program.grade}</span>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={scheduled}
                      ariaLabel={`Add ${race.program.name}, ${year.label}`}
                      onclick={() => addRace(race)}
                    >
                      {scheduled ? 'Added' : 'Add'}
                    </Button>
                  </li>
                {/each}
              </ul>
            {/if}
          </section>
        {/each}
      </div>
    {/if}
  </fieldset>

  <fieldset class="career-schedule-editor__history">
    <legend>Import a race history</legend>
    <label>
      Race history export
      <textarea
        rows="4"
        placeholder={'[{ "raceName": "Asahi Hai Futurity Stakes", "year": "Junior Year", "turn": "12_01" }]'}
        bind:value={historyText}></textarea>
    </label>
    <div class="career-schedule-editor__actions">
      <Button
        variant="secondary"
        size="sm"
        disabled={!historyText.trim() || !programs}
        onclick={() => mergeHistory(historyText)}
      >
        Merge pasted export
      </Button>
      <label class="career-schedule-editor__file">
        Load a file
        <input
          type="file"
          accept="application/json,.json"
          disabled={!programs}
          onchange={(event) => void loadHistoryFile(event)}
        />
      </label>
    </div>
    {#if historyError}
      <p class="career-schedule-editor__error">{historyError}</p>
    {:else if historyResult}
      <p class="career-schedule-editor__note">{historySummary}</p>
      {#if historyResult.unmatched.length > 0}
        <ul class="career-schedule-editor__unmatched">
          {#each historyResult.unmatched as label, index (index)}
            <li>{label}</li>
          {/each}
        </ul>
      {/if}
    {/if}
  </fieldset>

  {#if error}
    <p class="career-schedule-editor__error">{error}</p>
  {/if}

  <div class="career-schedule-editor__actions">
    <Button
      variant="primary"
      size="sm"
      disabled={saving}
      onclick={() => void save()}
    >
      Save schedule
    </Button>
  </div>
</section>

<style>
  @import './career-schedule-editor.css';
</style>
