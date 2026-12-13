<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import { scenarioLogo } from '@/lib/game-assets/art-links';
  import type { GameRegion } from '../../companion-live-state';

  interface Props {
    region: GameRegion;
    scenarios: ReadonlyArray<{ id: number; label: string; image?: string }>;
    scenarioId: number | null;
    liveScenarioId?: number | null;
    onSelectScenario: (scenarioId: number | null) => void;
    onRegionChange: (region: string) => void;
  }

  let {
    region,
    scenarios,
    scenarioId,
    liveScenarioId = null,
    onSelectScenario,
    onRegionChange
  }: Props = $props();

  const GLOBAL_SCENARIO_MAX_ID = 5;
  const servers = [
    { value: 'global', label: 'Global' },
    { value: 'jp', label: 'JP' }
  ];
  const uid = $props.id();

  let showAll = $state(false);

  const hasJpScenarios = $derived(
    region === 'global' && scenarios.some((item) => item.id > GLOBAL_SCENARIO_MAX_ID)
  );
  const selectedJp = $derived(scenarioId !== null && scenarioId > GLOBAL_SCENARIO_MAX_ID);
  const expanded = $derived(!hasJpScenarios || showAll || selectedJp);
  const visibleScenarios = $derived(
    expanded ? scenarios : scenarios.filter((item) => item.id <= GLOBAL_SCENARIO_MAX_ID)
  );
  const choices = $derived([
    { id: null, label: 'Any scenario', image: null },
    ...visibleScenarios.map((item) => ({ ...item, image: item.image ?? scenarioLogo(item.id) }))
  ]);
</script>

<div class="scenario-step">
  <div class="scenario-heading">
    <h3>Scenario</h3>
    <SegmentedControl
      compact
      label="Game server"
      value={region}
      options={servers}
      onchange={onRegionChange}
    />
    {#if hasJpScenarios && !selectedJp}
      <Button
        variant="ghost"
        size="sm"
        title="Include JP scenarios without changing the game server"
        ariaPressed={showAll}
        onclick={() => (showAll = !showAll)}
      >
        {showAll ? 'Global only' : 'Show all'}
      </Button>
    {/if}
  </div>
  <div
    class="scenario-grid"
    class:expanded
    class:six-choices={choices.length === 6}
    role="radiogroup"
    aria-label="Career scenario"
  >
    {#each choices as choice (choice.id)}
      {@const selected = choice.id === scenarioId}
      {@const inGame = choice.id !== null && liveScenarioId === choice.id}
      {@const labelId = `${uid}-scenario-${choice.id ?? 'any'}`}
      <label
        class="scenario"
        class:selected
        title={choice.label}
      >
        <input
          type="radio"
          name={uid}
          checked={selected}
          aria-labelledby={labelId}
          aria-describedby={inGame ? `${uid}-live` : undefined}
          onchange={() => onSelectScenario(choice.id)}
        />
        <span
          class="scenario-art"
          aria-hidden="true"
        >
          {#if choice.image}
            <img
              src={choice.image}
              alt=""
              decoding="async"
            />
          {:else}
            <Icon
              name="flag"
              size={28}
            />
          {/if}
        </span>
        <span class="scenario-copy">
          <span
            class="scenario-name"
            id={labelId}
          >
            {choice.label}
          </span>
          {#if inGame}
            <span
              class="live"
              id={`${uid}-live`}
            >
              In game
            </span>
          {/if}
        </span>
        {#if selected}
          <span
            class="selected-mark"
            aria-hidden="true"
          >
            <Icon
              name="check"
              size={12}
            />
          </span>
        {/if}
      </label>
    {/each}
  </div>
</div>

<style>
  @import './setup-scenario-step.css';
</style>
