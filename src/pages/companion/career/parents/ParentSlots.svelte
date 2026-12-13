<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import IconButton from '@/components/controls/IconButton.svelte';
  import { copyText } from '@/lib/clipboard';
  import ParentSummary from './ParentSummary.svelte';
  import type { LivePreCareerStatePayload } from '../../companion-live-state';
  import type { PreCareerPinState } from '../setup/setup-library';
  import type { LineageTargets } from '../setup/setup-parent-lineage';
  import { parentIdentity, sameCharacter, type ParentMode } from './parent-pins';

  interface Props {
    mode: ParentMode;
    pins: PreCareerPinState;
    fixed: 'slot1' | 'slot2' | null;
    targets: LineageTargets;
    matches: string;
    connected: boolean;
    live: LivePreCareerStatePayload | null;
    traineeCardId: number | null;
    onMode: (mode: ParentMode) => void;
    onUpdate: (updater: (previous: PreCareerPinState) => PreCareerPinState) => void;
  }

  let {
    mode,
    pins,
    fixed,
    targets,
    matches,
    connected,
    live,
    traineeCardId,
    onMode,
    onUpdate
  }: Props = $props();
  let copyStatus = $state('');
  const hasPins = $derived(Boolean(pins.slot1 || pins.slot2));
  const slots = $derived([
    {
      key: 'slot1',
      label: 'P1',
      pin: pins.slot1,
      source: 'My veteran',
      matched: Boolean(
        pins.slot1?.trainedCharaId && live?.selectedP1TrainedCharaId === pins.slot1.trainedCharaId
      )
    },
    {
      key: 'slot2',
      label: 'P2',
      pin: pins.slot2,
      source: 'Veteran or rental',
      matched: Boolean(
        (pins.slot2?.trainedCharaId &&
          live?.selectedP2TrainedCharaId === pins.slot2.trainedCharaId) ||
        (pins.slot2?.viewerId && live?.selectedP2ViewerId === pins.slot2.viewerId)
      )
    }
  ] as const);

  function clear(slot?: 'slot1' | 'slot2') {
    onUpdate((current) => ({
      ...current,
      slot1: slot === 'slot2' ? current.slot1 : null,
      slot2: slot === 'slot1' ? current.slot2 : null,
      updatedAt: new Date().toISOString()
    }));
    onMode(slot ?? 'pairs');
  }

  function toggleHighlight() {
    onUpdate((current) => ({
      ...current,
      highlightEnabled: !current.highlightEnabled,
      updatedAt: new Date().toISOString()
    }));
  }

  async function copyTrainer(id: string) {
    copyStatus = (await copyText(id)) ? 'Copied' : 'Copy failed';
  }

  $effect(() => {
    if (!copyStatus) return;
    const timeout = setTimeout(() => (copyStatus = ''), 2200);
    return () => clearTimeout(timeout);
  });
</script>

<div class="chosen">
  <div
    class="slots"
    class:has-pins={hasPins}
    role="group"
    aria-label="Choose parents"
  >
    {#each slots as slot (slot.key)}
      {@const pin = slot.pin}
      {@const kept = slot.key === fixed}
      {@const conflict = sameCharacter(pin?.cardId, traineeCardId)}
      <div
        class="slot"
        class:active={mode === slot.key}
        class:filled={pin !== null}
      >
        <button
          type="button"
          class="choose"
          aria-label={'Choose ' + slot.label}
          aria-pressed={mode === slot.key}
          onclick={() => onMode(slot.key)}
          title={pin ? 'Change ' + slot.label + ', ' + pin.label : slot.source}
        >
          {#if pin}
            <ParentSummary
              member={pin}
              label={pin.label}
              position={slot.label}
              note={parentIdentity(pin)}
              matched={slot.matched}
              {targets}
              {kept}
              {conflict}
            />
          {:else}
            <span>Choose {slot.label}</span>
          {/if}
        </button>
        {#if pin}
          <IconButton
            icon="close"
            size="sm"
            label={'Remove ' + slot.label}
            onclick={() => clear(slot.key)}
          />
        {/if}
      </div>
    {/each}
    <div class="pin-tools">
      <Button
        size="sm"
        variant="secondary"
        ariaPressed={mode === 'pairs'}
        ariaLabel="Compare pairs"
        onclick={() => onMode('pairs')}
      >
        <span class="long">Compare pairs</span>
        <span class="short">Pairs</span>
      </Button>
      {#if hasPins}
        {#if matches}
          <span class="matches">{matches}</span>
        {/if}
        <Button
          size="sm"
          variant="ghost"
          icon={pins.highlightEnabled ? 'eye' : 'eye-off'}
          ariaLabel={pins.highlightEnabled ? 'Highlight on' : 'Highlight off'}
          ariaPressed={pins.highlightEnabled}
          title={connected ? 'Highlight in game' : 'Applies when Companion connects'}
          onclick={toggleHighlight}
        >
          <span class="highlight">Highlight {pins.highlightEnabled ? 'on' : 'off'}</span>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onclick={() => clear()}
        >
          Clear
        </Button>
      {/if}
    </div>
  </div>
  {#if pins.slot2?.trainerId && !pins.slot2.isFollowed}
    {@const trainerId = pins.slot2.trainerId}
    <div class="rental">
      <span>{trainerId}</span>
      <Button
        size="sm"
        variant="secondary"
        icon="copy"
        onclick={() => copyTrainer(trainerId)}
      >
        {copyStatus || 'Copy ID'}
      </Button>
    </div>
  {/if}
</div>

<style>
  @import './parent-slots.css';
</style>
