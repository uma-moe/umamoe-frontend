<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Combobox from '@/components/controls/Combobox.svelte';
  import SegmentedControl, { type Segment } from '@/components/controls/SegmentedControl.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import EmptyState from '@/components/feedback/EmptyState.svelte';
  import Spinner from '@/components/feedback/Spinner.svelte';
  import SkillChip from '@/components/game/SkillChip.svelte';
  import SkillPoints, { LEARNED_SKILL_POINTS_NOTE } from '@/components/game/SkillPoints.svelte';
  import Icon from '@/components/Icon.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import { skillIcon } from '@/lib/game-assets/art-links';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import {
    resolveEncodedSkill,
    skillPointTotal,
    skillRarity,
    type SkillData
  } from '@/lib/game-data/skills/skills';
  import { runnerChoices } from '@/pages/competitive/champions-meeting/archetypes/filters/archetype-matchers';
  import {
    buildRunner,
    capturedSkillPoints,
    loadCmSummary,
    loadTeamDetail,
    pct,
    styleColors,
    styleNames
  } from '@/pages/competitive/champions-meeting/cm-data';
  import { SHORT_STYLE } from '@/pages/competitive/hakuraku-query';
  import type { Build, Performer, Runner, Summary } from '@/pages/competitive/hakuraku-types';
  import RunnerLineupRow from '@/pages/competitive/runners/RunnerLineupRow.svelte';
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

  const ROLE_OPTIONS: Segment[] = [
    { value: '', label: 'All' },
    { value: '6', label: 'Debuffer', short: 'Debuff' },
    { value: '1', label: 'Front Runner', short: 'Front' },
    { value: '2', label: 'Pace Chaser', short: 'Pace' },
    { value: '3', label: 'Late Surger', short: 'Late' },
    { value: '4', label: 'End Closer', short: 'End' },
    { value: '5', label: 'Runaway', short: 'Run' }
  ];

  const MODE_OPTIONS: Segment[] = [
    { value: 'runners', label: 'Runners' },
    { value: 'teams', label: 'Full teams' }
  ];

  const PAGE_SIZE = 24;
  const characterGroup = (cardId?: number) => Math.floor((cardId ?? 0) / 100);

  let {
    open = $bindable(false),
    course,
    skills,
    teamName,
    room,
    placed,
    onimport
  }: {
    open?: boolean;
    course?: RaceCourse;
    skills: Map<number, SkillData>;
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
  let mode = $state('runners');
  let role = $state('');
  let characterFilter = $state('');
  let teams = $state.raw<Performer[]>([]);
  let offset = $state(0);
  let exhausted = $state(false);
  let loading = $state(false);
  let importing = $state(false);
  let error = $state('');
  let selectedKeys = $state<string[]>([]);
  // Team details fetched on demand when an older snapshot's search rows omit learned skills.
  let teamDetails = $state.raw(new Map<string, Build[]>());
  let loadingDetails = $state.raw(new Set<string>());

  const activeDataset = $derived(datasets.find((item) => item.snapshot.snapshotId === snapshotId));
  const canLoadFullTeam = $derived(room >= 3);
  const effectiveMode = $derived(canLoadFullTeam ? mode : 'runners');

  const filter = $derived.by((): CmRunnerFilter => {
    const parsed: CmRunnerFilter = {};
    if (role) parsed.style = Number(role);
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

        const chosen = (course ? closestCmDataset(loaded, course) : undefined) ?? loaded[0];
        if (chosen) snapshotId = chosen.snapshot.snapshotId;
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
    teamDetails = new Map();
    loadingDetails = new Set();

    loadCmSummary(snapshotId)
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

  function resolvedRunner(teamId: string, memberIndex: number, fallback: Runner): Runner {
    return teamDetails.get(teamId)?.[memberIndex] ?? fallback;
  }

  function rankSkills(entries: [number, number][]) {
    return entries
      .map(([skillId, level]) => {
        const encoded = skillId * 10 + (level || 1);
        const { skill, inherited } = resolveEncodedSkill(skills, encoded);
        return {
          encoded,
          unique: skillRarity(skill, inherited) === 'unique-main',
          cost: skillPointTotal(skills, [encoded]) ?? -1
        };
      })
      .sort(
        (a, b) => Number(b.unique) - Number(a.unique) || b.cost - a.cost || a.encoded - b.encoded
      );
  }

  async function ensureSkillsLoaded(teamId: string, runner: Runner): Promise<void> {
    if (!snapshotId || runner.skills !== undefined) return;
    if (teamDetails.has(teamId) || loadingDetails.has(teamId)) return;

    const targetSnapshot = snapshotId;
    const nextLoading = new Set(loadingDetails);
    nextLoading.add(teamId);
    loadingDetails = nextLoading;

    try {
      const detail = await loadTeamDetail(targetSnapshot, teamId);
      if (snapshotId !== targetSnapshot) return;

      const nextDetails = new Map(teamDetails);
      nextDetails.set(teamId, detail.team.members);
      teamDetails = nextDetails;
    } catch {
      /* Popover falls back to empty state when the detail cannot be fetched. */
    } finally {
      if (snapshotId === targetSnapshot) {
        const remaining = new Set(loadingDetails);
        remaining.delete(teamId);
        loadingDetails = remaining;
      }
    }
  }

  function runnerBlockedReason(match: CmRunnerMatch): string | undefined {
    const group = characterGroup(match.runner.card);
    if (placedCharacters.has(group)) return 'On ' + teamName;
    if (selectedKeys.includes(match.key)) return undefined;
    if (room > 1 && selectedCharacters.has(group)) return 'Character picked';
    if (room > 1 && selectedKeys.length >= room) return 'Team full';

    return undefined;
  }

  function setRunnerSelected(match: CmRunnerMatch, checked: boolean): void {
    if (!checked) {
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
          runner: resolvedRunner(match.teamId, match.memberIndex, match.runner)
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
          runner: resolvedRunner(team.id, memberIndex, member)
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

{#snippet skillsDropdown(teamId: string, runner: Runner, name: string)}
  {@const skillList = runner.skills}
  {@const fetching = loadingDetails.has(teamId)}
  <span class="skill-summary">
    <InspectPopover
      label={'Skills for ' + name}
      align="end"
      onopenchange={(opened) => {
        if (opened) void ensureSkillsLoaded(teamId, runner);
      }}
    >
      {#snippet trigger()}
        <span class="skill-count">
          {#if skillList !== undefined}
            {skillList.length === 1 ? '1 skill' : skillList.length + ' skills'}
          {:else}
            Skills
          {/if}
          <Icon
            name="chevron"
            size={11}
          />
        </span>
      {/snippet}
      {@const ranked = skillList ? rankSkills(skillList) : []}
      <div class="skill-list-heading">
        <div>
          <strong>
            Learned skills {#if skillList !== undefined}<span>{skillList.length}</span>{/if}
          </strong>
          <small>{name}</small>
        </div>
      </div>
      {#if fetching}
        <Spinner
          centered
          minHeight="64px"
          label="Loading skills…"
        />
      {:else if ranked.length}
        <ul class="all-skills">
          {#each ranked as item}
            {@const resolved = resolveEncodedSkill(skills, item.encoded)}
            <li
              class:owned-unique={item.unique}
              data-sp={item.cost}
            >
              <SkillChip
                name={resolved.skill?.name ?? 'Skill ' + Math.floor(item.encoded / 10)}
                icon={skillIcon(resolved.skill?.icon)}
                rarity={skillRarity(resolved.skill, resolved.inherited)}
                level={item.unique || resolved.level > 1 ? 'Lv ' + resolved.level : undefined}
                compact
                fill
              />
              <span class="skill-cost">
                {#if item.unique}
                  Own unique
                {:else}
                  <SkillPoints
                    value={item.cost >= 0 ? item.cost : null}
                    note={LEARNED_SKILL_POINTS_NOTE}
                  />
                {/if}
              </span>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="empty-skills">No learned skills recorded.</p>
      {/if}
    </InspectPopover>
  </span>
{/snippet}

<Dialog
  bind:open
  title={'Import from CM Data into ' + teamName}
  description="Real CM builds, pick teammates or a full team"
  icon="race"
  maxWidth="820px"
  compact
>
  <div class="cm-import">
    <div class="cm-controls">
      <div class="top-row">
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
          <SegmentedControl
            label="Import type"
            compact
            options={MODE_OPTIONS}
            bind:value={mode}
          />
        {/if}
      </div>

      {#if activeDataset}
        <p class="dataset-meta">
          <strong>{meetingName(activeDataset.snapshot)}</strong>
          <span>{courseName(activeDataset.course)}</span>
          {#if course && activeDataset.course.course_id !== course.course_id}
            <span>(closest CM dataset to your selected course)</span>
          {/if}
        </p>
      {/if}

      <div class="filter-row">
        <SegmentedControl
          label="Filter by role"
          compact
          options={ROLE_OPTIONS}
          bind:value={role}
        />
        {#if summary}
          <div class="uma-filter">
            <Combobox
              id="{uid}-character"
              label="Filter by character"
              hideLabel
              placeholder="Any Uma…"
              prefixIcon="search"
              options={characterOptions}
              bind:value={characterFilter}
              maxResults={16}
            />
          </div>
        {/if}
      </div>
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
      {:else if !summary}
        <Spinner
          centered
          minHeight="160px"
          label="Loading CM summary…"
        />
      {:else if effectiveMode === 'runners'}
        {#if runnerMatches.length === 0}
          <EmptyState
            compact
            icon="search"
            title="No matching CM builds"
            description="No captured runners match those filters in this CM dataset."
          />
        {:else}
          <ul
            class="runner-list"
            aria-label="Captured CM runners"
          >
            {#each runnerMatches as match (match.key)}
              {@const member = resolvedRunner(match.teamId, match.memberIndex, match.runner)}
              {@const card = summary.cards[member.card]}
              {@const name = card?.name ?? 'Uma ' + member.card}
              {@const selected = selectedKeys.includes(match.key)}
              {@const blocked = runnerBlockedReason(match)}
              <li
                class="runner-item"
                class:selected
                class:blocked={Boolean(blocked)}
              >
                <label
                  class="row-toggle"
                  for="{uid}-{match.key}"
                  aria-hidden="true"
                ></label>
                <span class="tick">
                  <Checkbox
                    id="{uid}-{match.key}"
                    label={blocked ? name + ' (' + blocked + ')' : 'Select ' + name}
                    hideLabel
                    checked={selected}
                    disabled={Boolean(blocked) || importing}
                    onchange={(checked) => setRunnerSelected(match, checked)}
                  />
                </span>
                <RunnerLineupRow
                  runner={buildRunner(member, summary, match.memberIndex)}
                  outfit={card?.outfit}
                  style={styleNames[member.style]}
                  color={styleColors[member.style]}
                  sp={capturedSkillPoints(member, skills)}
                >
                  {#snippet metadata()}
                    <span class="member-share">
                      <strong>{pct(match.teamWinRate)}</strong>
                      <small>team WR</small>
                    </span>
                    {#if blocked}
                      <span class="blocked-tag">{blocked}</span>
                    {/if}
                    {@render skillsDropdown(match.teamId, member, name)}
                  {/snippet}
                </RunnerLineupRow>
              </li>
            {/each}
          </ul>
        {/if}
      {:else if teams.length === 0}
        <EmptyState
          compact
          icon="search"
          title="No matching CM teams"
          description="No captured teams match those filters in this CM dataset."
        />
      {:else}
        <ul
          class="team-list"
          aria-label="Captured CM teams"
        >
          {#each teams as captured, index (captured.id)}
            <li class="team-row">
              <header class="team-heading">
                <div>
                  <span class="team-number">#{index + 1}</span>
                  <span class="lineup">
                    {#each captured.members as member, i}
                      {#if i}
                        <span class="slash">/</span>
                      {/if}
                      <span
                        style:color={styleColors[member.style]}
                        title={styleNames[member.style]}
                      >
                        {SHORT_STYLE[member.style]}
                      </span>
                    {/each}
                  </span>
                </div>
                <div class="team-heading-end">
                  <div class="team-rate">
                    <strong>{pct(captured.n > 0 ? captured.wins / captured.n : 0)}</strong>
                    <span>team wins</span>
                  </div>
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
              </header>
              <div class="members">
                {#each captured.members as rawMember, i (rawMember.id)}
                  {@const member = resolvedRunner(captured.id, i, rawMember)}
                  {@const card = summary.cards[member.card]}
                  {@const name = card?.name ?? 'Uma ' + member.card}
                  {@const share = captured.wins ? (captured.memberWins[i] ?? 0) / captured.wins : 0}
                  <div class="member">
                    <RunnerLineupRow
                      runner={buildRunner(member, summary, i)}
                      outfit={card?.outfit}
                      style={styleNames[member.style]}
                      color={styleColors[member.style]}
                      sp={capturedSkillPoints(member, skills)}
                    >
                      {#snippet metadata()}
                        <span class="member-share">
                          <strong>{pct(share)}</strong>
                          <small>of wins</small>
                        </span>
                        {@render skillsDropdown(captured.id, member, name)}
                      {/snippet}
                    </RunnerLineupRow>
                  </div>
                {/each}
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
