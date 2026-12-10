<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import LimitBreak from '@/components/game/LimitBreak.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import SupportCardPicker from '@/components/pickers/SupportCardPicker.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import { statIcon, statusRankIcon, supportCardHalf } from '@/lib/game-assets/art-links';
  import { getStatRankInfo } from '@/lib/rank';
  import RunBar from '@/pages/simulator/shell/RunBar.svelte';
  import type { SupportRosterEntry } from '../../companion-repository';
  import type { CareerDraftRecommendation } from '../career-draft-repository';
  import {
    CAREER_PLAN_NAME_MAX_LENGTH,
    CAREER_PLAN_STYLE_OPTIONS,
    type CareerPlanStyle,
    type CareerPlanVisibility
  } from '../career-plan-repository';
  import {
    SLOT_KIND_OPTIONS,
    STAT_SPECS,
    inventoryStateLabel,
    parseStatTarget,
    type SetupPlanDraft,
    type StatTargetKey
  } from './career-setup-state';

  interface Props {
    draft: CareerDraftRecommendation | null;
    planDraft: SetupPlanDraft;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    saving?: boolean;
    error?: string;
    notice?: string;
    onUpdatePlanDraft: (updater: (current: SetupPlanDraft) => SetupPlanDraft) => void;
    onSave: (visibility: CareerPlanVisibility) => void;
  }

  let {
    draft,
    planDraft,
    supportCards,
    roster,
    saving = false,
    error = '',
    notice = '',
    onUpdatePlanDraft,
    onSave
  }: Props = $props();

  const STYLE_OPTIONS = CAREER_PLAN_STYLE_OPTIONS.map((option) => ({
    value: option.id,
    label: option.label
  }));

  const rosterById = $derived(new Map(roster.map((entry) => [entry.support_card_id, entry])));

  let pickingFor = $state<number | null>(null);
  let pickingId = $state('');

  const missingCount = $derived(
    planDraft.slots.filter(
      (slot) =>
        slot.role !== 'friend' && slot.supportCardId !== null && !rosterById.has(slot.supportCardId)
    ).length
  );

  const inventoryText = $derived(
    draft
      ? inventoryStateLabel(draft.inventory_state, draft.stale)
      : roster.length > 0
        ? 'Live roster'
        : 'No roster uploaded'
  );

  function cardTitle(supportCardId: number): string {
    return (
      supportCards.find((card) => Number(card.id) === supportCardId)?.title ??
      `Support ${supportCardId}`
    );
  }

  function slotLimitBreak(supportCardId: number | null, index: number): number | null {
    if (!supportCardId) return null;
    const rosterEntry = rosterById.get(supportCardId);
    if (rosterEntry) return rosterEntry.limit_break;
    const draftPick = draft?.slots[index]?.pick;
    if (draftPick?.support_card_id === supportCardId) return draftPick.limit_break;
    return null;
  }

  function updateStatTarget(key: StatTargetKey, value: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      targets: { ...current.targets, [key]: value },
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateName(value: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      name: value,
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateStyle(value: CareerPlanStyle): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      style: value,
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateNote(value: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      note: value,
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function openPicker(index: number): void {
    const currentId = planDraft.slots[index]?.supportCardId;
    pickingId = currentId ? String(currentId) : '';
    pickingFor = index;
  }

  function setSlotPick(values: string[]): void {
    if (pickingFor === null) return;
    const targetIndex = pickingFor;
    const picked = Number(values[0] ?? pickingId);
    const supportCardId = Number.isFinite(picked) && picked > 0 ? picked : null;
    onUpdatePlanDraft((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === targetIndex ? { ...slot, supportCardId } : slot
      ),
      dirty: { ...current.dirty, deck: true }
    }));
    pickingFor = null;
  }

  function clearSlot(index: number): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, supportCardId: null, why: null } : slot
      ),
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateSlotKind(index: number, next: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, kind: next } : slot
      ),
      dirty: { ...current.dirty, deck: true }
    }));
  }

  function updateSlotWhy(index: number, next: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, why: next } : slot
      ),
      dirty: { ...current.dirty, deck: true }
    }));
  }
</script>

