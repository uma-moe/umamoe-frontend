<script lang="ts">
  import Icon from '@/components/Icon.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import Artwork from '@/components/game/Artwork.svelte';
  import CharacterSelectDialog from '@/components/pickers/CharacterSelectDialog.svelte';
  import type { CharacterPickerOption } from '@/components/pickers/picker-types';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import type { CharacterData } from '@/lib/game-data/characters';

  interface Props {
    /** The ranked outfit, or none for every trainer's best uma. */
    cardId: number | undefined;
    characters: Map<number, CharacterData>;
    error: string;
    onretry: () => void;
    onchange: () => void;
  }

  let { cardId = $bindable(), characters, error, onretry, onchange }: Props = $props();

  let open = $state(false);

  const selected = $derived(cardId === undefined ? undefined : characters.get(cardId));
  const selectedName = $derived(selected?.name ?? `Outfit ${cardId}`);
  const options = $derived<CharacterPickerOption[]>(
    [...characters.values()]
      .filter((character) => character.isReleased_en === true)
      .map((character) => ({
        id: character.id,
        name: character.name,
        subtitle: character.subtitle,
        image: umaPortrait(Number(character.id))
      }))
  );

  function change(nextCardId: number | undefined): void {
    open = false;
    if (nextCardId === cardId) return;

    cardId = nextCardId;
    onchange();
  }
</script>

<div class="uma-filter">
  <div class="uma-select">
    <button
      type="button"
      class="uma"
      aria-label={cardId === undefined ? 'Uma: all umas' : `Uma: ${selectedName}`}
      title={selected?.subtitle}
      onclick={() => (open = true)}
    >
      {#if cardId === undefined}
        <Icon
          name="user"
          size={16}
        />
        <span class="name">All Umas</span>
      {:else}
        <Artwork
          src={umaPortrait(cardId)}
          alt=""
          size="xs"
          shape="circle"
        />
        <span class="name">{selectedName}</span>
      {/if}
      <Icon
        name="chevron"
        size={14}
      />
    </button>
    {#if cardId !== undefined}
      <IconButton
        icon="close"
        label="Show all umas"
        onclick={() => change(undefined)}
      />
    {/if}
  </div>

  <CharacterSelectDialog
    bind:open
    label="Select uma"
    {options}
    loading={!characters.size && !error}
    {error}
    {onretry}
    selected={cardId === undefined ? [] : [String(cardId)]}
    onselect={([id]) => change(id === undefined ? undefined : Number(id))}
  />
</div>

<style>
  .uma-filter {
    min-width: 0;
  }
  .uma-select {
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .uma {
    width: 240px;
    min-width: 0;
    height: var(--control-height);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    border: 1px solid var(--factor-field-border);
    border-radius: 8px;
    background: var(--factor-field-bg);
    color: var(--factor-field-text);
    font-family: inherit;
    font-size: 14px;
    line-height: 1.2;
    text-align: left;
    cursor: pointer;
  }
  .uma:hover {
    border-color: var(--border-secondary);
  }
  .uma:focus-visible {
    border-color: var(--factor-field-focus-border);
    outline: 0;
    box-shadow: var(--focus-ring);
  }
  .uma > :global(svg) {
    flex: none;
    color: var(--factor-field-arrow);
  }
  .uma :global(.art) {
    width: 24px;
    height: 24px;
  }
  .name {
    min-width: 0;
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (max-width: 768px) {
    .uma {
      width: auto;
      flex: 1;
    }
  }
</style>
