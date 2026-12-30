<script lang="ts">
  import { onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import { supportCardHalf } from '@/lib/game-assets/art-links';
  import { factorMetadata, watchFactors } from '@/lib/game-data/factors/factors';
  import { scheduleEntryWhen } from '@/lib/game-data/racing/race-schedule-import';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { loadSkills, skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
  import { buildDraftOptimizerPath, wantedSkillIds } from './career-draft-pricing';
  import type { CareerDraftRecommendation } from './career-draft-repository';
  import { CAREER_PLAN_STYLE_OPTIONS } from './career-plan-repository';
  import CareerParentRanking from './CareerParentRanking.svelte';
  import { openWithoutTab } from '@/services/umapyon/umapyon-webview';

  interface Props {
    accountId: string;
    draft: CareerDraftRecommendation;
    traineeName?: string | null;
    cardName?: (supportCardId: number) => string;
    hideTitle?: boolean;
  }

  let {
    accountId,
    draft,
    traineeName = null,
    cardName = (id: number) => `Support ${id}`,
    hideTitle = false
  }: Props = $props();

  let pricingError = $state('');
  let pricingBusy = $state(false);
  let skillCatalog = $state.raw<Map<number, SkillData> | null>(null);

  const hasPlan = $derived(draft.source !== 'none');
  const styleLabel = $derived(
    CAREER_PLAN_STYLE_OPTIONS.find((option) => option.id === draft.style)?.label ?? draft.style
  );

  const KIND_LABELS: Record<string, string> = {
    speed: 'Speed',
    stamina: 'Stamina',
    power: 'Power',
    guts: 'Guts',
    wiz: 'Wit',
    friend: 'Friend',
    group: 'Group',
    train: 'Train'
  };

  function slotKindLabel(kind: string | null, role: string): string {
    const key = (kind ?? role).toLowerCase();
    return KIND_LABELS[key] ?? key;
  }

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
      else openWithoutTab(url);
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
        return 'No roster uploaded';
      case 'login':
        return 'Login roster';
      case 'memory':
        return 'Live roster';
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
      ? `${inventoryLabel(draft.inventory_state)} (stale)`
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

<div class="career-draft">
  <header class="career-draft__head">
    <div class="career-draft__summary">
      {#if !hideTitle}
        <h3 class="career-draft__title">{traineeName ?? `Trainee ${draft.card_id}`}</h3>
      {/if}
      <span class="career-draft__context">
        {scenarioLabel(draft.scenario_id) ?? `Scenario ${draft.scenario_id}`} · {styleLabel}
      </span>
    </div>
    <Badge tone={draft.stale || draft.inventory_state === 'none' ? 'warning' : 'neutral'}>
      {inventoryText}
    </Badge>
  </header>

  <ul class="career-draft__slots">
    {#each draft.slots as slot, index (`${slot.role}:${index}`)}
      <li class="career-draft__slot">
        <span class="career-draft__slot-index">{index + 1}</span>
        <span class="career-draft__slot-kind">{slotKindLabel(slot.kind, slot.role)}</span>
        <span class="career-draft__slot-name">
          {#if slot.pick}
            <img
              class="career-draft__slot-art"
              src={supportCardHalf(slot.pick.support_card_id)}
              alt=""
              loading="lazy"
              width="24"
              height="24"
            />
            <span class="career-draft__slot-label">{cardName(slot.pick.support_card_id)}</span>
            {#if slot.pick.owned}
              <Badge tone="success">LB{slot.pick.limit_break ?? 0}</Badge>
            {:else if slot.role === 'friend'}
              <Badge tone="accent">Borrow</Badge>
            {:else}
              <Badge tone="neutral">Not owned</Badge>
            {/if}
          {:else}
            <span class="career-draft__slot-empty">No pick</span>
          {/if}
        </span>
        {#if slot.why}
          <span class="career-draft__why">{slot.why}</span>
        {/if}
      </li>
    {/each}
    {#if draft.slots.length === 0}
      <li class="career-draft__note">No deck slots set.</li>
    {/if}
  </ul>

  {#if hasPlan}
    <div class="career-draft__targets-bar">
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
        <div>
          <dt>Wanted SP</dt>
          <dd>{wantedSkillPoints === null ? '-' : wantedSkillPoints}</dd>
        </div>
      </dl>

      <Button
        variant="secondary"
        size="sm"
        disabled={pricingBusy}
        onclick={() => void priceInSimulator()}
      >
        Price in simulator
      </Button>
    </div>
    {#if pricingError}
      <Banner
        title={pricingError}
        tone="warning"
        reportable={false}
      />
    {/if}
  {/if}

  <div class="career-draft__columns">
    <section class="career-draft__section">
      <div class="career-draft__section-head">
        <h4>Race schedule</h4>
        {#if draft.schedule}
          <span class="career-draft__section-meta">{draft.schedule.name}</span>
        {/if}
      </div>
      {#if draft.schedule}
        {#if draft.schedule.entries.length > 0}
          <ol class="career-draft__schedule-list">
            {#each draft.schedule.entries as entry (`${entry.year}:${entry.program_id}`)}
              <li>
                <span class="career-draft__schedule-when">{scheduleEntryWhen(entry)}</span>
                <span class="career-draft__schedule-name">{entry.name}</span>
                <Badge tone="neutral">{entry.grade}</Badge>
              </li>
            {/each}
          </ol>
        {:else}
          <p class="career-draft__note">No races in this schedule.</p>
        {/if}
      {:else}
        <p class="career-draft__note">No schedule selected.</p>
      {/if}
    </section>

    <section class="career-draft__section">
      <div class="career-draft__section-head">
        <h4>Parents</h4>
      </div>
      {#each draft.parent_targets as parents, index (index)}
        <ul class="career-draft__parent-targets">
          {#if parents.blue.length > 0}
            <li>
              <strong>Blue:</strong>
              {factorNames(parents.blue)}
            </li>
          {/if}
          {#if parents.pink.length > 0}
            <li>
              <strong>Pink:</strong>
              {factorNames(parents.pink)}
            </li>
          {/if}
          {#if parents.green?.length}
            <li>
              <strong>Green</strong>
              {factorNames(parents.green)}
            </li>
          {/if}
          {#if parents.white.length > 0}
            <li>
              <strong>White:</strong>
              {factorNames(parents.white)}
            </li>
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
    </section>
  </div>

  {#if draft.missing.length > 0}
    <p class="career-draft__note">
      Missing {draft.missing.length}
      {draft.missing.length === 1 ? 'recommended card' : 'recommended cards'}: {draft.missing
        .map((id) => cardName(id))
        .join(', ')}
    </p>
  {/if}

  {#if draft.warnings.length > 0}
    <div class="career-draft__warnings">
      {#each draft.warnings as warning, index (`${warning.code}:${index}`)}
        <Banner
          title={warning.message}
          tone="warning"
          reportable={false}
        />
      {/each}
    </div>
  {/if}
</div>

<style>
  @import './career-draft.css';
</style>
