<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import WidgetPanel from './WidgetPanel.svelte';
  import { energyWidget } from './widget-example';
  import {
    MAX_WIDGET_CSS,
    MAX_WIDGET_NAME,
    MAX_WIDGET_SOURCE,
    WIDGET_IDS,
    type HudWidget
  } from './widget';

  interface Props {
    widgets: HudWidget[];
    dataJson: string;
    onapply: (next: HudWidget[]) => void;
    onclose: () => void;
  }

  const tabs = [
    { id: 'ts', label: 'TypeScript' },
    { id: 'css', label: 'CSS' },
    { id: 'data', label: 'Live data' }
  ];

  let { widgets, dataJson, onapply, onclose }: Props = $props();

  let draft = $state<HudWidget>(
    untrack(() => ({ ...(widgets[0] ?? energyWidget(WIDGET_IDS[0])) }))
  );
  let tab = $state('ts');
  let valid = $state(false);
  let deleting = $state(false);

  const existing = $derived(widgets.find(({ id }) => id === draft.id));
  const options = $derived(widgets.map(({ id, name }) => ({ value: id, label: name })));
  const freeSlot = $derived(WIDGET_IDS.find((id) => !widgets.some((widget) => widget.id === id)));
  const duplicate = $derived(
    widgets.some(
      (widget) =>
        widget.id !== draft.id && widget.name.toLowerCase() === draft.name.trim().toLowerCase()
    )
  );
  const edited = $derived(
    existing &&
      (existing.name !== draft.name ||
        existing.visible !== draft.visible ||
        existing.source !== draft.source ||
        existing.css !== draft.css)
  );
  const formattedData = $derived(JSON.stringify(JSON.parse(dataJson), null, 2));

  function select(id: string) {
    const widget = widgets.find((item) => item.id === id);
    if (!widget) return;

    draft = { ...widget };
    deleting = false;
  }

  function startWidget() {
    if (!freeSlot) return;

    const widget = energyWidget(freeSlot);
    widget.name = `Widget ${widgets.length + 1}`;
    draft = widget;
    tab = 'ts';
    deleting = false;
  }

  function apply() {
    if (!valid || !draft.name.trim() || duplicate) return;

    const next = { ...draft, name: draft.name.trim() };
    if (existing) {
      onapply(widgets.map((item) => (item.id === next.id ? next : item)));
      return;
    }

    onapply([...widgets, next]);
  }

  function remove() {
    onapply(widgets.filter(({ id }) => id !== draft.id));
  }
</script>

<Dialog
  open
  compact
  title="Custom widgets"
  description="Choose Done in the layout to save"
  maxWidth="880px"
  maxHeight="94dvh"
  {onclose}
>
  <div class="editor">
    {#if existing}
      <div class="library">
        <SelectField
          id="hud-library"
          label="Saved widget"
          hideLabel
          {options}
          value={existing.id}
          disabled={edited}
          onchange={select}
        />
        <Button
          size="sm"
          variant="secondary"
          icon="add"
          onclick={startWidget}
          disabled={!freeSlot || edited}
          title={freeSlot ? 'Create another widget' : 'Six widgets per layout'}
        >
          New widget
        </Button>
      </div>
    {/if}
    <div class="identity">
      <TextField
        id="hud-widget-name"
        label="Widget name"
        bind:value={draft.name}
        maxlength={MAX_WIDGET_NAME}
        autocomplete="off"
        error={duplicate ? 'Choose a different name.' : undefined}
      />
      <Checkbox
        id="hud-widget-visible"
        label="Show on HUD"
        bind:checked={draft.visible}
      />
    </div>

    <div class="workspace">
      <div class="source">
        <Tabs
          label="Widget code and data"
          items={tabs}
          value={tab}
          variant="pills"
          compact
          onchange={(next) => (tab = next)}
        />
        {#if tab === 'ts'}
          <textarea
            aria-label="TypeScript"
            spellcheck="false"
            autocapitalize="off"
            autocomplete="off"
            maxlength={MAX_WIDGET_SOURCE}
            bind:value={draft.source}></textarea>
        {:else if tab === 'css'}
          <textarea
            aria-label="CSS"
            spellcheck="false"
            autocapitalize="off"
            autocomplete="off"
            maxlength={MAX_WIDGET_CSS}
            bind:value={draft.css}></textarea>
        {:else}
          <textarea
            aria-label="Live data"
            readonly
            value={formattedData}></textarea>
        {/if}
      </div>
      <section aria-label="Live preview">
        <h3>Preview</h3>
        <div class="preview">
          <WidgetPanel
            widget={draft}
            {dataJson}
            preview
            onvalidity={(next) => (valid = next)}
          />
        </div>
        <p>
          Each career update calls <code>render(data)</code>
          . Return a string with text, layout tags, tables or gauges. Style them with CSS.
        </p>
        <p>
          Open Live data to see the available fields. TypeScript runs without type checking. Widgets
          have no access to storage, browser APIs, imports or the network.
        </p>
      </section>
    </div>
  </div>

  {#snippet actions()}
    {#if deleting}
      <span class="confirm">Remove {existing?.name}?</span>
      <Button
        size="sm"
        variant="secondary"
        onclick={() => (deleting = false)}
      >
        Keep
      </Button>
      <Button
        size="sm"
        variant="danger"
        onclick={remove}
      >
        Remove
      </Button>
    {:else}
      {#if existing}
        <Button
          size="sm"
          variant="ghost"
          icon="trash"
          ariaLabel="Delete widget"
          title="Delete widget"
          onclick={() => (deleting = true)}
        />
      {/if}
      <Button
        size="sm"
        variant="secondary"
        onclick={onclose}
      >
        Cancel
      </Button>
      <Button
        size="sm"
        variant="primary"
        disabled={!valid || !draft.name.trim() || duplicate}
        onclick={apply}
      >
        {existing ? 'Apply changes' : 'Add widget'}
      </Button>
    {/if}
  {/snippet}
</Dialog>

<style>
  @import './widget-editor.css';
</style>
