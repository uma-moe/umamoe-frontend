<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import FilterChip from '@/components/filters/FilterChip.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import SupportCardPicker from '@/components/pickers/SupportCardPicker.svelte';
  import type { SupportCardPickerOption } from '@/components/pickers/picker-types';
  import { supportCardHalf } from '@/lib/game-assets/art-links';
  import { factorMetadata, factorOptions, watchFactors } from '@/lib/game-data/factors/factors';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import type { GameRegion } from '../companion-live-state';
  import type { SupportRosterEntry } from '../companion-repository';
  import { normalizeParentsPayload } from './setup/career-setup-state';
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
    defaultStyle?: CareerPlanStyle;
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
    defaultStyle = 'senko',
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
  const SLOT_KIND_OPTIONS = [
    { value: 'speed', label: 'Speed' },
    { value: 'stamina', label: 'Stamina' },
    { value: 'power', label: 'Power' },
    { value: 'guts', label: 'Guts' },
    { value: 'wiz', label: 'Wit' },
    { value: 'friend', label: 'Friend' },
    { value: 'group', label: 'Group' }
  ];
  const STYLE_OPTIONS = CAREER_PLAN_STYLE_OPTIONS.map((option) => ({
    value: option.id,
    label: option.label
  }));

  const ownedIds = $derived(new Set(roster.map((entry) => entry.support_card_id)));
  const blueChips = $derived(resolveFactorChoices(BLUE_FACTOR_TEXT, factorOptions('stats')));
  const pinkChips = $derived(resolveFactorChoices(PINK_FACTOR_TEXT, factorOptions('aptitude')));

  interface DraftSlot {
    role: string;
    kind: string;
    supportCardId: number | null;
    substitutes: number[];
    why: string | null;
  }

  const initialPlan = untrack(() => existing);
  const initialStyle = untrack(() => initialPlan?.style ?? defaultStyle);

  function initialSlots(): DraftSlot[] {
    const existingDeck = initialPlan?.deck ?? [];
    const slots: DraftSlot[] = [];
    for (let index = 0; index < 6; index += 1) {
      const stored = existingDeck[index];
      slots.push({
        role: stored?.role ?? (index === 5 ? 'friend' : 'train'),
        kind:
          stored?.kind ?? (index === 5 ? 'friend' : (SLOT_KIND_OPTIONS[index]?.value ?? 'speed')),
        supportCardId: stored?.picks?.[0] ?? null,
        substitutes: stored?.picks?.slice(1) ?? [],
        why: stored?.why ?? null
      });
    }
    return slots;
  }

  const seed = untrack(() => ({
    name: initialPlan?.name ?? 'default',
    style: initialStyle,
    note: initialPlan?.note ?? '',
    targets: {
      min_speed: String(initialPlan?.targets?.min_speed ?? 1000),
      min_stamina: String(initialPlan?.targets?.min_stamina ?? 600),
      min_power: String(initialPlan?.targets?.min_power ?? 800),
      min_guts: String(initialPlan?.targets?.min_guts ?? 400),
      min_wiz: String(initialPlan?.targets?.min_wiz ?? 900)
    },
    skills: initialPlan?.targets?.skills ?? { needed: [], nice: [], avoid: [] },
    slots: initialSlots(),
    blue: initialPlan?.parents?.[0]?.blue ?? [],
    pink: initialPlan?.parents?.[0]?.pink ?? [],
    green: initialPlan?.parents?.[0]?.green ?? [],
    white: initialPlan?.parents?.[0]?.white ?? [],
    parentNote: initialPlan?.parents?.[0]?.note ?? '',
    visibility: initialPlan?.visibility ?? 'private'
  }));

  let name = $state(seed.name);
  let style = $state<CareerPlanStyle>(seed.style);
  let note = $state(seed.note);
  let targetStrings = $state<Record<(typeof STAT_KEYS)[number], string>>(seed.targets);
  let skills = $state<CareerPlanSkillTargets>(seed.skills);
  let slots = $state<DraftSlot[]>(seed.slots);
  let blue = $state<number[]>(seed.blue);
  let pink = $state<number[]>(seed.pink);
  let green = $state<number[]>(seed.green);
  let white = $state<number[]>(seed.white);
  let whiteQuery = $state('');
  const whiteResults = $derived(searchWhiteFactors(factorOptions(), whiteQuery, white));
  let parentNote = $state(seed.parentNote);
  let visibility = $state<CareerPlanVisibility>(seed.visibility);
  let saving = $state(false);
  let error = $state('');
  let saved = $state<CareerPlanRecord | null>(
    untrack(() => (initialPlan?.plan_id ? initialPlan : null))
  );
  let pickingFor = $state<number | null>(null);
  let pickingId = $state('');

  function toggle(list: number[], value: number): number[] {
    return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  }

  function factorName(factorId: number): string {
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

  function clearSlot(index: number): void {
    slots = slots.map((slot, slotIndex) =>
      slotIndex === index ? { ...slot, supportCardId: null } : slot
    );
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

  function parseStat(raw: string): number {
    const parsed = Math.round(Number(raw));
    if (!Number.isFinite(parsed) || parsed < 0) return 0;
    return Math.min(2000, parsed);
  }

  const extraParents = initialPlan?.parents?.slice(1) ?? [];

  const parentsPayload = $derived(
    normalizeParentsPayload({ blue, pink, green, white, note: parentNote }, extraParents)
  );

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
    slots.filter(
      (slot) =>
        slot.role !== 'friend' && slot.supportCardId !== null && !ownedIds.has(slot.supportCardId)
    ).length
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
        targets: {
          min_speed: parseStat(targetStrings.min_speed),
          min_stamina: parseStat(targetStrings.min_stamina),
          min_power: parseStat(targetStrings.min_power),
          min_guts: parseStat(targetStrings.min_guts),
          min_wiz: parseStat(targetStrings.min_wiz),
          skills
        },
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

  async function stopSharing(): Promise<void> {
    const planId = saved?.plan_id;
    if (!planId) return;
    saving = true;
    error = '';
    try {
      const updated = await careerPlanRepository.setVisibility(accountId, planId, 'private');
      visibility = updated.visibility;
      saved = updated;
      onsaved(updated);
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not update share visibility.';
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
      <FilterChip
        label={chip.label}
        selected={factorId !== undefined && selected.includes(factorId)}
        disabled={factorId === undefined}
        onclick={() => {
          if (factorId !== undefined) onToggle(factorId);
        }}
      />
    {/each}
  </div>
{/snippet}

<section class="career-plan-editor">
  <header class="career-plan-editor__head">
    <div class="career-plan-editor__heading">
      <h3>{initialPlan?.plan_id ? 'Edit plan' : 'Write a plan'}</h3>
      <span class="career-plan-editor__context">
        {traineeName} · {scenarioLabel(scenarioId) ?? `Scenario ${scenarioId}`}
      </span>
    </div>
    {#if onclose}
      <Button
        variant="ghost"
        size="sm"
        onclick={onclose}
      >
        Cancel
      </Button>
    {/if}
  </header>

  <div class="career-plan-editor__row">
    <TextField
      id="career-plan-name"
      label="Name"
      maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
      bind:value={name}
    />
    <SelectField
      id="career-plan-style"
      label="Style"
      options={STYLE_OPTIONS}
      value={style}
      onchange={(next) => (style = next as CareerPlanStyle)}
    />
    <TextField
      id="career-plan-note"
      label="Note"
      maxlength={500}
      placeholder="Two speed cards, dirt start"
      bind:value={note}
    />
  </div>

  <fieldset class="career-plan-editor__section">
    <legend>Minimum stats</legend>
    <div class="career-plan-editor__targets">
      {#each STAT_KEYS as key (key)}
        <TextField
          id={`career-plan-${key}`}
          label={STAT_LABELS[key]}
          type="number"
          min={0}
          max={2000}
          step={50}
          bind:value={targetStrings[key]}
        />
      {/each}
    </div>
  </fieldset>

  <CareerPlanSkillPicker bind:skills />

  <fieldset class="career-plan-editor__section">
    <legend>Support deck ({missingCount} missing)</legend>
    <div class="career-plan-editor__deck">
      {#each slots as slot, index (index)}
        <div class="career-plan-editor__slot">
          <span class="career-plan-editor__slot-index">
            {slot.role === 'friend' ? 'F' : index + 1}
          </span>
          <div class="career-plan-editor__slot-kind">
            <SelectField
              id={`career-plan-slot-kind-${index}`}
              label={`Slot ${index + 1} type`}
              hideLabel
              options={SLOT_KIND_OPTIONS}
              value={slot.kind}
              onchange={(next) =>
                (slots = slots.map((entry, slotIndex) =>
                  slotIndex === index ? { ...entry, kind: next } : entry
                ))}
            />
          </div>
          <span class="career-plan-editor__slot-card">
            {#if slot.supportCardId}
              <img
                class="career-plan-editor__slot-art"
                src={supportCardHalf(slot.supportCardId)}
                alt=""
                loading="lazy"
                width="24"
                height="24"
              />
              <span class="career-plan-editor__slot-label">
                {supportCards.find((card) => Number(card.id) === slot.supportCardId)?.title ??
                  `Support ${slot.supportCardId}`}
              </span>
              {#if slot.role === 'friend'}
                <Badge tone="accent">Borrow</Badge>
              {:else if !ownedIds.has(slot.supportCardId)}
                <Badge tone="neutral">Not owned</Badge>
              {/if}
            {:else}
              <span class="career-plan-editor__slot-empty">Empty</span>
            {/if}
          </span>
          <div class="career-plan-editor__slot-actions">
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
  </fieldset>

  <fieldset class="career-plan-editor__section">
    <legend>Parent sparks</legend>
    <div class="career-plan-editor__parents">
      {@render factorChips(blueChips, blue, (id) => (blue = toggle(blue, id)))}
      {@render factorChips(pinkChips, pink, (id) => (pink = toggle(pink, id)))}

      <div class="career-plan-editor__whites">
        <div class="career-plan-editor__chips">
          {#each green as factorId (factorId)}
            <FilterChip
              label={factorName(factorId)}
              selected
              removable
              onremove={() => (green = green.filter((id) => id !== factorId))}
            />
          {/each}
          {#each white as factorId (factorId)}
            <FilterChip
              label={factorName(factorId)}
              selected
              removable
              onremove={() => (white = white.filter((id) => id !== factorId))}
            />
          {/each}
        </div>
        <TextField
          id="career-plan-white-search"
          label="Add a white spark"
          type="search"
          prefixIcon="search"
          placeholder="Search races, skills, scenarios"
          bind:value={whiteQuery}
        />
        {#if whiteResults.length > 0}
          <ul class="career-plan-editor__whites-results">
            {#each whiteResults as factor (factor.id)}
              <li>
                <Button
                  variant="secondary"
                  size="sm"
                  onclick={() => addWhite(Number(factor.id))}
                >
                  {factor.text}
                </Button>
              </li>
            {/each}
          </ul>
        {/if}
      </div>

      <TextField
        id="career-plan-parent-note"
        label="Parent note"
        maxlength={500}
        bind:value={parentNote}
      />
    </div>
  </fieldset>

  {#if error}
    <Banner
      title={error}
      tone="danger"
      reportable={false}
    />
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
        variant="ghost"
        size="sm"
        disabled={saving}
        onclick={() => void stopSharing()}
      >
        Stop sharing
      </Button>
    {/if}
  </div>
</section>

{#if pickingFor !== null}
  <Dialog
    open={true}
    placement="top"
    title={`Slot ${pickingFor + 1}: pick a support card`}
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
{/if}

<style>
  @import './career-plan-editor.css';
</style>
