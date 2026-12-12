<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import SupportCardPicker from '@/components/pickers/SupportCardPicker.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import { factorMetadata, factorOptions, watchFactors } from '@/lib/game-data/factors/factors';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import type { GameRegion } from '../companion-live-state';
  import type { SupportRosterEntry } from '../companion-repository';
  import CareerPlanSkillPicker from './CareerPlanSkillPicker.svelte';
  import {
    BLUE_FACTOR_TEXT,
    PINK_FACTOR_TEXT,
    resolveFactorChoices,
    searchWhiteFactors,
    type FactorChoice
  } from './career-plan-factors';
  import {
    CAREER_PLAN_NAME_MAX_LENGTH,
    CAREER_PLAN_STYLE_OPTIONS,
    careerPlanRepository,
    type CareerPlanParentsPayload,
    type CareerPlanRecord,
    type CareerPlanSkillTargets,
    type CareerPlanStyle,
    type CareerPlanVisibility
  } from './career-plan-repository';

  interface Props {
    accountId: string;
    region: GameRegion;
    cardId: number;
    scenarioId: number;
    traineeName: string;
    supportCards: SupportCardPickerOption[];
    roster: SupportRosterEntry[];
    existing?: CareerPlanRecord | null;
    onclose?: () => void;
    onsaved: (plan: CareerPlanRecord) => void;
  }

  let {
    accountId,
    region,
    cardId,
    scenarioId,
    traineeName,
    supportCards,
    roster,
    existing = null,
    onclose,
    onsaved
  }: Props = $props();

  const STAT_KEYS = ['min_speed', 'min_stamina', 'min_power', 'min_guts', 'min_wiz'] as const;
  const STAT_LABELS: Record<(typeof STAT_KEYS)[number], string> = {
    min_speed: 'Min Speed',
    min_stamina: 'Min Stamina',
    min_power: 'Min Power',
    min_guts: 'Min Guts',
    min_wiz: 'Min Wit'
  };
  const SLOT_KINDS = ['speed', 'stamina', 'power', 'guts', 'wiz', 'friend', 'group'];

  const ownedIds = $derived(new Set(roster.map((entry) => entry.support_card_id)));

  const blueChips = $derived(resolveFactorChoices(BLUE_FACTOR_TEXT, factorOptions('stats')));
  const pinkChips = $derived(resolveFactorChoices(PINK_FACTOR_TEXT, factorOptions('aptitude')));

  interface DraftSlot {
    role: string;
    kind: string;
    supportCardId: number | null;
    /** Not editable here yet, but kept so saving does not drop them. */
    substitutes: number[];
    why: string | null;
  }

  const initialPlan = untrack(() => existing);
  const seed = untrack(() => ({
    name: initialPlan?.name ?? 'default',
    style: initialPlan?.style ?? 'senko',
    note: initialPlan?.note ?? '',
    targets: {
      min_speed: initialPlan?.targets?.min_speed ?? 1000,
      min_stamina: initialPlan?.targets?.min_stamina ?? 600,
      min_power: initialPlan?.targets?.min_power ?? 800,
      min_guts: initialPlan?.targets?.min_guts ?? 400,
      min_wiz: initialPlan?.targets?.min_wiz ?? 900
    },
    skills: initialPlan?.targets?.skills ?? { needed: [], nice: [], avoid: [] },
    slots: initialSlots(),
    blue: initialPlan?.parents?.[0]?.blue ?? [],
    pink: initialPlan?.parents?.[0]?.pink ?? [],
    white: initialPlan?.parents?.[0]?.white ?? [],
    parentNote: initialPlan?.parents?.[0]?.note ?? '',
    visibility: initialPlan?.visibility ?? 'private'
  }));

  function initialSlots(): DraftSlot[] {
    const existingDeck = initialPlan?.deck ?? [];
    const slots: DraftSlot[] = [];
    for (let index = 0; index < 6; index += 1) {
      const stored = existingDeck[index];
      slots.push({
        role: stored?.role ?? (index === 5 ? 'friend' : 'train'),
        kind: stored?.kind ?? (index === 5 ? 'friend' : (SLOT_KINDS[index] ?? 'speed')),
        supportCardId: stored?.picks?.[0] ?? null,
        substitutes: stored?.picks?.slice(1) ?? [],
        why: stored?.why ?? null
      });
    }
    return slots;
  }

  let name = $state(seed.name);
  let style = $state<CareerPlanStyle>(seed.style);
  let note = $state(seed.note);
  let targets = $state(seed.targets);
  let skills = $state<CareerPlanSkillTargets>(seed.skills);
  let slots = $state<DraftSlot[]>(seed.slots);
  let blue = $state<number[]>(seed.blue);
  let pink = $state<number[]>(seed.pink);
  let white = $state<number[]>(seed.white);
  let whiteQuery = $state('');
  const whiteResults = $derived(searchWhiteFactors(factorOptions(), whiteQuery, white));
  let parentNote = $state(seed.parentNote);
  let visibility = $state<CareerPlanVisibility>(seed.visibility);
  let saving = $state(false);
  let error = $state('');
  let saved = $state<CareerPlanRecord | null>(null);
  let pickingFor = $state<number | null>(null);
  let pickingId = $state('');

  function toggle(list: number[], value: number): number[] {
    return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  }

  function whiteName(factorId: number): string {
    return factorMetadata(factorId)?.text ?? `Factor ${factorId}`;
  }

  function addWhite(factorId: number): void {
    if (white.includes(factorId)) return;
    white = [...white, factorId];
    whiteQuery = '';
  }

  function openPicker(index: number): void {
    pickingId = slots[index]?.supportCardId ? String(slots[index]?.supportCardId) : '';
    pickingFor = index;
  }

  function setSlotPick(values: string[]): void {
    if (pickingFor === null) return;
    const picked = Number(values[0] ?? pickingId);
    slots = slots.map((slot, slotIndex) =>
      slotIndex === pickingFor
        ? { ...slot, supportCardId: Number.isFinite(picked) && picked > 0 ? picked : null }
        : slot
    );
    pickingFor = null;
  }

  // Only the first parent target is editable here, the rest are kept as stored.
  const extraParents = initialPlan?.parents?.slice(1) ?? [];

  const parentsPayload = $derived<CareerPlanParentsPayload[]>([
    { blue, pink, white, note: parentNote.trim() || null },
    ...extraParents
  ]);

  const deckPayload = $derived(
    slots.flatMap((slot) => {
      const primary = slot.supportCardId;
      if (primary === null) return [];

      const substitutes = slot.substitutes.filter((id) => id !== primary);
      return [
        { role: slot.role, kind: slot.kind, picks: [primary, ...substitutes], why: slot.why }
      ];
    })
  );

  const missingCount = $derived(
    slots.filter((slot) => slot.supportCardId !== null && !ownedIds.has(slot.supportCardId)).length
  );

  async function save(nextVisibility: CareerPlanVisibility): Promise<void> {
    const planName = name.trim();
    if (!planName) {
      error = 'Give the plan a name.';
      return;
    }

    saving = true;
    error = '';
    try {
      const record = await careerPlanRepository.save(accountId, {
        region,
        name: planName,
        card_id: cardId,
        scenario_id: scenarioId,
        style,
        targets: { ...targets, skills },
        deck: deckPayload,
        parents: parentsPayload,
        note: note.trim() || null
      });
      const shared =
        record.visibility === nextVisibility
          ? record
          : await careerPlanRepository.setVisibility(accountId, record.plan_id, nextVisibility);
      visibility = shared.visibility;
      saved = shared;
      onsaved(shared);
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not save the plan.';
    } finally {
      saving = false;
    }
  }

  function copyShareLink(shareId: string): void {
    const url = new URL(`/career-plans/${shareId}`, window.location.origin).href;
    void navigator.clipboard?.writeText(url).catch(() => undefined);
  }

  onMount(() => watchFactors());
