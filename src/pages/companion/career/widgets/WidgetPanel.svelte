<script lang="ts">
  import { onDestroy } from 'svelte';
  import { theme } from '@/stores/theme';
  import { WidgetRunner, type WidgetResult } from './runtime/widget-runner';
  import type { HudWidget } from './widget';
  import { buildWidgetFrame } from './widget-frame';

  interface Props {
    widget: HudWidget;
    dataJson: string;
    preview?: boolean;
    onvalidity?: (valid: boolean) => void;
  }

  let { widget, dataJson, preview = false, onvalidity }: Props = $props();

  let output = $state.raw<WidgetResult | null>(null);
  let previewSource = $state<string | null>(null);
  const runner = new WidgetRunner((next) => (output = next));
  const source = $derived(preview ? previewSource : widget.source);
  const frame = $derived.by(() => {
    if (source !== widget.source) return null;
    if (!output?.ok) return output;

    return buildWidgetFrame(output.html, widget.css, $theme);
  });

  $effect(() => {
    if (!preview || previewSource === widget.source) return;

    const next = widget.source;
    const timer = setTimeout(() => {
      output = null;
      previewSource = next;
    }, 250);

    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (source !== null) runner.update(source, dataJson);
  });

  $effect(() => {
    onvalidity?.(frame?.ok === true);
  });

  onDestroy(() => runner.destroy());
</script>

{#if frame?.ok}
  {#key frame.srcdoc}
    <iframe
      title={preview ? 'Widget preview' : widget.name}
      sandbox=""
      referrerpolicy="no-referrer"
      srcdoc={frame.srcdoc}
    ></iframe>
  {/key}
{:else if frame}
  <div
    class="message error"
    role="status"
  >
    {frame.error}
  </div>
{:else}
  <div
    class="message"
    role="status"
  >
    Rendering widget…
  </div>
{/if}

<style>
  iframe,
  .message {
    display: block;
    width: 100%;
    height: 100%;
    border: 0;
  }

  .message {
    padding: var(--space-2);
    overflow: auto;
    overflow-wrap: anywhere;
    color: var(--text-secondary);
    font-size: 0.8125rem;
  }

  .error {
    color: var(--accent-error);
  }
</style>
