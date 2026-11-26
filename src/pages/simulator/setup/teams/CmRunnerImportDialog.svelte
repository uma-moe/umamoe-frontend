<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import {
    loadCmSummary,
    pct,
    styleColors,
    styleNames
  } from '@/pages/competitive/champions-meeting/cm-data';
  import { runnerChoices } from '@/pages/competitive/champions-meeting/archetypes/filters/archetype-matchers';
  import type { Performer, Summary } from '@/pages/competitive/hakuraku-types';
  import { SHORT_STYLE } from '@/pages/competitive/hakuraku-query';
  import type { SimulatorUma } from '../../simulator-uma';
  import {
    closestCmDataset,
    courseName,
    loadCmDatasets,
    meetingName,
    type CmDataset
  } from '../cm-room/cm-room';
  import {
    extractMatchingRunners,
    materializeCmRunners,
    searchCmTeams,
    type CmRunnerFilter,
    type CmRunnerMatch
  } from './cm-runner-import';

  const ROLE_CHIPS: ReadonlyArray<{ value: number | undefined; label: string; color?: string }> = [
    { value: undefined, label: 'All roles' },
    { value: 6, label: styleNames[6]!, color: styleColors[6] },
    { value: 1, label: styleNames[1]!, color: styleColors[1] },
    { value: 2, label: styleNames[2]!, color: styleColors[2] },
    { value: 3, label: styleNames[3]!, color: styleColors[3] },
    { value: 4, label: styleNames[4]!, color: styleColors[4] },
    { value: 5, label: styleNames[5]!, color: styleColors[5] }
  ];

  const PAGE_SIZE = 24;
  const characterGroup = (cardId?: number) => Math.floor((cardId ?? 0) / 100);

  let {
    open = $bindable(false),
    course,
    teamName,
    room,
    placed,
    onimport
  }: {
    open?: boolean;
    course?: RaceCourse;
    teamName: string;
    room: number;
    placed: SimulatorUma[];
    onimport: (umas: SimulatorUma[]) => string | undefined;
  } = $props();

  const uid = $props.id();

  let datasets = $state.raw<CmDataset[]>([]);
  let datasetsLoading = $state(false);
  let snapshotId = $state('');
  let summary = $state.raw<Summary>();
  let mode = $state<'runners' | 'teams'>('runners');
  let role = $state<number | undefined>(undefined);
  let characterFilter = $state('');
  let teams = $state.raw<Performer[]>([]);
  let offset = $state(0);
  let exhausted = $state(false);
  let loading = $state(false);
  let importing = $state(false);
  let error = $state('');
  let selectedKeys = $state<string[]>([]);

  const activeDataset = $derived(datasets.find((item) => item.snapshot.snapshotId === snapshotId));
  const canLoadFullTeam = $derived(room >= 3);
  const effectiveMode = $derived(canLoadFullTeam ? mode : 'runners');

  const filter = $derived.by((): CmRunnerFilter => {
    const parsed: CmRunnerFilter = {};
    if (role !== undefined) parsed.style = role;
    if (characterFilter.startsWith('chara:')) {
      parsed.chara = Number(characterFilter.slice(6));
    } else if (characterFilter) {
      parsed.card = Number(characterFilter);
    }

    return parsed;
  });

  const characterOptions = $derived(summary ? runnerChoices(summary.cards) : []);
  const runnerMatches = $derived(extractMatchingRunners(teams, filter));

  const placedCharacters = $derived(
    new Set(placed.map((uma) => characterGroup(uma.cardId)).filter((id) => id > 0))
  );

  const selectedMatches = $derived(
    selectedKeys.flatMap((key) => {
      const match = runnerMatches.find((item) => item.key === key);
      return match ? [match] : [];
    })
  );

  const selectedCharacters = $derived(
    new Set(selectedMatches.map((match) => characterGroup(match.runner.card)))
  );

  $effect(() => {
    if (!open) return;

    selectedKeys = [];
    error = '';
    if (room < 3) mode = 'runners';
  });

  $effect(() => {
    if (!open || datasets.length > 0) return;

    const controller = new AbortController();
    datasetsLoading = true;
    error = '';
    loadCmDatasets(controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        datasets = loaded;
        if (!loaded.length) {
          error = 'No CM datasets are available right now.';
          return;
        }

        const preferred = course ? closestCmDataset(loaded, course) : loaded[0];
        snapshotId = (preferred ?? loaded[0]!).snapshot.snapshotId;
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          error = reason instanceof Error ? reason.message : 'Could not load CM datasets.';
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) datasetsLoading = false;
      });

    return () => controller.abort();
  });

  $effect(() => {
    if (!open || !snapshotId) return;

    const controller = new AbortController();
    summary = undefined;
    characterFilter = '';
    selectedKeys = [];
    loadCmSummary(snapshotId, controller.signal)
      .then((loaded) => {
        if (!controller.signal.aborted) summary = loaded;
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          error = reason instanceof Error ? reason.message : 'Could not load CM summary.';
        }
      });

    return () => controller.abort();
  });

  $effect(() => {
    snapshotId;
    role;
    characterFilter;
    offset = 0;
    teams = [];
    exhausted = false;
    selectedKeys = [];
  });

  $effect(() => {
    if (!open || !snapshotId) return;

    const currentOffset = offset;
    const currentFilter = filter;
    const controller = new AbortController();
    loading = true;
    error = '';

    searchCmTeams({
      snapshotId,
      filter: currentFilter,
      offset: currentOffset,
      limit: PAGE_SIZE,
      signal: controller.signal
    })
      .then((page) => {
        if (controller.signal.aborted) return;
        teams = currentOffset === 0 ? page.teams : [...teams, ...page.teams];
        exhausted = page.teams.length < PAGE_SIZE;
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          error = reason instanceof Error ? reason.message : 'Could not search CM Data.';
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) loading = false;
      });

    return () => controller.abort();
  });

  function runnerBlockedReason(match: CmRunnerMatch): string | undefined {
    const group = characterGroup(match.runner.card);
    if (placedCharacters.has(group)) return 'On ' + teamName;
    if (selectedKeys.includes(match.key)) return undefined;
    if (room > 1 && selectedCharacters.has(group)) return 'Character picked';
    if (room > 1 && selectedKeys.length >= room) return 'Team full';

    return undefined;
  }

  function toggleRunner(match: CmRunnerMatch): void {
    if (selectedKeys.includes(match.key)) {
      selectedKeys = selectedKeys.filter((key) => key !== match.key);
      return;
    }

    if (runnerBlockedReason(match)) return;
    selectedKeys = room === 1 ? [match.key] : [...selectedKeys, match.key];
  }

  async function importSelectedRunners(): Promise<void> {
    if (!activeDataset || !summary || selectedMatches.length === 0 || importing) return;

    importing = true;
    error = '';
    try {
      const umas = await materializeCmRunners({
        snapshotId: activeDataset.snapshot.snapshotId,
        picks: selectedMatches.map((match) => ({
          teamId: match.teamId,
          memberIndex: match.memberIndex,
          runner: match.runner
        })),
        summary,
        course: activeDataset.course,
        signal: new AbortController().signal
      });
      const problem = onimport(umas);
      if (problem) {
        error = problem;
        return;
      }

      open = false;
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not import CM runners.';
    } finally {
      importing = false;
    }
  }

  async function importFullTeam(team: Performer): Promise<void> {
    if (!activeDataset || !summary || importing) return;

    importing = true;
    error = '';
    try {
      const umas = await materializeCmRunners({
        snapshotId: activeDataset.snapshot.snapshotId,
        picks: team.members.slice(0, room).map((member, memberIndex) => ({
          teamId: team.id,
          memberIndex,
          runner: member
        })),
        summary,
        course: activeDataset.course,
        signal: new AbortController().signal
      });
      const problem = onimport(umas);
      if (problem) {
        error = problem;
        return;
      }

      open = false;
    } catch (reason: unknown) {
      error = reason instanceof Error ? reason.message : 'Could not import this CM team.';
    } finally {
      importing = false;
    }
  }
