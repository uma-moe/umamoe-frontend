<script lang="ts">
  import { SKILL_POINTS_ICON, statIcon, supportCardHalf } from '@/lib/game-assets/art-links';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import {
    supportCardDisplay,
    supportTypeName,
    type SupportCardData
  } from '@/lib/game-data/support-cards/support-card-details';
  import type { DetailFilter, DetailStatField } from '../../../hakuraku-types';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import {
    APTITUDE_FILTER_FIELDS,
    APTITUDE_GRADE_OPTIONS,
    APTITUDE_MODE_OPTIONS,
    MAX_SLOT_DETAILS,
    STAT_FILTER_FIELDS,
    SUPPORT_LB_OPTIONS,
    buildSkillPickerOptions,
    buildSupportPickerOptions,
    detailsToDraft,
    draftFilterCount,
    draftHasAnyInput,
    draftToDetails,
    emptySlotDraft,
    formatSkillDisplay,
    type SlotDetailsDraft,
    type SlotDetailsErrorTargets,
    type SlotDetailsErrors
  } from './slot-details';

  interface Props {
    open: boolean;
    title: string;
    subtitle?: string;
    details: readonly DetailFilter[];
    skillCatalog?: Map<number, SkillData>;
    releasedSkillIds?: ReadonlySet<number>;
    supportCards?: readonly SupportCardData[];
    skillCatalogError?: string;
    supportCatalogError?: string;
    onapply: (details: DetailFilter[]) => void;
    onclose?: () => void;
  }

  let {
    open = $bindable(false),
    title,
    subtitle,
    details,
    skillCatalog,
    releasedSkillIds,
    supportCards,
    skillCatalogError = '',
    supportCatalogError = '',
    onapply,
    onclose
  }: Props = $props();

  const instanceId = $props.id();

  let draft = $state<SlotDetailsDraft>(emptySlotDraft());
  let errors = $state<SlotDetailsErrors>({});
  let errorTargets = $state<SlotDetailsErrorTargets>({});
  let skillMode = $state<'include' | 'exclude'>('include');
  let supportMode = $state<'include' | 'exclude'>('include');
  let skillQuery = $state('');
  let supportQuery = $state('');
  let skillAnchor = $state<HTMLDivElement>();
  let supportAnchor = $state<HTMLDivElement>();

  $effect(() => {
    if (!open) {
      skillQuery = '';
      supportQuery = '';
      return;
    }

    draft = detailsToDraft(details);
    errors = {};
    errorTargets = {};
    skillMode = 'include';
    supportMode = 'include';
    skillQuery = '';
    supportQuery = '';
  });

  const supportMap = $derived(new Map((supportCards ?? []).map((card) => [card.id, card])));

  const selectedSkillIds = $derived(new Set(draft.skills.map((entry) => entry.id)));
  const selectedSupportIds = $derived(new Set(draft.supports.map((entry) => entry.id)));

  const skillOptions = $derived(
    buildSkillPickerOptions(skillCatalog, releasedSkillIds, selectedSkillIds)
  );
  const supportOptions = $derived(buildSupportPickerOptions(supportCards, selectedSupportIds));

  const skillEmptyText = $derived(
    skillCatalogError
      ? 'Skill names could not be loaded.'
      : skillCatalog === undefined
        ? 'Loading skills…'
        : 'No matching skills'
  );
  const supportEmptyText = $derived(
    supportCatalogError
      ? supportCatalogError
      : supportCards === undefined
        ? 'Loading support cards…'
        : 'No matching support cards'
  );

  const filterCount = $derived(draftFilterCount(draft));
  const atLimit = $derived(filterCount >= MAX_SLOT_DETAILS);
  const canClear = $derived(draftHasAnyInput(draft));

  function clearStatError(field: DetailStatField) {
    if (!errors[field]) return;

    const next = { ...errors };
    delete next[field];
    errors = next;

    const nextTargets = { ...errorTargets };
    delete nextTargets[field];
    errorTargets = nextTargets;
  }

  function clearLimitError() {
    if (!errors.limit) return;

    const next = { ...errors };
    delete next.limit;
    errors = next;
  }

  function addSkill(value: string) {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) return;
    if (atLimit || draft.skills.some((entry) => entry.id === id)) return;

    draft.skills = [...draft.skills, { id, exclude: skillMode === 'exclude' }];
    clearLimitError();
  }

  function toggleSkillMode(id: number) {
    draft.skills = draft.skills.map((entry) =>
      entry.id === id ? { ...entry, exclude: !entry.exclude } : entry
    );
  }

  function removeSkill(id: number) {
    draft.skills = draft.skills.filter((entry) => entry.id !== id);
    clearLimitError();
  }

  function addSupport(value: string) {
    const id = Number(value);
    if (!Number.isInteger(id) || id <= 0) return;
    if (atLimit || draft.supports.some((entry) => entry.id === id)) return;

    draft.supports = [...draft.supports, { id, exclude: supportMode === 'exclude', lb: '' }];
    clearLimitError();
  }

  function toggleSupportMode(id: number) {
    draft.supports = draft.supports.map((entry) =>
      entry.id === id ? { ...entry, exclude: !entry.exclude } : entry
    );
  }

  function setSupportLb(id: number, lb: string) {
    draft.supports = draft.supports.map((entry) => (entry.id === id ? { ...entry, lb } : entry));
  }

  function removeSupport(id: number) {
    draft.supports = draft.supports.filter((entry) => entry.id !== id);
    clearLimitError();
  }

  function clearDraft() {
    draft = emptySlotDraft();
    errors = {};
    errorTargets = {};
    skillQuery = '';
    supportQuery = '';
  }

  function closeDialog() {
    open = false;
    onclose?.();
  }

  function applyDraft() {
    const result = draftToDetails(draft);
    errors = result.errors;
    errorTargets = result.errorTargets;

    const firstInvalidStat = STAT_FILTER_FIELDS.find(({ field }) => result.errors[field]);
    if (firstInvalidStat) {
      const suffix = result.errorTargets[firstInvalidStat.field] === 'max' ? 'max' : 'min';
      document.getElementById(`${instanceId}-${firstInvalidStat.field}-${suffix}`)?.focus();
      return;
    }

    if (result.errors.limit) return;

    onapply(result.details);
    open = false;
    onclose?.();
  }

  function handleStatKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (event.isComposing || event.keyCode === 229) return;
    applyDraft();
  }

  function supportDisplayLabel(id: number): { name: string; meta: string } {
    const card = supportMap.get(String(id));
    if (!card) return { name: `Support #${id}`, meta: '' };

    const display = supportCardDisplay(card);
    const rarity =
      card.rarity === 3 ? 'SSR' : card.rarity === 2 ? 'SR' : card.rarity === 1 ? 'R' : '';
    const type = supportTypeName(card.type);
    const titlePart = display.title && display.title !== display.character ? display.title : '';

    return {
      name: display.character,
      meta: [titlePart, [rarity, type].filter(Boolean).join(' ')].filter(Boolean).join(' ')
    };
  }
