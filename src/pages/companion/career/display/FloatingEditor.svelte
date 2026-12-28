<script lang="ts">
  import type { Snippet } from 'svelte';
  import { tick } from 'svelte';
  import IconButton from '@/components/controls/IconButton.svelte';

  interface Props {
    title: string;
    target?: string;
    onclose: () => void;
    children: Snippet;
  }

  let { title, target, onclose, children }: Props = $props();

  let panel: HTMLElement;
  let collapsed = $state(false);
  let position = $state({ x: 0, y: 0 });
  let bounds = $state({ x: 0, y: 0, width: 0, height: 0 });
  let drag: { id: number; dx: number; dy: number } | undefined;
  let moved = false;

  function move(x: number, y: number) {
    position = {
      x: Math.max(bounds.x, Math.min(x, bounds.x + bounds.width - panel.offsetWidth)),
      y: Math.max(bounds.y, Math.min(y, bounds.y + bounds.height - panel.offsetHeight))
    };
  }

  function place() {
    if (moved) {
      move(position.x, position.y);
      return;
    }

    const selected = panel.parentElement
      ?.querySelector(`[data-training-block="${target}"]`)
      ?.getBoundingClientRect();
    const narrow = bounds.width < 740;
    const left = selected && selected.left + selected.width / 2 > bounds.x + bounds.width * 0.55;
    const x = left && !narrow ? bounds.x : bounds.x + bounds.width - panel.offsetWidth;
    const y = narrow ? bounds.y + bounds.height - panel.offsetHeight : bounds.y + 32;
    move(x, y);
  }

  function start(event: PointerEvent & { currentTarget: HTMLButtonElement }) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, dx: event.clientX - position.x, dy: event.clientY - position.y };
  }

  function track(event: PointerEvent) {
    if (drag?.id !== event.pointerId) return;

    moved = true;
    move(event.clientX - drag.dx, event.clientY - drag.dy);
  }

  function step(event: KeyboardEvent) {
    const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
    const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
    if (!dx && !dy) return;

    event.preventDefault();
    moved = true;
    const distance = event.shiftKey ? 60 : 12;
    move(position.x + dx * distance, position.y + dy * distance);
  }

  $effect(() => {
    const viewport = panel.parentElement?.querySelector('.companion-viewport');
    if (!viewport) return;

    let toolbar: Element | null = null;
    const measure = () => {
      const current = viewport.querySelector('.layout-toolbar');
      if (current !== toolbar) {
        if (toolbar) observer.unobserve(toolbar);
        toolbar = current;
        if (toolbar) observer.observe(toolbar);
      }

      const area = viewport.getBoundingClientRect();
      const y = Math.max(area.top, toolbar?.getBoundingClientRect().bottom ?? area.top) + 8;
      bounds = {
        x: area.left + 10,
        y,
        width: Math.max(0, area.width - 22),
        height: Math.max(0, area.bottom - y - 10)
      };
      place();
    };

    const observer = new ResizeObserver(measure);
    viewport.addEventListener('scroll', measure);
    observer.observe(viewport);
    observer.observe(panel);

    return () => {
      viewport.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  });

  $effect(() => {
    target;
    collapsed = false;
    void tick().then(place);
  });
</script>

<section
  bind:this={panel}
  class="panel-settings"
  aria-label={title}
  style:left={`${position.x}px`}
  style:top={`${position.y}px`}
  style:max-width={`${bounds.width}px`}
  style:max-height={`${bounds.height}px`}
  class:narrow={bounds.width < 740}
>
  <div class="editor-title">
    <button
      type="button"
      class="editor-grip"
      aria-label={`Move ${title.toLowerCase()}`}
      aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
      title="Drag or use the arrow keys to move"
      onpointerdown={start}
      onpointermove={track}
      onlostpointercapture={() => (drag = undefined)}
      onkeydown={step}
    >
      {title}
    </button>
    <IconButton
      icon={collapsed ? 'expand' : 'minus'}
      label={collapsed ? 'Expand' : 'Minimize'}
      size="sm"
      ariaExpanded={!collapsed}
      onclick={() => (collapsed = !collapsed)}
    />
    <IconButton
      icon="close"
      label="Close"
      size="sm"
      onclick={onclose}
    />
  </div>
  <div
    class="editor-body"
    hidden={collapsed}
  >
    {@render children()}
  </div>
</section>

<style>
  @import './floating-editor.css';
</style>
