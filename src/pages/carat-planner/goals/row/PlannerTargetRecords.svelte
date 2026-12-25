<script lang="ts">
  import { tick, untrack } from 'svelte';
  import {
    plannerPickupGoals,
    recordedPlannerCount,
    type PlannerStepUp,
    type PlannerTarget
  } from '@/lib/carat-planner/carat-planner';
  import type { plannerPickupOptions } from '@/lib/carat-planner/presentation/planner-presentation';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Icon from '@/components/Icon.svelte';
  import SelectField, { type SelectOption } from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';

  interface Props {
    target: PlannerTarget;
    stepUp?: PlannerStepUp;
    stepOptions: SelectOption[];
    maxPulls: number;
    paidOnly: boolean;
    cardKind: 'support' | 'character';
    pickupOptions: ReturnType<typeof plannerPickupOptions>;
    allGoalsMet?: boolean;
    isActiveNow?: boolean;
    oneditoropenchange?: (open: boolean) => void;
    onupdate: (mutator: (target: PlannerTarget) => void) => void;
  }

  let {
    target,
    stepUp,
    stepOptions,
    maxPulls,
    paidOnly,
    cardKind,
    pickupOptions,
    allGoalsMet = false,
    isActiveNow = false,
    oneditoropenchange,
    onupdate
  }: Props = $props();

  let notesOpen = $state(false);
  let resultsOpen = $state(false);

  const isDone = $derived(Boolean(target.pullCompleted || allGoalsMet));
  const hasRecordedResults = $derived(
    target.actualPulls !== undefined ||
      Boolean(target.actualCopies) ||
      Boolean(target.pullCompleted)
  );

  const actualGoals = $derived(
    stepUp
      ? [{ key: 'chosen', name: 'Chosen card', image: '', desiredCopies: target.desiredCopies }]
      : plannerPickupGoals(target).map((goal) => {
          const option = pickupOptions.find((option) => option.pickupId === goal.pickupId);
          return {
            key: String(goal.pickupId),
            name: option?.name ?? `Pickup ${goal.pickupId}`,
            image: option?.image ?? '',
            desiredCopies: goal.desiredCopies
          };
        })
  );

  const pullsSubtitle = $derived(
    !isDone && target.actualPulls !== undefined
      ? `${Math.max(0, target.plannedPulls - target.actualPulls)} of ${target.plannedPulls} planned pulls still budgeted`
      : `${target.plannedPulls} planned, including free pulls and tickets`
  );

  const doneDescription = $derived(
    allGoalsMet
      ? 'All rate-up goals are met (results >= goals).'
      : isDone
        ? isActiveNow
          ? 'Finished. No further pulls are deducted from your current balance.'
          : 'Finished. Only final pulls done are deducted from the plan.'
        : 'Leave unchecked while still pulling so remaining planned pulls stay budgeted.'
  );

  $effect(() => {
    const open = notesOpen || resultsOpen;
    untrack(() => oneditoropenchange?.(open));
    return () => {
      if (open) untrack(() => oneditoropenchange?.(false));
    };
  });

  async function openEditor(kind: 'notes' | 'results', trigger: HTMLButtonElement) {
    trigger.focus({ preventScroll: true });
    if (kind === 'notes') notesOpen = true;
    else resultsOpen = true;
    await tick();
    document
      .getElementById(`${kind === 'notes' ? 'notes' : 'actual-pulls'}-${target.id}`)
      ?.focus({ preventScroll: true });
  }

  function setActualPulls(raw: string): void {
    const count = recordedPlannerCount(raw);
    onupdate(
      (value) =>
        (value.actualPulls =
          count === undefined
            ? undefined
            : Math.min(maxPulls, paidOnly ? Math.floor(count / 10) * 10 : count))
    );
  }

  function setActualCopies(key: string, raw: string): void {
    const count = recordedPlannerCount(raw);
    onupdate((value) => {
      const copies = { ...value.actualCopies };

      if (count === undefined) delete copies[key];
      else copies[key] = count;
      value.actualCopies = Object.keys(copies).length ? copies : undefined;
    });
  }
</script>

<div
  class="banner-actions"
  role="group"
  aria-label={`Notes and results for ${target.title}`}
