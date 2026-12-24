<script lang="ts">
  import Card from '@/components/cards/Card.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Combobox, { type ComboboxOption } from '@/components/controls/Combobox.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';
  import InfoIcon from '@/components/feedback/InfoIcon.svelte';
  import {
    completionRate,
    labels,
    type Kind,
    type MissionScope,
    type catalogProgress,
    type CompletionistWins
  } from './catalog';

  interface Props {
    kind: Kind;
    view: ReturnType<typeof catalogProgress>;
    scope: MissionScope;
    known: boolean;
    group: string;
    target: number | null;
    targets: ComboboxOption[];
    wins?: CompletionistWins;
    changeGroup: (value: string) => void;
    chooseTarget: (value: string) => void;
    changeScope: (value: string) => void;
  }

  let {
    kind,
    view,
    scope,
    known,
    group,
    target,
    targets,
    wins,
    changeGroup,
    chooseTarget,
    changeScope
  }: Props = $props();
  let width = $state(0);
  const tracking = $derived(target !== null);
  const showPicker = $derived(kind === 'trophy' && targets.length > 0);
  const mission = $derived(kind === 'mission');
  const label = $derived(tracking ? 'G1 to G3 wins' : labels[kind]);
  const groups = $derived(view.groups);
  const split = $derived(mission || showPicker);
  const usePicker = $derived.by(() => {
    const separateRow = split && width <= 790;
    const reserved = split ? 500 : 220;
    const available = separateRow ? width : width - reserved;
    const groupWidth = mission ? 144 : 95;
    return available < groups.length * groupWidth;
  });
  const title = { trophy: 'Race grade', title: 'Title rank', mission: 'Mission category' };
  const names = { trophy: 'All grades', title: 'All ranks', mission: 'All categories' };

  function count(completed: number, total: number) {
    return completed.toLocaleString('en-US') + '/' + total.toLocaleString('en-US');
  }
</script>

<Card padding="sm">
  <div
    class="summary"
    class:split
    bind:clientWidth={width}
  >
    <div class="total">
      <div class="progress-label">
        <h2>{label}</h2>
        <InspectPopover
          label={'About ' + label.toLowerCase()}
          openOnHover
        >
          {#snippet trigger()}<InfoIcon />{/snippet}
          {#if mission}
            <p>
              Available now counts open missions. The full catalog includes past events and their
              daily missions. Both exclude regular and club dailies.
            </p>
          {:else if kind === 'trophy'}
            <p>
              A Completionist title requires every normal G1, G2 and G3 trophy with the same
              trainee. Hard variants and scenario finals only appear in the full list.
            </p>
            {#if wins?.unknown}
              <p>
                {wins.unknown}
                {wins.unknown === 1 ? 'trophy has' : 'trophies have'} no recorded winning trainee.
              </p>
            {/if}
          {:else}
            <p>
              Earned titles come from the trainer's records. Completionist counts show individual
              race wins, even before the title is earned.
            </p>
          {/if}
        </InspectPopover>
        {#if known}
          <strong>{completionRate(view.completed, view.entries.length)}</strong>
        {/if}
      </div>
      {#if known}
        <div class="total-bar">
          <progress
            aria-label="Catalog progress"
            value={view.completed}
            max={view.entries.length || 1}
          ></progress>
          <span>{count(view.completed, view.entries.length)}</span>
        </div>
      {:else}
        <span class="count">{view.entries.length.toLocaleString('en-US')} in catalog</span>
      {/if}
    </div>

    {#if showPicker}
      <div class="target">
        <Combobox
          id="trophy-trainee"
          label="Completionist trainee"
          hideLabel
          placeholder="Completionist by trainee"
          options={targets}
          value={target === null ? '' : String(target)}
          onchange={chooseTarget}
          prefixIcon="trophy"
          emptyValue=""
        >
          {#snippet optionContent(option)}
            {#if option.image}
              <Artwork
                size="xs"
                shape="circle"
                src={option.image}
                alt=""
              />
            {/if}
            <span class="option-name">{option.label}</span>
            {#if wins && wins.byTrainee.size}
              <span class="wins">
                {count(wins.byTrainee.get(Number(option.value)) ?? 0, wins.total)}
              </span>
            {/if}
          {/snippet}
        </Combobox>
        {#if tracking}
          <IconButton
            variant="toolbar"
            icon="close"
            label="All trainees"
            title="All trainees"
            onclick={() => chooseTarget('')}
          />
        {/if}
      </div>
    {:else if mission}
      <div class="scope">
        <SegmentedControl
          compact
          label="Mission availability"
          value={scope}
          onchange={changeScope}
          options={[
            { value: 'all', label: 'All missions' },
            { value: 'available', label: 'Available now' }
          ]}
        />
      </div>
    {/if}

    {#if groups.length > 1 || tracking || group}
      <div class="groups">
        {#if tracking}
          <SegmentedControl
            compact
            label="Race grade"
            value={group}
            onchange={changeGroup}
            options={view.options.map(({ value, description }) => ({
              value,
              label: value ? value + ' ' + description.replaceAll(' ', '') : 'All'
            }))}
          />
        {:else if usePicker}
          <SelectField
            id="catalog-group"
            label={title[kind]}
            hideLabel
            options={view.options.map((option) =>
              option.value ? option : { value: '', label: names[kind] }
            )}
            value={group}
            onchange={changeGroup}
          />
        {:else}
          <div
            class="categories"
            role="group"
            aria-label={title[kind]}
          >
            {#each groups as part (part.name)}
              <Button
                variant="ghost"
                size="sm"
                ariaPressed={group === part.name}
                onclick={() => changeGroup(group === part.name ? '' : part.name)}
                title={group === part.name ? names[kind] : 'Filter by ' + part.name}
              >
                <span class="split-label">
                  <strong data-grade={part.name}>{part.name}</strong>
                  <span>
                    {known ? count(part.completed, part.total) : part.total.toLocaleString('en-US')}
                  </span>
                </span>
                {#if known}
                  <span
                    class="meter"
                    aria-hidden="true"
                  >
                    <span style:width={(part.completed / part.total) * 100 + '%'}></span>
                  </span>
                {/if}
              </Button>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
  </div>
</Card>

<style>
  @import './catalog-overview.css';
</style>
