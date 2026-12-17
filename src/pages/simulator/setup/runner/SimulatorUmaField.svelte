<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Menu, { type MenuItem } from '@/components/navigation/Menu.svelte';
  import SimulatorTeamPicker from './SimulatorTeamPicker.svelte';
  import SimulatorRunnerCard from './SimulatorRunnerCard.svelte';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
  import SimulatorUmaEditor from './editor/SimulatorUmaEditor.svelte';
  import SimulatorVeteranPicker from '../veterans/SimulatorVeteranPicker.svelte';
  import SimSection from '../../shell/SimSection.svelte';
  import type { SimulatorUma } from '../../simulator-uma';
  import {
    simulatorRoster,
    clearSimulatorField,
    createRosterUma,
    ensureSimulatorRoster,
    claimRunner,
    importKeeps,
    importSimulatorUmas,
    saveFieldRunner
  } from '../../simulator-roster.svelte';
  import { selectedCourse, simulatorSession } from '../../simulator-session.svelte';

  let {
    number = 3,
    imports = [],
    onimport,
    actions: extraActions,
    emptyAction,
    notice
  }: {
    /** Its place among the form's numbered sections. */
    number?: number;
    /** The page's own ways to fill the field, listed in the Import menu after Veterans. */
    imports?: MenuItem[];
    onimport?: (id: string) => void;
    actions?: Snippet;
    /** The page's fill action, shown in the empty field itself. */
    emptyAction?: Snippet;
    /** Messages about the field, shown under its header so they stay in view above the runners. */
    notice?: Snippet;
  } = $props();

  let editing = $state<SimulatorUma>(),
    adding = $state(false),
    editorOpen = $state(false),
    veteransOpen = $state(false),
    clearedField = $state<{ umas: SimulatorUma[]; umaId: string } | null>(null),
    error = $state('');

  $effect(() => {
    if (simulatorRoster.umas.length) clearedField = null;
  });

  const course = $derived(selectedCourse());

  let skills = $state.raw(new Map<number, SkillData>());
  let characters = $state.raw(new Map<number, CharacterData>());

  onMount(() => {
    let active = true;
    void loadSkills()
      .then((value) => {
        if (active) skills = value;
      })
      .catch((reason: unknown) => {
        if (active)
          error = reason instanceof Error ? reason.message : 'Skill data could not be loaded.';
      });

    void loadCharacters()
      .then((value) => {
        if (active) characters = value;
      })
      .catch((reason: unknown) => {
        if (active)
          error = reason instanceof Error ? reason.message : 'Character data could not be loaded.';
      });

    return () => {
      active = false;
    };
  });

  async function edit(uma?: SimulatorUma) {
    try {
      await ensureSimulatorRoster();
    } catch (reason) {
      error =
        reason instanceof Error
          ? reason.message
          : 'Character data could not be loaded. You can still edit this runner manually.';
    }

    adding = !uma;
    editing = uma ?? createRosterUma('Uma ' + (simulatorRoster.umas.length + 1));
    editorOpen = true;
  }

  function remove(uma: SimulatorUma) {
    simulatorRoster.umas = simulatorRoster.umas.filter((item) => item.id !== uma.id);
    if (simulatorSession.umaId === uma.id) {
      simulatorSession.umaId = simulatorRoster.umas[0]?.id ?? '';
    }

    simulatorRoster.configured = true;
  }

  function clearField() {
    clearedField = {
      umas: structuredClone($state.snapshot(simulatorRoster.umas)),
      umaId: simulatorSession.umaId
    };
    clearSimulatorField();
    simulatorSession.umaId = '';
  }

  function undoClearField() {
    if (!clearedField) return;
    simulatorRoster.umas = structuredClone($state.snapshot(clearedField.umas));
    simulatorSession.umaId = clearedField.umaId;
    simulatorRoster.configured = true;
    clearedField = null;
  }

  function duplicate(uma: SimulatorUma) {
    if (simulatorRoster.umas.length >= 18) return;
    const copy = structuredClone($state.snapshot(uma));
    copy.id = crypto.randomUUID();
    claimRunner(copy);
    copy.name += ' copy';
    copy.frameOrder = undefined;
    simulatorRoster.umas.push(copy);
    simulatorRoster.configured = true;
  }

  function addVeterans(umas: SimulatorUma[]) {
    try {
      importSimulatorUmas(umas);
      error = '';
    } catch (reason) {
      error = reason instanceof Error ? reason.message : 'Could not add these runners.';
    }
  }
