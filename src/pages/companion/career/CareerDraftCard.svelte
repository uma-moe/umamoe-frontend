<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import { buildDraftOptimizerPath } from './career-draft-pricing';
  import type { CareerDraftRecommendation } from './career-draft-repository';

  interface Props {
    draft: CareerDraftRecommendation;
    traineeName?: string | null;
    cardName?: (supportCardId: number) => string;
  }

  let { draft, traineeName = null, cardName = (id: number) => `Support ${id}` }: Props = $props();

  let pricingError = $state('');
  let pricingBusy = $state(false);

  async function priceInSimulator(): Promise<void> {
    if (pricingBusy) return;
    pricingBusy = true;
    pricingError = '';
    const tab = window.open('', '_blank');
    try {
      const path = await buildDraftOptimizerPath({
        cardId: draft.card_id,
        style: draft.style,
        courseId: draft.course?.course_set_id ?? null,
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

  const inventoryLabel = $derived(
    draft.inventory_state === 'none'
      ? 'No inventory uploaded yet'
      : draft.inventory_state === 'login'
        ? 'Inventory from your last login'
        : 'Inventory from the running game'
  );

  const roundLabel = $derived(
    draft.ordinal === null || draft.ordinal === undefined
      ? 'Champions Meeting'
      : `CM${draft.ordinal}`
  );
</script>

<section class="career-draft">
  <header class="career-draft__head">
    <div>
      <p class="career-draft__eyebrow">
        {roundLabel} · {draft.style} · scenario {draft.scenario_id}
      </p>
      <h3 class="career-draft__title">{traineeName ?? `Trainee ${draft.card_id}`}</h3>
    </div>
    <span class="career-draft__inventory">{inventoryLabel}</span>
  </header>

  {#if draft.course && !draft.course.resolved}
    <p class="career-draft__note">
      This round has no course scheduled yet, so the deck below targets the trainee and the style
      rather than a specific track.
    </p>
  {/if}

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
  </ul>

  <dl class="career-draft__targets">
    <div>
      <dt>Speed</dt>
      <dd>{draft.targets.speed}</dd>
    </div>
    <div>
      <dt>Stamina</dt>
      <dd>{draft.targets.stamina}</dd>
    </div>
    <div>
      <dt>Power</dt>
      <dd>{draft.targets.power}</dd>
    </div>
    <div>
      <dt>Guts</dt>
      <dd>{draft.targets.guts}</dd>
    </div>
    <div>
      <dt>Wit</dt>
      <dd>{draft.targets.wiz}</dd>
    </div>
  </dl>

  {#if draft.parent_targets.length > 0}
    <div class="career-draft__parents">
      <h4>Parents</h4>
      {#each draft.parent_targets as parents, index (index)}
        <p>
          {#if parents.blue.length > 0}Blue: {parents.blue.join(', ')}{/if}
          {#if parents.pink.length > 0}
            · Pink: {parents.pink.join(', ')}{/if}
          {#if parents.note}
            · {parents.note}{/if}
        </p>
      {/each}
    </div>
  {/if}

  {#if draft.missing.length > 0}
    <p class="career-draft__note">
      Missing {draft.missing.length}
      {draft.missing.length === 1 ? 'recommended card' : 'recommended cards'}: {draft.missing.join(
        ', '
      )}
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
