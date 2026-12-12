<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import type { GameRegion } from '../companion-live-state';
  import type { SupportRosterEntry } from '../companion-repository';
  import CareerPlanEditor from './CareerPlanEditor.svelte';
  import CareerDraftCard from './CareerDraftCard.svelte';
  import type { CareerDraftRecommendation } from './career-draft-repository';
  import {
    careerPlanRepository,
    type CareerPlanRecord,
    type CareerPlanVisibility
  } from './career-plan-repository';

  interface Props {
    accountId: string;
    region: GameRegion;
    draft: CareerDraftRecommendation | null;
    traineeName: string;
    supportCards: SupportCardPickerOption[];
    supportCardName: (supportCardId: number) => string;
    roster: SupportRosterEntry[];
    initialPlan?: CareerPlanRecord | null;
  }

  let {
    accountId,
    region,
    draft,
    traineeName,
    supportCards,
    supportCardName,
    roster,
    initialPlan = null
  }: Props = $props();

  let plan = $state<CareerPlanRecord | null>(untrack(() => initialPlan));
  let editing = $state(false);
  let shared = $state(false);
  let busy = $state(false);
  let error = $state('');

  const source = $derived(draft?.source ?? 'none');

  function handleSaved(record: CareerPlanRecord): void {
    plan = record;
    editing = false;
    shared = record.visibility === 'public';
  }

  async function toggleShared(next: CareerPlanVisibility): Promise<void> {
    const current = plan;
    if (!current) return;
    busy = true;
    error = '';
    try {
      plan = await careerPlanRepository.setVisibility(accountId, current.plan_id, next);
      shared = plan.visibility === 'public';
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not change the share state.';
    } finally {
      busy = false;
    }
  }

  function copyLink(): void {
    if (!plan?.share_id) return;
    const url = new URL(plan.share_path ?? `/career-plans/${plan.share_id}`, location.origin).href;
    void navigator.clipboard?.writeText(url).catch(() => undefined);
  }
</script>

<section class="career-plan-surface">
  {#if editing || !draft || draft.source === 'none'}
    <CareerPlanEditor
      {accountId}
      {region}
      cardId={draft?.card_id ?? plan?.card_id ?? 0}
      scenarioId={draft?.scenario_id ?? plan?.scenario_id ?? 1}
      {traineeName}
      {supportCards}
      {roster}
      existing={plan}
      onclose={plan ? () => (editing = false) : undefined}
      onsaved={handleSaved}
    />
  {:else}
    <header class="career-plan-surface__head">
      <div>
        <p class="career-plan-surface__source">
          {#if draft.source === 'own'}
            Your plan
          {:else}
            A plan shared by another trainer
          {/if}
        </p>
        <h3>{traineeName}</h3>
      </div>
      <div class="career-plan-surface__actions">
        {#if draft.can_edit || plan}
          <Button
            variant="secondary"
            size="sm"
            onclick={() => (editing = true)}
          >
            Edit
          </Button>
          {#if shared || plan?.visibility === 'public'}
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onclick={() => void toggleShared('private')}
            >
              Stop sharing
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onclick={copyLink}
            >
              Copy link
            </Button>
          {:else if plan}
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onclick={() => void toggleShared('public')}
            >
              Share
            </Button>
          {/if}
        {:else}
          <Button
            variant="secondary"
            size="sm"
            onclick={() => (editing = true)}
          >
            Copy into my plans
          </Button>
        {/if}
      </div>
    </header>

    {#if draft.note}
      <p class="career-plan-surface__note">{draft.note}</p>
    {/if}

    <CareerDraftCard
      {accountId}
      {draft}
      {traineeName}
      cardName={supportCardName}
    />

    {#if error}
      <p class="career-plan-surface__note">{error}</p>
    {/if}
  {/if}
</section>

<style>
  @import './career-plan-surface.css';
</style>
