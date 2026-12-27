<script lang="ts">
  import { skillTier } from '@/lib/game-data/skills/skill-priorities';
  import { onMount, tick, untrack, type Snippet } from 'svelte';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { ParentPickerSources } from '@/components/parent-picker/parent-picker-sources.svelte';
  import { factorOptions, watchFactors } from '@/lib/game-data/factors/factors';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import type { InheritanceRecord } from '@/lib/inheritance/search/inheritance-search';
  import type { SelectableParent } from '@/lib/veterans/parents/parent-picker';
  import type {
    LiveFollowedFriendRentalPayload,
    LivePreCareerStatePayload,
    PreCareerHighlightCommandPayload
  } from '../companion-live-state';
  import { resolveFactorLabel } from './career-plan-factors';
  import { suggestWhiteSparks } from './setup/skill-sparks';
  import type { SetupTargetCoverageSummary } from './setup/setup-coverage';
  import {
    createEmptyParentData,
    type PreCareerPinState,
    type ResolvedSetupSlot,
    type SetupParentData,
    type SetupParentRecord
  } from './setup/setup-library';
  import {
    evaluateCandidate,
    whiteTargetIds,
    type LineageBranchSummary,
    type LineageCandidate,
    type LineageGoal,
    type LineageTargets
  } from './setup/setup-parent-lineage';
  import { borrowParents, loadCompanionParents, mergedParents } from './parents/parent-sources';
  import {
    buildHighlightCommand,
    chooseParents,
    isPinned,
    pinnedSparkMatches,
    sameCharacter,
    shortFactorName,
    type ParentMode,
    type ParentPool
  } from './parents/parent-pins';
  import {
    parentSearch,
    parentOptions,
    pinnedPartner,
    pinnedVeteran
  } from './parents/parent-candidates';
  import ParentResults from './parents/ParentResults.svelte';
  import ParentDetails from './parents/ParentDetails.svelte';
  import ParentSlots from './parents/ParentSlots.svelte';

  interface Props {
    accountId: string;
    companionHttpOrigin: string;
    isCompanionConnected: boolean;
    traineeCardId: number | null;
    traineeName: string;
    goal: LineageGoal;
    sparkPresets: readonly SetupParentRecord[];
    sparkSelection: ResolvedSetupSlot<SetupParentData> | null;
    onSelectSparkPreset: (id: string | null) => void;
    coverage: SetupTargetCoverageSummary;
    skillCatalog: ReadonlyMap<number, SkillData> | null;
    skillIds: number[];
    followedFriendRentals: readonly LiveFollowedFriendRentalPayload[];
    livePreCareer: LivePreCareerStatePayload | null;
    pinState: PreCareerPinState;
    onUpdatePinState: (update: (current: PreCareerPinState) => PreCareerPinState) => void;
    onUpdateAdHocTargets: (update: (current: SetupParentData) => SetupParentData) => void;
    onSendHighlight: (payload: PreCareerHighlightCommandPayload) => void;
    traineePicker: Snippet;
    sparkEditor: Snippet;
  }

  let {
    accountId,
    companionHttpOrigin,
    isCompanionConnected,
    traineeCardId,
    traineeName,
    goal,
    sparkPresets,
    sparkSelection,
    onSelectSparkPreset,
    coverage,
    skillCatalog,
    skillIds,
    followedFriendRentals,
    livePreCareer,
    pinState,
    onUpdatePinState,
    onUpdateAdHocTargets,
    onSendHighlight,
    traineePicker,
    sparkEditor
  }: Props = $props();

  const sources = new ParentPickerSources();
  let picker: HTMLDivElement;
  let mode = $state<ParentMode>(untrack(() => nextParentMode(pinState)));
  let selectedRental = $state.raw<LineageBranchSummary | null>(null);
  let pool = $state<ParentPool>('veterans');
  let editTargets = $state(false);
  let inspection = $state.raw<{ candidate: LineageCandidate; action: string } | null>(null);
  let localVeterans = $state.raw<SelectableParent[]>([]);
  let localBusy = $state(false);
  let localError = $state('');
  let veteranRequest = $state(0);
  let records = $state.raw<InheritanceRecord[]>([]);
  let borrowBusy = $state(false);
  let borrowError = $state('');
  let borrowRequest = $state(0);
  let lastHighlight = '';

  const accountKey = $derived('account:' + accountId);
  const veterans = $derived(mergedParents(sources.veterans[accountId] ?? [], localVeterans));
  const loading = $derived(!veterans.length && (localBusy || sources.busy[accountKey]));
  const loadError = $derived(localError || sources.errors[accountKey]);
  const friends = $derived(followedFriendRentals.filter((row) => row.isFollowed));
  const locked = $derived.by(() => {
    const one = pinState.slot1;
    if (mode !== 'slot2' || !one || sameCharacter(one.cardId, traineeCardId)) return null;
    return pinnedVeteran(one, veterans);
  });
  const lockedParentTwo = $derived.by(() => {
    const pin = pinState.slot2;
    if (mode !== 'slot1' || !pin || sameCharacter(pin.cardId, traineeCardId)) return null;

    return pinnedPartner({ pin, veterans, followedRentals: friends, rental: selectedRental });
  });
  const fixed = $derived.by<'slot1' | 'slot2' | null>(() => {
    if (locked) return 'slot1';
    if (lockedParentTwo) return 'slot2';
    return null;
  });
  const pools = $derived([
    { value: 'veterans', label: 'My veterans (' + veterans.length + ')', short: 'Veterans' },
    { value: 'followed', label: 'Friends (' + friends.length + ')', short: 'Friends' },
    { value: 'database', label: 'Database' }
  ]);
  const hasPins = $derived(Boolean(pinState.slot1 || pinState.slot2));
  const targets = $derived(sparkSelection?.data ?? createEmptyParentData());
  const skillWhites = $derived(
    suggestWhiteSparks({
      skillIds,
      skills: skillCatalog,
      factors: factorOptions(),
      selected: targets.white
    })
  );
  const rankingTargets = $derived({ ...targets, skillWhite: skillWhites.map((item) => item.id) });
  const wantedWhites = $derived(whiteTargetIds(rankingTargets));
  const candidates = $derived(rankCandidates());
  const inspected = $derived.by(() => {
    if (!inspection || !traineeCardId || !sources.engine) return null;

    // Keep the inspected pair in order even if a target change replaces the search results.
    const { mode, parentOne, parentTwo } = inspection.candidate;
    return evaluateCandidate({
      mode,
      parentOne,
      parentTwo,
      goal,
      traineeCardId,
      targets: rankingTargets,
      affinity: { engine: sources.engine, g1SaddleGroups: sources.groups }
    });
  });
  const targetSummary = $derived(summarizeTargets(rankingTargets));
  const presetName = $derived(sparkSelection?.mode === 'linked' ? sparkSelection.label : '');
  const sparkLabel = $derived.by(() => {
    const uniques = targets.green?.map((id) => resolveFactorLabel(id, skillCatalog)) ?? [];
    return ['Spark targets', presetName, targetSummary, ...uniques].filter(Boolean).join(', ');
  });
  const sparkChoices = $derived<MenuItem[]>([
    { id: 'customize', label: 'Customize targets', icon: 'tune' },
    {
      id: 'default',
      label: 'No manual targets',
      description: skillIds.length
        ? `Keep whites from ${skillTier.core} and ${skillTier.bonus} skills`
        : 'Affinity and stars',
      separator: true,
      checked: sparkSelection === null
    },
    ...sparkPresets.map((preset) => ({
      id: 'preset:' + preset.id,
      label: preset.name,
      description: summarizeTargets(preset),
      checked: preset.id === sparkSelection?.refId
    }))
  ]);

  function summarizeTargets(selection: LineageTargets) {
    const parts = [...selection.blue, ...selection.pink].map((id) =>
      shortFactorName(resolveFactorLabel(id, skillCatalog))
    );

    if (selection.white.length) parts.push(selection.white.length + ' white');
    if (selection.skillWhite?.length) {
      const label =
        parts.length || selection.green?.length ? ' skill whites' : ' white from skills';
      parts.push(selection.skillWhite.length + label);
    }

    if (selection.green?.length) parts.push(selection.green.length + ' green');

    return parts.join(', ') || 'Affinity and stars';
  }

  function selectSparkChoice(choice: string) {
    if (choice === 'customize') {
      editTargets = true;
      return;
    }

    onSelectSparkPreset(choice === 'default' ? null : choice.slice('preset:'.length));
  }

  function memberName(cardId: number | null) {
    if (!cardId) return 'Unknown';
    return sources.characters.get(cardId)?.name ?? 'Trainee ' + cardId;
  }

  function nextParentMode(pins: PreCareerPinState): ParentMode {
    if (pins.slot1 && !pins.slot2) return 'slot2';
    if (pins.slot2 && !pins.slot1) return 'slot1';
    return 'pairs';
  }

  function rankCandidates(query = '') {
    if (!traineeCardId || !sources.engine || (pool === 'database' && borrowBusy)) return [];

    return parentOptions({
      traineeCardId,
      targets: rankingTargets,
      goal,
      mode,
      pool,
      pins: pinState,
      locked,
      lockedParentTwo,
      search: parentSearch(query, memberName),
      veterans,
      followedRentals: friends,
      borrowRecords: records,
      affinity: { engine: sources.engine, g1SaddleGroups: sources.groups }
    });
  }

  function setMode(next: ParentMode) {
    mode = next;
    if (mode === 'slot1') pool = 'veterans';
  }

  function changePool(value: string) {
    if (value === 'veterans' || value === 'followed' || value === 'database') pool = value;
  }

  async function pin(candidate: LineageCandidate, selection: ParentMode) {
    const cardId = traineeCardId;
    if (!cardId) return;

    inspection = null;
    const second = candidate.parentTwo ?? candidate.parentOne;
    if (selection !== 'slot1') {
      // Changing to the P1 list clears rental search results while we still need P2's full branch.
      selectedRental = second.borrowTrainerId || second.isFollowedFriend ? second : null;
    }

    onUpdatePinState((current) =>
      chooseParents({
        current,
        candidate,
        mode: selection,
        traineeCardId: cardId,
        name: memberName
      })
    );
    if (selection === 'slot1') setMode('slot2');
    else if (selection === 'slot2' && (mode === 'pairs' || !pinState.slot1)) setMode('slot1');

    await tick();
    if (picker?.getBoundingClientRect().top < 0) picker.scrollIntoView({ block: 'start' });
  }

  function toggleUnique(id: number) {
    onUpdateAdHocTargets((current) => {
      const selected = current.green ?? [];
      const green = selected.includes(id)
        ? selected.filter((value) => value !== id)
        : [...selected, id];
      return { ...current, green };
    });
  }

  function retryVeterans() {
    if (accountId) void sources.loadAccount(accountId, true);
    veteranRequest++;
  }

  $effect(() => {
    const command = buildHighlightCommand(pinState, isCompanionConnected);
    const signature = JSON.stringify(command);
    if (signature === lastHighlight) return;
    lastHighlight = signature;
    if (isCompanionConnected) onSendHighlight(command);
  });

  $effect(() => {
    const account = accountId;
    if (account) untrack(() => void sources.loadAccount(account, false));
  });

  $effect(() => {
    const origin = companionHttpOrigin;
    const account = accountId;
    veteranRequest;
    localVeterans = [];
    localError = '';
    localBusy = false;
    if (!origin || !isCompanionConnected) return;

    const controller = new AbortController();
    const { signal } = controller;
    localBusy = true;
    void loadCompanionParents(origin, account, signal)
      .then((rows) => {
        if (!signal.aborted) localVeterans = rows;
      })
      .catch(() => {
        if (!signal.aborted) localError = 'Could not load Companion veterans.';
      })
      .finally(() => {
        if (!signal.aborted) localBusy = false;
      });
    return () => controller.abort();
  });

  $effect(() => {
    borrowRequest;
    borrowError = '';
    records = [];
    borrowBusy = false;
    if (pool !== 'database' || !traineeCardId) return;

    const controller = new AbortController();
    const { signal } = controller;
    borrowBusy = true;
    void borrowParents({
      traineeCardId,
      targets: rankingTargets,
      goal,
      lockedParentOne: locked,
      signal
    })
      .then((matches) => {
        if (!signal.aborted) records = matches;
      })
      .catch(() => {
        if (!signal.aborted) borrowError = 'Could not load database rentals.';
      })
      .finally(() => {
        if (!signal.aborted) borrowBusy = false;
      });
    return () => controller.abort();
  });

  onMount(() => {
    const unwatch = watchFactors();
    void sources.loadGameData();
    return () => {
      unwatch();
      sources.dispose();
    };
  });
