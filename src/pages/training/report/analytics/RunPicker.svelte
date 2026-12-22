<script lang="ts">
  import { outfitFrame } from '@/lib/game-data/cards/trainee-upgrades';
  import Button from '@/components/controls/Button.svelte';
  import SelectField, { type SelectOption } from '@/components/controls/SelectField.svelte';
  import { umaOutfitIcon } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { loadRecentRuns, type RecentRun } from './recent-runs';

  interface Props {
    accounts: string[];
    characters: ReadonlyMap<number, CharacterData>;
    autoSelect: boolean;
    value: string;
    onselect: (run: RecentRun | null) => void;
  }

  let { accounts, characters, autoSelect, value, onselect }: Props = $props();

  let attempt = $state(0);
  let result = $state.raw<Awaited<ReturnType<typeof loadRecentRuns>> | null>(null);
  let initialized = false;

  const options = $derived.by(() => {
    if (!result) return [{ value: '', label: 'Loading my runs...' }];
    if (!result.runs.length) return [{ value: '', label: 'No rated runs' }];

    const choices: SelectOption[] = [
      { value: '', label: value ? 'Community only' : 'Choose my run', icon: 'user' }
    ];
    if (result.failed) {
      choices.push({ value: 'retry', label: 'Retry missing runs', icon: 'refresh' });
    }

    for (const run of result.runs) {
      const name = characters.get(run.card)?.name ?? 'Unknown trainee';
      const scenario = scenarioLabel(run.scenario) ?? 'Scenario ' + run.scenario;
      choices.push({
        value: run.key,
        image: umaOutfitIcon(run.card, outfitFrame(run.potentialLevel)),
        label: run.rating.toLocaleString('en-US') + ' / ' + name,
        description: run.day ? scenario + ' / ' + run.day : scenario
      });
    }

    return choices;
  });

  function select(key: string) {
    if (key === 'retry') {
      attempt++;
      return;
    }

    initialized = true;
    onselect(result?.runs.find((run) => run.key === key) ?? null);
  }

  $effect(() => {
    attempt;
    let stale = false;
    result = null;

    void loadRecentRuns(accounts).then((response) => {
      if (stale) return;
      result = response;

      const latest = response.runs[0];
      if (!initialized && autoSelect && !value && latest && !response.failed) {
        initialized = true;
        onselect(latest);
      }
    });

    return () => {
      stale = true;
    };
  });
</script>

<div class="run-picker">
  {#if result?.failed && !result.runs.length}
    <Button
      size="sm"
      variant="secondary"
      icon="refresh"
      onclick={() => attempt++}
    >
      Retry my runs
    </Button>
  {:else}
    <SelectField
      id="analytics-run"
      label="Recent run"
      hideLabel
      {options}
      value={result ? value : ''}
      disabled={!result?.runs.length}
      onchange={select}
    />
  {/if}
</div>

<style>
  .run-picker {
    min-width: 0;
    --select-description-color: var(--text-secondary);
    --select-description-size: var(--font-xs);
    --select-label-size: var(--font-sm);
  }

  .run-picker :global(.ui-button) {
    width: 100%;
    min-height: var(--control-height);
  }
</style>
