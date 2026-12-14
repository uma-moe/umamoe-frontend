<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import { CAREER_STAT_KEYS, CAREER_STAT_LABELS } from '@/components/game/career-types';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import TrainingLayoutEditor from './TrainingLayoutEditor.svelte';
  import { OFFER_DETAILS, readTrainingDisplay, type TrainingDisplay } from './training-display';

  interface Props {
    draft: TrainingDisplay;
    visibilityOnly?: boolean;
    onapply: (next: TrainingDisplay) => void;
    onclose: () => void;
  }

  let { draft = $bindable(), visibilityOnly = false, onapply, onclose }: Props = $props();

  function options<Key extends string>(labels: Record<Key, string>) {
    const items: { key: Key; label: string }[] = [];
    for (const key in labels) items.push({ key, label: labels[key] });

    return items;
  }

  const panels = options<keyof TrainingDisplay['panels']>({
    training: 'Training offers',
    skills: 'Skill planner',
    deck: 'Support deck',
    timeline: 'Timeline',
    setup: 'Active setup',
    scenario: 'Scenario',
    goals: 'Goals and races',
    pace: 'Run pace',
    events: 'Event choices',
    preRace: 'Pre-race preview',
    inspiration: 'Inspiration results',
    projections: 'Hover previews'
  });

  const header = options<keyof TrainingDisplay['header']>({
    mood: 'Mood',
    conditions: 'Conditions',
    energy: 'Energy',
    skillPoints: 'Skill points',
    fans: 'Fans',
    rating: 'Rating',
    stats: 'Stats',
    endingBonus: 'Ending bonus',
    paceBadge: 'Pace badge',
    advisory: 'Training advice'
  });

  const rows = options<keyof TrainingDisplay['rows']>({
    evScore: 'EV score',
    recommendation: 'Best offer',
    totalGain: 'Total gain',
    statBreakdown: 'Stat split',
    skillPoints: 'Skill point gain',
    energy: 'Energy change',
    failRate: 'Failure rate',
    rainbows: 'Bonuses and shards',
    partners: 'Partners',
    levels: 'Facility levels',
    raceCallout: 'Race shortcut',
    actions: 'Other actions'
  });

  const footer = options<keyof TrainingDisplay['footer']>({
    counters: 'Run counters',
    levels: 'Level progress',
    fans: 'Fan warnings',
    inspiration: 'Inspiration timer'
  });

  const tabs = [
    { id: 'visibility', label: 'Visibility' },
    { id: 'layout', label: 'Layout' }
  ];

  let tab = $state('visibility');
  const selectedDetails = $derived(OFFER_DETAILS.filter((key) => draft.rows[key]));
</script>

<Dialog
  open
  compact
  title="Customize training"
  description={visibilityOnly ? 'Apply, then Done to save' : 'Saved in this browser'}
  maxWidth="600px"
  maxHeight="92dvh"
  {onclose}
>
  {#if !visibilityOnly}
    <div class="display-tabs">
      <Tabs
        label="Training display"
        items={tabs}
        value={tab}
        variant="pills"
        compact
        onchange={(next) => (tab = next)}
      />
    </div>
  {/if}
  {#if !visibilityOnly && tab === 'layout'}
    {#if draft.grids.wide || draft.grids.tall}
      <p>Use Edit layout beside Tools in Career Helper to move or resize panels.</p>
      <Button
        variant="secondary"
        size="sm"
        onclick={() => {
          draft.grids = { wide: undefined, tall: undefined };
          draft.fitHeights = {};
        }}
      >
        Restore automatic layout for both window sizes
      </Button>
    {:else}
      <TrainingLayoutEditor
        order={draft.order}
        onchange={(order) => (draft.order = order)}
      />
    {/if}
  {:else}
    <div class="display-options">
      <fieldset>
        <legend>Career Helper</legend>
        {#each panels as item (item.key)}
          <Checkbox
            id={`training-panel-${item.key}`}
            label={item.label}
            bind:checked={draft.panels[item.key]}
          />
        {/each}
      </fieldset>
      <fieldset>
        <legend>Training offers (Matrix and Cards)</legend>
        {#each rows as item (item.key)}
          <Checkbox
            id={`training-row-${item.key}`}
            label={item.label}
            bind:checked={draft.rows[item.key]}
            disabled={selectedDetails.length === 1 && selectedDetails[0] === item.key}
          />
        {/each}
      </fieldset>
      <fieldset>
        <legend>Turn header</legend>
        {#each header as item (item.key)}
          <Checkbox
            id={`training-header-${item.key}`}
            label={item.label}
            bind:checked={draft.header[item.key]}
          />
        {/each}
      </fieldset>
      <fieldset disabled={!draft.header.stats}>
        <legend>Individual stats</legend>
        {#each CAREER_STAT_KEYS as key (key)}
          <Checkbox
            id={`training-stat-${key}`}
            label={CAREER_STAT_LABELS[key].full}
            bind:checked={draft.stats[key]}
          />
        {/each}
      </fieldset>
      <fieldset>
        <legend>Footer</legend>
        {#each footer as item (item.key)}
          <Checkbox
            id={`training-footer-${item.key}`}
            label={item.label}
            bind:checked={draft.footer[item.key]}
          />
        {/each}
      </fieldset>
      {#if draft.widgets.length}
        <fieldset class="widgets">
          <legend>Custom widgets</legend>
          {#each draft.widgets as widget (widget.id)}
            <Checkbox
              id={`training-${widget.id}`}
              label={widget.name}
              bind:checked={widget.visible}
            />
          {/each}
        </fieldset>
      {/if}
    </div>
  {/if}

  {#snippet actions()}
    <Button
      variant="ghost"
      size="sm"
      onclick={() => (draft = readTrainingDisplay({ widgets: draft.widgets }))}
    >
      Reset defaults
    </Button>
    <Button
      variant="secondary"
      size="sm"
      onclick={onclose}
    >
      Cancel
    </Button>
    <Button
      variant="primary"
      size="sm"
      onclick={() => onapply($state.snapshot(draft))}
    >
      Apply
    </Button>
  {/snippet}
</Dialog>

<style>
  @import './training-display.css';
</style>