>
  <button
    type="button"
    class="action-trigger notes-trigger"
    class:recorded={Boolean(target.notes)}
    title={target.notes || 'Add notes'}
    aria-label={`Edit notes for ${target.title}`}
    aria-haspopup="dialog"
    aria-expanded={notesOpen}
    onclick={(event) => openEditor('notes', event.currentTarget)}
  >
    <Icon
      name="edit"
      size={16}
    />
    <span class="action-label">Notes</span>
    {#if target.notes}
      <i aria-label="Has notes"></i>
    {/if}
  </button>
  <Dialog
    bind:open={notesOpen}
    title="Banner notes"
    maxWidth="420px"
    maxHeight="calc(100dvh - 16px)"
    mobileInset="16px"
  >
    <div class="notes-editor">
      <textarea
        id={`notes-${target.id}`}
        aria-label={`Notes for ${target.title}`}
        rows="4"
        maxlength="2000"
        placeholder="e.g. LB3 with a +1 selector, usable at LB2"
        value={target.notes ?? ''}
        oninput={(event) =>
          onupdate((value) => (value.notes = event.currentTarget.value || undefined))}></textarea>
      <footer>
        <small>Saved automatically</small>
        <Button
          variant="secondary"
          size="sm"
          icon="save"
          ariaLabel={`Save notes for ${target.title}`}
          onclick={() => (notesOpen = false)}
        >
          Save
        </Button>
      </footer>
    </div>
  </Dialog>
  <button
    type="button"
    class="action-trigger results-trigger"
    class:recorded={hasRecordedResults}
    title="Actual results"
    aria-label={`Actual results for ${target.title}`}
    aria-haspopup="dialog"
    aria-expanded={resultsOpen}
    onclick={(event) => openEditor('results', event.currentTarget)}
  >
    <Icon
      name={hasRecordedResults ? 'check' : 'clipboard'}
      size={16}
    />
    <span class="action-label">Results</span>
  </button>
  <Dialog
    bind:open={resultsOpen}
    title="Actual results"
    description="Your original plan stays unchanged."
    maxWidth="420px"
    maxHeight="calc(100dvh - 16px)"
    mobileInset="16px"
  >
    <div class="results-editor">
      <div
        class="result-entry"
        class:step-up={Boolean(stepUp)}
      >
        <span class="result-label">
          <strong>{isDone ? 'Final pulls done' : 'Pulls done so far'}</strong>
          <small>{pullsSubtitle}</small>
        </span>
        {#if stepUp}
          <SelectField
            id={`actual-pulls-${target.id}`}
            label="Actual step-up progress"
            hideLabel
            options={[{ value: '', label: 'Not recorded' }, ...stepOptions]}
            value={String(target.actualPulls ?? '')}
            onchange={setActualPulls}
          />
        {:else}
          <TextField
            id={`actual-pulls-${target.id}`}
            label="Actual pulls done"
            hideLabel
            type="number"
            min={0}
            max={maxPulls}
            step={paidOnly ? 10 : 1}
            placeholder="-"
            value={String(target.actualPulls ?? '')}
            oninput={(event) => setActualPulls((event.currentTarget as HTMLInputElement).value)}
          />
        {/if}
      </div>
      <div class="result-done">
        <Checkbox
          id={`pull-completed-${target.id}`}
          label="Done pulling on this banner"
          description={doneDescription}
          checked={isDone}
          disabled={allGoalsMet}
          onchange={(checked) =>
            onupdate((value) => {
              if (checked) value.pullCompleted = true;
              else delete value.pullCompleted;
            })}
        />
      </div>
      {#if actualGoals.length}
        <div class="result-copies">
          <strong>
            Copies received <small>Optional</small>
          </strong>
          {#each actualGoals as goal (goal.key)}
            <div class="result-entry">
              <span class="result-name">
                <span class="result-art">
                  {#if goal.image}
                    <img
                      src={goal.image}
                      width="30"
                      height="30"
                      loading="lazy"
                      alt=""
                      onerror={(event) => ((event.currentTarget as HTMLImageElement).hidden = true)}
                    />
                  {/if}<Icon
                    name={cardKind === 'support' ? 'grid' : 'user'}
                    size={20}
                  />
                </span>
                <span>
                  <strong>{goal.name}</strong>
                  <small>{goal.desiredCopies} planned copies</small>
                </span>
              </span>
              <TextField
                id={`actual-copies-${target.id}-${goal.key}`}
                label={`Actual copies of ${goal.name}`}
                hideLabel
                type="number"
                min={0}
                max={5000}
                step={1}
                placeholder="-"
                value={String(target.actualCopies?.[goal.key] ?? '')}
                oninput={(event) =>
                  setActualCopies(goal.key, (event.currentTarget as HTMLInputElement).value)}
              />
            </div>
          {/each}
          <small>Include exchanges, exclude Uncap Crystals.</small>
        </div>
      {/if}
      <p>
        Saved automatically. Clear pulls or uncheck Done pulling to restore your planned budget.
      </p>
    </div>
  </Dialog>
</div>

<style>
  @import './planner-target-records.css';
</style>
