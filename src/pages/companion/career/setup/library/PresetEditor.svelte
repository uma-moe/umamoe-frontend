<script lang="ts">
  import { untrack, type ComponentProps } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import { CAREER_PLAN_NAME_MAX_LENGTH } from '../../career-plan-repository';
  import {
    createSetupId,
    decodeSkillListShareCode,
    cloneSkillListData,
    type SetupSkillListRecord
  } from '../setup-library';
  import SetupDeckEditor from '../SetupDeckEditor.svelte';
  import SetupSkillsEditor from '../SetupSkillsEditor.svelte';
  import SetupSparkTargetsEditor from '../SetupSparkTargetsEditor.svelte';
  import SetupSchedulesEditor from '../schedule/SetupSchedulesEditor.svelte';
  import SetupTraineeField from '../SetupTraineeField.svelte';
  import { traineeGoals } from '../trainee-goals';
  import { categories, type PresetItem } from './library-items';

  interface Props {
    item: PresetItem;
    uses: number;
    skillLists: SetupSkillListRecord[];
    deckOptions: Pick<
      ComponentProps<typeof SetupDeckEditor>,
      | 'supportCards'
      | 'roster'
      | 'supportCardEffects'
      | 'supportCardHintSkills'
      | 'supportCardEventSkills'
      | 'supportCardLevels'
      | 'skillCatalog'
    >;
    raceOptions: Pick<
      ComponentProps<typeof SetupTraineeField>,
      'options' | 'loading' | 'characterName'
    > &
      Pick<
        ComponentProps<typeof SetupSchedulesEditor>,
        'gameSchedules' | 'scenarios' | 'programs' | 'scheduleYears' | 'catalogError'
      >;
    onSave: (item: PresetItem) => void;
    onCancel: () => void;
  }

  let { item, uses, skillLists, deckOptions, raceOptions, onSave, onCancel }: Props = $props();

  function editableCopy(source: PresetItem): PresetItem {
    const copy = $state.snapshot(source);
    if (copy.kind === 'skills' && copy.record.builtIn) {
      copy.record = {
        ...copy.record,
        id: createSetupId('skills'),
        name: copy.record.name + ' (Copy)',
        builtIn: false,
        customized: false
      };
    }
    return copy;
  }

  const draft = $state(untrack(() => editableCopy(item)));
  const title = $derived(categories.find((tab) => tab.id === draft.kind)?.singular);
  const links = $derived(item.record.id === draft.record.id ? uses : 0);
  const valid = $derived.by(() => {
    if (!draft.record.name.trim()) return false;
    switch (draft.kind) {
      case 'skills':
        return Boolean(
          draft.record.core.length || draft.record.bonus.length || draft.record.block.length
        );
      case 'decks':
        return draft.record.slots.some((slot) => slot.supportCardId !== null);
      case 'parents':
        return Boolean(
          draft.record.blue.length ||
          draft.record.pink.length ||
          draft.record.green?.length ||
          draft.record.white.length
        );
      case 'schedules':
        return draft.record.entries.length > 0;
    }
  });

  function importSkills(code: string) {
    if (draft.kind !== 'skills') return;

    const decoded = decodeSkillListShareCode(code);
    draft.record.name ||= decoded.name;
    Object.assign(draft.record, cloneSkillListData(decoded));
  }

  function save() {
    if (!valid) return;

    draft.record.name = draft.record.name.trim();
    draft.record.updatedAt = new Date().toISOString();
    onSave($state.snapshot(draft));
  }
</script>

<section
  class="setup-shell"
  aria-label="Preset editor"
>
  <header>
    <Button
      size="sm"
      variant="ghost"
      icon="arrow-left"
      onclick={onCancel}
    >
      Cancel
    </Button>
    <div class="name">
      <TextField
        id="preset-name"
        label="Preset name"
        hideLabel
        prefixIcon="edit"
        placeholder={'Name this ' + title}
        maxlength={CAREER_PLAN_NAME_MAX_LENGTH}
        bind:value={draft.record.name}
      />
    </div>
    <Button
      size="sm"
      disabled={!valid}
      onclick={save}
    >
      Save
    </Button>
  </header>
  {#if links}
    <p>Saving updates {links} linked {links === 1 ? 'career' : 'careers'}.</p>
  {/if}
  {#if draft.kind === 'skills'}
    {@const record = draft.record}
    <SetupSkillsEditor
      name={record.name}
      data={record}
      skillCatalog={deckOptions.skillCatalog ?? null}
      onChange={(update) => Object.assign(record, update(record))}
      onImportCode={importSkills}
    />
  {:else if draft.kind === 'decks'}
    {@const record = draft.record}
    <SetupDeckEditor
      stepMode
      name={record.name}
      data={record}
      {...deckOptions}
      onChange={(update) => Object.assign(record, update(record))}
    />
  {:else if draft.kind === 'parents'}
    {@const record = draft.record}
    <div class="sparks">
      <SetupSparkTargetsEditor
        compact
        name={record.name}
        data={record}
        characterOptions={raceOptions.options}
        skillCatalog={deckOptions.skillCatalog ?? null}
        skillListOptions={skillLists.map((list) => ({
          id: list.id,
          name: list.name,
          skillIds: [...list.core, ...list.bonus]
        }))}
        onChange={(update) => Object.assign(record, update(record))}
      />
    </div>
  {:else}
    {@const record = draft.record}
    <div class="trainee">
      <SetupTraineeField
        label="Trainee"
        cardId={record.cardId}
        options={raceOptions.options}
        characterName={raceOptions.characterName}
        loading={raceOptions.loading}
        clearable
        placeholder="Any trainee"
        onchange={(id) => (record.cardId = id)}
      />
    </div>
    <SetupSchedulesEditor
      name={record.name}
      data={record}
      goals={traineeGoals({
        cardId: record.cardId,
        scenarioId: record.scenarioId,
        region: record.region,
        programs: raceOptions.programs
      })}
      scenarios={raceOptions.scenarios}
      programs={raceOptions.programs}
      scheduleYears={raceOptions.scheduleYears}
      gameSchedules={raceOptions.gameSchedules}
      catalogError={raceOptions.catalogError}
      onChange={(update) => Object.assign(record, update(record))}
    />
  {/if}
</section>

<style>
  .setup-shell {
    background: var(--card-surface-bg);
    border: 1px solid var(--card-surface-border);
    border-radius: var(--radius-lg);
    min-width: 0;
  }
  header {
    display: flex;
    align-items: center;
    padding: var(--space-2) var(--plan-padding);
    gap: var(--space-3);
    border-bottom: 1px solid var(--border-subtle);
  }
  .name {
    flex: 1;
    max-width: 320px;
    min-width: 0;
    margin-right: auto;
  }
  .sparks,
  .trainee {
    padding: var(--plan-padding);
  }
  .trainee {
    max-width: 320px;
    padding-bottom: 0;
  }
  p {
    margin: var(--space-2) var(--plan-padding) 0;
    font-size: var(--font-sm);
    color: var(--text-secondary);
  }
</style>
