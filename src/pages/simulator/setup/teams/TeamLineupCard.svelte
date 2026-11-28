<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import type { CharacterData } from '@/lib/game-data/characters';
  import type { RaceCourse } from '@/lib/game-data/racing/courses';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import SimulatorRunnerCard from '../runner/SimulatorRunnerCard.svelte';
  import type { SimulatorUma } from '../../simulator-uma';
  import { MAX_TEAMS, MAX_TEAM_NAME, TEAM_SIZE } from '../../requests/teams-request';
  import TeamDiffChips from './TeamDiffChips.svelte';
  import { diffTeams } from './team-diff';
  import {
    duplicateTeam,
    makeBaseline,
    removeTeam,
    removeTeamRunner,
    teamCompare,
    variantSlotsFor,
    type TeamLineup
  } from './team-lineups.svelte';

  /** One team: its name, its three runners, and the ways to fill an open place. */
  let {
    team,
    index,
    baseline,
    course,
    skills,
    characters,
    onedit,
    onwhatif,
    onimport
  }: {
    team: TeamLineup;
    index: number;
    baseline?: TeamLineup;
    course?: RaceCourse;
    skills: Map<number, SkillData>;
    characters: Map<number, CharacterData>;
    /** Opens the editor on her, or on a new runner for this team. */
    onedit: (uma?: SimulatorUma) => void;
    /** Branches this team from one runner to test a skill or build change. */
    onwhatif: (uma: SimulatorUma) => void;
    onimport: (id: string) => void;
  } = $props();

  const IMPORTS: MenuItem[] = [
    { id: 'veterans', label: 'Choose from Veterans', icon: 'veterans' },
    { id: 'code', label: 'Build code', icon: 'clipboard' },
    { id: 'json', label: 'JSON file', icon: 'folder-open' },
    { id: 'screenshot', label: 'Screenshot', icon: 'image' }
  ];

  const open = $derived(TEAM_SIZE - team.umas.length);
  const full = $derived(variantSlotsFor(team) <= 0);
  const diff = $derived(
    baseline && team.umas.length > 0 && baseline.umas.length > 0
      ? diffTeams(baseline, team, course)
      : undefined
  );
</script>

{#snippet openActions()}
  <div class="open-actions">
    <Button
      variant="secondary"
      size="sm"
      icon="add"
      onclick={() => onedit()}
    >
      Add Uma
    </Button>
    <Button
      variant="secondary"
      size="sm"
      icon="race"
      title="Load real Champions Meeting teammates (debuffer, front, etc.) or a captured team"
      onclick={() => onimport('cm-data')}
    >
      CM Data
    </Button>
    <Menu
      label="Import"
      menuLabel={'Import runners into ' + team.name}
      icon="upload"
      items={IMPORTS}
      onselect={onimport}
    />
  </div>
{/snippet}

<section
  class="team"
  class:baseline={index === 0}
  aria-label={team.name}
>
  <header>
    <div class="name">
      <TextField
        id="team-name-{team.id}"
        label="Team name"
        hideLabel
        maxlength={MAX_TEAM_NAME}
        bind:value={team.name}
      />
    </div>
    {#if index === 0}
      <span
        class="baseline-tag"
        title="Results compare every other team with this one"
      >
        Baseline
      </span>
    {:else}
      <Button
        variant="ghost"
        size="sm"
        icon="flag"
        title="Compare every other team with this one"
        onclick={() => makeBaseline(team)}
      >
        Make baseline
      </Button>
    {/if}
    <div
      class="team-tools"
      role="group"
      aria-label={'Actions for ' + team.name}
    >
      <span
        title={full ? 'Compare at most ' + MAX_TEAMS + ' teams' : 'Copy team to change one thing'}
      >
        <Button
          variant="secondary"
          size="sm"
          icon="copy"
          ariaLabel={'Copy ' + team.name}
          disabled={full}
          onclick={() => duplicateTeam(team)}
        />
      </span>
      <span
        class="delete-control"
        title={teamCompare.teams.length <= 1 ? 'Keep at least one team' : 'Remove team'}
      >
        <Button
          variant="secondary"
          size="sm"
          icon="trash"
          ariaLabel={'Remove ' + team.name}
          disabled={teamCompare.teams.length <= 1}
          onclick={() => removeTeam(team)}
        />
      </span>
    </div>
  </header>
  {#if diff && baseline}
    <div class="team-changes">
      <TeamDiffChips
        {diff}
        baselineName={baseline.name}
        {skills}
      />
    </div>
  {/if}
  <div class="runners">
    {#each team.umas as uma, place (uma.id)}
      <SimulatorRunnerCard
        {uma}
        index={place}
        {course}
        {skills}
        {characters}
        {onedit}
      >
        {#snippet tools()}
          <span
            class="whatif-control"
            title={full
              ? 'Compare at most ' + MAX_TEAMS + ' teams'
              : 'Try a skill or build variant of ' + uma.name}
          >
            <Button
              variant="secondary"
              size="sm"
              icon="tune"
              ariaLabel={'What if for ' + uma.name + ' on ' + team.name}
              disabled={full}
              onclick={() => onwhatif(uma)}
            >
              What if
            </Button>
          </span>
          <span
            class="edit-control"
            title="Edit build"
          >
            <Button
              variant="secondary"
              size="sm"
              icon="edit"
              ariaLabel={'Edit ' + uma.name}
              onclick={() => onedit(uma)}
            >
              Edit
            </Button>
          </span>
          <span
            class="delete-control"
            title="Remove from team"
          >
            <Button
              variant="secondary"
              size="sm"
              icon="trash"
              ariaLabel={'Remove ' + uma.name + ' from ' + team.name}
              onclick={() => removeTeamRunner(team, uma)}
            />
          </span>
        {/snippet}
      </SimulatorRunnerCard>
    {/each}
    {#if open === TEAM_SIZE}
      <div class="empty-team">
        <div class="empty-copy">
          <strong>No runners yet</strong>
          <span>Add 3 runners from scratch, CM Data, or your Veterans.</span>
        </div>
        {@render openActions()}
      </div>
    {:else if open > 0}
      <div class="open-place">
        <span>{open} open {open === 1 ? 'place' : 'places'}</span>
        {@render openActions()}
      </div>
    {/if}
  </div>
</section>

<style>
  @import './team-lineup-card.css';
</style>