</script>

<Dialog
  bind:open
  title={'Import from CM Data into ' + teamName}
  description="Load real Champions Meeting teammates (like debuffers or fronts) or a full captured team."
  icon="race"
  maxWidth="680px"
  compact
>
  <div class="cm-import">
    <div class="cm-controls">
      <div class="dataset-field">
        <SelectFieldSlim
          id="{uid}-dataset"
          label="CM dataset"
          hideLabel
          disabled={datasetsLoading || !datasets.length}
          bind:value={snapshotId}
          options={datasets.map((item) => ({
            value: item.snapshot.snapshotId,
            label: item.snapshot.label
          }))}
        />
      </div>
      {#if canLoadFullTeam}
        <div
          class="mode-switch"
          role="group"
          aria-label="Import type"
        >
          <button
            type="button"
            class:active={effectiveMode === 'runners'}
            onclick={() => (mode = 'runners')}
          >
            Runners
          </button>
          <button
            type="button"
            class:active={effectiveMode === 'teams'}
            onclick={() => (mode = 'teams')}
          >
            Full teams
          </button>
        </div>
      {/if}
    </div>

    {#if activeDataset}
      <p class="dataset-meta">
        <strong>{meetingName(activeDataset.snapshot)}</strong>
        · {courseName(activeDataset.course)}
        {#if course && activeDataset.course.course_id !== course.course_id}
          <span>(closest CM dataset to your selected course)</span>
        {/if}
      </p>
    {/if}

    <div class="cm-filters">
      <div
        class="role-chips"
        role="group"
        aria-label="Filter by role"
      >
        {#each ROLE_CHIPS as chip (chip.label)}
          <button
            type="button"
            class="role-chip"
            class:active={role === chip.value}
            style:--chip-color={chip.color ?? 'var(--accent-primary)'}
            onclick={() => (role = chip.value)}
          >
            {chip.label}
          </button>
        {/each}
      </div>
      {#if summary}
        <div class="uma-filter">
          <Combobox
            id="{uid}-character"
            label="Filter by character"
            hideLabel
            placeholder="Any Uma (filter by name)…"
            prefixIcon="search"
            options={characterOptions}
            bind:value={characterFilter}
            maxResults={16}
          />
        </div>
      {/if}
    </div>

    {#if error}
      <p
        class="cm-error"
        role="alert"
      >
        {error}
      </p>
    {/if}

    <div class="cm-results">
      {#if (datasetsLoading || loading) && teams.length === 0}
        <Spinner
          centered
          minHeight="160px"
          label="Loading real CM builds…"
        />
      {:else if effectiveMode === 'runners'}
        {#if runnerMatches.length === 0}
          <p class="empty">No captured runners match those filters in this CM dataset.</p>
        {:else}
          <ul class="runner-list">
            {#each runnerMatches as match (match.key)}
              {@const card = summary?.cards[match.runner.card]}
              {@const selected = selectedKeys.includes(match.key)}
              {@const blocked = runnerBlockedReason(match)}
              <li>
                <button
                  type="button"
                  class="runner-row"
                  class:selected
                  disabled={Boolean(blocked) || importing}
                  aria-pressed={selected}
                  onclick={() => toggleRunner(match)}
                >
                  <span
                    class="check"
                    aria-hidden="true"
                  >
                    {selected ? '✓' : ''}
                  </span>
                  <Artwork
                    src={umaPortrait(match.runner.card)}
                    alt=""
                    size="sm"
                  />
                  <span class="runner-info">
                    <span class="title-line">
                      <strong>{card?.name ?? 'Uma ' + match.runner.card}</strong>
                      {#if card?.outfit}
                        <small class="outfit">{card.outfit}</small>
                      {/if}
                      <span
                        class="role-badge"
                        style:color={styleColors[match.runner.style]}
                      >
                        {styleNames[match.runner.style] ?? 'Runner'}
                      </span>
                    </span>
                    <span class="meta-line">
                      {#if match.runner.stats}
                        <span class="stats">
                          {match.runner.stats.join(' / ')}
                        </span>
                      {/if}
                      {#if match.runner.skills}
                        <span>{match.runner.skills.length} skills</span>
                      {/if}
                      <span>{pct(match.teamWinRate)} team WR</span>
                    </span>
                  </span>
                  {#if blocked}
                    <span class="blocked-tag">{blocked}</span>
                  {/if}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      {:else if teams.length === 0}
        <p class="empty">No captured teams match those filters in this CM dataset.</p>
      {:else}
        <ul class="team-list">
          {#each teams as captured (captured.id)}
            <li class="captured-team">
              <div class="captured-members">
                {#each captured.members as member (member.id)}
                  {@const card = summary?.cards[member.card]}
                  <span class="captured-member">
                    <Artwork
                      src={umaPortrait(member.card)}
                      alt=""
                      size="xs"
                    />
                    <span class="member-copy">
                      <strong>{card?.name ?? 'Uma ' + member.card}</strong>
                      <small style:color={styleColors[member.style]}>
                        {SHORT_STYLE[member.style] ?? styleNames[member.style]}
                      </small>
                    </span>
                  </span>
                {/each}
              </div>
              <div class="captured-action">
                <span class="wr">
                  <strong>{pct(captured.n > 0 ? captured.wins / captured.n : 0)}</strong>
                  <small>team WR</small>
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={importing}
                  disabled={importing}
                  onclick={() => void importFullTeam(captured)}
                >
                  Load team
                </Button>
              </div>
            </li>
          {/each}
        </ul>
      {/if}

      {#if !exhausted && teams.length > 0}
        <div class="load-more">
          <Button
            variant="ghost"
            size="sm"
            {loading}
            disabled={loading || importing}
            onclick={() => (offset += PAGE_SIZE)}
          >
            Load more
          </Button>
        </div>
      {/if}
    </div>
  </div>

  {#snippet actions()}
    <div class="cm-footer">
      <span class="selection-note">
        {#if effectiveMode === 'runners'}
          {#if selectedMatches.length > 0}
            {selectedMatches.length} of {room} selected
          {:else}
            Pick up to {room} {room === 1 ? 'runner' : 'runners'}
          {/if}
        {:else}
          Pick any 3-Uma team to load into {teamName}
        {/if}
      </span>
      <div class="footer-buttons">
        <Button
          variant="secondary"
          onclick={() => (open = false)}
        >
          Cancel
        </Button>
        {#if effectiveMode === 'runners'}
          <Button
            icon="add"
            loading={importing}
            disabled={selectedMatches.length === 0 || importing}
            onclick={() => void importSelectedRunners()}
          >
            Add {selectedMatches.length || ''} to {teamName}
          </Button>
        {/if}
      </div>
    </div>
  {/snippet}
</Dialog>

<style>
  @import './cm-runner-import-dialog.css';
</style>
