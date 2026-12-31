<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import { CAREER_STAT_KEYS, CAREER_STAT_LABELS } from '@/components/game/career-types';
  import HudNumberEditor from './HudNumberEditor.svelte';
  import InspectorSection from './InspectorSection.svelte';
  import StatNameEditor from './StatNameEditor.svelte';
  import TrainingLayoutEditor from './TrainingLayoutEditor.svelte';
  import { FAIL_RATE } from './hud-look';
  import {
    MATRIX_LABELS,
    MIN_READING_SIZE,
    READING_SIZE_LIMIT,
    READING_STEP,
    type MatrixRow
  } from './hud-numbers';
  import {
    HUD_SECTIONS,
    footer,
    gainModes,
    header,
    nameModes,
    panelOptions,
    rows,
    trainingModes
  } from './hud-options';
  import { OFFERS, SUPPORT_CARDS, cardSlot, isHudPart } from './hud-parts';
  import {
    OFFER_DETAILS,
    type CardPreferences,
    type HeaderBand,
    type HeaderVital,
    type TrainingDisplay
  } from './training-display';
  import {
    blockLabel,
    isStatBlock,
    type BuiltInBlock,
    type TrainingBlock
  } from './training-layout';

  interface Props {
    draft: TrainingDisplay;
    block: BuiltInBlock;
    names: Partial<Record<TrainingBlock, string>>;
    statsApart: boolean;
    onstats: (apart: boolean) => void;
    onprefer: (change: CardPreferences) => void;
  }

  let { draft = $bindable(), block, names, statsApart, onstats, onprefer }: Props = $props();

  const columnModes = ['Auto', '1', '2', '3', '4', '5', '6'].map((label, index) => ({
    label,
    value: String(index)
  }));
  const cardLayouts = [
    { value: 'row', label: 'Row' },
    { value: 'stacked', label: 'Stacked' }
  ];
  const bandLabels: Record<HeaderBand, string> = {
    vitals: 'Energy, points and rating',
    stats: 'Stats',
    advisory: 'Training advice'
  };
  const vitalLabels: Record<HeaderVital, string> = {
    energy: 'Energy',
    skillPoints: 'Skill points',
    fans: 'Fans',
    rating: 'Rating'
  };
  const offerOrder: MatrixRow[] = [
    'evScore',
    'totalGain',
    'rainbows',
    'statBreakdown',
    'skillPoints',
    'partners',
    'energy',
    'failRate'
  ];

  const preferences = $derived(draft.cards[block]);
  const slot = $derived(cardSlot(block));
  const offers = $derived(
    block === 'training' || (isHudPart(block) && OFFERS.some((offer) => offer === block))
  );
  const matrix = $derived(block === 'training' && draft.hud.training === 'matrix');
  const selectedDetails = $derived(OFFER_DETAILS.filter((key) => draft.rows[key]));
  const visibility = $derived(isHudPart(block) ? [] : panelOptions(block));
</script>

