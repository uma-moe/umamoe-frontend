<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import type { CompanionStageLayout } from '../../companion-scale';
  import LayoutThumbnail from './LayoutThumbnail.svelte';
  import { applyStarter, HUD_STARTERS, starterDisplay } from './hud-starters';
  import {
    decodeLayout,
    encodeLayout,
    importLayout,
    LayoutCodeError,
    MAX_CODE_LENGTH
  } from './layout-code';
  import {
    availableLayoutName,
    duplicateLayout,
    layoutNames,
    MAX_PRESET_NAME,
    MAX_PRESETS,
    resetTrainingLayout,
    switchLayout,
    type TrainingDisplay
  } from './training-display';

  interface Props {
    draft: TrainingDisplay;
    layout: CompanionStageLayout;
  }

  let { draft = $bindable(), layout }: Props = $props();

  const starters = HUD_STARTERS.map((starter) => ({ starter, settings: starterDisplay(starter) }));

  let code = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);

  const full = $derived(draft.presets.length >= MAX_PRESETS);
  const shownWidgets = $derived(
    draft.widgets.filter((widget) => widget.visible).map((widget) => widget.id)
  );

  function rename(value: string) {
    const name = value.trim();
    if (!name || name === draft.active) return;

    const others = { ...draft, active: '' };
    draft.active = availableLayoutName(others, name);
  }

  function remove(name: string) {
    draft.presets = draft.presets.filter((preset) => preset.name !== name);
    message = `${name} deleted.`;
  }

  async function copyCode() {
    error = '';
    try {
      await navigator.clipboard.writeText(await encodeLayout($state.snapshot(draft)));
      message = `Code for ${draft.active} copied.`;
    } catch {
      error = 'The browser blocked the clipboard. Allow it for this site and try again.';
    }
  }

  async function addFromCode(event: SubmitEvent) {
    event.preventDefault();
    if (busy) return;

    busy = true;
    error = '';
    message = '';
    try {
      const shared = await decodeLayout(code);
      const { display, skipped } = importLayout($state.snapshot(draft), shared);
      draft = display;
      code = '';
      message = skipped.length
        ? `${display.active} added without ${skipped.join(', ')}. All widget slots are in use.`
        : `${display.active} added.`;
    } catch (reason: unknown) {
      if (!(reason instanceof LayoutCodeError)) throw reason;

      error = reason.message;
    } finally {
      busy = false;
    }
  }
</script>

<div class="layouts">
  <section aria-label="Your layouts">
    <h3>Your layouts</h3>
    <div class="cards">
      <div class="card active">
        <span class="thumb">
          <LayoutThumbnail
            settings={draft}
            widgets={shownWidgets}
            {layout}
          />
        </span>
        <input
          aria-label="Layout name"
          maxlength={MAX_PRESET_NAME}
          autocomplete="off"
          spellcheck="false"
          value={draft.active}
          onchange={(event) => {
            rename(event.currentTarget.value);
            event.currentTarget.value = draft.active;
          }}
          onkeydown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
        />
      </div>
      {#each draft.presets as preset (preset.name)}
        <div class="card">
          <button
            type="button"
            class="pick"
            aria-label={`Switch to ${preset.name}`}
            onclick={() => {
              message = '';
              draft = switchLayout($state.snapshot(draft), preset.name);
            }}
          >
            <span class="thumb">
              <LayoutThumbnail
                settings={preset.settings}
                widgets={preset.visible}
                {layout}
              />
            </span>
            <strong>{preset.name}</strong>
          </button>
          <Button
            size="sm"
            variant="ghost"
            icon="trash"
            ariaLabel={`Delete ${preset.name}`}
            title={`Delete ${preset.name}`}
            onclick={() => remove(preset.name)}
          />
        </div>
      {/each}
    </div>
    <div class="actions">
      <Button
        size="sm"
        variant="secondary"
        disabled={!draft.grids[layout]}
        title="Put every panel back in its automatic place"
        onclick={() => {
          draft = resetTrainingLayout($state.snapshot(draft), layout);
          message = `${draft.active} uses automatic positions again.`;
        }}
      >
        Reset positions
      </Button>
      <Button
        size="sm"
        variant="secondary"
        icon="add"
        disabled={full}
        title={full ? 'Delete a layout to make room' : undefined}
        onclick={() => {
          draft = duplicateLayout($state.snapshot(draft), draft.active);
          message = `Now editing ${draft.active}.`;
        }}
      >
        Duplicate layout
      </Button>
      <Button
        size="sm"
        variant="secondary"
        icon="copy"
        onclick={copyCode}
      >
        Copy code
      </Button>
    </div>
  </section>

  <section aria-label="Templates">
    <h3>Templates</h3>
    <div class="cards">
      {#each starters as { starter, settings } (starter.id)}
        <div class="card">
          <button
            type="button"
            class="pick"
            aria-label={`Apply ${starter.name}`}
            title={`${starter.description}. Replaces the settings of ${draft.active}.`}
            onclick={() => {
              draft = applyStarter($state.snapshot(draft), starter);
              message = `${starter.name} applied to ${draft.active}.`;
            }}
          >
            <span class="thumb">
              <LayoutThumbnail
                {settings}
                {layout}
              />
            </span>
            <strong>{starter.name}</strong>
          </button>
        </div>
      {/each}
    </div>
    <form onsubmit={addFromCode}>
      <TextField
        id="hud-layout-code"
        label="Layout code"
        placeholder="Paste a layout code"
        hideLabel
        autocomplete="off"
        maxlength={MAX_CODE_LENGTH}
        bind:value={code}
        error={error || undefined}
      />
      <Button
        type="submit"
        variant="secondary"
        size="sm"
        disabled={!code.trim() || busy || full}
      >
        Add layout
      </Button>
    </form>
  </section>
  <p
    role="status"
    class:sr-only={!message}
  >
    {message}
  </p>
</div>

<style>
  @import './layouts-editor.css';
</style>
