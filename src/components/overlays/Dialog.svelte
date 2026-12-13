<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onDestroy } from 'svelte';
  import { privacyUiOpen } from '@/services/ads/privacy-ui';
  import DialogPanel from './DialogPanel.svelte';
  import type { IconName } from '../icon-types';

  interface Props {
    id?: string;
    open?: boolean;
    title: string;
    description?: string;
    icon?: IconName;
    image?: string;
    children: Snippet;
    headerIdentity?: Snippet<[string | undefined, string | undefined]>;
    headerActions?: Snippet;
    eyebrow?: Snippet;
    actions?: Snippet;
    mobileActionsStack?: boolean;
    mobileFill?: boolean;
    placement?: 'center' | 'top';
    /** The simulator forms' dense chrome: a one-line header, and on a phone tighter padding and smaller type. */
    compact?: boolean;
    maxWidth?: string;
    maxHeight?: string;
    mobileMaxHeight?: string;
    mobileInset?: string;
    height?: string;
    stretchContent?: boolean;
    contentPadding?: string;
    mobileContentPadding?: string;
    onclose?: () => void;
  }

  const instanceId = $props.id();
  let {
    id = instanceId,
    open = $bindable(false),
    title,
    description,
    icon,
    image,
    children,
    headerIdentity,
    headerActions,
    eyebrow,
    actions,
    mobileActionsStack = false,
    mobileFill = false,
    placement = 'center',
    compact = false,
    maxWidth = '540px',
    maxHeight = '80dvh',
    mobileMaxHeight,
    mobileInset = '8px',
    height,
    stretchContent = true,
    contentPadding,
    mobileContentPadding,
    onclose
  }: Props = $props();

  let element: HTMLDialogElement;
  let returnFocus: HTMLElement | undefined;
  let backdropPointerDown = false;

  let mounted = $state(false);

  function restoreFocus() {
    if (element?.open || $privacyUiOpen) return;
    // Wait for native close processing before retrying a focus lost by WebKit.
    // Do not take focus from a new control or a subsequently opened dialog.
    if (
      returnFocus?.isConnected &&
      (document.activeElement === document.body || element?.contains(document.activeElement))
    ) {
      returnFocus.focus({ preventScroll: true });
    }

    returnFocus = undefined;
  }

  function closeElement() {
    if (!element?.open) return;
    element.close();
    if (!$privacyUiOpen && returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  }

  function close() {
    closeElement();
    open = false;
    onclose?.();
  }

  // Unmounting removes the close listener before WebKit finishes restoring focus.
  onDestroy(() => {
    closeElement();
    requestAnimationFrame(restoreFocus);
  });

  $effect(() => {
    if (!element?.isConnected) return;
    if (open && !$privacyUiOpen && !element.open) {
      mounted = true;
      returnFocus ??=
        document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      element.showModal();
    }

    if ((!open || $privacyUiOpen) && element.open) closeElement();
  });
</script>

<dialog
  {id}
  style:--dialog-max-width={maxWidth}
  style:--dialog-max-height={maxHeight}
  style:--dialog-mobile-max-height={mobileMaxHeight ?? maxHeight}
  style:--dialog-mobile-inset={mobileInset}
  style:--dialog-height={height ?? 'fit-content'}
  style:--dialog-content-padding={contentPadding}
  style:--dialog-mobile-content-padding={mobileContentPadding}
  bind:this={element}
  class:mobile-actions-stack={mobileActionsStack}
  class:mobile-fill={mobileFill}
  class:top={placement === 'top'}
  class:compact
  class:fixed-height={Boolean(height) && stretchContent}
  aria-labelledby="{id}-title"
  aria-describedby={description ? `${id}-description` : undefined}
  onclose={restoreFocus}
  oncancel={(event) => {
    event.preventDefault();
    close();
  }}
  onpointerdown={(event) => {
    backdropPointerDown = event.target === event.currentTarget;
  }}
  onpointercancel={() => (backdropPointerDown = false)}
  onclick={(event) => {
    if (backdropPointerDown && event.target === event.currentTarget) close();
    backdropPointerDown = false;
  }}
>
  {#if open || mounted}
    <DialogPanel
      {title}
      {description}
      {icon}
      {image}
      titleId={`${id}-title`}
      descriptionId={description ? `${id}-description` : undefined}
      {headerIdentity}
      {headerActions}
      {eyebrow}
      {actions}
      onclose={close}
    >
      {@render children()}
    </DialogPanel>
  {/if}
</dialog>

<style>
  /* Native top-layer dialogs stretch between their insets with height:auto. */
  dialog {
    --dialog-height-limit: var(--dialog-max-height);
    width: min(90%, var(--dialog-max-width));
    max-width: calc(100% - 8px);
    height: var(--dialog-height, fit-content);
    max-height: var(--dialog-height-limit);
    inset: 0;
    margin: auto;
    padding: 0;
    overflow: visible;
    border: 0;
    background: transparent;
    color: var(--color-text);
  }
  dialog.top {
    --dialog-top: max(env(safe-area-inset-top), clamp(8px, 3dvh, 28px));
    margin-block-start: var(--dialog-top);
    --dialog-height-limit: min(var(--dialog-max-height), 100dvh - var(--dialog-top) - 8px);
  }
  dialog > :global(.dialog-panel) {
    max-height: var(--dialog-height-limit);
  }
  dialog.fixed-height > :global(.dialog-panel) {
    height: 100%;
  }
  /* Compact: one header line, the description beside the title instead of under it. */
  dialog.compact {
    --dialog-header-min-height: 52px;
    --dialog-header-align: center;
    --dialog-header-padding: 8px 12px 8px 20px;
    --dialog-heading-direction: row;
    --dialog-heading-items: baseline;
    --dialog-heading-padding: 0;
    --dialog-description-wrap: nowrap;
    --dialog-title-wrap: nowrap;
  }
  dialog::backdrop {
    background: rgb(0 0 0 / 0.68);
  }
  @media (max-width: 767px) {
    dialog.top {
      --dialog-top: max(env(safe-area-inset-top), 10px);
      --dialog-height-limit: min(var(--dialog-mobile-max-height), 100dvh - var(--dialog-top) - 8px);
    }
    dialog {
      --dialog-height-limit: var(--dialog-mobile-max-height, var(--dialog-max-height));
      width: calc(100% - var(--dialog-mobile-inset));
    }
    dialog.compact {
      --dialog-header-min-height: 44px;
      --dialog-header-padding: 6px 8px 6px 12px;
      --dialog-heading-padding: 2px;
      --dialog-title-size: 14px;
      --dialog-description-size: 11px;
      --dialog-mobile-footer-padding: 8px;
    }
    /* The title carries the dialog; its icon and description would only cost width. */
    dialog.compact > :global(.dialog-panel > header .header-icon),
    dialog.compact > :global(.dialog-panel > header .heading p) {
      display: none;
    }
    dialog.mobile-fill {
      height: var(--dialog-height-limit);
    }
    dialog.mobile-fill > :global(.dialog-panel) {
      height: 100%;
    }
    dialog.mobile-actions-stack > :global(.dialog-panel > footer) {
      align-items: stretch;
      flex-direction: column;
    }
    dialog.mobile-actions-stack > :global(.dialog-panel > footer .ui-button) {
      width: 100%;
    }
  }
</style>
