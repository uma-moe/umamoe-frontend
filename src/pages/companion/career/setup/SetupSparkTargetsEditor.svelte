<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import { onMount } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import { runningStyleBadge, statIconByName, umaPortrait } from '@/lib/game-assets/art-links';
  import {
    factorImage,
    factorLoadingState,
    factorOptions,
    loadFactorArtwork,
    watchFactors
  } from '@/lib/game-data/factors/factors';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import WhiteFactorTypePicker from '@/pages/database/filters/factors/WhiteFactorTypePicker.svelte';
  import {
    BLUE_FACTOR_TEXT,
    PINK_FACTOR_TEXT,
    resolveFactorChoices,
    resolveFactorLabel
  } from '../career-plan-factors';
  import {
    CANONICAL_BLUE_FACTOR_IDS,
    CANONICAL_PINK_FACTOR_IDS,
    PINK_FACTOR_GROUPS
  } from './career-setup-state';
  import { SETUP_STYLES, type SetupParentData, type SetupRunGoal } from './setup-library';
  import { suggestWhiteSparks } from './skill-sparks';

  export interface SparkSkillListOption {
    id: string;
    name: string;
    skillIds: readonly number[];
  }

  interface Props {
    name: string;
    data: SetupParentData;
    characterOptions?: readonly CharacterPickerOption[];
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    skillListOptions?: readonly SparkSkillListOption[];
    defaultSkillListId?: string | null;
    runGoal?: SetupRunGoal;
    compact?: boolean;
    onChange: (updater: (current: SetupParentData) => SetupParentData) => void;
  }

  let {
    name,
    data,
    characterOptions = [],
    skillCatalog,
    skillListOptions = [],
    defaultSkillListId = null,
    runGoal = 'run',
    compact = false,
    onChange
  }: Props = $props();

  const priorityOptions = [
    { value: 'balanced', label: 'Balanced' },
    { value: 'blue', label: 'Blue' },
    { value: 'pink', label: 'Pink' },
    { value: 'whites', label: 'Whites' }
  ] satisfies Array<{ value: SetupParentData['priority']; label: string }>;

  const uid = $props.id();

  let greenSearch = $state<HTMLDivElement>();
  let whitePickerOpen = $state(false);
  let listWidth = $state(0);
  let showAllWhites = $state(false);
  let pickedSkillListId = $state<string | null>(null);
  let artworkFailed = $state(false);

  const whiteColumns = $derived(Math.max(1, Math.floor(listWidth / 200)));
  const previewLimit = $derived(whiteColumns * 3);
  const visibleWhites = $derived(showAllWhites ? data.white : data.white.slice(0, previewLimit));

  const greens = $derived(data.green ?? []);
  const greenCatalog = $derived.by(() => {
    const parents = new Map(characterOptions.map((option) => [option.id, option]));

    return factorOptions('unique').map((factor) => {
      // The base green factor ID is the full outfit card ID followed by a zero.
      const cardId = Number(factor.id) / 10;
      const parent = parents.get(String(cardId));
      const identity = parent ? [parent.name, parent.subtitle].filter(Boolean).join(' / ') : '';

      return {
        value: factor.id,
        label: factor.text,
        keywords: identity,
        image: parent?.image ?? umaPortrait(cardId)
      };
    });
  });
  const greenOptions = $derived(
    greenCatalog.map((option) => ({ ...option, hidden: greens.includes(Number(option.value)) }))
  );

  const activeList = $derived(
    skillListOptions.find((list) => list.id === pickedSkillListId) ??
      skillListOptions.find((list) => list.id === defaultSkillListId)
  );

  const listOptions = $derived([
    { value: '', label: 'Choose a skill list', disabled: true },
    ...skillListOptions.map((list) => ({
      value: list.id,
      label: list.name,
      description: list.id === defaultSkillListId ? 'Current plan' : undefined
    }))
  ]);

  const matches = $derived(
    suggestWhiteSparks({
      skillIds: activeList?.skillIds ?? [],
      skills: skillCatalog,
      factors: factorOptions(),
      selected: []
    })
  );
  const remaining = $derived(matches.filter((match) => !data.white.includes(match.id)));
  const matchNames = $derived(remaining.map((match) => match.name).join(', '));

  const importLabel = $derived.by(() => {
    if (!activeList) return 'Add matches';
    if (!activeList.skillIds.length) return 'No skills';

    const loadingFactors = $factorLoadingState.loading && !$factorLoadingState.cached;
    if (!skillCatalog || loadingFactors) return 'Loading...';
    if (!matches.length) return 'No matches';
    if (!remaining.length) return 'All added';

    return 'Add ' + remaining.length + (remaining.length === 1 ? ' match' : ' matches');
  });

  const blueChoices = $derived(
    resolveFactorChoices(BLUE_FACTOR_TEXT, factorOptions('stats')).map((choice) => ({
      ...choice,
      id: choice.id ?? CANONICAL_BLUE_FACTOR_IDS[choice.key],
      icon: statIconByName(choice.key)
    }))
  );

  const pinkGroups = $derived.by(() => {
    const choices = resolveFactorChoices(PINK_FACTOR_TEXT, factorOptions('aptitude')).map(
      (choice) => {
        const style = SETUP_STYLES.find((item) => item.planStyle === choice.key);

        return {
          ...choice,
          id: choice.id ?? CANONICAL_PINK_FACTOR_IDS[choice.key],
          short: style?.short ?? choice.label,
          badge: style ? runningStyleBadge(style.id) : undefined
        };
      }
    );

    return PINK_FACTOR_GROUPS.map((group) => ({
      ...group,
      choices: choices.filter((choice) => group.keys.includes(choice.key))
    }));
  });

  function selectPriority(value: string) {
    const priority = priorityOptions.find((option) => option.value === value)?.value;
    if (!priority || priority === data.priority) return;

    onChange((current) => ({ ...current, priority }));
  }

  function toggleSpark(category: 'blue' | 'pink' | 'green', id: number | undefined) {
    if (id === undefined) return;

    onChange((current) => {
      const selected = current[category] ?? [];
      const next = selected.includes(id)
        ? selected.filter((item) => item !== id)
        : [...selected, id];

      return { ...current, [category]: next };
    });
  }

  function addWhites(ids: number[]) {
    const additions = ids.filter((id) => id > 0 && !data.white.includes(id));
    if (!additions.length) return;

    onChange((current) => ({ ...current, white: [...current.white, ...additions] }));
  }

  function removeWhite(id: number) {
    onChange((current) => ({
      ...current,
      white: current.white.filter((item) => item !== id)
    }));
  }

  onMount(() => {
    const stopWatching = watchFactors();

    void loadFactorArtwork().catch(() => {
      artworkFailed = true;
    });

    return stopWatching;
  });
