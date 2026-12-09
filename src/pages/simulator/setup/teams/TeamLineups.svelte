<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import { resourceCache } from '@/services/resources/resource-cache';
  import SimSection from '../../shell/SimSection.svelte';
  import SimulatorUmaEditor from '../runner/editor/SimulatorUmaEditor.svelte';
  import SimulatorVeteranPicker from '../veterans/SimulatorVeteranPicker.svelte';
  import BuildCodeDialog from '../build/code/BuildCodeDialog.svelte';
  import JsonImportDialog from '../json-import/JsonImportDialog.svelte';
  import ScreenshotImportDialog from '../screenshot-import/ScreenshotImportDialog.svelte';
  import type { SimulatorUma } from '../../simulator-uma';
  import { MAX_TEAMS, TEAM_SIZE } from '../../requests/teams-request';
  import TeamLineupCard from './TeamLineupCard.svelte';
  import TeamVariantDialog from './TeamVariantDialog.svelte';
  import CmRunnerImportDialog from './CmRunnerImportDialog.svelte';
  import { diffTeams, suggestVariantName } from './team-diff';
  import {
    addTeam,
    addTeamRunners,
    addTeamVariants,
    buildVariantTeam,
    clearTeams,
    createTeamUma,
    saveTeamRunner,
    teamCompare,
    variantSlotsFor,
    type TeamLineup
  } from './team-lineups.svelte';

  /** The teams to compare, one card each; the editor and imports fill whichever team asked. */
  let { number, course }: { number: number; course?: RaceCourse } = $props();

  let skills = $state.raw(new Map<number, SkillData>()),
    characters = $state.raw(new Map<number, CharacterData>()),
    error = $state('');

  // The team the open editor or import fills.
  let target = $state<TeamLineup>(),
    editing = $state<SimulatorUma>(),
    editorMode = $state<'add' | 'edit' | 'variant'>('edit'),
    editorOpen = $state(false),
    variantTarget = $state<{ team: TeamLineup; uma: SimulatorUma } | null>(null),
    variantOpen = $state(false),
    cmOpen = $state(false),
    veteransOpen = $state(false),
    codeOpen = $state(false),
    jsonOpen = $state(false),
    screenshotOpen = $state(false),
    clearedTeams = $state<TeamLineup[] | null>(null);

  const baselineName = $derived(teamCompare.teams[0]?.name ?? 'the first team');
  const usedNames = $derived(teamCompare.teams.map((team) => team.name));

  $effect(() => {
    if (teamCompare.teams.length) clearedTeams = null;
  });

  function clearAllTeams() {
    clearedTeams = structuredClone($state.snapshot(teamCompare.teams));
    clearTeams();
  }

  function undoClearTeams() {
    if (!clearedTeams) return;
    teamCompare.teams = structuredClone($state.snapshot(clearedTeams));
    clearedTeams = null;
  }

  onMount(() => {
    let active = true;
    const refreshSkills = () => {
      void loadSkills()
        .then((value) => {
          if (active) skills = value;
        })
        .catch((reason: unknown) => {
          if (active)
            error = reason instanceof Error ? reason.message : 'Skill data could not be loaded.';
        });
    };

    refreshSkills();

    void loadCharacters()
      .then((value) => {
        if (active) characters = value;
      })
      .catch((reason: unknown) => {
        if (active)
          error = reason instanceof Error ? reason.message : 'Character data could not be loaded.';
      });

    const stopUpdates = resourceCache.onUpdate((name) => {
      if (name === 'skills') refreshSkills();
    });

    return () => {
      active = false;
      stopUpdates();
    };
  });

  async function edit(team: TeamLineup, uma?: SimulatorUma) {
    target = team;
    editorMode = uma ? 'edit' : 'add';
    editing = uma ?? (await createTeamUma(team));
    editorOpen = true;
  }

  function openWhatIf(team: TeamLineup, uma: SimulatorUma) {
    if (variantSlotsFor(team) <= 0) return;

    variantTarget = { team, uma };
    variantOpen = true;
  }

  function editFullVariant(team: TeamLineup, uma: SimulatorUma) {
    if (variantSlotsFor(team) <= 0) return;

    target = team;
    editorMode = 'variant';
    editing = structuredClone($state.snapshot(uma));
    editorOpen = true;
  }

  function saveEditorUma(team: TeamLineup, savedUma: SimulatorUma) {
    if (editorMode !== 'variant') {
      saveTeamRunner(team, savedUma);
      return;
    }

    const draft = buildVariantTeam(team, savedUma.id, savedUma, '');
    const diff = diffTeams(team, draft, course);
    draft.name = suggestVariantName(diff, skills, team.name + ' variant', usedNames);
    addTeamVariants(team, [draft]);
  }

  function openImport(team: TeamLineup, id: string) {
    target = team;
    error = '';
    switch (id) {
      case 'cm-data':
        cmOpen = true;
        break;
      case 'veterans':
        veteransOpen = true;
        break;
      case 'code':
        codeOpen = true;
        break;
      case 'json':
        jsonOpen = true;
        break;
      case 'screenshot':
        screenshotOpen = true;
        break;
    }
  }

  /** Imported runners join the team that asked; returns why they don't fit, which the dialog shows. */
  function importInto(umas: SimulatorUma[]): string | undefined {
    if (!target) return 'Choose a team to import into.';
    return addTeamRunners(target, umas);
  }

  function addVeterans(umas: SimulatorUma[]) {
    error = importInto(umas) ?? '';
  }
