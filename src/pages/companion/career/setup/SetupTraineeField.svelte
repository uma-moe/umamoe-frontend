<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import CharacterSelectDialog from '@/components/pickers/CharacterSelectDialog.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import { umaPortrait } from '@/lib/game-assets/art-links';

  interface Props {
    id?: string;
    label: string;
    hideLabel?: boolean;
    placeholder?: string;
    cardId: number | null;
    options: CharacterPickerOption[];
    characterName: (cardId: number) => string;
    clearable?: boolean;
    loading?: boolean;
    onchange: (cardId: number | null) => void;
  }

  let {
    id,
    label,
    hideLabel = false,
    placeholder = 'Pick trainee',
    cardId,
    options,
    characterName,
    clearable = false,
    loading = false,
    onchange
  }: Props = $props();

  const uid = $props.id();

  let open = $state(false);
  let selector: HTMLDivElement;

  const controlId = $derived(id ?? `setup-trainee-${uid}`);
  const dialogId = $derived(`${controlId}-dialog`);
  const selected = $derived(options.find((option) => Number(option.id) === cardId));
  const name = $derived(selected?.name ?? (cardId !== null ? characterName(cardId) : placeholder));
  const outfit = $derived(selected?.subtitle?.replace(/^\[|\]$/g, '').trim());
  const identity = $derived(outfit ? `${name}, ${outfit}` : name);

  function handleSelect(values: string[]): void {
    const picked = Number(values[0]);
    if (!Number.isSafeInteger(picked) || picked <= 0) return;

    open = false;
    onchange(picked);
  }

  function clearSelection() {
    selector.querySelector('button')?.focus({ preventScroll: true });
    onchange(null);
  }
</script>

<div class="trainee-field">
  {#if !hideLabel}
    <span class="trainee-label">{label}</span>
  {/if}
  <div
    id={controlId}
    class="selector"
    class:chosen={cardId !== null}
    bind:this={selector}
  >
    <Button
      variant="secondary"
      size="sm"
      ariaLabel={`${label}, ${identity}`}
      ariaControls={dialogId}
      ariaExpanded={open}
      title={identity}
      onclick={() => (open = true)}
    >
      {#if cardId !== null}
        <Artwork
          src={selected?.image ?? umaPortrait(cardId)}
          alt=""
          size="sm"
        />
        <span class="identity">
          <strong>{name}</strong>
          {#if outfit}
            <small>{outfit}</small>
          {/if}
        </span>
        <span class="change">
          <span>Change</span>
          <Icon
            name="swap"
            size={15}
          />
        </span>
      {:else}
        <Icon
          name="search"
          size={16}
        />
        <span class="prompt">{placeholder}</span>
        {#if !loading && options.length}
          <small class="count">
            {options.length}
            {options.length === 1 ? 'outfit' : 'outfits'}
          </small>
        {/if}
        <Icon
          name="arrow-right"
          size={15}
        />
      {/if}
    </Button>
    {#if clearable && cardId !== null}
      <IconButton
        label={`Clear ${label.toLowerCase()}`}
        title={`Clear ${label.toLowerCase()}`}
        icon="close"
        size="sm"
        onclick={clearSelection}
      />
    {/if}
  </div>
  <CharacterSelectDialog
    id={dialogId}
    bind:open
    roster
    showSort={false}
    placement="top"
    {label}
    {options}
    {loading}
    selected={cardId !== null ? [String(cardId)] : []}
    onselect={handleSelect}
  />
</div>

<style>
  @import './setup-trainee-field.css';
</style>
