<script lang="ts">
  import { onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Combobox, { type ComboboxOption } from '@/components/controls/Combobox.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import SparkItem from '@/components/sparks/SparkItem.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import { statIconByName } from '@/lib/game-assets/art-links';
  import {
    factorImage,
    factorMetadata,
    factorOptions,
    loadFactorArtwork,
    watchFactors
  } from '@/lib/game-data/factors/factors';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import { CAREER_PLAN_NAME_MAX_LENGTH } from '../career-plan-repository';
  import {
    BLUE_FACTOR_TEXT,
    PINK_FACTOR_TEXT,
    resolveFactorChoices,
    whiteFactorOptions
  } from '../career-plan-factors';
  import CareerParentRanking from '../CareerParentRanking.svelte';
  import type { SparkPriorityMode } from '../career-sparks';
  import {
    CANONICAL_BLUE_FACTOR_IDS,
    CANONICAL_PINK_FACTOR_IDS,
    PINK_FACTOR_GROUPS,
    normalizeParentsPayload
  } from './career-setup-state';
  import type { SetupParentData } from './setup-library';

  interface Props {
    name: string;
    data: SetupParentData;
    accountId: string;
    defaultTraineeCardId?: number | null;
    characterOptions: CharacterPickerOption[];
    characterName: (cardId: number) => string;
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    linkedSkillIds?: readonly number[];
    usageCount?: number;
    isArmed?: boolean;
    isCustomOverride?: boolean;
    onRename?: (name: string) => void;
    onChange: (updater: (current: SetupParentData) => SetupParentData) => void;
    onArmForCareer?: () => void;
    onDuplicate?: () => void;
    onDelete?: () => void;
    onPromoteToReusable?: () => void;
  }

  let {
    name,
    data,
    accountId,
    defaultTraineeCardId = null,
    characterOptions,
    characterName,
    skillCatalog,
    linkedSkillIds = [],
    usageCount = 0,
    isArmed = false,
    isCustomOverride = false,
    onRename,
    onChange,
    onArmForCareer,
    onDuplicate,
    onDelete,
    onPromoteToReusable
  }: Props = $props();

  const PRIORITY_OPTIONS: Segment[] = [
    { value: 'balanced', label: 'Balanced' },
    { value: 'blue', label: 'Blue' },
    { value: 'pink', label: 'Pink' },
    { value: 'whites', label: 'Whites' }
  ];

  let whiteQuery = $state('');
  let whiteAnchor = $state<HTMLDivElement>();
  let artworkReady = $state(false);
  let rankingTraineeOverride = $state<number | null>(null);

  const rankingTraineeCardId = $derived(rankingTraineeOverride ?? defaultTraineeCardId);

  const traineeSelectOptions = $derived([
    { value: '', label: 'Select trainee to rank veteran pairs...' },
    ...characterOptions.map((opt) => ({ value: opt.id, label: opt.name }))
  ]);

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
    const picked = new Set(data.white);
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

  const skillWhiteSuggestions = $derived.by(() => {
    if (linkedSkillIds.length === 0 || allWhiteFactors.length === 0) return [];
    const picked = new Set(data.white);
    const whiteByName = new Map(
      allWhiteFactors.map((factor) => [
        factor.text.normalize('NFKC').trim().toLowerCase(),
        Number(factor.id)
      ])
    );
    const seen = new Set<number>();
    const out: Array<{ id: number; name: string }> = [];
    for (const skillId of linkedSkillIds) {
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
    normalizeParentsPayload(data.blue, data.pink, data.white, data.note)
  );

  const hasTargets = $derived(
    data.blue.length > 0 || data.pink.length > 0 || data.white.length > 0 || data.note.trim().length > 0
  );

  function toggleList(list: number[], id: number): number[] {
    return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
  }

  function toggleBlue(factorId: number): void {
    onChange((current) => ({ ...current, blue: toggleList(current.blue, factorId) }));
  }

  function togglePink(factorId: number): void {
    onChange((current) => ({ ...current, pink: toggleList(current.pink, factorId) }));
  }

  function addWhite(raw: string): void {
    const factorId = Number(raw);
    if (!Number.isInteger(factorId) || factorId <= 0) return;
    onChange((current) =>
      current.white.includes(factorId) ? current : { ...current, white: [...current.white, factorId] }
    );
  }

  function removeWhite(factorId: number): void {
    onChange((current) => ({
      ...current,
      white: current.white.filter((id) => id !== factorId)
    }));
  }

  function addAllSuggestedWhites(): void {
    if (skillWhiteSuggestions.length === 0) return;
    onChange((current) => ({
      ...current,
      white: [...new Set([...current.white, ...skillWhiteSuggestions.map((s) => s.id)])]
    }));
  }

  function whiteName(factorId: number): string {
    return factorMetadata(factorId)?.text ?? `Factor ${factorId}`;
  }

  function clearAll(): void {
    onChange((current) => ({ ...current, blue: [], pink: [], white: [], note: '' }));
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

<div class="setup-sheet">
  <div class="setup-sheet__head">
    <div class="setup-sheet__identity">
      <div class="setup-sheet__name-field">
        <TextField
          id="parents-setup-name"
          label="Parents setup name"
          hideLabel
          maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
          placeholder="Parents setup name"
          value={name}
          oninput={(event) => onRename?.((event.currentTarget as HTMLInputElement).value)}
        />
      </div>
      {#if isCustomOverride}
        <Badge tone="warning">Uma override</Badge>
      {:else if usageCount > 0}
        <Badge tone="neutral">
          Used by {usageCount} {usageCount === 1 ? 'Uma' : 'Umas'}
        </Badge>
      {/if}
    </div>

    <div class="setup-sheet__head-actions">
      {#if isCustomOverride && onPromoteToReusable}
        <Button
          variant="secondary"
          size="sm"
          onclick={onPromoteToReusable}
        >
          Save as reusable
        </Button>
      {/if}
      {#if onArmForCareer}
        <Button
          variant={isArmed ? 'secondary' : 'primary'}
          size="sm"
          onclick={onArmForCareer}
        >
          {#if isArmed}
            <span
              class="setup-binder__active-dot"
              aria-hidden="true"
            ></span>
            Active in Career
          {:else}
            Use in Career
          {/if}
        </Button>
      {/if}
    </div>
  </div>

  <section class="setup-sheet__section">
    <div class="setup-sheet__section-head">
      <div class="setup-sheet__section-title">
        <h3>Target Sparks</h3>
        <span class="setup-sheet__meta-text">
          Blue {data.blue.length}, Pink {data.pink.length}, White {data.white.length}
        </span>
      </div>
      {#if hasTargets}
        <Button
          variant="ghost"
          size="sm"
          onclick={clearAll}
        >
          Clear targets
        </Button>
      {/if}
    </div>

    <table
      class="parents-table"
      aria-label="Target parent sparks"
    >
      <tbody>
        <tr>
          <th scope="row">Priority</th>
          <td>
            <SegmentedControl
              compact
              label="Spark reroll priority"
              options={PRIORITY_OPTIONS}
              value={data.priority}
              onchange={(next) =>
                onChange((current) => ({ ...current, priority: next as SparkPriorityMode }))}
            />
          </td>
        </tr>

        <tr>
          <th scope="row">
            <span
              class="spark-dot spark-dot--blue"
              aria-hidden="true"
            ></span>Blue
          </th>
          <td>
            <div class="recipe-chips">
              {#each blueChips as chip (chip.key)}
                {@const factorId = chip.id}
                {@const active = factorId !== undefined && data.blue.includes(factorId)}
                <button
                  type="button"
                  class="spark-toggle-btn spark-toggle-btn--blue"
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
                      width="14"
                      height="14"
                    />
                  {/if}
                  <span>{chip.label}</span>
                </button>
              {/each}
            </div>
          </td>
        </tr>

        <tr>
          <th scope="row">
            <span
              class="spark-dot spark-dot--pink"
              aria-hidden="true"
            ></span>Pink
          </th>
          <td>
            <div class="pink-group-stack">
              {#each pinkGroups as group (group.id)}
                <div class="pink-group-row">
                  <span class="pink-group-label">{group.label}</span>
                  <div class="recipe-chips">
                    {#each group.chips as chip (chip.key)}
                      {@const factorId = chip.id}
                      {@const active = factorId !== undefined && data.pink.includes(factorId)}
                      <button
                        type="button"
                        class="spark-toggle-btn spark-toggle-btn--pink"
                        class:is-selected={active}
                        aria-pressed={active}
                        disabled={factorId === undefined}
                        onclick={() => {
                          if (factorId !== undefined) togglePink(factorId);
                        }}
                      >
                        {chip.label}
                      </button>
                    {/each}
                  </div>
                </div>
              {/each}
            </div>
          </td>
        </tr>

        <tr>
          <th scope="row">
            <span
              class="spark-dot spark-dot--white"
              aria-hidden="true"
            ></span>White
          </th>
          <td>
            <div class="white-spark-stack">
              {#if data.white.length > 0}
                <div class="recipe-chips">
                  {#each data.white as factorId (factorId)}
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
              <div bind:this={whiteAnchor}>
                <Combobox
                  id="parents-white-search"
                  label="Add white spark"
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
              {#if skillWhiteSuggestions.length > 0}
                <div class="setup-sheet__section-head">
                  <span class="setup-sheet__meta-text">From linked skills</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onclick={addAllSuggestedWhites}
                  >
                    Add all ({skillWhiteSuggestions.length})
                  </Button>
                </div>
                <div class="recipe-chips">
                  {#each skillWhiteSuggestions.slice(0, 10) as item (item.id)}
                    <button
                      type="button"
                      class="spark-toggle-btn"
                      onclick={() => addWhite(String(item.id))}
                    >
                      + {item.name}
                    </button>
                  {/each}
                </div>
              {/if}
            </div>
          </td>
        </tr>

        <tr>
          <th scope="row">Note</th>
          <td>
            <TextField
              id="parents-setup-note"
              label="Parent note"
              hideLabel
              maxlength={300}
              placeholder="Optional target notes (for example, 9* Power, URA Finale whites)"
              value={data.note}
              oninput={(event) => {
                const value = (event.currentTarget as HTMLInputElement).value;
                onChange((current) => ({ ...current, note: value }));
              }}
            />
          </td>
        </tr>
      </tbody>
    </table>
  </section>

  {#if accountId}
    <section class="setup-sheet__section">
      <div class="setup-sheet__section-head">
        <div class="setup-sheet__section-title">
          <h3>Best Veteran Pairs</h3>
        </div>
        <div class="setup-sheet__select">
          <SelectField
            id="parents-rank-trainee"
            label="Trainee for pair ranking"
            hideLabel
            options={traineeSelectOptions}
            value={rankingTraineeCardId ? String(rankingTraineeCardId) : ''}
            onchange={(next) => {
              const parsed = Number(next);
              rankingTraineeOverride = Number.isInteger(parsed) && parsed > 0 ? parsed : null;
            }}
          />
        </div>
      </div>

      {#if rankingTraineeCardId}
        <CareerParentRanking
          {accountId}
          traineeCardId={rankingTraineeCardId}
          traineeName={characterName(rankingTraineeCardId)}
          parentTargets={liveParentTargets}
          hideHeading
        />
      {:else}
        <span class="setup-empty-cell">
          Pick a trainee above to score your saved veterans against these spark targets.
        </span>
      {/if}
    </section>
  {/if}

  {#if !isCustomOverride && (onDuplicate || onDelete)}
    <div class="setup-sheet__foot">
      <span class="setup-sheet__foot-left">Feeds Career Helper spark targets</span>
      <div class="setup-sheet__foot-actions">
        {#if onDuplicate}
          <Button
            variant="ghost"
            size="sm"
            onclick={onDuplicate}
          >
            Duplicate
          </Button>
        {/if}
        {#if onDelete}
          <Button
            variant="ghost"
            size="sm"
            onclick={onDelete}
          >
            Delete
          </Button>
        {/if}
      </div>
    </div>
  {/if}
</div>