{#snippet readings(section: keyof typeof HUD_SECTIONS)}
  <div class="checks">
    {#each HUD_SECTIONS[section].readings as item (item.key)}
      <Checkbox
        id={`hud-${item.key}`}
        label={item.label}
        bind:checked={draft.hud.show[item.key]}
      />
    {/each}
  </div>
{/snippet}

{#snippet toggle(key: keyof TrainingDisplay['rows'])}
  {@const label = rows.find((row) => row.key === key)?.label ?? key}
  <Checkbox
    id={`training-row-${key}`}
    {label}
    bind:checked={draft.rows[key]}
    disabled={selectedDetails.length === 1 && selectedDetails[0] === key}
  />
{/snippet}

{#snippet marker(key: (typeof HUD_SECTIONS.partners.readings)[number]['key'])}
  <Checkbox
    id={`hud-${key}`}
    label={HUD_SECTIONS.partners.readings.find((row) => row.key === key)?.label ?? key}
    bind:checked={draft.hud.show[key]}
  />
{/snippet}

{#snippet markers()}
  <div class="checks">
    {@render toggle('recommendation')}
    {@render marker('evBars')}
    {@render marker('rainbowMarkers')}
    {@render marker('partnerBonds')}
    {@render marker('hintMarkers')}
    {@render marker('trainingIcons')}
    {@render toggle('levels')}
  </div>
{/snippet}

{#snippet reading(key: MatrixRow)}
  {@render toggle(key)}
  {#if key === 'evScore' || key === 'totalGain' || key === 'energy' || key === 'skillPoints' || key === 'failRate'}
    <Slider
      inline
      disabled={!draft.rows[key]}
      hideLabel
      id={`hud-size-${key}`}
      label={`${MATRIX_LABELS[key]} size`}
      unit="%"
      min={MIN_READING_SIZE}
      max={READING_SIZE_LIMIT}
      step={READING_STEP}
      value={draft.numbers.matrix[key]}
      onchange={(size) => (draft.numbers.matrix[key] = size)}
    />
  {/if}
{/snippet}

<div class="controls">
  {#if block === 'header'}
    <InspectorSection title="Readings">
      <div class="checks">
        {#each header as item (item.key)}
          <Checkbox
            id={`training-header-${item.key}`}
            label={item.label}
            bind:checked={draft.header[item.key]}
          />
        {/each}
      </div>
    </InspectorSection>
    {#if draft.header.stats}
      <InspectorSection title="Stats">
        <div class="setting">
          <strong>Show as</strong>
          <SegmentedControl
            label="Stats"
            compact
            options={HUD_SECTIONS.stats.modes}
            bind:value={draft.hud.stats}
          />
        </div>
        <div class="checks">
          {#each CAREER_STAT_KEYS as key (key)}
            <Checkbox
              id={`training-stat-${key}`}
              label={CAREER_STAT_LABELS[key].full}
              bind:checked={draft.stats[key]}
            />
          {/each}
        </div>
        {@render readings('stats')}
        <strong>Stat label</strong>
        <StatNameEditor
          bind:icon={draft.hud.show.statIcons}
          bind:names={draft.hud.statNames}
        />
        <HudNumberEditor
          target="stat"
          bind:numbers={draft.numbers}
        />
        <Button
          size="sm"
          variant="secondary"
          onclick={() => onstats(!statsApart)}
        >
          {statsApart ? 'Group stats' : 'Split stats'}
        </Button>
      </InspectorSection>
    {/if}
    {#if draft.header.rating}
      <InspectorSection title="Rating">
        <HudNumberEditor
          target="rating"
          bind:numbers={draft.numbers}
        />
      </InspectorSection>
    {/if}
    <InspectorSection title="Order">
      <TrainingLayoutEditor
        name="Turn header row order"
        order={draft.headerOrder.bands}
        labels={bandLabels}
        onchange={(bands) => (draft.headerOrder.bands = bands)}
      />
      <TrainingLayoutEditor
        name="Turn header reading order"
        order={draft.headerOrder.vitals}
        labels={vitalLabels}
        onchange={(vitals) => (draft.headerOrder.vitals = vitals)}
      />
    </InspectorSection>
  {:else if offers}
    <InspectorSection title="Trainings">
      {#if block === 'training'}
        <div class="setting">
          <strong>Show as</strong>
          <SegmentedControl
            label="Offer layout"
            compact
            options={trainingModes}
            bind:value={draft.hud.training}
          />
        </div>
        <div class="checks">
          {#each OFFERS as offer, index (offer)}
            <Checkbox
              id={`training-offer-${offer}`}
              label={CAREER_STAT_LABELS[CAREER_STAT_KEYS[index] ?? 'speed'].full}
              bind:checked={draft.offers[offer]}
            />
          {/each}
        </div>
      {/if}
      <div class="setting">
        <strong>Stat gains</strong>
        <SegmentedControl
          label="Stat gains"
          compact
          options={gainModes}
          bind:value={draft.hud.gains}
        />
      </div>
      <div class="setting">
        <strong>Partners</strong>
        <SegmentedControl
          label="Partners"
          compact
          options={HUD_SECTIONS.partners.modes}
          bind:value={draft.hud.partners}
        />
      </div>
    </InspectorSection>
    <InspectorSection title={block === 'training' ? 'Stat label' : 'Stat label on every training'}>
      <StatNameEditor
        required
        bind:icon={draft.hud.show.offerIcons}
        bind:names={draft.hud.offerNames}
      />
    </InspectorSection>
    {#if matrix}
      <InspectorSection title="Matrix rows">
        <TrainingLayoutEditor
          name="Matrix row order"
          order={draft.numbers.matrix.order}
          labels={MATRIX_LABELS}
          {reading}
          onchange={(order) => (draft.numbers.matrix.order = order)}
        />
      </InspectorSection>
    {:else}
      <InspectorSection title={block === 'training' ? 'Card details' : 'Details on every training'}>
        <div class="checks">
          {#each offerOrder as key (key)}
            {@render toggle(key)}
          {/each}
        </div>
      </InspectorSection>
    {/if}
    <InspectorSection title="Markers">
      {@render markers()}
    </InspectorSection>
    {#if draft.rows.failRate}
      <InspectorSection title="Failure warnings">
        <Slider
          inline
          id="fail-warn"
          label="Caution"
          unit="%"
          min={FAIL_RATE.min}
          max={FAIL_RATE.max}
          step={1}
          value={draft.look.failWarn}
          onchange={(rate) => {
            draft.look.failWarn = rate;
            draft.look.failDanger = Math.max(rate, draft.look.failDanger);
          }}
        />
        <Slider
          inline
          id="fail-danger"
          label="Danger"
          unit="%"
          min={FAIL_RATE.min}
          max={FAIL_RATE.max}
          step={1}
          value={draft.look.failDanger}
          onchange={(rate) => {
            draft.look.failDanger = rate;
            draft.look.failWarn = Math.min(rate, draft.look.failWarn);
          }}
        />
      </InspectorSection>
    {/if}
    {#if block === 'training'}
      <InspectorSection title="Extras">
        <div class="checks">
          {@render toggle('raceCallout')}
          {@render toggle('actions')}
          {@render toggle('viewSwitches')}
          {@render toggle('hideOnGoalTurns')}
          <Checkbox
            id="training-panel-projections"
            label="Hover previews"
            bind:checked={draft.panels.projections}
          />
        </div>
      </InspectorSection>
    {/if}
  {:else if block === 'deck' || slot || block === 'staff'}
    <InspectorSection title={block === 'deck' ? 'Cards' : 'Layout'}>
      {#if block === 'deck'}
        <div class="setting">
          <strong>Show as</strong>
          <SegmentedControl
            label="Deck layout"
            compact
            options={HUD_SECTIONS.deck.modes}
            bind:value={draft.hud.deck}
          />
        </div>
        {#if draft.hud.deck === 'grid'}
          <div class="setting">
            <strong>Columns</strong>
            <SegmentedControl
              label="Columns"
              compact
              options={columnModes}
              value={String(draft.hud.deckColumns)}
              onchange={(value) => (draft.hud.deckColumns = Number(value))}
            />
          </div>
        {/if}
      {:else if slot}
        <div class="setting">
          <strong>Show as</strong>
          <SegmentedControl
            label="Card layout"
            compact
            options={cardLayouts}
            value={preferences?.stacked ? 'stacked' : 'row'}
            onchange={(value) => onprefer({ stacked: value === 'stacked' || undefined })}
          />
        </div>
      {/if}
      <div class="setting">
        <strong>Names</strong>
        <SegmentedControl
          label="Names"
          compact
          options={nameModes}
          bind:value={draft.hud.deckNames}
        />
      </div>
      {#if block === 'deck'}
        <div class="checks">
          {#each SUPPORT_CARDS as card (card)}
            <Checkbox
              id={`support-${card}`}
              label={names[card] ?? blockLabel(card)}
              bind:checked={draft.supports[card]}
            />
          {/each}
        </div>
        <Checkbox
          id="hud-hideMaxed"
          label="Hide cards at 100 bond"
          bind:checked={draft.hud.hideMaxed}
        />
      {/if}
    </InspectorSection>
    {#if draft.hud.show.bondValues && (block === 'deck' || slot)}
      <InspectorSection title="Bond value">
        <HudNumberEditor
          target={slot ? { slot } : 'bond'}
          bind:numbers={draft.numbers}
        />
      </InspectorSection>
    {/if}
    <InspectorSection title={block === 'deck' ? 'Details' : 'Details on every card'}>
      {@render readings('deck')}
    </InspectorSection>
  {:else if isStatBlock(block)}
    <InspectorSection title="Value">
      <HudNumberEditor
        target={{ stat: block }}
        bind:numbers={draft.numbers}
      />
    </InspectorSection>
    <InspectorSection title="Stat label">
      <StatNameEditor
        bind:icon={
          () => preferences?.statIcons ?? draft.hud.show.statIcons,
          (statIcons) => onprefer({ statIcons })
        }
        bind:names={() => preferences?.label ?? 'full', (label) => onprefer({ label })}
      />
    </InspectorSection>
    <InspectorSection title="Details">
      <div class="checks">
        <Checkbox
          id="stat-bar"
          label="Progress bar"
          checked={preferences?.statBar ?? draft.hud.stats === 'bars'}
          onchange={(statBar) => onprefer({ statBar })}
        />
        {#each HUD_SECTIONS.stats.readings as item (item.key)}
          <Checkbox
            id={`hud-${item.key}`}
            label={item.label}
            checked={preferences?.[item.key] ?? draft.hud.show[item.key]}
            onchange={(checked) => onprefer({ [item.key]: checked })}
          />
        {/each}
      </div>
    </InspectorSection>
  {:else if block === 'rating'}
    <InspectorSection title="Score">
      <HudNumberEditor
        target="rating"
        bind:numbers={draft.numbers}
      />
    </InspectorSection>
  {:else if block === 'skills'}
    <InspectorSection title="Skill hints">
      <div class="setting">
        <strong>Show as</strong>
        <SegmentedControl
          label="Skill hints"
          compact
          options={HUD_SECTIONS.skills.modes}
          bind:value={draft.hud.skills}
        />
      </div>
      {@render readings('skills')}
    </InspectorSection>
  {:else if block === 'timeline'}
    <InspectorSection title="Timeline">
      {@render readings('timeline')}
    </InspectorSection>
  {:else if block === 'details'}
    <InspectorSection title="Race schedule">
      {@render readings('details')}
    </InspectorSection>
  {:else if block === 'footer'}
    <InspectorSection title="Run details">
      <div class="checks">
        {#each footer as item (item.key)}
          <Checkbox
            id={`training-footer-${item.key}`}
            label={item.label}
            bind:checked={draft.footer[item.key]}
          />
        {/each}
      </div>
    </InspectorSection>
  {/if}
  {#if visibility.length > 1 && block !== 'training'}
    <InspectorSection title={block === 'details' ? 'Tabs' : 'Shown here'}>
      <div class="checks">
        {#each visibility as item (item.key)}
          <Checkbox
            id={`training-panel-${item.key}`}
            label={item.label}
            bind:checked={draft.panels[item.key]}
          />
        {/each}
      </div>
    </InspectorSection>
  {/if}
</div>

<style>
  @import './setting-row.css';
  @import './check-grid.css';
  @import './inspector-controls.css';
</style>
