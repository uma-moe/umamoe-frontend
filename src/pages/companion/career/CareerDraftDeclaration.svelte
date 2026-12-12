<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import CharacterSelectDialog from '@/components/pickers/CharacterSelectDialog.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import type { GameRegion } from '../companion-live-state';
  import type { SupportRosterEntry } from '../companion-repository';
  import CareerPlanSurface from './CareerPlanSurface.svelte';
  import { careerDraftRepository, type CareerDraftRecommendation } from './career-draft-repository';
  import { CAREER_PLAN_STYLE_OPTIONS } from './career-plan-repository';

  interface Props {
    accountId: string;
    region: GameRegion;
    scheduleId?: string | null;
    /** Bumped when the picked schedule is saved, so the draft reloads its races. */
    scheduleRevision?: number;
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    characterOptions: CharacterPickerOption[];
    characterOptionsLoading?: boolean;
    characterName: (cardId: number) => string;
    supportCardName: (supportCardId: number) => string;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    /** The declared trainee, so the planner can scope other pickers to it. */
    traineeCardId?: number | null;
  }

  let {
    accountId,
    region,
    scheduleId = null,
    scheduleRevision = 0,
    scenarios,
    characterOptions,
    characterOptionsLoading = false,
    characterName,
    supportCardName,
    supportCards,
    roster,
    traineeCardId = $bindable(null)
  }: Props = $props();

  const STORAGE_KEY = 'uma:career-draft-declaration';

  interface Declaration {
    card_id: number;
    scenario_id: number;
    style: string;
  }

  const storedDeclaration = readDeclaration();
  let declaration = $state<Declaration | null>(storedDeclaration);
  traineeCardId = storedDeclaration?.card_id ?? null;
  let pickerOpen = $state(false);
  let draft = $state<CareerDraftRecommendation | null>(null);
  let draftError = $state('');
  let busy = $state(false);

  function readDeclaration(): Declaration | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<Declaration>;
      if (
        typeof parsed.card_id === 'number' &&
        parsed.card_id > 0 &&
        typeof parsed.scenario_id === 'number' &&
        parsed.scenario_id > 0
      ) {
        return {
          card_id: parsed.card_id,
          scenario_id: parsed.scenario_id,
          style: typeof parsed.style === 'string' ? parsed.style : 'senko'
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  function writeDeclaration(next: Declaration | null): void {
    declaration = next;
    traineeCardId = next?.card_id ?? null;
    try {
      if (next) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* Ignore storage quota errors. */
    }
  }

  $effect(() => {
    const current = declaration;
    const account = accountId;
    const draftRegion = region;
    const schedule = scheduleId;
    void scheduleRevision;
    if (!current || !account) {
      draft = null;
      return;
    }

    // A newer declaration must win over a slower response for an older one.
    let cancelled = false;
    busy = true;
    careerDraftRepository
      .getDraft({
        accountId: account,
        cardId: current.card_id,
        scenarioId: current.scenario_id,
        style: current.style,
        scheduleId: schedule ?? undefined,
        region: draftRegion
      })
      .then((result) => {
        if (cancelled) return;
        draft = result;
        draftError = '';
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        draft = null;
        draftError = reason instanceof Error ? reason.message : 'Could not load the draft plan.';
      })
      .finally(() => {
        if (!cancelled) busy = false;
      });

    return () => {
      cancelled = true;
    };
  });

  function handleCharacterPick(values: string[]): void {
    const cardId = Number(values[0]);
    pickerOpen = false;
    if (!Number.isFinite(cardId) || cardId <= 0) return;
    const scenarioId = declaration?.scenario_id ?? scenarios[0]?.id ?? 1;
    writeDeclaration({
      card_id: cardId,
      scenario_id: scenarioId,
      style: declaration?.style ?? 'senko'
    });
  }

  function handleScenarioChange(event: Event): void {
    const value = Number((event.currentTarget as HTMLSelectElement).value);
    if (!declaration || !Number.isFinite(value) || value <= 0) return;
    writeDeclaration({ ...declaration, scenario_id: value });
  }

  function handleStyleChange(event: Event): void {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (!declaration) return;
    writeDeclaration({ ...declaration, style: value });
  }

  function clearDeclaration(): void {
    writeDeclaration(null);
    draft = null;
    draftError = '';
  }
</script>

<section class="career-draft-declaration">
  <header class="career-draft-declaration__head">
    <div>
      <h3>Plan the career before it starts</h3>
      <p>
        Pick the trainee, and the recommended deck, targets and parent sparks appear while you build
        the support formation.
      </p>
    </div>
    <Button
      variant="secondary"
      size="sm"
      onclick={() => (pickerOpen = true)}
    >
      {declaration ? 'Change trainee' : 'Pick trainee'}
    </Button>
  </header>

  {#if declaration}
    <div class="career-draft-declaration__controls">
      <div class="career-draft-declaration__field">
        <span>Trainee</span>
        <span class="career-draft-declaration__value">{characterName(declaration.card_id)}</span>
      </div>
      <label>
        Scenario
        <select
          value={declaration.scenario_id}
          onchange={handleScenarioChange}
        >
          {#each scenarios as scenario (scenario.id)}
            <option value={scenario.id}>{scenario.label}</option>
          {/each}
        </select>
      </label>
      <label>
        Style
        <select
          value={declaration.style}
          onchange={handleStyleChange}
        >
          {#each CAREER_PLAN_STYLE_OPTIONS as style (style.id)}
            <option value={style.id}>{style.label}</option>
          {/each}
        </select>
      </label>
      <Button
        variant="secondary"
        size="sm"
        onclick={() => (pickerOpen = true)}
      >
        Change trainee
      </Button>
      <Button
        variant="secondary"
        size="sm"
        onclick={clearDeclaration}
      >
        Clear
      </Button>
    </div>

    {#if busy}
      <p class="career-draft-declaration__note">Loading the plan...</p>
    {:else if draft}
      <CareerPlanSurface
        {accountId}
        {region}
        {draft}
        traineeName={characterName(declaration.card_id)}
        {supportCards}
        {supportCardName}
        {roster}
      />
    {:else if draftError}
      <p class="career-draft-declaration__note">{draftError}</p>
    {/if}
  {:else}
    <p class="career-draft-declaration__note">
      Nothing is declared yet. Pick the trainee you are about to run and the plan follows.
    </p>
  {/if}
</section>

<CharacterSelectDialog
  bind:open={pickerOpen}
  label="Trainee"
  options={characterOptions}
  loading={characterOptionsLoading}
  multiple={false}
  onselect={handleCharacterPick}
/>

<style>
  @import './career-draft-declaration.css';
</style>