</script>

<SimSection
  {number}
  title="Race field"
  note={simulatorRoster.umas.length + ' of 18 runners'}
>
  {#snippet actions()}
    <Button
      variant="secondary"
      size="sm"
      icon="add"
      ariaLabel="Add Uma"
      disabled={simulatorRoster.umas.length >= 18}
      onclick={() => edit()}
    >
      Add <span class="action-detail">Uma</span>
    </Button>
    <Menu
      label="Import"
      menuLabel="Import runners"
      icon="upload"
      items={[
        {
          id: 'veterans',
          label: 'Choose from Veterans',
          icon: 'veterans',
          disabled: simulatorRoster.umas.length >= 18
        },
        ...imports
      ]}
      onselect={(id) => (id === 'veterans' ? (veteransOpen = true) : onimport?.(id))}
    />

    {@render extraActions?.()}
    {#if clearedField && !simulatorRoster.umas.length}
      <Button
        variant="secondary"
        size="sm"
        icon="back"
        ariaLabel="Undo clear field"
        onclick={undoClearField}
      >
        Undo clear
      </Button>
    {:else}
      <Button
        variant="secondary"
        size="sm"
        icon="close"
        ariaLabel="Clear field"
        disabled={!simulatorRoster.umas.length}
        onclick={clearField}
      >
        Clear <span class="action-detail">field</span>
      </Button>
    {/if}
  {/snippet}
  {#if notice}
    <div class="field-notice">{@render notice()}</div>
  {/if}
  <div class="field">
    {#if !simulatorRoster.umas.length}
      <div class="empty-field">
        <p>
          The field is empty. Populate it with real CM runners for these race settings (CM races
          only), or add Uma yourself.
        </p>
        {@render emptyAction?.()}
      </div>
    {/if}
    <div class="runners">
      {#each simulatorRoster.umas as uma, index (uma.id)}
        <SimulatorRunnerCard
          {uma}
          {index}
          {course}
          {skills}
          {characters}
          onedit={edit}
        >
          {#snippet corner()}
            <!-- Her team, as a dot on her portrait's corner; it opens the team colors. -->
            <SimulatorTeamPicker
              value={uma.teamId ?? 0}
              label={'Assign team for ' + uma.name}
              onchange={(id) => {
                uma.teamId = id;
                claimRunner(uma);
                simulatorRoster.configured = true;
              }}
            />
          {/snippet}
          {#snippet tools()}
            <span
              class="edit-control"
              title="Edit build"
            >
              <Button
                variant="secondary"
                size="sm"
                icon="edit"
                ariaLabel={'Edit ' + uma.name}
                onclick={() => edit(uma)}
              >
                Edit
              </Button>
            </span>
            <span
              title={simulatorRoster.umas.length >= 18 ? 'The race field is full' : 'Copy runner'}
            >
              <Button
                variant="secondary"
                size="sm"
                icon="copy"
                ariaLabel={'Copy ' + uma.name}
                disabled={simulatorRoster.umas.length >= 18}
                onclick={() => duplicate(uma)}
              />
            </span>
            <span
              class="delete-control"
              title="Delete runner"
            >
              <Button
                variant="secondary"
                size="sm"
                icon="trash"
                ariaLabel={'Delete ' + uma.name}
                onclick={() => remove(uma)}
              />
            </span>
          {/snippet}
        </SimulatorRunnerCard>
      {/each}
    </div>
    {#if error}
      <p role="alert">{error}</p>
    {/if}
  </div>
</SimSection>
<SimulatorVeteranPicker
  bind:open={veteransOpen}
  onselectMany={addVeterans}
  room={18 - importKeeps().length}
  placed={importKeeps()}
/>
{#if editing}
  <SimulatorUmaEditor
    uma={editing}
    {adding}
    bind:open={editorOpen}
    onsave={saveFieldRunner}
  />
{/if}

<style>
  @import './simulator-uma-field.css';
</style>
