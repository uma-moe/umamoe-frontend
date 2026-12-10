<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Combobox, { type ComboboxOption } from '@/components/controls/Combobox.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import FilterChip from '@/components/filters/FilterChip.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import {
    factorImage,
    factorMetadata,
    factorOptions,
    loadFactorArtwork,
    watchFactors
  } from '@/lib/game-data/factors/factors';
  import RunBar from '@/pages/simulator/shell/RunBar.svelte';
  import {
    BLUE_FACTOR_TEXT,
    PINK_FACTOR_TEXT,
    resolveFactorChoices,
    whiteFactorOptions,
    type FactorChoice
  } from '../career-plan-factors';
  import CareerParentRanking from '../CareerParentRanking.svelte';
  import { normalizeParentsPayload, type SetupPlanDraft } from './career-setup-state';

  interface Props {
    accountId: string;
    cardId: number;
    traineeName: string;
    planDraft: SetupPlanDraft;
    saving?: boolean;
    error?: string;
    notice?: string;
    onUpdatePlanDraft: (updater: (current: SetupPlanDraft) => SetupPlanDraft) => void;
    onSave: () => void;
  }

  let {
    accountId,
    cardId,
    traineeName,
    planDraft,
    saving = false,
    error = '',
    notice = '',
    onUpdatePlanDraft,
    onSave
  }: Props = $props();

  let whiteQuery = $state('');
  let whiteAnchor = $state<HTMLDivElement>();
  let artworkReady = $state(false);

  const blueChips = $derived(resolveFactorChoices(BLUE_FACTOR_TEXT, factorOptions('stats')));
  const pinkChips = $derived(resolveFactorChoices(PINK_FACTOR_TEXT, factorOptions('aptitude')));

  const whiteOptions = $derived.by<ComboboxOption[]>(() => {
    void artworkReady;
    const picked = new Set(planDraft.white);
    return whiteFactorOptions(factorOptions())
      .filter((factor) => !picked.has(Number(factor.id)))
      .sort((left, right) => left.text.localeCompare(right.text))
      .map((factor) => {
        const id = Number(factor.id);
        return {
          value: String(id),
          label: factor.text,
          keywords: String(id),
          image: factorImage?.(id)
        };
      });
  });

  const liveParentTargets = $derived(
    normalizeParentsPayload(
      planDraft.blue,
      planDraft.pink,
      planDraft.white,
      planDraft.parentNote,
      planDraft.extraParents
    )
  );

  function toggleList(list: number[], value: number): number[] {
    return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
  }

  function toggleBlue(factorId: number): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      blue: toggleList(current.blue, factorId),
      dirty: { ...current.dirty, parents: true }
    }));
  }

  function togglePink(factorId: number): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      pink: toggleList(current.pink, factorId),
      dirty: { ...current.dirty, parents: true }
    }));
  }

  function whiteName(factorId: number): string {
    return factorMetadata(factorId)?.text ?? `Factor ${factorId}`;
  }

  function addWhite(value: string): void {
    const factorId = Number(value);
    if (!Number.isInteger(factorId) || factorId <= 0) return;
    onUpdatePlanDraft((current) => {
      if (current.white.includes(factorId)) return current;
      return {
        ...current,
        white: [...current.white, factorId],
        dirty: { ...current.dirty, parents: true }
      };
    });
  }

  function removeWhite(factorId: number): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      white: current.white.filter((id) => id !== factorId),
      dirty: { ...current.dirty, parents: true }
    }));
  }

  function updateParentNote(value: string): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      parentNote: value,
      dirty: { ...current.dirty, parents: true }
    }));
  }

  onMount(() => {
    const stopWatching = watchFactors();
    void loadFactorArtwork?.()
      .then(() => {
        artworkReady = true;
      })
      .catch(() => undefined);
    return stopWatching;
  });
</script>

{#snippet factorChips(
  chips: FactorChoice<string>[],
  selected: number[],
  onToggle: (id: number) => void
)}
  <div class="setup-parents__chips">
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

<div class="setup-parents">
  <div class="setup-panel">
    <section class="setup-parents__section">
      <div class="setup-parents__head">
        <h3>Target Parent Sparks</h3>
      </div>

      <div class="setup-parents__group">
        <span class="setup-parents__label">Blue Sparks (Stats)</span>
        {@render factorChips(blueChips, planDraft.blue, toggleBlue)}
      </div>

      <div class="setup-parents__group">
        <span class="setup-parents__label">Pink Sparks (Aptitude)</span>
        {@render factorChips(pinkChips, planDraft.pink, togglePink)}
      </div>

      <div class="setup-parents__group">
        <span class="setup-parents__label">White Sparks (Skills &amp; Races)</span>
        {#if planDraft.white.length > 0}
          <div class="setup-parents__chips">
            {#each planDraft.white as factorId (factorId)}
              <SparkItem
                name={whiteName(factorId)}
                level={3}
                tone="white"
                removeLabel={`Remove ${whiteName(factorId)}`}
                onremove={() => removeWhite(factorId)}
              />
            {/each}
          </div>
        {/if}
        <div
          class="setup-parents__combo"
          bind:this={whiteAnchor}
        >
          <Combobox
            id="setup-white-spark-search"
            label="Add a white spark"
            hideLabel
            placeholder="Search races, skills, scenarios"
            prefixIcon="search"
            options={whiteOptions}
            bind:query={whiteQuery}
            action
            popupAnchor={whiteAnchor}
            maxResults={16}
            emptyText="No matching white sparks."
            onchange={addWhite}
          />
        </div>
      </div>

      <div class="setup-parents__note">
        <TextField
          id="setup-parent-note"
          label="Parent Note"
          maxlength={500}
          placeholder="9* Power / Mile aptitude, high URA white count"
          value={planDraft.parentNote}
          oninput={(event) => updateParentNote((event.currentTarget as HTMLInputElement).value)}
        />
      </div>
    </section>

    <section class="setup-parents__section">
      <div class="setup-parents__head">
        <h3>Best Veteran Pairs</h3>
      </div>

      <CareerParentRanking
        {accountId}
        traineeCardId={cardId}
        {traineeName}
        parentTargets={liveParentTargets}
        hideHeading
      />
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
    label="Save parent sparks"
    tone={planDraft.dirty.parents ? 'warn' : undefined}
    busy={saving}
  >
    {#snippet summary()}
      <strong>
        Blue {planDraft.blue.length}, Pink {planDraft.pink.length}, White {planDraft.white.length}
      </strong>
      {#if planDraft.dirty.parents}
        <span class="blocked">Unsaved parent changes</span>
      {:else}
        <span>Parent spark targets</span>
      {/if}
    {/snippet}

    <Button
      variant="primary"
      size="sm"
      disabled={saving}
      loading={saving}
      onclick={onSave}
    >
      Save parents
    </Button>
  </RunBar>
</div>

<style>
  @import './career-setup-parents.css';
</style>
