<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import CharacterSelectDialog from '@/components/pickers/CharacterSelectDialog.svelte';
  import type {
    CharacterPickerOption,
    SupportCardPickerOption
  } from '@/components/pickers/picker-types';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { GameRegion } from '../companion-live-state';
  import type { SupportRosterEntry } from '../companion-repository';
  import CareerPlanSurface from './CareerPlanSurface.svelte';
  import { careerDraftRepository, type CareerDraftRecommendation } from './career-draft-repository';
  import { CAREER_PLAN_STYLE_OPTIONS, type CareerPlanStyle } from './career-plan-repository';

  interface Props {
    accountId: string;
    region: GameRegion;
    scheduleId?: string | null;
    scheduleRevision?: number;
    scenarios: ReadonlyArray<{ id: number; label: string }>;
    characterOptions: CharacterPickerOption[];
    characterOptionsLoading?: boolean;
    characterName: (cardId: number) => string;
    supportCardName: (supportCardId: number) => string;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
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
    style: CareerPlanStyle;
  }

  function validStyle(raw: unknown): CareerPlanStyle {
    return CAREER_PLAN_STYLE_OPTIONS.find((option) => option.id === raw)?.id ?? 'senko';
  }

  const storedDeclaration = readDeclaration();
  let declaration = $state<Declaration | null>(storedDeclaration);
  traineeCardId = storedDeclaration?.card_id ?? null;
  let pickerOpen = $state(false);
  let draft = $state<CareerDraftRecommendation | null>(null);
  let draftError = $state('');
  let busy = $state(false);
  let planRevision = $state(0);

  const scenarioOptions = $derived(
    scenarios.map((scenario) => ({ value: String(scenario.id), label: scenario.label }))
  );
  const styleOptions = CAREER_PLAN_STYLE_OPTIONS.map((option) => ({
    value: option.id,
    label: option.label
  }));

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
          style: validStyle(parsed.style)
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
      return;
    }
  }

  $effect(() => {
    const current = declaration;
    const account = accountId;
    const draftRegion = region;
    const schedule = scheduleId;
    void scheduleRevision;
    void planRevision;
    if (!current || !account) {
      draft = null;
      return;
    }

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
        draftError = reason instanceof Error ? reason.message : 'Could not load the career plan.';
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

  function handleScenarioChange(nextValue: string): void {
    const value = Number(nextValue);
    if (!declaration || !Number.isFinite(value) || value <= 0) return;
    writeDeclaration({ ...declaration, scenario_id: value });
  }

  function handleStyleChange(nextValue: string): void {
    if (!declaration) return;
    writeDeclaration({ ...declaration, style: validStyle(nextValue) });
  }

  function clearDeclaration(): void {
    writeDeclaration(null);
    draft = null;
    draftError = '';
  }
</script>

<section class="career-draft-declaration">
  <header class="career-draft-declaration__head">
    <div class="career-draft-declaration__title-group">
      {#if declaration}
        <img
          class="career-draft-declaration__portrait"
          src={umaPortrait(declaration.card_id)}
          alt=""
          width="32"
          height="32"
        />
        <h3>{characterName(declaration.card_id)}</h3>
      {:else}
        <h3>Career Draft</h3>
      {/if}
    </div>

    <div class="career-draft-declaration__controls">
      {#if declaration}
        <div class="career-draft-declaration__select">
          <SelectField
            id="career-draft-scenario"
            label="Scenario"
            hideLabel
            options={scenarioOptions}
            value={String(declaration.scenario_id)}
            onchange={handleScenarioChange}
          />
        </div>
        <div class="career-draft-declaration__select career-draft-declaration__select--style">
          <SelectField
            id="career-draft-style"
            label="Style"
            hideLabel
            options={styleOptions}
            value={declaration.style}
            onchange={handleStyleChange}
          />
        </div>
      {/if}
      <Button
        variant={declaration ? 'secondary' : 'primary'}
        size="sm"
        onclick={() => (pickerOpen = true)}
      >
        {declaration ? 'Change trainee' : 'Pick trainee'}
      </Button>
      {#if declaration}
        <Button
          variant="ghost"
          size="sm"
          onclick={clearDeclaration}
        >
          Clear
        </Button>
      {/if}
    </div>
  </header>

  {#if declaration}
    {#if busy && !draft}
      <Spinner
        centered
        minHeight="120px"
        label="Loading career plan"
      />
    {:else if draft}
      {#key `${accountId}:${region}:${declaration.card_id}:${declaration.scenario_id}:${declaration.style}:${draft.plan_id ?? 'none'}`}
        <CareerPlanSurface
          {accountId}
          {region}
          {draft}
          traineeName={characterName(declaration.card_id)}
          {supportCards}
          {supportCardName}
          {roster}
          onchanged={() => (planRevision += 1)}
        />
      {/key}
    {:else if draftError}
      <Banner
        title={draftError}
        tone="danger"
        reportable={false}
      />
    {/if}
  {:else}
    <EmptyState
      icon="user"
      title="No trainee selected"
      description="Choose a trainee to load or write a deck, stat targets, skills, and parent spark plan."
    >
      {#snippet actions()}
        <Button
          variant="primary"
          size="sm"
          onclick={() => (pickerOpen = true)}
        >
          Pick trainee
        </Button>
      {/snippet}
    </EmptyState>
  {/if}
</section>

<CharacterSelectDialog
  placement="top"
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
