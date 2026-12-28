<script lang="ts">
  import { untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Tabs from '@/components/navigation/Tabs.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import WidgetPanel from './WidgetPanel.svelte';

  import { MAX_WIDGET_CSS, MAX_WIDGET_NAME, MAX_WIDGET_SOURCE, type HudWidget } from './widget';

  interface Props {
    widgets: HudWidget[];
    initial: HudWidget;
    dataJson: string;
    onapply: (next: HudWidget[]) => void;
    onclose: () => void;
  }

  const tabs = [
    { id: 'ts', label: 'TypeScript' },
    { id: 'css', label: 'CSS' },
    { id: 'data', label: 'Live data' }
  ];

  let { widgets, initial, dataJson, onapply, onclose }: Props = $props();

  let draft = $state<HudWidget>(untrack(() => ({ ...initial })));
  let tab = $state('ts');
  let valid = $state(false);
  let deleting = $state(false);

  const existing = $derived(widgets.find(({ id }) => id === draft.id));
  const duplicate = $derived(
    widgets.some(
      (widget) =>
        widget.id !== draft.id && widget.name.toLowerCase() === draft.name.trim().toLowerCase()
    )
  );
  const formattedData = $derived(JSON.stringify(JSON.parse(dataJson), null, 2));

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
    <TextField
      id="hud-widget-name"
      label="Widget name"
      bind:value={draft.name}
      maxlength={MAX_WIDGET_NAME}
      autocomplete="off"
      error={duplicate ? 'Choose a different name.' : undefined}
    />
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
          Return text or display HTML from <code>render(data)</code>
          . Live data shows the current turn.
        </p>
        <p>
          Widgets run locally without network or storage access. Only basic layout, text and color
          styles apply.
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
