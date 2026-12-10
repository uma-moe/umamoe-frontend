<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Combobox, { type ComboboxOption } from '@/components/controls/Combobox.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import { statIconByName } from '@/lib/game-assets/art-links';
  import {
    factorImage,
    factorMetadata,
    factorOptions,
    loadFactorArtwork,
    watchFactors
  } from '@/lib/game-data/factors/factors';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import RunBar from '@/pages/simulator/shell/RunBar.svelte';
  import {
    BLUE_FACTOR_TEXT,
    PINK_FACTOR_TEXT,
    resolveFactorChoices,
    whiteFactorOptions
  } from '../career-plan-factors';
  import CareerParentRanking from '../CareerParentRanking.svelte';
  import {
    CANONICAL_BLUE_FACTOR_IDS,
    CANONICAL_PINK_FACTOR_IDS,
    PINK_FACTOR_GROUPS,
    normalizeParentsPayload,
    type SetupPlanDraft
  } from './career-setup-state';

  interface Props {
    accountId: string;
    cardId: number;
    traineeName: string;
    planDraft: SetupPlanDraft;
    skillCatalog?: ReadonlyMap<number, SkillData> | null;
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
    skillCatalog = null,
    saving = false,
    error = '',
    notice = '',
    onUpdatePlanDraft,
    onSave
  }: Props = $props();

  let whiteQuery = $state('');
  let whiteAnchor = $state<HTMLDivElement>();
  let artworkReady = $state(false);

  const blueChips = $derived(
    resolveFactorChoices(BLUE_FACTOR_TEXT, factorOptions('stats')).map((chip) => ({
      ...chip,
      id: chip.id ?? CANONICAL_BLUE_FACTOR_IDS[chip.key],
      icon: statIconByName(chip.key)
    }))
  );

  const pinkChipMap = $derived(
    new Map(
      resolveFactorChoices(PINK_FACTOR_TEXT, factorOptions('aptitude')).map((chip) => [
        chip.key as string,
        {
          ...chip,
          id: chip.id ?? CANONICAL_PINK_FACTOR_IDS[chip.key]
        }
      ])
    )
  );

  const pinkGroups = $derived(
    PINK_FACTOR_GROUPS.map((group) => ({
      ...group,
      chips: group.keys
        .map((key) => pinkChipMap.get(key))
        .filter((chip): chip is NonNullable<typeof chip> => chip !== undefined)
    }))
  );

  const allWhiteFactors = $derived(whiteFactorOptions(factorOptions()));

  const whiteOptions = $derived.by<ComboboxOption[]>(() => {
    void artworkReady;
    const picked = new Set(planDraft.white);
    return allWhiteFactors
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

  const targetSkillWhiteSuggestions = $derived.by(() => {
    const wantedIds = [...planDraft.skills.needed, ...planDraft.skills.nice];
    if (wantedIds.length === 0 || allWhiteFactors.length === 0) return [];
    const picked = new Set(planDraft.white);
    const whiteByName = new Map(
      allWhiteFactors.map((factor) => [
        factor.text.normalize('NFKC').trim().toLowerCase(),
        Number(factor.id)
      ])
    );
    const seen = new Set<number>();
    const out: Array<{ id: number; name: string }> = [];
    for (const skillId of wantedIds) {
      const skillName = skillCatalog?.get(skillId)?.name;
      if (!skillName) continue;
      const key = skillName.normalize('NFKC').trim().toLowerCase();
      const factorId = whiteByName.get(key);
      if (factorId === undefined || picked.has(factorId) || seen.has(factorId)) continue;
      seen.add(factorId);
      out.push({ id: factorId, name: skillName });
    }
    return out;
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

  const hasAnyTargets = $derived(
    planDraft.blue.length > 0 ||
      planDraft.pink.length > 0 ||
      planDraft.white.length > 0 ||
      planDraft.parentNote.trim().length > 0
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

  function addAllSuggestedWhites(): void {
    if (targetSkillWhiteSuggestions.length === 0) return;
    onUpdatePlanDraft((current) => {
      const next = [
        ...new Set([...current.white, ...targetSkillWhiteSuggestions.map((s) => s.id)])
      ];
      return {
        ...current,
        white: next,
        dirty: { ...current.dirty, parents: true }
      };
    });
  }

  function clearParents(): void {
    onUpdatePlanDraft((current) => ({
      ...current,
      blue: [],
      pink: [],
      white: [],
      parentNote: '',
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

<div class="setup-parents">
  <div class="setup-panel">
    <section class="setup-parents__section">
      <div class="setup-parents__head">
        <h3>Target Parent Sparks</h3>
        {#if hasAnyTargets}
          <Button
            variant="ghost"
            size="sm"
            onclick={clearParents}
          >
            Clear targets
          </Button>
        {/if}
      </div>

      <div class="setup-parents__spark-row">
        <span class="setup-parents__row-label">
          <span
            class="setup-parents__dot setup-parents__dot--blue"
            aria-hidden="true"
          ></span>
          Blue Sparks
        </span>
        <div class="setup-parents__chips">
          {#each blueChips as chip (chip.key)}
            {@const factorId = chip.id}
            {@const active = factorId !== undefined && planDraft.blue.includes(factorId)}
            <button
              type="button"
              class="setup-parents__spark-btn setup-parents__spark-btn--blue"
              class:is-selected={active}
              aria-pressed={active}
              disabled={factorId === undefined}
              onclick={() => {
                if (factorId !== undefined) toggleBlue(factorId);
              }}
            >
              {#if chip.icon}
                <img
                  src={chip.icon}
                  alt=""
                  width="15"
                  height="15"
                />
              {/if}
              <span>{chip.label}</span>
            </button>
          {/each}
        </div>
      </div>

      <div class="setup-parents__spark-row">
        <span class="setup-parents__row-label">
          <span
            class="setup-parents__dot setup-parents__dot--pink"
            aria-hidden="true"
          ></span>
          Pink Sparks
        </span>
        <div class="setup-parents__pink-groups">
          {#each pinkGroups as group (group.id)}
            <div class="setup-parents__pink-group">
              <span class="setup-parents__group-tag">{group.label}</span>
              <div class="setup-parents__chips">
                {#each group.chips as chip (chip.key)}
                  {@const factorId = chip.id}
                  {@const active = factorId !== undefined && planDraft.pink.includes(factorId)}
                  <button
                    type="button"
                    class="setup-parents__spark-btn setup-parents__spark-btn--pink"
                    class:is-selected={active}
                    aria-pressed={active}
                    disabled={factorId === undefined}
                    onclick={() => {
                      if (factorId !== undefined) togglePink(factorId);
                    }}
                  >
                    <span>{chip.label}</span>
                  </button>
                {/each}
              </div>
            </div>
          {/each}
        </div>
      </div>

      <div class="setup-parents__spark-row">
        <span class="setup-parents__row-label">
          <span
            class="setup-parents__dot setup-parents__dot--white"
            aria-hidden="true"
          ></span>
          White Sparks
        </span>
        <div class="setup-parents__white-body">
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
          {#if targetSkillWhiteSuggestions.length > 0}
            <div class="setup-parents__suggestions">
              <div class="setup-parents__suggestions-head">
                <span class="setup-parents__group-tag">From target skills</span>
                <Button
                  variant="ghost"
                  size="sm"
                  onclick={addAllSuggestedWhites}
                >
                  Add all ({targetSkillWhiteSuggestions.length})
                </Button>
              </div>
              <div class="setup-parents__chips">
                {#each targetSkillWhiteSuggestions.slice(0, 12) as item (item.id)}
                  <button
                    type="button"
                    class="setup-parents__spark-btn setup-parents__spark-btn--white"
                    onclick={() => addWhite(String(item.id))}
                  >
                    <span>+ {item.name}</span>
                  </button>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      </div>

      <div class="setup-parents__note-row">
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
    label="Save parent spark targets"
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