</script>

{#snippet whiteTargets()}
  <section
    class="whites"
    aria-labelledby={uid + '-whites'}
  >
    <header>
      <h4 id={uid + '-whites'}>
        White sparks <span>{data.white.length}</span>
      </h4>
      <InspectPopover label="About white sparks">
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        {#snippet children()}
          <p>
            Add matching white sparks from the {skillTier.core} and {skillTier.bonus} skills in a list.
            Existing targets stay selected. You can also search for individual skill, race and scenario
            sparks.
          </p>
          {#if remaining.length}
            <p><strong>Matching sparks to add</strong></p>
            <p>{matchNames}</p>
          {/if}
        {/snippet}
      </InspectPopover>
    </header>
    <div class="actions">
      {#if data.white.length}
        <Button
          size="sm"
          variant="ghost"
          ariaLabel="Clear white sparks"
          onclick={() => onChange((current) => ({ ...current, white: [] }))}
        >
          Clear
        </Button>
      {/if}
      <Button
        size="sm"
        variant="secondary"
        icon={whitePickerOpen ? 'close' : 'search'}
        ariaExpanded={whitePickerOpen}
        onclick={() => (whitePickerOpen = !whitePickerOpen)}
      >
        {whitePickerOpen ? 'Done' : 'Add white'}
      </Button>
    </div>
    {#if $factorLoadingState.error}
      <p role="status">Spark data could not load. Retrying...</p>
    {:else if skillListOptions.length}
      <div class="source">
        <SelectFieldSlim
          id={uid + '-source'}
          label="Skill list"
          hideLabel
          value={activeList?.id ?? ''}
          options={listOptions}
          onchange={(id) => (pickedSkillListId = id)}
        />
        <Button
          variant={remaining.length ? 'secondary' : 'ghost'}
          size="sm"
          disabled={!remaining.length}
          title={matchNames}
          onclick={() => addWhites(remaining.map((match) => match.id))}
        >
          {importLabel}
        </Button>
      </div>
    {:else}
      <p>No skill lists available. Use Add white to choose sparks.</p>
    {/if}

    {#if activeList && activeList.id === defaultSkillListId && remaining.length}
      <p class="match-note">
        {skillTier.core} and {skillTier.bonus} skills already count for parent matches. Add their sparks
        to track rerolls.
      </p>
    {/if}

    {#if data.white.length}
      <div
        id={uid + '-selected-whites'}
        class="selected-whites"
        role="group"
        aria-label="Selected white sparks"
        bind:clientWidth={listWidth}
        style:--columns={whiteColumns}
      >
        {#each visibleWhites as id (id)}
          {@const image = factorImage(id)}
          {@const label = resolveFactorLabel(id, skillCatalog)}
          <Button
            size="sm"
            variant="secondary"
            ariaLabel={'Remove ' + label}
            title={label}
            onclick={() => removeWhite(id)}
          >
            {#if image && !artworkFailed}
              <img
                src={image}
                alt=""
                width="17"
                height="17"
              />
            {/if}
            <span>{label}</span>
            <Icon
              name="close"
              size={13}
            />
          </Button>
        {/each}
      </div>
      {#if data.white.length > previewLimit}
        <div class="more">
          <Button
            variant="ghost"
            size="sm"
            ariaExpanded={showAllWhites}
            ariaControls={uid + '-selected-whites'}
            onclick={() => (showAllWhites = !showAllWhites)}
          >
            {showAllWhites ? 'Show less' : 'Show all ' + data.white.length + ' white sparks'}
          </Button>
        </div>
      {/if}
    {/if}

    {#if whitePickerOpen}
      <div class="setup-white-picker">
        <WhiteFactorTypePicker
          id={uid + '-picker'}
          selectedFactorIds={data.white}
          defaultExpanded
          showPriority={false}
          allowDeselect
          onadd={addWhites}
          onremove={removeWhite}
        />
      </div>
    {/if}
  </section>
{/snippet}

<section
  aria-label={name || 'Spark targets'}
  class="spark-targets"
  class:compact
>
  {#if runGoal === 'loop'}
    {@render whiteTargets()}
  {/if}

  <section
    class="green"
    aria-labelledby={uid + '-greens'}
  >
    <header>
      <h4 id={uid + '-greens'}>
        Green sparks <span>{greens.length}</span>
      </h4>
      <InspectPopover label="About green sparks">
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        <p>
          Pick an inherited unique to favor parents who rolled its green spark. Each outfit has its
          own unique.
        </p>
      </InspectPopover>
    </header>
    <div
      class="green-search"
      bind:this={greenSearch}
    >
      <Combobox
        id={uid + '-unique'}
        label="Add green spark"
        hideLabel
        action
        prefixIcon="search"
        placeholder="Search unique, parent or outfit"
        clearLabel="Clear green spark search"
        emptyText={$factorLoadingState.loading && !greenCatalog.length
          ? 'Loading green sparks...'
          : 'No matching green sparks'}
        options={greenOptions}
        popupAnchor={greenSearch}
        onchange={(value) => toggleSpark('green', Number(value))}
      >
        {#snippet optionContent(option)}
          <Artwork
            src={option.image}
            alt=""
            size="sm"
            shape="circle"
          />
          <span
            class="green-option"
            title={[option.label, option.keywords].filter(Boolean).join(' / ')}
          >
            <strong>{option.label}</strong>
            {#if option.keywords}
              <small>{option.keywords}</small>
            {/if}
          </span>
        {/snippet}
      </Combobox>
    </div>
    {#if greens.length}
      <div
        class="selected-greens"
        role="group"
        aria-label="Selected green sparks"
      >
        {#each greens as id (id)}
          {@const choice = greenCatalog.find((option) => Number(option.value) === id)}
          <SkillChip
            compact
            rarity="unique-inherited"
            icon={choice?.image}
            name={choice?.label ?? resolveFactorLabel(id, skillCatalog)}
            level={choice?.keywords || undefined}
            onremove={() => toggleSpark('green', id)}
          />
        {/each}
      </div>
    {/if}
  </section>

  <section
    class="blue"
    aria-label="Blue stat sparks"
  >
    <h4>
      Blue stats <span>{data.blue.length}</span>
    </h4>
    <div class="choices">
      {#each blueChoices as choice (choice.key)}
        {@const selected = choice.id !== undefined && data.blue.includes(choice.id)}
        <Button
          variant="secondary"
          size="sm"
          ariaLabel={choice.label}
          ariaPressed={selected}
          disabled={choice.id === undefined}
          onclick={() => toggleSpark('blue', choice.id)}
        >
          {#if choice.icon}
            <img
              src={choice.icon}
              alt=""
              width="16"
              height="16"
            />
          {/if}
          {#if choice.key === 'stamina'}
            <span class="long-stat">{choice.label}</span>
            <span class="short-stat">Stam</span>
          {:else}
            {choice.label}
          {/if}
        </Button>
      {/each}
    </div>
  </section>

  <section
    class="pink"
    aria-label="Pink aptitude sparks"
  >
    <h4>
      Pink aptitudes <span>{data.pink.length}</span>
    </h4>
    <div class="choices">
      {#each pinkGroups as group (group.id)}
        <div
          class:surfaces={group.id === 'surface'}
          role="group"
          aria-label={group.label}
        >
          {#each group.choices as choice (choice.key)}
            {@const selected = choice.id !== undefined && data.pink.includes(choice.id)}
            <Button
              variant="secondary"
              size="sm"
              ariaLabel={choice.label}
              ariaPressed={selected}
              disabled={choice.id === undefined}
              onclick={() => toggleSpark('pink', choice.id)}
            >
              {#if choice.badge}
                <img
                  src={choice.badge}
                  alt=""
                  width="20"
                  height="12"
                />
              {/if}
              {choice.short}
            </Button>
          {/each}
        </div>
      {/each}
    </div>
  </section>

  {#if runGoal === 'run'}
    {@render whiteTargets()}
  {/if}

  <div class="priority">
    <header>
      <h4>Prioritize</h4>
      <InspectPopover label="About spark priority">
        {#snippet trigger()}
          <InfoIcon />
        {/snippet}
        {#snippet children()}
          <p>Choose what matters most for parent rankings and spark rerolls.</p>
          <p>
            Balanced considers all targets. Choose Blue for stats or Pink for aptitudes.
            {#if runGoal === 'loop'}
              Whites favors sparks that appear on more parents and grandparents.
            {:else}
              Whites favors more distinct white sparks with higher proc chances per run.
            {/if}
          </p>
        {/snippet}
      </InspectPopover>
    </header>
    <SegmentedControl
      compact
      label="Spark priority"
      options={priorityOptions}
      value={data.priority}
      onchange={selectPriority}
    />
  </div>
</section>

<style>
  @import './setup-spark-targets-editor.css';
</style>
