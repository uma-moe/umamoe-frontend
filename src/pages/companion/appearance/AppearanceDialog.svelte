<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Slider from '@/components/controls/Slider.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { HUD_SCALE } from '../career/display/hud-look';
  import {
    DEFAULT_TEXT,
    MAX_TEXT_SIZE,
    MIN_TEXT_SIZE,
    MIN_WINDOW_OPACITY,
    TEXT_WEIGHT_STYLES,
    isTextSize,
    isTextWeight,
    nearestTextSize,
    type CompanionText
  } from './appearance';

  interface Props {
    text: CompanionText;
    textSaveFailed: boolean;
    windowOpacity: number | null;
    hudScale?: number;
    ontext: (next: CompanionText) => void;
    onopacity: (value: number) => boolean;
    onhudscale?: (value: number) => void;
    onclose: () => void;
  }

  const weights = [
    { value: 'default', label: 'Default' },
    { value: 'medium', label: 'Medium' },
    { value: 'bold', label: 'Bold' }
  ];

  let {
    text,
    textSaveFailed,
    windowOpacity,
    hudScale,
    ontext,
    onopacity,
    onhudscale,
    onclose
  }: Props = $props();

  const weightStyle = $derived(TEXT_WEIGHT_STYLES[text.weight]);

  let sizeDraft = $state(untrack(() => String(text.size)));
  let requested = $state<number | null>(null);
  let failed = $state(false);
  let sendTimer: ReturnType<typeof setTimeout> | undefined;
  let confirmationTimer: ReturnType<typeof setTimeout> | undefined;

  function typeSize(event: Event) {
    if (!(event.currentTarget instanceof HTMLInputElement)) return;

    sizeDraft = event.currentTarget.value;
    const size = Number(sizeDraft);
    if (isTextSize(size)) ontext({ ...text, size });
  }

  function finishSize() {
    const size = sizeDraft === '' ? text.size : nearestTextSize(Number(sizeDraft));
    sizeDraft = String(size);
    if (size !== text.size) ontext({ ...text, size });
  }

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
    sizeDraft = String(DEFAULT_TEXT.size);
    changeOpacity(100);
    if (onhudscale) onhudscale(100);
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
      style:font-size={`${text.size}px`}
      style:font-weight={weightStyle.weight}
      style:-webkit-text-stroke-width={weightStyle.stroke}
    >
      <span>Speed</span>
      <strong>782</strong>
      <span class="gain">+44</span>
      <span class="energy">Energy 64 / 100</span>
    </div>

    <div class="setting">
      <strong>Text size</strong>
      <div class="size">
        <span id="companion-text-size-range">{MIN_TEXT_SIZE} to {MAX_TEXT_SIZE} px</span>
        <TextField
          id="companion-text-size"
          label="Text size"
          hideLabel
          type="number"
          inputmode="numeric"
          min={MIN_TEXT_SIZE}
          max={MAX_TEXT_SIZE}
          step={1}
          ariaDescribedby="companion-text-size-range"
          value={sizeDraft}
          oninput={typeSize}
          onblur={finishSize}
        />
      </div>
    </div>
    <div class="setting">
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

    {#if hudScale !== undefined && onhudscale}
      <div class="opacity">
        <Slider
          id="companion-hud-scale"
          label="HUD scale"
          min={HUD_SCALE.min}
          max={HUD_SCALE.max}
          step={HUD_SCALE.step}
          unit="%"
          value={hudScale}
          onchange={onhudscale}
        />
        <p>Scales all Career Helper widgets together from 0% to 200%.</p>
      </div>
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