</script>

{#snippet factorChips(
  chips: FactorChoice<string>[],
  selected: number[],
  onToggle: (id: number) => void
)}
  <div class="career-plan-editor__chips">
    {#each chips as chip (chip.key)}
      {@const factorId = chip.id}
      <button
        type="button"
        class="career-plan-editor__chip"
        class:career-plan-editor__chip--on={factorId !== undefined && selected.includes(factorId)}
        disabled={factorId === undefined}
        title={factorId === undefined ? 'Waiting for the factor catalog' : undefined}
        onclick={() => {
          if (factorId !== undefined) onToggle(factorId);
        }}
      >
        {chip.key}
      </button>
    {/each}
  </div>
{/snippet}

<section class="career-plan-editor">
  <header class="career-plan-editor__head">
    <div>
      <h3>{existing ? 'Edit your plan' : 'Write a plan'}</h3>
      <p>
        {traineeName}, {scenarioLabel(scenarioId) ?? `Scenario ${scenarioId}`}. Save it privately,
        or share it so the next trainer with this trainee sees it.
      </p>
    </div>
    {#if onclose}
      <Button
        variant="secondary"
        size="sm"
        onclick={onclose}
      >
        Close
      </Button>
    {/if}
  </header>

  <div class="career-plan-editor__row">
    <label>
      Name
      <input
        type="text"
        required
        maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
        bind:value={name}
      />
    </label>
    <label>
      Style
      <select
        value={style}
        onchange={(event) =>
          (style = (event.currentTarget as HTMLSelectElement).value as CareerPlanStyle)}
      >
        {#each CAREER_PLAN_STYLE_OPTIONS as option (option.id)}
          <option value={option.id}>{option.label}</option>
        {/each}
      </select>
    </label>
    <label>
      Note
      <input
        type="text"
        maxlength="500"
        placeholder="Two speed cards, dirt start"
        value={note}
        oninput={(event) => (note = (event.currentTarget as HTMLInputElement).value)}
      />
    </label>
  </div>

  <fieldset class="career-plan-editor__targets">
    <legend>Targets</legend>
    {#each STAT_KEYS as key (key)}
      <label>
        {STAT_LABELS[key]}
        <input
          type="number"
          min="0"
          max="2000"
          step="50"
          value={targets[key]}
          oninput={(event) =>
            (targets = {
              ...targets,
              [key]: Number((event.currentTarget as HTMLInputElement).value) || 0
            })}
        />
      </label>
    {/each}
  </fieldset>

  <CareerPlanSkillPicker bind:skills />

  <fieldset class="career-plan-editor__deck">
    <legend>Support deck ({missingCount} not owned)</legend>
    {#each slots as slot, index (index)}
      <div class="career-plan-editor__slot">
        <span class="career-plan-editor__slot-index">{index + 1}</span>
        <select
          value={slot.kind}
          onchange={(event) =>
            (slots = slots.map((entry, slotIndex) =>
              slotIndex === index
                ? { ...entry, kind: (event.currentTarget as HTMLSelectElement).value }
                : entry
            ))}
        >
          {#each SLOT_KINDS as kind (kind)}
            <option value={kind}>{kind}</option>
          {/each}
        </select>
        <span class="career-plan-editor__slot-card">
          {#if slot.supportCardId}
            {supportCards.find((card) => Number(card.id) === slot.supportCardId)?.title ??
              `Support ${slot.supportCardId}`}
            {#if !ownedIds.has(slot.supportCardId)}
              <span class="career-plan-editor__badge">not owned</span>
            {/if}
          {:else}
            empty
          {/if}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onclick={() => openPicker(index)}
        >
          Pick
        </Button>
      </div>
    {/each}
  </fieldset>

  <fieldset class="career-plan-editor__parents">
    <legend>Parent sparks</legend>
    {@render factorChips(blueChips, blue, (id) => (blue = toggle(blue, id)))}
    {@render factorChips(pinkChips, pink, (id) => (pink = toggle(pink, id)))}
    <div class="career-plan-editor__whites">
      <span class="career-plan-editor__whites-label">White sparks</span>
      <div class="career-plan-editor__chips">
        {#each white as factorId (factorId)}
          <button
            type="button"
            class="career-plan-editor__chip career-plan-editor__chip--on"
            aria-label={`Remove ${whiteName(factorId)}`}
            onclick={() => (white = white.filter((id) => id !== factorId))}
          >
            {whiteName(factorId)}
          </button>
        {:else}
          <span class="career-plan-editor__chip">none</span>
        {/each}
      </div>
      <label>
        Add a white spark
        <input
          type="search"
          placeholder="Search races, skills and scenarios"
          bind:value={whiteQuery}
        />
      </label>
      {#if whiteResults.length > 0}
        <ul class="career-plan-editor__whites-results">
          {#each whiteResults as factor (factor.id)}
            <li>
              <button
                type="button"
                class="career-plan-editor__whites-add"
                onclick={() => addWhite(Number(factor.id))}
              >
                {factor.text}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
    <label>
      Parent note
      <input
        type="text"
        value={parentNote}
        oninput={(event) => (parentNote = (event.currentTarget as HTMLInputElement).value)}
      />
    </label>
  </fieldset>

  {#if error}
    <p class="career-plan-editor__error">{error}</p>
  {/if}

  <div class="career-plan-editor__actions">
    <Button
      variant="secondary"
      size="sm"
      disabled={saving}
      onclick={() => void save('private')}
    >
      Save private
    </Button>
    <Button
      variant="primary"
      size="sm"
      disabled={saving}
      onclick={() => void save('public')}
    >
      Save and share
    </Button>
    {#if saved?.share_id && visibility !== 'private'}
      <Button
        variant="secondary"
        size="sm"
        onclick={() => saved?.share_id && copyShareLink(saved.share_id)}
      >
        Copy share link
      </Button>
      <Button
        variant="secondary"
        size="sm"
        disabled={saving}
        onclick={() => void save('private')}
      >
        Stop sharing
      </Button>
    {/if}
  </div>
</section>

{#if pickingFor !== null}
  <section class="career-plan-editor__picker">
    <header class="career-plan-editor__picker-head">
      <span>Slot {pickingFor + 1}: pick a support card</span>
      <Button
        variant="secondary"
        size="sm"
        onclick={() => (pickingFor = null)}
      >
        Close
      </Button>
    </header>
    <SupportCardPicker
      options={supportCards}
      bind:value={pickingId}
      onselect={() => setSlotPick([pickingId])}
    />
  </section>
{/if}

<style>
  @import './career-plan-editor.css';
</style>
