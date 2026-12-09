<script lang="ts">
  import { onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { factorMetadata, watchFactors } from '@/lib/game-data/factors/factors';
  import { scheduleEntryWhen } from '@/lib/game-data/racing/race-schedule-import';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import { buildDraftOptimizerPath, wantedSkillIds } from './career-draft-pricing';
  import { CAREER_PLAN_STYLE_OPTIONS } from './career-plan-repository';
  import type { CareerDraftRecommendation } from './career-draft-repository';
  import CareerParentRanking from './CareerParentRanking.svelte';

  interface Props {
    /** The signed-in player's account, whose veterans are ranked as parents. */
    accountId: string;
    draft: CareerDraftRecommendation;
    traineeName?: string | null;
    cardName?: (supportCardId: number) => string;
  }

  let {
    accountId,
    draft,
    traineeName = null,
    cardName = (id: number) => `Support ${id}`
  }: Props = $props();

  let pricingError = $state('');
  let pricingBusy = $state(false);
  let skillCatalog = $state.raw<Map<number, SkillData> | null>(null);

  const hasPlan = $derived(draft.source !== 'none');
  const styleLabel = $derived(
    CAREER_PLAN_STYLE_OPTIONS.find((option) => option.id === draft.style)?.label ?? draft.style
  );

  async function priceInSimulator(): Promise<void> {
    if (pricingBusy) return;
    pricingBusy = true;
    pricingError = '';
    const tab = window.open('', '_blank');
    try {
      const path = await buildDraftOptimizerPath({
        cardId: draft.card_id,
        style: draft.style,
        targets: draft.targets
      });
      if (!path) {
        tab?.close();
        pricingError = 'This plan has no stat targets to price yet.';
        return;
      }
      const url = new URL(path, window.location.origin).href;
      if (tab) tab.location.replace(url);
      else window.location.assign(url);
    } catch (reason: unknown) {
      tab?.close();
      pricingError = reason instanceof Error ? reason.message : 'Could not open the simulator.';
    } finally {
      pricingBusy = false;
    }
  }

  function inventoryLabel(state: CareerDraftRecommendation['inventory_state']): string {
    switch (state) {
      case 'none':
        return 'No inventory uploaded yet';
      case 'login':
        return 'Inventory from your last login';
      case 'memory':
        return 'Inventory from the running game';
      default: {
        const unknown: never = state;
        return unknown;
      }
    }
  }

  function factorNames(ids: number[]): string {
    return ids.map((id) => factorMetadata(id)?.text ?? `Factor ${id}`).join(', ');
  }

  const inventoryText = $derived(
    draft.stale && draft.inventory_state !== 'none'
      ? `${inventoryLabel(draft.inventory_state)}, may be out of date`
      : inventoryLabel(draft.inventory_state)
  );

  const wantedSkillPoints = $derived(
    skillCatalog ? skillPointTotal(skillCatalog, wantedSkillIds(draft.targets.skills)) : null
  );

  onMount(() => {
    let active = true;
    const stopWatchingFactors = watchFactors();
    loadSkills()
      .then((loaded) => {
        if (active) skillCatalog = loaded;
      })
      .catch(() => undefined);
    return () => {
      active = false;
      stopWatchingFactors();
    };
  });
</script>

<section class="career-draft">
  <header class="career-draft__head">
    <div>
      <p class="career-draft__eyebrow">
        {draft.name ?? 'Unnamed plan'}, {styleLabel}, {scenarioLabel(draft.scenario_id) ??
          `Scenario ${draft.scenario_id}`}
      </p>
      <h3 class="career-draft__title">{traineeName ?? `Trainee ${draft.card_id}`}</h3>
    </div>
    <span class="career-draft__inventory">{inventoryText}</span>
  </header>

  <ul class="career-draft__slots">
    {#each draft.slots as slot, index (slot.role + index)}
      <li class="career-draft__slot">
        <span class="career-draft__slot-index">{index + 1}</span>
        <span class="career-draft__slot-kind">{slot.kind ?? slot.role}</span>
        <span class="career-draft__slot-name">
          {#if slot.pick}
            <span>{cardName(slot.pick.support_card_id)}</span>
            {#if slot.pick.owned}
              <Badge tone="success">LB{slot.pick.limit_break ?? 0}</Badge>
            {:else}
              <Badge tone="neutral">not owned</Badge>
            {/if}
          {:else}
            <span>No pick</span>
          {/if}
        </span>
        {#if slot.why}
          <span class="career-draft__why">{slot.why}</span>
        {/if}
      </li>
    {/each}
    {#if draft.slots.length === 0}
      <li class="career-draft__note">
        No deck picks yet. They come from a plan for this trainee and style.
      </li>
    {/if}
  </ul>

  {#if hasPlan}
    <dl class="career-draft__targets">
      <div>
        <dt>Min Speed</dt>
        <dd>{draft.targets.min_speed}</dd>
      </div>
      <div>
        <dt>Min Stamina</dt>
        <dd>{draft.targets.min_stamina}</dd>
      </div>
      <div>
        <dt>Min Power</dt>
        <dd>{draft.targets.min_power}</dd>
      </div>
      <div>
        <dt>Min Guts</dt>
        <dd>{draft.targets.min_guts}</dd>
      </div>
      <div>
        <dt>Min Wit</dt>
        <dd>{draft.targets.min_wiz}</dd>
      </div>
    </dl>

    <p class="career-draft__note">
      Wanted skills cost
      <strong>{wantedSkillPoints === null ? '-' : wantedSkillPoints} SP</strong>
    </p>
  {:else}
    <p class="career-draft__note">
      No stat targets yet: targets come from a plan, and this trainee and style has none.
    </p>
  {/if}

  <div class="career-draft__schedule">
    <h4>Race schedule</h4>
    {#if draft.schedule}
      <p class="career-draft__note">{draft.schedule.name}</p>
      {#if draft.schedule.entries.length > 0}
        <ol>
          {#each draft.schedule.entries as entry (`${entry.year}:${entry.program_id}`)}
            <li>
              <span class="career-draft__schedule-when">{scheduleEntryWhen(entry)}</span>
              <span>{entry.name}</span>
              <Badge tone="neutral">{entry.grade}</Badge>
            </li>
          {/each}
        </ol>
      {:else}
        <p class="career-draft__note">This schedule has no races yet.</p>
      {/if}
    {:else}
      <p class="career-draft__note">No schedule picked. Pick one to see the races for this run.</p>
    {/if}
  </div>

  <div class="career-draft__parents">
    <h4>Parents</h4>
    {#each draft.parent_targets as parents, index (index)}
      <ul>
        {#if parents.blue.length > 0}
          <li>Blue: {factorNames(parents.blue)}</li>
        {/if}
        {#if parents.pink.length > 0}
          <li>Pink: {factorNames(parents.pink)}</li>
        {/if}
        {#if parents.white.length > 0}
          <li>White: {factorNames(parents.white)}</li>
        {/if}
        {#if parents.note}
          <li>{parents.note}</li>
        {/if}
      </ul>
    {/each}
    <CareerParentRanking
      {accountId}
      traineeCardId={draft.card_id}
      traineeName={traineeName ?? `Trainee ${draft.card_id}`}
      parentTargets={draft.parent_targets}
    />
  </div>

  {#if draft.missing.length > 0}
    <p class="career-draft__note">
      Missing {draft.missing.length}
      {draft.missing.length === 1 ? 'recommended card' : 'recommended cards'}: {draft.missing
        .map((id) => cardName(id))
        .join(', ')}
    </p>
  {/if}

  {#each draft.warnings as warning (warning.code)}
    <p class="career-draft__warning">{warning.message}</p>
  {/each}

  <div class="career-draft__actions">
    <Button
      variant="secondary"
      size="sm"
      disabled={pricingBusy}
      onclick={() => void priceInSimulator()}
    >
      Price this build in the simulator
    </Button>
    {#if pricingError}
      <span class="career-draft__warning">{pricingError}</span>
    {/if}
  </div>
</section>

<style>
  @import './career-draft.css';
</style>
