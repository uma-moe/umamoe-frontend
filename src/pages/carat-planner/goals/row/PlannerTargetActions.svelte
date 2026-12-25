<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { PlannerTarget } from '@/lib/carat-planner/carat-planner';
  import { itemIcon } from '@/lib/game-assets/art-links';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Icon from '@/components/Icon.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import InspectPopover from '@/components/overlays/InspectPopover.svelte';

  interface Props {
    expanded: boolean;
    children: Snippet;
    target: PlannerTarget;
    paidOnly: boolean;
    showCrystals: boolean;
    onupdate: (mutator: (target: PlannerTarget) => void) => void;
    onremove: () => void;
  }

  let {
    expanded = $bindable(),
    children,
    target,
    paidOnly,
    showCrystals,
    onupdate,
    onremove
  }: Props = $props();

  const panelId = $props.id();
</script>

<div
  class="target-actions"
  role="group"
  aria-label={`Actions for ${target.title}`}
>
  <div class="action-disclosure">
    <Button
      variant="secondary"
      size="sm"
      icon="chevron"
      ariaLabel={'Banner actions for ' + target.title}
      ariaControls={panelId}
      ariaExpanded={expanded}
      title={expanded ? 'Collapse banner details' : 'Show banner details and actions'}
      onclick={() => (expanded = !expanded)}
    />
  </div>
  <div
    class="more-actions"
    id={panelId}
    class:expanded
  >
    {@render children()}
    <div class="settings">
      {@render targetOptions()}
    </div>
  </div>
  <Button
    variant="secondary"
    size="sm"
    icon="trash"
    ariaLabel={`Remove ${target.title}`}
    onclick={onremove}
  />
</div>

{#snippet targetOptions()}
  <InspectPopover
    label="Target options"
    align="end"
  >
    {#snippet trigger()}
      <span
        class="options-trigger"
        title={showCrystals ? 'Pull settings and Uncap Crystals' : 'Pull settings'}
      >
        <Icon
          name="tune"
          size={16}
        />
        <span class="options-label">Settings</span>
      </span>
    {/snippet}
    <div class="target-options">
      <strong>Target options</strong>
      {#if paidOnly}
        <small>This banner uses paid Carats only.</small>
      {/if}
      <SelectField
        id={`timing-${target.id}`}
        label="Pull on"
        options={[
          { value: 'start', label: 'Banner start' },
          { value: 'end', label: 'Banner end' },
          { value: 'custom', label: 'Custom date' }
        ]}
        value={target.pullTiming}
        onchange={(value) =>
          onupdate((item) => {
            item.pullTiming = value as PlannerTarget['pullTiming'];
            if (value === 'custom' && !item.customPullDate) {
              item.customPullDate = item.bannerStart ?? item.bannerEnd;
            }
          })}
      />
      {#if target.pullTiming === 'custom'}
        <TextField
          id={`pull-date-${target.id}`}
          label="Pull date"
          type="date"
          value={target.customPullDate ?? ''}
          oninput={(event) =>
            onupdate(
              (value) => (value.customPullDate = (event.currentTarget as HTMLInputElement).value)
            )}
        />
      {/if}
      {#if !paidOnly}
        <Checkbox
          id={`tickets-${target.id}`}
          label="Use tickets first"
          checked={target.useTickets}
          onchange={(checked) => onupdate((value) => (value.useTickets = checked))}
        />
        <Checkbox
          id={`paid-${target.id}`}
          label="Allow paid Carats"
          checked={target.allowPaidJewels}
          onchange={(checked) => onupdate((value) => (value.allowPaidJewels = checked))}
        />
        {#if target.useTickets}
          <TextField
            id={`ticket-limit-${target.id}`}
            label="Ticket limit"
            type="number"
            min={0}
            placeholder="No limit"
            value={String(target.ticketLimit ?? '')}
            oninput={(event) =>
              onupdate(
                (value) =>
                  (value.ticketLimit =
                    (event.currentTarget as HTMLInputElement).value === ''
                      ? undefined
                      : Math.max(0, Number((event.currentTarget as HTMLInputElement).value) || 0))
              )}
          />
        {/if}
      {/if}
      {#if showCrystals}
        <div
          class="crystal-plan"
          role="group"
          aria-label="Uncap Crystals to use on this banner"
        >
          <span title="Replace extra copies after the first">
            <strong>Uncap crystals</strong>
            <small>Replace extra copies after the first</small>
          </span>
          <div class="crystal-controls">
            {#each ['rainbow', 'gold'] as kind}
              {@const name = kind === 'rainbow' ? 'Rainbow' : 'Gold'}
              {@const key = kind === 'rainbow' ? 'rainbowCrystalsPlanned' : 'goldCrystalsPlanned'}
              <div class="crystal-control">
                <span>
                  <img
                    src={itemIcon(kind === 'rainbow' ? 144 : 145)}
                    width="24"
                    height="24"
                    alt=""
                  />
                  <span>
                    <strong>{name}</strong>
                    <small>{kind === 'rainbow' ? 'SSR' : 'SR'} cards</small>
                  </span>
                </span>
                <div
                  class="crystal-stepper"
                  role="group"
                  aria-label={`${name} Uncap Crystals to use on this banner`}
                >
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="minus"
                    ariaLabel={`Use one fewer ${name} Uncap Crystal`}
                    disabled={!target[key]}
                    onclick={() =>
                      onupdate((value) => (value[key] = Math.max(0, (value[key] ?? 0) - 1)))}
                  />
                  <output aria-label={`${name} Uncap Crystals planned`}>
                    {target[key] ?? 0}
                  </output>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="add"
                    ariaLabel={`Use one more ${name} Uncap Crystal`}
                    disabled={(target[key] ?? 0) >= 20}
                    onclick={() =>
                      onupdate((value) => (value[key] = Math.min(20, (value[key] ?? 0) + 1)))}
                  />
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </InspectPopover>
{/snippet}

<style>
  @import './planner-target-actions.css';
</style>
