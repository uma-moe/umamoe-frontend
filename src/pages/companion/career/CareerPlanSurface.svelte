<script lang="ts">
  import { untrack } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import type { GameRegion } from '../companion-live-state';
  import type { SupportRosterEntry } from '../companion-repository';
  import CareerDraftCard from './CareerDraftCard.svelte';
  import CareerPlanEditor from './CareerPlanEditor.svelte';
  import type { CareerDraftRecommendation } from './career-draft-repository';
  import {
    CAREER_PLAN_STYLE_OPTIONS,
    careerPlanRepository,
    type CareerPlanDeckSlotPayload,
    type CareerPlanRecord,
    type CareerPlanStyle,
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
    onchanged?: () => void;
  }

  let {
    accountId,
    region,
    draft,
    traineeName,
    supportCards,
    supportCardName,
    roster,
    initialPlan = null,
    onchanged
  }: Props = $props();

  let plan = $state<CareerPlanRecord | null>(untrack(() => initialPlan));
  let editorSeed = $state<CareerPlanRecord | null>(untrack(() => initialPlan));
  let editing = $state(false);
  let busy = $state(false);
  let copied = $state(false);
  let error = $state('');

  const resolvedStyle = $derived<CareerPlanStyle>(
    CAREER_PLAN_STYLE_OPTIONS.find((option) => option.id === (draft?.style ?? plan?.style))?.id ??
      'senko'
  );
  const activePlanId = $derived(plan?.plan_id ?? (draft?.can_edit ? draft.plan_id : null));
  const activeShareId = $derived(plan?.share_id ?? draft?.share_id ?? null);
  const isShared = $derived(
    plan ? plan.visibility !== 'private' : Boolean(draft?.can_edit && draft.share_id)
  );

  function seedFromDraft(source: CareerDraftRecommendation, forCopy: boolean): CareerPlanRecord {
    const deck: CareerPlanDeckSlotPayload[] = source.slots.map((slot) => ({
      role: slot.role,
      kind: slot.kind,
      picks: slot.pick ? [slot.pick.support_card_id] : [],
      why: slot.why
    }));
    const now = new Date().toISOString();
    return {
      plan_id: forCopy ? '' : (source.plan_id ?? ''),
      account_id: accountId,
      region,
      name: forCopy ? 'default' : (source.name ?? 'default'),
      card_id: source.card_id,
      scenario_id: source.scenario_id,
      style: resolvedStyle,
      targets: source.targets,
      deck,
      parents: source.parent_targets,
      note: source.note,
      visibility: forCopy ? 'private' : source.share_id ? 'public' : 'private',
      share_id: forCopy ? null : source.share_id,
      share_path: forCopy ? null : source.share_id ? `/career-plans/${source.share_id}` : null,
      created_at: now,
      updated_at: now
    };
  }

  $effect(() => {
    const currentDraft = draft;
    const currentAccount = accountId;
    const currentRegion = region;
    if (
      !currentDraft ||
      currentDraft.source !== 'own' ||
      !currentDraft.plan_id ||
      !currentAccount
    ) {
      return;
    }
    if (plan?.plan_id === currentDraft.plan_id) return;

    let cancelled = false;
    void careerPlanRepository
      .list(currentAccount, {
        region: currentRegion,
        cardId: currentDraft.card_id,
        scenarioId: currentDraft.scenario_id,
        style: resolvedStyle
      })
      .then((records) => {
        if (cancelled) return;
        const matched = records.find((record) => record.plan_id === currentDraft.plan_id) ?? null;
        if (matched) plan = matched;
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  });

  async function openEdit(): Promise<void> {
    if (!draft) {
      editorSeed = plan;
      editing = true;
      return;
    }
    if (plan && plan.plan_id === draft.plan_id) {
      editorSeed = plan;
      editing = true;
      return;
    }
    busy = true;
    error = '';
    try {
      const records = await careerPlanRepository.list(accountId, {
        region,
        cardId: draft.card_id,
        scenarioId: draft.scenario_id,
        style: resolvedStyle
      });
      const matched = records.find((record) => record.plan_id === draft.plan_id) ?? null;
      if (matched) plan = matched;
      editorSeed = matched ?? seedFromDraft(draft, false);
      editing = true;
    } catch {
      editorSeed = seedFromDraft(draft, false);
      editing = true;
    } finally {
      busy = false;
    }
  }

  async function openCopy(): Promise<void> {
    if (!draft) return;
    busy = true;
    error = '';
    try {
      if (draft.share_id) {
        const sharedPlan = await careerPlanRepository.shared(draft.share_id);
        editorSeed = {
          ...sharedPlan.plan,
          plan_id: '',
          account_id: accountId,
          region,
          name: 'default',
          visibility: 'private',
          share_id: null,
          share_path: null
        };
      } else {
        editorSeed = seedFromDraft(draft, true);
      }
      editing = true;
    } catch {
      editorSeed = seedFromDraft(draft, true);
      editing = true;
    } finally {
      busy = false;
    }
  }

  function handleSaved(record: CareerPlanRecord): void {
    plan = record;
    editorSeed = record;
    editing = false;
    onchanged?.();
  }

  async function toggleShared(next: CareerPlanVisibility): Promise<void> {
    const planId = activePlanId;
    if (!planId) return;
    busy = true;
    error = '';
    try {
      plan = await careerPlanRepository.setVisibility(accountId, planId, next);
      onchanged?.();
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not change share visibility.';
    } finally {
      busy = false;
    }
  }

  function copyLink(): void {
    if (!activeShareId) return;
    const path = plan?.share_path ?? `/career-plans/${activeShareId}`;
    const url = new URL(path, location.origin).href;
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
</script>

<section class="career-plan-surface">
  {#if editing || !draft || draft.source === 'none'}
    <CareerPlanEditor
      {accountId}
      {region}
      cardId={draft?.card_id ?? plan?.card_id ?? 0}
      scenarioId={draft?.scenario_id ?? plan?.scenario_id ?? 1}
      defaultStyle={resolvedStyle}
      {traineeName}
      {supportCards}
      {roster}
      existing={editing ? editorSeed : plan}
      onclose={draft && draft.source !== 'none' ? () => (editing = false) : undefined}
      onsaved={handleSaved}
    />
  {:else}
    <header class="career-plan-surface__head">
      <div class="career-plan-surface__meta">
        <span class="career-plan-surface__name">{draft.name ?? 'default'}</span>
        <Badge tone={draft.source === 'own' ? 'neutral' : 'accent'}>
          {draft.source === 'own' ? 'My plan' : 'Shared plan'}
        </Badge>
      </div>
      <div class="career-plan-surface__actions">
        {#if draft.can_edit || plan}
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onclick={() => void openEdit()}
          >
            Edit
          </Button>
          {#if isShared}
            <Button
              variant="secondary"
              size="sm"
              onclick={copyLink}
            >
              {copied ? 'Copied' : 'Copy link'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onclick={() => void toggleShared('private')}
            >
              Stop sharing
            </Button>
          {:else if activePlanId}
            <Button
              variant="ghost"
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
            disabled={busy}
            onclick={() => void openCopy()}
          >
            Copy into my plans
          </Button>
        {/if}
      </div>
    </header>

    {#if draft.note}
      <p class="career-plan-surface__note">{draft.note}</p>
    {/if}

    {#if error}
      <Banner
        title={error}
        tone="danger"
        reportable={false}
      />
    {/if}

    <CareerDraftCard
      {accountId}
      {draft}
      {traineeName}
      cardName={supportCardName}
      hideTitle
    />
  {/if}
</section>

<style>
  @import './career-plan-surface.css';
</style>
