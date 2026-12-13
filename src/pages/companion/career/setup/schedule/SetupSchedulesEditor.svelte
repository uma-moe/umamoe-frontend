<script lang="ts">
  import { tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import FileDrop from '@/components/controls/FileDrop.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField, { type SelectOption } from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import ToggleButton from '@/components/controls/ToggleButton.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import type { RaceScheduleYear } from '@/components/game/race-types';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import {
    runningStyleBadge,
    scenarioLogo,
    type RunningStyleBadge
  } from '@/lib/game-assets/art-links';
  import {
    MONTH_LABELS,
    SCHEDULE_YEARS,
    importRaceHistory,
    mergeScheduleEntries,
    resolveScheduleEntries,
    scheduleEntryWhen,
    type RaceScheduleEntry
  } from '@/lib/game-data/racing/race-schedule-import';
  import type { RaceProgramEntry } from '@/lib/game-data/racing/races';
  import type { LiveRaceSchedule } from '../../live-race-reservations';
  import { CAREER_PLAN_STYLE_OPTIONS, type CareerPlanStyle } from '../../career-plan-repository';
  import {
    SCHEDULE_ROUTE_PRESETS,
    resolveScheduleRoutePreset,
    scheduleSelectedKeys,
    toggleCalendarScheduleEntry
  } from '../career-setup-state';
  import SetupPresetField from '../library/SetupPresetField.svelte';
  import type { SetupScheduleData, SetupScheduleRecord } from '../setup-library';
  import type { ParentG1ScheduleSummary } from '../setup-coverage';
  import type { TraineeGoals } from '../trainee-goals';
  import CareerRaceRow from './CareerRaceRow.svelte';
  import {
    availableRaces,
    parentRaceEntries,
    planAdditions,
    programDetails,
    raceAgenda
  } from './race-agenda';

  interface Props {
    name: string;
    data: SetupScheduleData;
    goals: TraineeGoals;
    gameSchedules?: readonly LiveRaceSchedule[];
    scenarios: ReadonlyArray<{ id: number; label: string; image?: string }>;
    programs: ReadonlyMap<number, RaceProgramEntry> | null;
    scheduleYears: RaceScheduleYear[];
    catalogError?: string;
    isCustomOverride?: boolean;
    schedulePresets?: readonly SetupScheduleRecord[];
    activeSchedulePresetId?: string | null;
    parentG1Summary?: ParentG1ScheduleSummary | null;
    onSelectSchedulePreset?: (presetId: string | null) => void;
    onSaveSchedulePreset?: () => void;
    onChange: (updater: (current: SetupScheduleData) => SetupScheduleData) => void;
  }

  let {
    name,
    data,
    goals,
    gameSchedules = [],
    scenarios,
    programs,
    scheduleYears,
    catalogError = '',
    isCustomOverride = false,
    schedulePresets = [],
    activeSchedulePresetId = null,
    parentG1Summary = null,
    onSelectSchedulePreset,
    onSaveSchedulePreset,
    onChange
  }: Props = $props();

  type RaceChoice = ReturnType<typeof availableRaces>[number];
  type AdditionPlan = ReturnType<typeof planAdditions>;
  type RaceSwap = {
    slotId: string;
    programId: number;
    previous: RaceScheduleEntry[];
  };

  const pageSize = 12;
  const gradeOptions = ['All', 'G1', 'G2', 'G3'].map((label) => ({ value: label, label }));
  const yearOptions = [
    { value: 'all', label: 'All' },
    ...SCHEDULE_YEARS.map((year) => ({ value: year.id, label: year.shortLabel }))
  ];
  const monthOptions = [
    { value: 'all', label: 'All months' },
    ...MONTH_LABELS.map((label, index) => ({ value: String(index + 1), label }))
  ];

  const STYLE_BADGE_MAP: Record<CareerPlanStyle, RunningStyleBadge> = {
    nige: 'front',
    senko: 'pace',
    sashi: 'late',
    oikomi: 'end'
  };

  let searchRow = $state<HTMLDivElement>();
  let headerHeight = $state(0);
  let scheduleList = $state<HTMLOListElement>();
  let fullAgenda = $state<HTMLDivElement>();
  let lastSwap = $state.raw<RaceSwap | null>(null);
  let editorWidth = $state(0);
  let search = $state('');
  let browseOpen = $state(false);
  let includeGoals = $state(true);
  let resultLimit = $state(pageSize);
  let grade = $state('All');
  let yearFilter = $state('all');
  let month = $state('all');
  let gameDeck = $state('0');
  let gameOpen = $state(false);
  let notice = $state('');
  let historyText = $state('');
  let historyNotice = $state('');
  let historyError = $state('');

  const scenarioSelectOptions = $derived<SelectOption[]>([
    { value: '', label: 'Any scenario' },
    ...scenarios.map((scenario) => ({
      value: String(scenario.id),
      label: scenario.label,
      image: scenario.image ?? scenarioLogo(scenario.id)
    }))
  ]);

  const styleSelectOptions: SelectOption[] = [
    { value: '', label: 'Any style' },
    ...CAREER_PLAN_STYLE_OPTIONS.map((option) => ({
      value: option.id,
      label: option.label,
      image: runningStyleBadge(STYLE_BADGE_MAP[option.id])
    }))
  ];

  const landscapeWindow = new MediaQuery('(min-aspect-ratio: 6/5)');
  const wide = $derived(editorWidth >= 860 && landscapeWindow.current && scheduleYears.length > 0);
  const inlineTools = $derived(editorWidth >= 380 && !wide && scheduleYears.length > 0);
  const showPicker = $derived(wide || browseOpen);
  const dockedPicker = $derived(!wide && browseOpen);
  const presetOptions = $derived(
    schedulePresets.map((item) => ({ value: item.id, label: item.name }))
  );
  const agenda = $derived(raceAgenda(goals.days, data.entries, programs));
  const compactYears = $derived(
    includeGoals
      ? agenda.years
      : agenda.years.map((year) => ({
          ...year,
          items: year.items.filter((item) => item.kind === 'added')
        }))
  );
  const selected = $derived(new Set(scheduleSelectedKeys(data.entries, programs)));
  const catalog = $derived(
    availableRaces(parentG1Summary?.annotatedYears ?? scheduleYears, programs)
  );
  const matches = $derived.by(() => {
    const terms = search.trim().toLowerCase().split(/\s+/);
    return catalog.filter((item) => {
      if (yearFilter !== 'all' && item.yearId !== yearFilter) return false;
      if (month !== 'all' && item.program?.month !== Number(month)) return false;
      if (grade !== 'All' && item.race.grade !== grade) return false;
      return terms.every((term) => item.description.includes(term));
    });
  });
  const remaining = $derived(matches.length - resultLimit);

  const routes = $derived(
    SCHEDULE_ROUTE_PRESETS.map((preset) => ({
      ...preset,
      ...planAdditions(agenda, resolveScheduleRoutePreset(preset, programs))
    }))
  );
  const routeMenuItems = $derived<MenuItem[]>(
    routes.map((route) => ({
      id: route.id,
      label: route.label,
      description: additionSummary(route),
      checked: route.included === route.targets.length,
      disabled: !route.additions.length
    }))
  );
  const parentPlan = $derived(
    planAdditions(
      agenda,
      parentRaceEntries(parentG1Summary?.missingRecommendations ?? [], programs)
    )
  );
  const gameOptions = $derived(
    gameSchedules.map(({ deck }) => ({
      value: String(deck),
      label: deck === 0 ? 'Active career' : 'Schedule ' + deck
    }))
  );
  const gameSource = $derived(
    gameSchedules.find((source) => String(source.deck) === gameDeck) ?? gameSchedules[0]
  );
  const gamePlan = $derived(
    gameSource && programs
      ? planAdditions(agenda, resolveScheduleEntries(gameSource.races, programs))
      : null
  );

  function additionSummary(plan: AdditionPlan) {
    const parts: string[] = [];
    if (plan.additions.length) parts.push(plan.additions.length + ' to add');
    if (plan.included) parts.push(plan.included + ' on schedule');
    if (plan.conflicts) parts.push(plan.conflicts + ' blocked');
    if (plan.unavailable) parts.push(plan.unavailable + ' unmatched');
    return parts.join(', ') || 'No matching races';
  }

  function addRaces(plan: AdditionPlan) {
    if (!plan.additions.length) return;

    onChange((current) => ({
      ...current,
      entries: mergeScheduleEntries(current.entries, plan.additions)
    }));
    const count = plan.additions.length;
    notice = count === 1 ? 'Added ' + plan.additions[0]?.name + '.' : 'Added ' + count + ' races.';
    if (plan.conflicts) {
      const dates = plan.conflicts === 1 ? 'date' : 'dates';
      notice += ` Skipped ${plan.conflicts} occupied ${dates}.`;
    }
  }

  function addRoute(id: string) {
    const route = routes.find((option) => option.id === id);
    if (route) addRaces(route);
  }

  function importGameRaces() {
    if (!gamePlan) return;
    addRaces(gamePlan);
    gameOpen = false;
  }

  function selectPreset(id: string | null) {
    notice = '';
    lastSwap = null;
    onSelectSchedulePreset?.(id);
  }

  function updateFilter(field: 'year' | 'month' | 'grade', value: string) {
    if (field === 'year') yearFilter = value;
    if (field === 'month') month = value;
    if (field === 'grade') grade = value;
    resultLimit = pageSize;
  }

  function resetFilters() {
    search = '';
    yearFilter = 'all';
    month = 'all';
    grade = 'All';
    resultLimit = pageSize;
  }

  function closePicker() {
    browseOpen = false;
    resetFilters();
  }

  async function revealScheduledRace(slotId?: string) {
    await tick();
    const list = wide ? fullAgenda : scheduleList;
    if (!list || (wide && !slotId)) return;

    // Keep the search results under the pointer when revealing a new race.
    const target = slotId
      ? list.querySelector<HTMLElement>(`[data-race-slot="${slotId}"]`)
      : list.querySelector<HTMLElement>('[data-race-slot]');
    if (!target) return;

    const row = target.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (row.top < bounds.top) {
      list.scrollTop += row.top - bounds.top;
    } else if (row.bottom > bounds.bottom) {
      list.scrollTop += row.bottom - bounds.bottom;
    }
  }

  async function browseYear(year: string) {
    resetFilters();
    yearFilter = year;
    gameOpen = false;
    browseOpen = true;
    await revealScheduledRace();
    if (!searchRow) return;

    if (window.matchMedia('(pointer: fine)').matches) {
      searchRow.querySelector('input')?.focus({ preventScroll: true });
    } else {
      searchRow.focus({ preventScroll: true });
    }

    searchRow.scrollIntoView?.({ block: 'nearest' });
  }

  async function searchRaces(event: Event) {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;

    gameOpen = false;
    search = event.currentTarget.value;
    resultLimit = pageSize;
    if (showPicker) return;

    browseOpen = true;
    await revealScheduledRace();
  }

  function removeEntry(entry: RaceScheduleEntry) {
    notice = '';
    lastSwap = null;
    onChange((current) => ({
      ...current,
      entries: current.entries.filter(
        (race) => race.year !== entry.year || race.program_id !== entry.program_id
      )
    }));
  }

  async function undoSwap(swap: RaceSwap) {
    const currentRace = agenda.planned.get(swap.slotId)?.[0];
    if (currentRace?.program_id !== swap.programId) return;

    const otherRaces = data.entries.filter((entry) => entry !== currentRace);
    onChange((current) => ({
      ...current,
      entries: mergeScheduleEntries(otherRaces, swap.previous)
    }));
    lastSwap = null;
    await revealScheduledRace(swap.slotId);
  }

  async function toggleRace(item: RaceChoice) {
    if (!item.program) return;

    const removing = selected.has(item.key);
    if (!removing && agenda.required.has(item.slotId)) return;

    const replaced = removing ? undefined : agenda.planned.get(item.slotId);
    const entries = replaced
      ? data.entries.filter((entry) => !replaced.includes(entry))
      : data.entries;
    const updated = toggleCalendarScheduleEntry(
      entries,
      item.race,
      item.slotId,
      item.yearId,
      programs
    );
    onChange((current) => ({ ...current, entries: updated }));
    lastSwap = replaced
      ? { slotId: item.slotId, programId: item.program.programId, previous: replaced }
      : null;
    notice = '';
    if (!removing) await revealScheduledRace(item.slotId);
  }

  function parseOptionalId(value: string): number | null {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }

  function clearRaces(): void {
    notice = '';
    lastSwap = null;
    onChange((current) => ({ ...current, entries: [] }));
  }

  function exportScheduleJson(): void {
    const payload = data.entries.map((entry) => ({
      year: SCHEDULE_YEARS.find((item) => item.value === entry.year)?.label ?? entry.year,
      turn: entry.turn,
      raceName: entry.name,
      grade: entry.grade
    }));
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${(name || 'schedule').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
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
      const plan = planAdditions(agenda, imported.entries);
      addRaces(plan);
      const unmatched = plan.unavailable + imported.unmatched.length;
      historyNotice =
        'Added ' +
        plan.additions.length +
        ', skipped ' +
        (plan.included + plan.conflicts) +
        ' occupied dates, ' +
        unmatched +
        ' unmatched.';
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

{#snippet undoAction(entry: RaceScheduleEntry, slotId: string)}
  {@const swap = lastSwap}
  {#if swap && swap.slotId === slotId && swap.programId === entry.program_id}
    <Button
      size="sm"
      variant="secondary"
      title={'Restore ' + swap.previous.map((race) => race.name).join(', ')}
      onclick={() => undoSwap(swap)}
    >
      Undo
    </Button>
  {/if}
{/snippet}

{#snippet removeRace(entry: RaceScheduleEntry)}
  <IconButton
    icon="close"
    size="sm"
    label={'Remove ' +
      entry.name +
      ' from ' +
      SCHEDULE_YEARS.find((item) => item.value === entry.year)?.label}
    title="Remove race"
    onclick={() => removeEntry(entry)}
  />
{/snippet}

{#snippet compactAgenda()}
  {#if data.entries.length || (includeGoals && goals.days.length)}
    <ol
      class="live-plan"
      aria-label="Career schedule by date"
      bind:this={scheduleList}
    >
      {#each compactYears as year (year.id)}
        {#each year.items as item}
          <li
            class={year.id}
            class:planned={item.kind === 'added'}
            data-race-slot={item.kind === 'added' ? item.slotId : undefined}
          >
            <span class="live-year">{year.shortLabel}</span>
            <span class="date">{item.date}</span>
            {#if item.kind === 'goal'}
              {@const title = item.day.choices.map((goal) => goal.name).join(' or ')}
              <span
                class="live-name"
                {title}
              >
                {title}
              </span>
              <span class="fixed-goal">
                <Icon
                  name="flag"
                  size={13}
                />
                <span>Goal</span>
              </span>
            {:else}
              <strong
                class="live-name"
                title={item.entry.name}
              >
                <b class={'grade ' + item.entry.grade}>{item.entry.grade}</b>
                {item.entry.name}
              </strong>
              <span class="live-actions">
                {@render undoAction(item.entry, item.slotId)}
                {@render removeRace(item.entry)}
              </span>
            {/if}
          </li>
        {/each}
      {/each}
      {#each agenda.undated as entry}
        <li class="planned">
          <span class="unknown">Unknown date</span>
          <strong
            class="live-name"
            title={entry.name}
          >
            {entry.name}
          </strong>
          {@render removeRace(entry)}
        </li>
      {/each}
    </ol>
  {/if}
{/snippet}

{#snippet scheduleCounts()}
  <div
    class="totals"
    aria-live="polite"
  >
    {#if goals.days.length}
      <span>
        <Icon
          name="flag"
          size={14}
        />{goals.days.length}
        {goals.days.length === 1 ? 'goal' : 'goals'}
      </span>
    {/if}
    <span>
      <Icon
        name="calendar"
        size={14}
      />{data.entries.length} added
    </span>
  </div>
{/snippet}

{#snippet scheduleTools()}
  <div class="tools">
    {#if gamePlan}
      <Button
        size="sm"
        variant="secondary"
        icon="gamepad"
        ariaLabel="In-game schedules"
        ariaExpanded={gameOpen}
        onclick={() => (gameOpen = !gameOpen)}
      >
        From game
        {#if gamePlan.additions.length}
          <strong class="new-races">+{gamePlan.additions.length}</strong>
        {/if}
      </Button>
    {/if}
    <Menu
      label={editorWidth < 548 ? 'Routes' : 'Quick routes'}
      ariaLabel="Add quick race route"
      menuLabel="Add a race route"
      items={routeMenuItems}
      onselect={addRoute}
    />
  </div>
{/snippet}

{#snippet plan()}
  <div
    class="agenda"
    bind:this={fullAgenda}
  >
    {#if !inlineTools}
      <div class="summary">
        {@render scheduleCounts()}

        {@render scheduleTools()}
      </div>
    {/if}
    {#if gameOpen && gameSource && gamePlan}
      <div
        class="suggestions game"
        role="group"
        aria-label="Game races"
      >
        <div class="source">
          {#if gameOptions.length > 1}
            <SelectField
              id="game-race-schedule"
              label="In-game schedule"
              hideLabel
              options={gameOptions}
              value={String(gameSource.deck)}
              onchange={(value) => (gameDeck = value)}
            />
          {:else}
            <span>{gameOptions[0]?.label}</span>
          {/if}
          <span>{additionSummary(gamePlan)}</span>
        </div>
        {#if gamePlan.additions.length}
          <Button
            size="sm"
            variant="secondary"
            icon="add"
            onclick={importGameRaces}
          >
            Add from game
          </Button>
          <div class="game-preview">
            {#each gamePlan.additions as entry}
              <span>
                {scheduleEntryWhen(entry)}
                <strong>{entry.name}</strong>
              </span>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    {#if parentG1Summary && parentG1Summary.totalCount > 0}
      <div class="suggestions">
        <div class="source">
          <strong>Parents' G1s</strong>
          <span>{parentG1Summary.coveredCount}/{parentG1Summary.totalCount} scheduled</span>
          <span class="gain">
            +{parentG1Summary.coveredAffinity} / +{parentG1Summary.maxAffinity} affinity
          </span>
          {#if parentPlan.conflicts}
            <span>{parentPlan.conflicts} blocked</span>
          {/if}
        </div>
        {#if parentPlan.additions.length}
          <Button
            variant="secondary"
            size="sm"
            icon="add"
            onclick={() => addRaces(parentPlan)}
          >
            Add {parentPlan.additions.length}
            {parentPlan.additions.length === 1 ? 'G1' : 'G1s'}
          </Button>
        {/if}
      </div>
    {/if}

    <span
      class="sr-only"
      role="status"
    >
      {notice}
    </span>

    <div
      class="years"
      role="group"
      aria-label="Career schedule by date"
    >
      {#each agenda.years as year (year.id)}
        <section
          class="year {year.id}"
          aria-label={year.label}
        >
          <div class="year-heading">
            <div class="year-title">
              <h4>{year.label}</h4>
              <IconButton
                icon="add"
                size="sm"
                label={'Add race in ' + year.label}
                title={'Add race in ' + year.label}
                disabled={!programs || !scheduleYears.length}
                onclick={() => browseYear(year.id)}
              />
            </div>
            {#if year.id === 'junior' && (goals.days.length || data.entries.length)}
              <span class="heading-course">Course</span>
              <span
                class="heading-fans"
                title="Fans required to enter"
              >
                Fans
              </span>
              <span class="heading-goal">Goal</span>
            {/if}
          </div>
          {#if year.items.length}
            <ol>
              {#each year.items as item}
                <li data-race-slot={item.kind === 'added' ? item.slotId : undefined}>
                  <span class="date">{item.date}</span>
                  {#if item.kind === 'goal'}
                    <CareerRaceRow
                      kind="goal"
                      day={item.day}
                    />
                  {:else}
                    {@const required = agenda.required.get(item.slotId)}
                    {@const sameDate = agenda.planned.get(item.slotId)}
                    {#snippet remove()}
                      {@render removeRace(item.entry)}
                    {/snippet}
                    <div class="added">
                      <CareerRaceRow
                        kind="added"
                        race={item.program
                          ? { ...item.program, ...programDetails(item.program) }
                          : { name: item.entry.name, grade: null }}
                        action={remove}
                      />
                      {@render undoAction(item.entry, item.slotId)}
                      {#if required}
                        <span class="conflict">Goal date reserved for {required.join(' or ')}</span>
                      {:else if sameDate && sameDate.length > 1}
                        <span class="conflict">Choose one race for this date</span>
                      {/if}
                    </div>
                  {/if}
                </li>
              {/each}
            </ol>
          {/if}
        </section>
      {/each}
      {#if agenda.undated.length}
        <h4>Unknown dates</h4>
        {#each agenda.undated as entry}
          <div class="feedback">{entry.name}{@render removeRace(entry)}</div>
        {/each}
      {/if}
    </div>
  </div>
{/snippet}

{#snippet choice(item: RaceChoice)}
  {@const picked = selected.has(item.key)}
  {@const goal = !picked && agenda.required.get(item.slotId)}
  {@const swap = !picked && !goal && agenda.planned.get(item.slotId)}
  {@const blocked = Boolean(goal || !item.program)}
  {@const race = item.race}
  <Button
    size="sm"
    variant="ghost"
    ariaPressed={picked}
    disabled={blocked}
    onclick={() => toggleRace(item)}
  >
    <span class="result">
      {#if race.image}
        <img
          src={race.image}
          width="52"
          height="26"
          alt=""
          loading="lazy"
          onerror={(event) => event.currentTarget.setAttribute('hidden', '')}
        />
      {/if}
      <span class="result-copy">
        <strong>
          <b class={'grade ' + race.grade}>{race.grade}</b>
          {race.name}
        </strong>
        <span class="details">
          <span>{item.yearLabel} {item.date}</span>
          {#if item.details?.course}<span>{item.details.course}</span>{/if}
          {#if item.details?.needFans}
            <span title="Fans required">
              <Icon
                name="users"
                size={12}
              />{item.details.needFans.toLocaleString('en-US')}
              <span class="sr-only">fans required</span>
            </span>
          {/if}
          {#if item.program?.fanCount}
            <span>+{item.program.fanCount.toLocaleString('en-US')} fans</span>
          {/if}
          {#if item.program?.fillyOnly}<span>Fillies only</span>{/if}
          {#if item.program?.hasG1Spark}<span>G1 spark</span>{/if}
          {#if race.affinityGain}<span class="gain">+{race.affinityGain} affinity</span>{/if}
        </span>
        {#if goal}
          <span>
            {goal.includes(race.name) ? 'Career goal' : 'Reserved for ' + goal.join(' or ')}
          </span>
        {:else if !item.program}
          <span>Unavailable in this catalog</span>
        {:else if swap}
          <span class="conflict">Replace {swap.map((entry) => entry.name).join(', ')}</span>
        {/if}
      </span>
      {#if blocked}
        <Icon
          name="flag"
          size={15}
        />
      {:else if picked}
        <Icon
          name="check"
          size={17}
        />
        <span class="sr-only">Remove from schedule</span>
      {:else if swap}
        <Icon
          name="swap"
          size={17}
        />
      {:else}
        <Icon
          name="add"
          size={17}
        />
        <span class="sr-only">Add to schedule</span>
      {/if}
    </span>
  </Button>
{/snippet}

<div
  class="setup-sheet setup-sheet--step"
  bind:clientWidth={editorWidth}
>
  <section class="setup-form-section setup-form-section--step">
    <div
      class="schedule-head"
      class:docked={dockedPicker}
      bind:clientHeight={headerHeight}
    >
      {#if dockedPicker}
        <h3>{editorWidth < 320 ? 'Races' : 'Race schedule'}</h3>
        <span
          class="count"
          aria-live="polite"
        >
          {data.entries.length} added
        </span>
        {#if goals.days.length}
          <ToggleButton
            size="sm"
            icon="flag"
            label={goals.days.length + (goals.days.length === 1 ? ' goal' : ' goals')}
            ariaLabel="Show career goals"
            pressed={includeGoals}
            onclick={() => (includeGoals = !includeGoals)}
          />
        {/if}
        <Button
          size="sm"
          icon="check"
          onclick={closePicker}
        >
          Done
        </Button>
        {@render compactAgenda()}
      {:else}
        <h3>Race schedule</h3>
        {#if inlineTools}
          {@render scheduleCounts()}
        {/if}
        <div class="schedule-actions">
          {#if onSelectSchedulePreset}
            {#if schedulePresets.length || activeSchedulePresetId || isCustomOverride}
              <div class="schedule-preset">
                <SetupPresetField
                  id="cw-schedule-preset-select"
                  label="Schedule preset"
                  emptyLabel="Load schedule..."
                  customLabel="Custom"
                  custom={isCustomOverride}
                  presetId={activeSchedulePresetId}
                  options={presetOptions}
                  onselect={selectPreset}
                />
              </div>
            {/if}
            {#if onSaveSchedulePreset && data.entries.length > 0}
              {#if editorWidth < 588}
                <IconButton
                  size="sm"
                  label="Save preset"
                  title="Save preset"
                  icon="save"
                  onclick={onSaveSchedulePreset}
                />
              {:else}
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={onSaveSchedulePreset}
                >
                  Save preset
                </Button>
              {/if}
            {/if}
          {/if}
          <div class="setup-popover-wrap setup-popover-wrap--wide schedule-options">
            <InspectPopover
              label="Schedule details and JSON import"
              align="end"
            >
              {#snippet trigger()}
                <span
                  class="setup-popover-trigger"
                  title="Schedule options"
                >
                  <Icon
                    name="tune"
                    size={15}
                  />
                </span>
              {/snippet}
              {#snippet children()}
                <div class="setup-popover-panel setup-popover-panel--wide">
                  <header>
                    <h4>Schedule options</h4>
                    {#if data.entries.length}
                      <Button
                        variant="ghost"
                        size="sm"
                        onclick={clearRaces}
                        ariaLabel="Clear races"
                      >
                        Clear
                        <span class="action-context">&nbsp;races</span>
                      </Button>
                    {/if}
                  </header>
                  <div class="setup-popover-grid">
                    <SelectField
                      id="schedule-filter-scenario"
                      label="Scenario"
                      options={scenarioSelectOptions}
                      value={data.scenarioId ? String(data.scenarioId) : ''}
                      onchange={(next) =>
                        onChange((current) => ({ ...current, scenarioId: parseOptionalId(next) }))}
                    />
                    <SelectField
                      id="schedule-filter-style"
                      label="Running style"
                      options={styleSelectOptions}
                      value={data.style ?? ''}
                      onchange={(next) => {
                        const matched =
                          CAREER_PLAN_STYLE_OPTIONS.find((opt) => opt.id === next)?.id ?? null;
                        onChange((current) => ({
                          ...current,
                          style: matched
                        }));
                      }}
                    />
                  </div>
                  <div class="setup-popover-group">
                    <span class="setup-popover-label">Import / Export JSON</span>
                    <FileDrop
                      id="schedule-import-file"
                      accept=".json,application/json"
                      label="Drop or select a race JSON file"
                      description="Matches races by name, year, and turn"
                      onfiles={(files) => void loadHistoryFiles(files)}
                    />
                    <textarea
                      class="schedule-textarea"
                      rows="3"
                      aria-label="Race history JSON"
                      placeholder="Paste exported JSON here"
                      bind:value={historyText}></textarea>
                    <div class="setup-code-row">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={!historyText.trim() || !programs}
                        onclick={() => mergeHistory(historyText)}
                      >
                        Merge pasted
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon="download"
                        disabled={data.entries.length === 0}
                        onclick={exportScheduleJson}
                      >
                        Export JSON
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
                </div>
              {/snippet}
            </InspectPopover>
          </div>
        </div>
      {/if}
    </div>
    {#if catalogError}
      <Banner
        title={catalogError}
        tone="danger"
        reportable={false}
      />
    {:else if !scheduleYears.length}
      <span class="setup-empty-cell">Loading race catalog...</span>
    {/if}

    <div
      class="workspace"
      class:wide
      style:--schedule-offset={dockedPicker ? headerHeight + 'px' : '0px'}
    >
      <div class="finder">
        {#if scheduleYears.length}
          <div
            class="search"
            bind:this={searchRow}
            tabindex="-1"
          >
            <TextField
              id="schedule-race-search"
              label="Search and add race"
              hideLabel
              type="search"
              prefixIcon="search"
              placeholder="Search races"
              value={search}
              oninput={searchRaces}
            />
            {#if !showPicker}
              {#if inlineTools}
                {@render scheduleTools()}
              {/if}
              <Button
                size="sm"
                variant="secondary"
                icon="add"
                ariaLabel="Browse races"
                onclick={() => browseYear('all')}
              >
                {editorWidth < 522 ? 'Browse' : 'Browse races'}
              </Button>
            {:else}
              <span
                class="count"
                aria-live="polite"
              >
                {matches.length}
                {matches.length === 1 ? 'match' : 'matches'}
              </span>
            {/if}
          </div>
          {#if showPicker}
            <div class="filters">
              <SegmentedControl
                compact
                label="Filter races by year"
                options={yearOptions}
                value={yearFilter}
                onchange={(value) => updateFilter('year', value)}
              />
              <div class="details-filter">
                <SelectField
                  id="schedule-month"
                  label="Filter races by month"
                  prefixIcon="calendar"
                  hideLabel
                  options={monthOptions}
                  value={month}
                  onchange={(value) => updateFilter('month', value)}
                />
                <SegmentedControl
                  compact
                  label="Filter races by grade"
                  options={gradeOptions}
                  value={grade}
                  onchange={(value) => updateFilter('grade', value)}
                />
              </div>
            </div>
            <div
              class="results"
              role="group"
              aria-label="Matching races"
            >
              {#each matches.slice(0, resultLimit) as item (item.key)}
                {@render choice(item)}
              {:else}
                <div class="feedback">
                  No matching races
                  <Button
                    size="sm"
                    variant="secondary"
                    onclick={resetFilters}
                  >
                    Reset filters
                  </Button>
                </div>
              {/each}
            </div>

            <div class="list-actions">
              {#if remaining > 0}
                <Button
                  size="sm"
                  variant="secondary"
                  onclick={() => (resultLimit += pageSize)}
                >
                  Show {Math.min(remaining, pageSize)} more {remaining === 1 ? 'race' : 'races'}
                </Button>
              {/if}
              {#if resultLimit > pageSize}
                <Button
                  size="sm"
                  variant="ghost"
                  onclick={() => (resultLimit = pageSize)}
                >
                  Show less
                </Button>
              {/if}
              {#if !wide && matches.length > 4}
                <Button
                  size="sm"
                  variant="ghost"
                  onclick={closePicker}
                >
                  View schedule
                </Button>
              {/if}
            </div>
          {/if}
        {/if}
      </div>
      {#if wide || !showPicker}
        {@render plan()}
      {/if}
    </div>
  </section>
</div>

<style>
  @import './setup-schedules-editor.css';
</style>
