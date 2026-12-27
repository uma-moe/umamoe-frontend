<script lang="ts">
  import { skillTier, skillPrioritySummary } from '@/lib/game-data/skills/skill-priorities';
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import RadioGroup from '@/components/controls/RadioGroup.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectFieldSlim from '@/components/controls/SelectFieldSlim.svelte';
  import Menu from '@/components/navigation/Menu.svelte';
  import type { SkillData } from '@/lib/game-data/skills/skills';
  import SkillPreview from './SkillPreview.svelte';
  import {
    changeRunPriorities,
    singleListStyle,
    skillListLabel,
    type RunPriorities
  } from './run-priorities';
  import { SETUP_STYLES, resolveSlot, type SetupSkillListRecord } from './setup-library';

  interface Props {
    plan: RunPriorities;
    lists: readonly SetupSkillListRecord[];
    catalog: ReadonlyMap<number, SkillData> | null;
    onChange: (priorities: RunPriorities) => void;
    onEdit?: () => void;
  }

  let { plan, lists, catalog, onChange, onEdit }: Props = $props();

  const uid = $props.id();
  const goals = [
    { value: 'run', label: 'Ace Run', description: 'Build a racer' },
    { value: 'loop', label: 'Parent Loop', description: 'Pass on skills' }
  ];
  const styles = [
    { value: '', label: 'Any' },
    ...SETUP_STYLES.map(({ planStyle, label, short }) => ({ value: planStyle, label, short }))
  ];

  const selected = $derived(resolveSlot(plan.skills, lists));
  const data = $derived(selected?.data);
  const selectedList = $derived(lists.find((list) => list.id === selected?.refId));
  const totalSkillCount = $derived(data ? data.core.length + data.bonus.length : 0);
  const listName = $derived.by(() => {
    if (selectedList) return skillListLabel(selectedList);
    if (selected?.mode === 'override') return 'Custom list';
    return selected?.label ?? 'Choose skill list';
  });
  const styleValue = $derived(plan.style ?? '');
  const styleLabel = $derived(
    styles.find((style) => style.value === styleValue && style.value !== '')?.label ?? 'Any style'
  );
  const styleItems = $derived(
    styles.map((style) => ({
      id: style.value,
      label: style.value === '' ? 'Any style' : style.label,
      checked: style.value === styleValue
    }))
  );
  const presetOptions = $derived([
    { value: '', label: data ? 'Custom list' : 'Choose a skill list', disabled: true },
    ...(plan.skills ? [{ value: 'clear', label: 'Remove from career' }] : []),
    ...lists.map((item) => ({
      value: item.id,
      label: skillListLabel(item),
      description: skillPrioritySummary({ core: item.core.length, good: item.bonus.length })
    }))
  ]);

  function chooseGoal(value: string) {
    if (value !== 'run' && value !== 'loop') return;

    onChange(changeRunPriorities(plan, { runGoal: value }, lists));
  }

  function chooseStyle(value: string) {
    const style = SETUP_STYLES.find((item) => item.planStyle === value)?.planStyle ?? null;
    onChange(changeRunPriorities(plan, { style }, lists));
  }

  function chooseList(id: string) {
    if (id === 'clear') {
      onChange({ runGoal: plan.runGoal, style: plan.style, skills: null });
      return;
    }

    const list = lists.find((item) => item.id === id);
    if (!list) return;

    const style = plan.style ?? singleListStyle(list);
    onChange({ runGoal: plan.runGoal, style, skills: { mode: 'linked', refId: id } });
  }
</script>

<div
  class="priorities"
  class:overview={Boolean(onEdit)}
>
  {#if onEdit}
    <div class="run-type">
      <div class="field-title">Run type</div>
      <SegmentedControl
        compact
        label="Run type"
        value={plan.runGoal}
        options={goals}
        onchange={chooseGoal}
      />
    </div>
    <div class="running-style">
      <div class="field-title">Run style</div>
      <Menu
        label={styleLabel}
        ariaLabel="Running style"
        menuLabel="Running style"
        items={styleItems}
        onselect={chooseStyle}
      />
    </div>
  {:else}
    <div class="goals">
      <RadioGroup
        id={uid + '-goal'}
        legend="New career"
        cards
        options={goals}
        bind:value={() => plan.runGoal, chooseGoal}
      />
    </div>
    <div class="running-style">
      <div class="field-title">Running style</div>
      <SegmentedControl
        compact
        label="Running style"
        options={styles}
        value={styleValue}
        onchange={chooseStyle}
      />
    </div>
  {/if}
  <div class="priorities-row">
    {#if onEdit}
      <div class="field-title">Skill list</div>
      <div class="skill-list-summary">
        <Button
          size="sm"
          variant="ghost"
          onclick={onEdit}
          ariaLabel={selected ? `Edit skill priorities, ${listName}` : undefined}
        >
          <span class="skill-list-name">{listName}</span>
          {#if totalSkillCount > 0}
            <span class="skill-list-count">
              {totalSkillCount}
              {totalSkillCount === 1 ? 'skill' : 'skills'}
            </span>
          {/if}
          <Icon
            name="arrow-right"
            size={14}
          />
        </Button>
      </div>
    {:else}
      <div class="field-title">
        {plan.runGoal === 'run' ? 'Skills to buy' : 'Skills to pass on'}
      </div>
      <div class="list-picker">
        <SelectFieldSlim
          id={uid + '-list'}
          label="Skill list"
          hideLabel
          value={selected?.refId ?? ''}
          options={presetOptions}
          onchange={chooseList}
        />
      </div>
    {/if}
  </div>
  {#if !onEdit && data?.core.length}
    <SkillPreview
      label={`${skillTier.core} skills`}
      ids={data.core}
      {catalog}
      overview
    />
  {/if}
</div>

<style>
  @import './run-priorities.css';
</style>