<div class="setup-deck">
  <div class="setup-panel">
    <section class="setup-deck__section">
      <div class="setup-deck__head">
        <h3>Minimum Stat Targets</h3>
      </div>

      <div class="setup-deck__stats">
        {#each STAT_SPECS as spec (spec.key)}
          {@const numericValue = parseStatTarget(planDraft.targets[spec.key])}
          {@const rank = getStatRankInfo(numericValue)}
          <div class="setup-deck__stat">
            <TextField
              id={`setup-stat-${spec.key}`}
              label={spec.shortLabel}
              type="number"
              min={0}
              max={2000}
              step={50}
              labelImage={statIcon(spec.id)}
              prefixImage={statusRankIcon(rank.iconIndex)}
              value={planDraft.targets[spec.key]}
              oninput={(event) =>
                updateStatTarget(spec.key, (event.currentTarget as HTMLInputElement).value)}
            />
            <span class="sr-only">{spec.label} rank {rank.label}</span>
          </div>
        {/each}
      </div>
    </section>

    <section class="setup-deck__section">
      <div class="setup-deck__head">
        <div class="setup-deck__title-row">
          <h3>Support Deck</h3>
          <Badge tone={missingCount > 0 ? 'warning' : 'success'}>
            {missingCount === 0 ? 'All owned' : `${missingCount} missing`}
          </Badge>
        </div>
        <Badge tone={draft?.stale || roster.length === 0 ? 'warning' : 'neutral'}>
          {inventoryText}
        </Badge>
      </div>

      <div class="setup-deck__slots">
        {#each planDraft.slots as slot, index (index)}
          {@const owned = slot.supportCardId ? rosterById.get(slot.supportCardId) : undefined}
          {@const limitBreak = slotLimitBreak(slot.supportCardId, index)}
          <div class="setup-deck__slot">
            <span class="setup-deck__slot-index">
              {slot.role === 'friend' ? 'F' : index + 1}
            </span>

            <div class="setup-deck__slot-kind">
              <SelectField
                id={`setup-deck-kind-${index}`}
                label={`Slot ${index + 1} type`}
                hideLabel
                options={SLOT_KIND_OPTIONS}
                value={slot.kind}
                onchange={(next) => updateSlotKind(index, next)}
              />
            </div>

            <div class="setup-deck__slot-card">
              {#if slot.supportCardId}
                <img
                  class="setup-deck__slot-art"
                  src={supportCardHalf(slot.supportCardId)}
                  alt=""
                  loading="lazy"
                  width="28"
                  height="28"
                />
                <div class="setup-deck__slot-main">
                  <span class="setup-deck__slot-label">{cardTitle(slot.supportCardId)}</span>
                  <span class="setup-deck__lb">
                    <LimitBreak value={limitBreak} />
                  </span>
                </div>
                {#if slot.role === 'friend'}
                  <Badge tone="accent">Borrow</Badge>
                {:else if !owned}
                  <Badge tone="neutral">Not owned</Badge>
                {/if}
              {:else}
                <span class="setup-deck__slot-empty">Empty slot</span>
              {/if}
            </div>

            <div class="setup-deck__slot-why">
              <TextField
                id={`setup-deck-why-${index}`}
                label={`Slot ${index + 1} reason`}
                hideLabel
                placeholder={slot.role === 'friend' ? 'Borrow note' : 'Slot note'}
                value={slot.why ?? ''}
                oninput={(event) =>
                  updateSlotWhy(index, (event.currentTarget as HTMLInputElement).value)}
              />
            </div>

            <div class="setup-deck__slot-actions">
              <Button
                variant="secondary"
                size="sm"
                onclick={() => openPicker(index)}
              >
                Pick
              </Button>
              {#if slot.supportCardId}
                <Button
                  variant="ghost"
                  size="sm"
                  ariaLabel={`Clear slot ${index + 1}`}
                  onclick={() => clearSlot(index)}
                >
                  Clear
                </Button>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </section>

    <section class="setup-deck__section">
      <div class="setup-deck__head">
        <h3>Plan Details</h3>
      </div>

      <div class="setup-deck__details">
        <TextField
          id="setup-plan-name"
          label="Plan Name"
          maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
          value={planDraft.name}
          oninput={(event) => updateName((event.currentTarget as HTMLInputElement).value)}
        />
        <SelectField
          id="setup-plan-style"
          label="Style"
          options={STYLE_OPTIONS}
          value={planDraft.style}
          onchange={(next) => updateStyle(next as CareerPlanStyle)}
        />
        <div class="setup-deck__detail-note">
          <TextField
            id="setup-plan-note"
            label="Note"
            maxlength={500}
            placeholder="2 Speed, 1 Power, 1 Wit, 1 Group, borrow MLB Speed"
            value={planDraft.note}
            oninput={(event) => updateNote((event.currentTarget as HTMLInputElement).value)}
          />
        </div>
      </div>
    </section>
  </div>

  {#if error}
    <Banner
      title={error}
      tone="danger"
      reportable={false}
    />
  {/if}
  {#if notice}
    <Banner
      title={notice}
      tone="success"
      reportable={false}
    />
  {/if}

  <RunBar
    label="Save deck and stat targets"
    tone={planDraft.dirty.deck ? 'warn' : undefined}
    busy={saving}
  >
    {#snippet summary()}
      <strong>{planDraft.name.trim() || 'default'}</strong>
      {#if planDraft.dirty.deck}
        <span class="blocked">Unsaved changes</span>
      {:else}
        <span>Deck and stat targets</span>
      {/if}
    {/snippet}

    <Button
      variant="secondary"
      size="sm"
      disabled={saving}
      loading={saving}
      onclick={() => onSave('private')}
    >
      Save private
    </Button>
    <Button
      variant="primary"
      size="sm"
      disabled={saving}
      loading={saving}
      onclick={() => onSave('public')}
    >
      Save &amp; share
    </Button>
  </RunBar>
</div>

{#if pickingFor !== null}
  <div class="setup-deck-dialog">
    <Dialog
      open={true}
      title={`Slot ${pickingFor === 5 ? 'F' : pickingFor + 1}: pick a support card`}
      compact
      maxWidth="820px"
      onclose={() => (pickingFor = null)}
    >
      <SupportCardPicker
        options={supportCards}
        bind:value={pickingId}
        onselect={() => setSlotPick([pickingId])}
      />
      {#snippet actions()}
        <Button
          variant="secondary"
          size="sm"
          onclick={() => (pickingFor = null)}
        >
          Close
        </Button>
      {/snippet}
    </Dialog>
  </div>
{/if}

<style>
  @import './career-setup-deck-stats.css';
</style>