</script>

<SimSection
  {number}
  title="Teams"
  note={teamCompare.teams.length
    ? teamCompare.teams.length + ' of ' + MAX_TEAMS + ', each compared with ' + baselineName
    : '0 of ' + MAX_TEAMS + ' teams'}
>
  {#snippet actions()}
    <Button
      variant="secondary"
      size="sm"
      icon="add"
      disabled={teamCompare.teams.length >= MAX_TEAMS}
      onclick={addTeam}
    >
      Add team
    </Button>
    {#if clearedTeams && !teamCompare.teams.length}
      <Button
        variant="secondary"
        size="sm"
        icon="back"
        ariaLabel="Undo clear teams"
        onclick={undoClearTeams}
      >
        Undo clear
      </Button>
    {:else}
      <Button
        variant="secondary"
        size="sm"
        icon="close"
        ariaLabel="Clear teams"
        disabled={!teamCompare.teams.length}
        onclick={clearAllTeams}
      >
        Clear teams
      </Button>
    {/if}
  {/snippet}
  <div class="team-list">
    {#if !teamCompare.teams.length}
      <div class="empty-teams">
        <p>No teams yet. Add a team to start comparing lineups.</p>
        <Button
          variant="secondary"
          size="sm"
          icon="add"
          onclick={addTeam}
        >
          Add team
        </Button>
      </div>
    {:else}
      <div class="teams">
        {#each teamCompare.teams as team, index (team.id)}
          <TeamLineupCard
            {team}
            {index}
            baseline={index > 0 ? teamCompare.teams[0] : undefined}
            {course}
            {skills}
            {characters}
            onedit={(uma) => void edit(team, uma)}
            onwhatif={(uma) => openWhatIf(team, uma)}
            onimport={(id) => openImport(team, id)}
          />
        {/each}
      </div>
    {/if}
  </div>
  {#if error}
    <p
      class="error"
      role="alert"
    >
      {error}
    </p>
  {/if}
</SimSection>
{#if editing && target}
  {@const team = target}
  <SimulatorUmaEditor
    uma={editing}
    {course}
    adding={editorMode === 'add'}
    focusSkills={editorMode === 'variant'}
    raceEntry={false}
    bind:open={editorOpen}
    onsave={(uma) => saveEditorUma(team, uma)}
  />
{/if}
{#if variantTarget}
  {@const activeVariant = variantTarget}
  <TeamVariantDialog
    team={activeVariant.team}
    uma={activeVariant.uma}
    {course}
    {skills}
    {usedNames}
    slotsLeft={variantSlotsFor(activeVariant.team)}
    bind:open={variantOpen}
    oncreate={(variants) => addTeamVariants(activeVariant.team, variants)}
    oneditfull={editFullVariant}
  />
{/if}
<CmRunnerImportDialog
  bind:open={cmOpen}
  {course}
  {skills}
  teamName={target?.name ?? 'Team'}
  room={TEAM_SIZE - (target?.umas.length ?? 0)}
  placed={target?.umas ?? []}
  onimport={importInto}
/>
<SimulatorVeteranPicker
  bind:open={veteransOpen}
  {course}
  onselectMany={addVeterans}
  room={TEAM_SIZE - (target?.umas.length ?? 0)}
  placed={target?.umas ?? []}
/>
<BuildCodeDialog
  bind:open={codeOpen}
  target="race"
  onimport={({ umas }) => importInto(umas)}
/>
<JsonImportDialog
  bind:open={jsonOpen}
  target="race"
  onimport={({ umas }) => importInto(umas)}
/>
<ScreenshotImportDialog
  bind:open={screenshotOpen}
  target="race"
  onimport={({ umas }) => importInto(umas)}
/>

<style>
  /* Two teams a row once both keep a wide runner card, so a team and its copy sit side by side. */
  .team-list {
    min-width: 0;
    container: team-list / inline-size;
  }
  .empty-teams {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 12px 2px;
    font-size: 12px;
    color: var(--text-secondary);
  }
  .empty-teams p {
    margin: 0;
  }
  .teams {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: stretch;
    gap: 10px;
    min-width: 0;
  }
  @container team-list (min-width: 900px) {
    .teams {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  .error {
    margin: 8px 0 0;
    font-size: 12px;
    color: var(--color-danger);
  }
</style>
