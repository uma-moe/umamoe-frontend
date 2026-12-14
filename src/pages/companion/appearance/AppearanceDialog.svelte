<script lang="ts">
  import { onDestroy } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import {
    DEFAULT_TEXT,
    MAX_TEXT_SIZE,
    MIN_TEXT_SIZE,
    MIN_WINDOW_OPACITY,
    TEXT_SIZE_STEP,
    isTextWeight,
    type CompanionText,
    type textStyle
  } from './appearance';

  interface Props {
    text: CompanionText;
    readingStyle: ReturnType<typeof textStyle>;
    textSaveFailed: boolean;
    windowOpacity: number | null;
    ontext: (next: CompanionText) => void;
    onopacity: (value: number) => boolean;
    onclose: () => void;
  }

  const weights = [
    { value: 'default', label: 'Default' },
    { value: 'medium', label: 'Medium' },
    { value: 'bold', label: 'Bold' }
  ];

  let { text, readingStyle, textSaveFailed, windowOpacity, ontext, onopacity, onclose }: Props =
    $props();

  let requested = $state<number | null>(null);
  let failed = $state(false);
  let sendTimer: ReturnType<typeof setTimeout> | undefined;
  let confirmationTimer: ReturnType<typeof setTimeout> | undefined;

  function clearRequest() {
    clearTimeout(sendTimer);
    clearTimeout(confirmationTimer);
    sendTimer = undefined;
    requested = null;
  }

  function sendOpacity() {
    sendTimer = undefined;
    if (requested === null || windowOpacity === null) return;

    if (!onopacity(requested)) {
      failed = true;
      clearRequest();
      return;
    }

    confirmationTimer = setTimeout(() => {
      failed = requested !== windowOpacity;
      clearRequest();
    }, 3500);
  }

  function changeOpacity(value: number) {
    if (windowOpacity === null) return;

    failed = false;
    requested = value;
    clearTimeout(confirmationTimer);
    sendTimer ??= setTimeout(sendOpacity, 100);
  }

  function reset() {
    ontext(DEFAULT_TEXT);
    changeOpacity(100);
  }

  $effect(() => {
    if (windowOpacity === null || (windowOpacity === requested && sendTimer === undefined))
      clearRequest();
  });

  onDestroy(() => {
    if (sendTimer !== undefined && requested !== null && windowOpacity !== null)
      onopacity(requested);
    clearRequest();
  });
</script>

<Dialog
  open
  compact
  title="Appearance"
  maxWidth="430px"
  maxHeight="94dvh"
  {onclose}
>
  <div class="preferences">
    <div
      class="preview"
      aria-label="Text preview"
      style:font-size-adjust={readingStyle.adjust}
      style:font-weight={readingStyle.weight}
      style:-webkit-text-stroke-width={readingStyle.stroke}
    >
      <span>Speed</span>
      <strong>782</strong>
      <span class="gain">+44</span>
      <span class="energy">Energy 64 / 100</span>
    </div>

    <Slider
      id="companion-text-size"
      label="Text size"
      min={MIN_TEXT_SIZE}
      max={MAX_TEXT_SIZE}
      step={TEXT_SIZE_STEP}
      unit="%"
      value={text.size}
      onchange={(size) => ontext({ ...text, size })}
    />
    <div class="weight">
      <strong>Font weight</strong>
      <SegmentedControl
        label="Font weight"
        compact
        options={weights}
        value={text.weight}
        onchange={(weight) => {
          if (isTextWeight(weight)) ontext({ ...text, weight });
        }}
      />
    </div>
    {#if textSaveFailed}
      <p role="status">Text changes apply to this tab. The browser could not save them.</p>
    {/if}

    <div class="opacity">
      <Slider
        id="companion-opacity"
        label="Window opacity"
        min={MIN_WINDOW_OPACITY}
        max={100}
        step={5}
        unit="%"
        value={requested ?? windowOpacity ?? 100}
        disabled={windowOpacity === null}
        onchange={changeOpacity}
      />
      {#if windowOpacity === null}
        <p>Open the Companion window from the latest Windows app to adjust opacity.</p>
      {:else if failed}
        <p role="status">Windows did not confirm the change. Try reopening the Companion window.</p>
      {:else}
        <p>
          Lower opacity lets the game show through the entire window, including text. At 100% the
          window is opaque.
        </p>
      {/if}
    </div>
  </div>
  {#snippet actions()}
    <Button
      size="sm"
      variant="ghost"
      onclick={reset}
    >
      Reset defaults
    </Button>
    <Button
      size="sm"
      variant="primary"
      onclick={onclose}
    >
      Done
    </Button>
  {/snippet}
</Dialog>

<style>
  @import './appearance-dialog.css';
</style>
