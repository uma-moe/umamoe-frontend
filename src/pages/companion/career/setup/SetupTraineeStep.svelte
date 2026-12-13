<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import { scenarioStatCaps } from '@/lib/game-data/scenarios';
  import { statusRankIcon } from '@/lib/game-assets/art-links';
  import { getStatRankInfo } from '@/lib/rank';
  import {
    STAT_SPECS,
    matchingStatPreset,
    scenarioPresets,
    parseStatTarget,
    type StatTargetKey
  } from './career-setup-state';
  import { createDefaultStatTargets, type SetupStatTargets } from './setup-library';
  import CareerRaceRow from './schedule/CareerRaceRow.svelte';
  import type { GoalDay, TraineeGoals } from './trainee-goals';
  import SetupTraineeField from './SetupTraineeField.svelte';

  interface Props {
    cardId: number | null;
    goals: TraineeGoals;
    scenarioId: number | null;
    statTargets: SetupStatTargets | null;
    characterOptions: CharacterPickerOption[];
    characterOptionsLoading?: boolean;
    characterName: (cardId: number) => string;
    liveCardId?: number | null;
    onSelectCard: (cardId: number | null) => void;
    onChangeStatTargets: (targets: SetupStatTargets | null) => void;
  }

  let {
    cardId,
    goals,
    scenarioId,
    statTargets,
    characterOptions,
    characterOptionsLoading = false,
    characterName,
    liveCardId = null,
    onSelectCard,
    onChangeStatTargets
  }: Props = $props();

  const caps = $derived(scenarioStatCaps(scenarioId));
  const scenarioOptions = $derived(scenarioPresets(scenarioId));
  const presets = $derived(scenarioOptions.map(({ id, label }) => ({ value: id, label })));
  let goalsOpen = $state(false);
  let emptyDraft = $state<SetupStatTargets | null>(null);
  const fields = $derived(statTargets ?? emptyDraft);
  const activePreset = $derived(matchingStatPreset(statTargets, scenarioOptions));
  const aboveCap = $derived.by(() => {
    const limits = caps;
    const values = fields;
    if (!limits || !values) return false;

    return STAT_SPECS.some(({ key, id }) => values[key] > limits[id]);
  });
  const firstMilestone = $derived(goals.milestones[0]?.choices[0]);

  function selectPreset(id: string) {
    const preset = scenarioOptions.find((item) => item.id === id);
    if (!preset) return;

    emptyDraft = null;
    onChangeStatTargets({ ...preset.targets });
  }

  function toggleStatTargets() {
    const next = fields ? null : createDefaultStatTargets();
    if (caps && next) next.min_speed = caps.speed;
    emptyDraft = null;
    onChangeStatTargets(next);
  }

  function updateStatTarget(key: StatTargetKey, event: Event) {
    if (!fields || !(event.currentTarget instanceof HTMLInputElement)) return;

    const next = { ...fields, [key]: parseStatTarget(event.currentTarget.value, caps?.upperLimit) };
    const hasTargets = STAT_SPECS.some((stat) => next[stat.key] > 0);
    // Keep focus while the player replaces the last nonzero number.
    emptyDraft = hasTargets ? null : next;
    onChangeStatTargets(hasTargets ? next : null);
  }
</script>

{#snippet goalTimeline(days: GoalDay[])}
  <ol
    class="timeline"
    aria-label="Career goals by date"
  >
    {#each days as day, index (day.turn)}
      {@const startsYear = day.year !== days[index - 1]?.year}
      <li class:starts-year={startsYear}>
        <div class="date">
          <strong class:sr-only={!startsYear}>{day.year}</strong>
          <span>{day.date}</span>
        </div>
        <CareerRaceRow
          kind="goal"
          {day}
        />
      </li>
    {/each}
  </ol>
{/snippet}

<section
  class="trainee-step"
  aria-labelledby="cw-trainee-details"
>
  <header>
    <h3 id="cw-trainee-details">Trainee</h3>
    {#if liveCardId && liveCardId !== cardId}
      <Button
        variant="secondary"
        size="sm"
        icon="gamepad"
        title={characterName(liveCardId)}
        onclick={() => onSelectCard(liveCardId)}
      >
        Use in-game
      </Button>
    {/if}
  </header>

  <SetupTraineeField
    id="cw-trainee-picker"
    label="Trainee"
    hideLabel
    {cardId}
    options={characterOptions}
    {characterName}
    loading={characterOptionsLoading}
    clearable
    onchange={onSelectCard}
  />

  {#if goals.days.length}
    <div class="goals">
      <Disclosure
        id="trainee-goals"
        title={'Career goals, ' + goals.summary}
        compact
        bind:open={goalsOpen}
      >
        {#snippet heading()}
          <span class="goal-heading">
            <Icon
              name="flag"
              size={16}
            />
            <strong>Career goals</strong>
            <span class="goal-count">{goals.summary}</span>
            {#if !goalsOpen && firstMilestone}
              <span class="preview">
                <Icon
                  name={firstMilestone.kind === 'fans' ? 'users' : 'trophy'}
                  size={14}
                />
                {firstMilestone.name}
              </span>
            {/if}
          </span>
        {/snippet}
        {@render goalTimeline(goals.days)}
      </Disclosure>
    </div>
  {:else if cardId}
    <p class="unavailable">No trainee goals available for this setup.</p>
  {/if}
</section>

<section
  class="stat-targets"
  aria-labelledby="cw-stat-heading"
>
  <header>
    <h3 id="cw-stat-heading">Stat targets</h3>
    <SegmentedControl
      label="Stat presets"
      compact
      options={presets}
      value={activePreset?.id ?? ''}
      onchange={selectPreset}
    />
    <Button
      variant="ghost"
      size="sm"
      icon={fields ? undefined : 'add'}
      ariaLabel={fields ? 'Clear stat targets' : 'Add targets'}
      onclick={toggleStatTargets}
    >
      {fields ? 'Clear' : 'Custom'}
    </Button>
  </header>
  {#if fields}
    <div class="stat-grid">
      {#each STAT_SPECS as spec (spec.key)}
        {@const value = fields[spec.key]}
        {@const rank = value > 0 ? getStatRankInfo(value) : null}
        {@const id = 'cw-stat-' + spec.id}
        <div class="stat">
          <label
            for={id}
            aria-hidden="true"
          >
            <img
              src={spec.icon}
              alt=""
              width="15"
              height="15"
            />
            <span>{spec.shortLabel}</span>
          </label>
          <TextField
            {id}
            label={spec.label}
            hideLabel
            type="number"
            min={0}
            max={caps?.upperLimit ?? 2500}
            step={50}
            inputmode="numeric"
            prefixImage={rank ? statusRankIcon(rank.iconIndex) : undefined}
            ariaDescribedby={id + '-meta'}
            value={value > 0 ? String(value) : ''}
            oninput={(event) => updateStatTarget(spec.key, event)}
          />
          <span
            id={id + '-meta'}
            class="stat-meta"
            class:over={caps && value > caps[spec.id]}
            class:sr-only={!caps}
          >
            {#if rank}<span class="sr-only">Rank {rank.label}</span>{/if}
            {#if caps}
              <span class="cap-label">Cap</span>
              {caps[spec.id]}
            {/if}
          </span>
        </div>
      {/each}
    </div>
    {#if aboveCap}
      <p
        class="cap-alert"
        role="status"
      >
        You’ll need to raise the highlighted caps during the run.
      </p>
    {/if}
  {/if}
</section>

<style>
  @import './setup-trainee-step.css';
</style>