</script>

<div class="slot-details-host">
  <Dialog
    id="{instanceId}-dialog"
    bind:open
    {title}
    description={subtitle}
    compact
    maxWidth="820px"
    maxHeight="88dvh"
    mobileMaxHeight="92dvh"
    contentPadding="14px"
    mobileContentPadding="10px"
    onclose={() => onclose?.()}
  >
    <div class="details-stack">
      <section
        class="detail-section"
        aria-labelledby="{instanceId}-stats-title"
      >
        <h3 id="{instanceId}-stats-title">Stats</h3>
        <div class="stat-grid">
          {#each STAT_FILTER_FIELDS as { field, label } (field)}
            {@const statError = errors[field]}
            {@const statTarget = errorTargets[field]}
            {@const statErrorId = statError ? `${instanceId}-${field}-error` : undefined}
            <div class="stat-column">
              <div class="stat-label">
                <img
                  src={field === 'skillPoints' ? SKILL_POINTS_ICON : statIcon(field)}
                  alt=""
                  width="16"
                  height="16"
                />
                <span>{label}</span>
              </div>
              <!-- svelte-ignore a11y_no_static_element_interactions (Submits stat edits on Enter from child inputs.) -->
              <div
                class="stat-inputs"
                onkeydown={handleStatKeydown}
              >
                <TextField
                  id="{instanceId}-{field}-min"
                  label="{label} minimum"
                  hideLabel
                  type="text"
                  inputmode="numeric"
                  placeholder="Min"
                  ariaInvalid={Boolean(statError && statTarget !== 'max')}
                  ariaDescribedby={statTarget !== 'max' ? statErrorId : undefined}
                  bind:value={draft.stats[field].min}
                  oninput={() => clearStatError(field)}
                />
                <TextField
                  id="{instanceId}-{field}-max"
                  label="{label} maximum"
                  hideLabel
                  type="text"
                  inputmode="numeric"
                  placeholder="Max"
                  ariaInvalid={Boolean(statError && statTarget !== 'min')}
                  ariaDescribedby={statTarget !== 'min' ? statErrorId : undefined}
                  bind:value={draft.stats[field].max}
                  oninput={() => clearStatError(field)}
                />
              </div>
              {#if statError}
                <p
                  id={statErrorId}
                  class="field-error"
                  role="alert"
                >
                  {statError}
                </p>
              {/if}
            </div>
          {/each}
        </div>
      </section>

      <section
        class="detail-section"
        aria-labelledby="{instanceId}-aptitudes-title"
      >
        <h3 id="{instanceId}-aptitudes-title">Aptitudes</h3>
        <div class="aptitude-grid">
          {#each APTITUDE_FILTER_FIELDS as { field, label } (field)}
            <div class="aptitude-group">
              <span class="aptitude-label">{label}</span>
              <div class="aptitude-controls">
                <SelectField
                  id="{instanceId}-{field}-mode"
                  label="{label} comparison"
                  hideLabel
                  bind:value={draft.aptitudes[field].mode}
                  options={APTITUDE_MODE_OPTIONS}
                />
                <SelectField
                  id="{instanceId}-{field}-grade"
                  label="{label} grade"
                  hideLabel
                  bind:value={draft.aptitudes[field].grade}
                  options={APTITUDE_GRADE_OPTIONS}
                />
              </div>
            </div>
          {/each}
        </div>
      </section>

      <section
        class="detail-section"
        aria-labelledby="{instanceId}-cards-title"
      >
        <div class="section-header">
          <h3 id="{instanceId}-cards-title">Skills and support cards</h3>
          {#if filterCount > 0}
            <span class="detail-quota">{filterCount}/{MAX_SLOT_DETAILS} filters</span>
          {/if}
        </div>
        <div class="picker-grid">
          <div class="picker-column">
            <div class="picker-heading">
              <span class="picker-label">Learned skill</span>
              <SegmentedControl
                compact
                label="Learned skill match mode"
                bind:value={skillMode}
                options={[
                  { value: 'include', label: 'Has' },
                  { value: 'exclude', label: 'Without' }
                ]}
              />
            </div>
            <div
              class="picker-anchor"
              bind:this={skillAnchor}
            >
              <Combobox
                id="{instanceId}-skill-search"
                label="Search learned skill"
                hideLabel
                placeholder={atLimit ? 'Filter limit reached' : 'Search skill…'}
                prefixIcon="search"
                action
                disabled={atLimit}
                popupAnchor={skillAnchor}
                bind:query={skillQuery}
                options={skillOptions}
                emptyText={skillEmptyText}
                onchange={addSkill}
              />
            </div>
            {#if draft.skills.length}
              <ul
                class="picked-list"
                aria-label="Selected learned skills"
              >
                {#each draft.skills as entry (entry.id)}
                  {@const display = formatSkillDisplay(entry.id, skillCatalog)}
                  {@const icon = display.icon}
                  {@const name = display.name}
                  <li>
                    <div class="picked-identity">
                      {#if icon}
                        <img
                          class="picked-icon"
                          src={icon}
                          alt=""
                          width="20"
                          height="20"
                        />
                      {/if}
                      <span
                        class="picked-name"
                        title={name}
                      >
                        {name}
                      </span>
                    </div>
                    <div class="picked-actions">
                      <Button
                        size="sm"
                        variant="secondary"
                        ariaLabel={'Toggle match mode for ' + name}
                        ariaPressed={entry.exclude}
                        onclick={() => toggleSkillMode(entry.id)}
                      >
                        <span
                          class="mode-dot"
                          class:exclude={entry.exclude}
                          aria-hidden="true"
                        ></span>
                        {entry.exclude ? 'Without' : 'Has'}
                      </Button>
                      <IconButton
                        icon="close"
                        size="sm"
                        label={'Remove ' + name}
                        onclick={() => removeSkill(entry.id)}
                      />
                    </div>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>

          <div class="picker-column">
            <div class="picker-heading">
              <span class="picker-label">Support card</span>
              <SegmentedControl
                compact
                label="Support card match mode"
                bind:value={supportMode}
                options={[
                  { value: 'include', label: 'Has' },
                  { value: 'exclude', label: 'Without' }
                ]}
              />
            </div>
            <div
              class="picker-anchor"
              bind:this={supportAnchor}
            >
              <Combobox
                id="{instanceId}-support-search"
                label="Search support card"
                hideLabel
                placeholder={atLimit ? 'Filter limit reached' : 'Search support card…'}
                prefixIcon="search"
                action
                disabled={atLimit}
                popupAnchor={supportAnchor}
                bind:query={supportQuery}
                options={supportOptions}
                emptyText={supportEmptyText}
                onchange={addSupport}
              />
            </div>
            {#if draft.supports.length}
              <ul
                class="picked-list"
                aria-label="Selected support cards"
              >
                {#each draft.supports as entry (entry.id)}
                  {@const info = supportDisplayLabel(entry.id)}
                  <li>
                    <div class="picked-identity">
                      <img
                        class="picked-card"
                        src={supportCardHalf(entry.id)}
                        alt=""
                        width="22"
                        height="22"
                      />
                      <span
                        class="picked-copy"
                        title={info.meta ? `${info.name} ${info.meta}` : info.name}
                      >
                        <strong class="picked-name">{info.name}</strong>
                        {#if info.meta}
                          <small>{info.meta}</small>
                        {/if}
                      </span>
                    </div>
                    <div class="picked-actions">
                      <Button
                        size="sm"
                        variant="secondary"
                        ariaLabel={'Toggle match mode for ' + info.name}
                        ariaPressed={entry.exclude}
                        onclick={() => toggleSupportMode(entry.id)}
                      >
                        <span
                          class="mode-dot"
                          class:exclude={entry.exclude}
                          aria-hidden="true"
                        ></span>
                        {entry.exclude ? 'Without' : 'Has'}
                      </Button>
                      <div class="lb-select">
                        <SelectField
                          id="{instanceId}-support-lb-{entry.id}"
                          label={'Limit break for ' + info.name}
                          hideLabel
                          value={entry.lb}
                          options={SUPPORT_LB_OPTIONS}
                          onchange={(value) => setSupportLb(entry.id, value)}
                        />
                      </div>
                      <IconButton
                        icon="close"
                        size="sm"
                        label={'Remove ' + info.name}
                        onclick={() => removeSupport(entry.id)}
                      />
                    </div>
                  </li>
                {/each}
              </ul>
            {/if}
          </div>
        </div>
      </section>

      {#if errors.limit}
        <p
          class="field-error"
          role="alert"
        >
          {errors.limit}
        </p>
      {/if}
    </div>

    {#snippet actions()}
      <div class="dialog-footer-actions">
        <Button
          variant="secondary"
          size="sm"
          disabled={!canClear}
          onclick={clearDraft}
        >
          Clear details
        </Button>
        <div class="dialog-footer-end">
          <Button
            variant="secondary"
            size="sm"
            onclick={closeDialog}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            size="sm"
            onclick={applyDraft}
          >
            Apply filters
          </Button>
        </div>
      </div>
    {/snippet}
  </Dialog>
</div>

<style>
  @import './cm-slot-details-dialog.css';
</style>