</script>

<div
  class="parents"
  bind:this={picker}
>
  <div class="criteria">
    {@render traineePicker()}
    <div
      class="target-selector"
      class:default-targets={sparkSelection === null}
    >
      {#snippet trigger()}
        <span
          class="target-summary"
          title={sparkLabel}
        >
          <strong>
            {#if presetName}
              Sparks
              <span>{presetName}</span>
            {:else}
              Spark targets
            {/if}
          </strong>
          <small>{targetSummary}</small>
          <Icon
            name="chevron"
            size={14}
          />
        </span>
      {/snippet}
      {#if sparkPresets.length}
        <Menu
          label={sparkLabel}
          menuLabel="Spark targets"
          {trigger}
          items={sparkChoices}
          onselect={selectSparkChoice}
        />
      {:else}
        <Button
          size="sm"
          variant="secondary"
          ariaLabel={'Edit ' + sparkLabel}
          ariaExpanded={editTargets}
          onclick={() => (editTargets = true)}
        >
          {@render trigger()}
        </Button>
      {/if}
    </div>
    {#if !traineeCardId}
      <p>Pick a trainee to compare affinity and spark matches.</p>
    {/if}
  </div>
  {#if traineeCardId || hasPins}
    <ParentSlots
      {mode}
      {fixed}
      {targets}
      pins={pinState}
      matches={pinnedSparkMatches([pinState.slot1, pinState.slot2], {
        white: wantedWhites,
        green: targets.green
      })}
      {traineeCardId}
      live={livePreCareer}
      connected={isCompanionConnected}
      onMode={setMode}
      onUpdate={onUpdatePinState}
    />
  {/if}
  {#if traineeCardId}
    <div class="finder">
      {#if mode === 'slot1'}
        {#if pinState.slot2 && !lockedParentTwo}
          <p>P2 is unavailable for scoring. Comparing P1 alone.</p>
        {:else if !pinState.slot2}
          <p>Choose your own veteran for P1. You can borrow P2.</p>
        {/if}
      {:else}
        <div class="sources">
          <span>P2 from</span>
          <SegmentedControl
            label="Parent pool"
            compact
            options={pools}
            value={pool}
            onchange={changePool}
          />
          {#if pool === 'database'}
            <IconButton
              size="sm"
              icon="refresh"
              label="Refresh rentals"
              disabled={borrowBusy || !traineeCardId}
              onclick={() => borrowRequest++}
            />
          {/if}
        </div>
        {#if mode === 'slot2' && pinState.slot1 && !locked}
          <p>P1 is unavailable for scoring. Comparing P2 alone.</p>
        {/if}
      {/if}
      {#if !sources.engine && sources.gameDataError}
        <div class="empty">
          <p>{sources.gameDataError}</p>
          <Button
            size="sm"
            variant="secondary"
            onclick={() => void sources.loadGameData()}
          >
            Retry
          </Button>
        </div>
      {:else if !sources.engine || loading}
        <div
          class="empty"
          role="status"
        >
          Loading veterans and affinity...
        </div>
      {:else if pool === 'database' && borrowBusy}
        <div
          class="empty"
          role="status"
        >
          Finding rentals for {traineeName}...
        </div>
      {:else if pool === 'database' && borrowError}
        <div class="empty">
          <p>{borrowError}</p>
          <Button
            size="sm"
            variant="secondary"
            onclick={() => borrowRequest++}
          >
            Try again
          </Button>
        </div>
      {:else if pool === 'followed' && !friends.length}
        <div class="empty">
          <p>
            {isCompanionConnected
              ? 'Open Friends or Legacy Borrow in game to load followed trainers.'
              : 'Connect Companion and open Friends in game to load followed trainers.'}
          </p>
          <Button
            size="sm"
            variant="secondary"
            onclick={() => changePool('database')}
          >
            Find rentals
          </Button>
        </div>
      {:else if pool === 'veterans' && !veterans.length && loadError}
        <div class="empty">
          <p>{loadError}</p>
          <Button
            size="sm"
            variant="secondary"
            onclick={retryVeterans}
          >
            Try again
          </Button>
        </div>
      {:else if candidates.length}
        {#key mode + pool}
          <ParentResults
            {candidates}
            {mode}
            {traineeName}
            {coverage}
            pins={pinState}
            name={memberName}
            searchParents={rankCandidates}
            whiteCount={wantedWhites.length}
            {targets}
            onInspect={(candidate, action) => (inspection = { candidate, action })}
            onPin={pin}
          />
        {/key}
      {:else if pool === 'veterans' && !veterans.length}
        <div class="empty">
          <p>Sync your veterans or connect Companion to choose P1.</p>
          <Button
            size="sm"
            variant="secondary"
            onclick={() => {
              setMode('slot2');
              changePool('database');
            }}
          >
            Borrow P2
          </Button>
        </div>
      {:else if pool === 'veterans' && mode === 'pairs'}
        <div class="empty">
          <p>Pairs need two different characters who are eligible for this trainee.</p>
          <Button
            size="sm"
            variant="secondary"
            onclick={() => setMode('slot1')}
          >
            Find a single veteran
          </Button>
        </div>
      {:else}
        <div class="empty">
          <p>No eligible parents here. Try a different source or adjust your targets.</p>
        </div>
      {/if}
    </div>
  {/if}
</div>
{#if inspection && inspected && traineeCardId}
  {@const current = inspected}
  <ParentDetails
    candidate={current}
    {mode}
    {traineeCardId}
    name={memberName}
    onToggleUnique={toggleUnique}
    pinned={isPinned(current, mode, pinState)}
    action={inspection.action}
    onPin={(selection) => pin(current, selection)}
    onClose={() => (inspection = null)}
  />
{/if}
{#if editTargets}
  <Dialog
    open
    placement="top"
    title="Spark targets"
    compact
    maxWidth="660px"
    maxHeight="88dvh"
    contentPadding="0"
    mobileContentPadding="0"
    onclose={() => (editTargets = false)}
  >
    {@render sparkEditor()}
    {#snippet actions()}
      <Button
        variant="primary"
        size="sm"
        icon="check"
        onclick={() => (editTargets = false)}
      >
        Done
      </Button>
    {/snippet}
  </Dialog>
{/if}

<style>
  @import './pre-career-parents.css';
</style>
