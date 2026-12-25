<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Icon from '@/components/Icon.svelte';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { normalizeRegion, type GameRegion } from '../../companion-live-state';
  import CareerPresets, {
    type CareerPresets as SavedSelections
  } from './library/CareerPresets.svelte';
  import SkillSources from './coverage/SkillSources.svelte';
  import { planSkillSources } from './setup-coverage';
  import RunPriorities from './RunPriorities.svelte';
  import SetupScenarioStep from './SetupScenarioStep.svelte';
  import { availableRunName, type RunPriorities as Priorities } from './run-priorities';
  import {
    createEmptyUmaRecord,
    resolveSlot,
    type PreCareerPinState,
    type SetupStepId,
    type SetupLibraryState,
    type SetupSkillListRecord,
    type SetupUmaRecord
  } from './setup-library';

  interface Props {
    region: GameRegion;
    scenarios: ReadonlyArray<{ id: number; label: string; image?: string }>;
    library: SetupLibraryState;
    lists: SetupSkillListRecord[];
    catalog: ReadonlyMap<number, SkillData> | null;
    pinState: PreCareerPinState;
    supportCardName: (id: number) => string;
    localSupportHints: ReadonlyMap<number, number[]> | null;
    localSupportEvents: ReadonlyMap<number, number[]> | null;
    liveCardId?: number | null;
    liveScenarioId?: number | null;
    onCustomize?: (plan: SetupUmaRecord, step: SetupStepId) => void;
    onUse?: (plan: SetupUmaRecord) => void;
    onCancel?: () => void;
  }

  let {
    region,
    scenarios,
    library,
    lists,
    catalog,
    pinState,
    localSupportHints,
    localSupportEvents,
    supportCardName,
    liveCardId = null,
    liveScenarioId = null,
    onCustomize,
    onUse,
    onCancel
  }: Props = $props();

  let draft = $state<Priorities>({ runGoal: 'run', style: null, skills: null });
  let presets = $state<SavedSelections>({ deck: null, parents: null, schedule: null });
  let draftRegion = $state<GameRegion | null>(null);
  let scenarioId = $state<number | null>(null);

  const coverage = $derived(
    planSkillSources({
      skills: resolveSlot(draft.skills, lists)?.data,
      parents: resolveSlot(presets.parents, library.parents)?.data,
      deck: resolveSlot(presets.deck, library.decks)?.data,
      pins: pinState,
      hints: localSupportHints,
      events: localSupportEvents,
      catalog
    })
  );

  function createPlan(): SetupUmaRecord {
    return createEmptyUmaRecord(draftRegion ?? region, {
      ...draft,
      ...presets,
      name: availableRunName(draft, library.umas),
      scenarioId,
      cardId: liveCardId
    });
  }
</script>

<section
  class="career-start"
  aria-label="New career"
>
  <RunPriorities
    plan={draft}
    {lists}
    {catalog}
    onChange={(next) => (draft = next)}
  />
  {#if coverage.totalCount}
    <SkillSources
      {coverage}
      {catalog}
      {supportCardName}
      onNavigate={onCustomize ? (step) => onCustomize?.(createPlan(), step) : undefined}
    />
  {/if}
  {#if onUse}
    <SetupScenarioStep
      region={draftRegion ?? region}
      {scenarios}
      {scenarioId}
      {liveScenarioId}
      onRegionChange={(value) => (draftRegion = normalizeRegion(value))}
      onSelectScenario={(value) => (scenarioId = value)}
    />
  {/if}
  <CareerPresets
    plan={presets}
    {library}
    onChange={(next) => (presets = next)}
  />
  <footer>
    {#if onCancel}
      <Button
        variant="ghost"
        size="sm"
        onclick={onCancel}
      >
        Cancel
      </Button>
    {/if}
    {#if onCustomize}
      <Button
        variant={onUse ? 'secondary' : 'primary'}
        size="sm"
        onclick={() => onCustomize?.(createPlan(), 'goal')}
      >
        {onUse ? 'Customize' : 'Continue to plan'}
        <Icon
          name="arrow-right"
          size={15}
        />
      </Button>
    {/if}
    {#if onUse}
      <Button
        size="sm"
        variant="primary"
        icon="check"
        onclick={() => onUse?.(createPlan())}
      >
        Use setup
      </Button>
    {/if}
  </footer>
</section>

<style>
  .career-start {
    --control-height: 30px;
    --plan-gap: var(--space-2);
    --segmented-compact-height: var(--control-height);
    --touch-target: var(--control-height);
    --font-sm: 0.8125rem;
    --font-md: 0.875rem;
    container: career-start / inline-size;
    min-width: 0;
    background: var(--card-surface-bg);
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--card-surface-shadow);
  }

  footer {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
    padding: var(--space-2) var(--plan-padding);
    background: var(--bg-secondary);
    border-radius: 0 0 var(--radius-lg) var(--radius-lg);
    border-top: 1px solid var(--border-subtle);
  }

  footer :global(.ui-button > span) {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
  }

  @container career-start (max-width: 400px) {
    footer :global(.ui-button) {
      flex: 1;
    }

    footer :global(.ui-button > span svg) {
      display: none;
    }
  }
</style>
