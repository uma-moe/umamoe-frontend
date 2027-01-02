<script lang="ts">
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { copyText } from '@/lib/clipboard';
  import type { CareerPlanVisibility } from '../../career-plan-repository';
  import { categories, itemName, type LibraryItem } from './library-items';

  interface Props {
    item: LibraryItem;
    code: string;
    summary: string;
    accountId: string;
    linkBusy?: boolean;
    linkError?: string;
    onToggleLink?: (visibility: CareerPlanVisibility) => void;
    onClose: () => void;
  }

  let {
    item,
    code,
    summary,
    accountId,
    linkBusy = false,
    linkError = '',
    onToggleLink,
    onClose
  }: Props = $props();

  let codeStatus = $state<'idle' | 'copied' | 'failed'>('idle');
  let linkStatus = $state<'idle' | 'copied' | 'failed'>('idle');

  const name = $derived(itemName(item));
  const kindLabel = $derived(categories.find((tab) => tab.id === item.kind)?.singular ?? 'setup');
  const sharePath = $derived.by(() => {
    if (item.kind === 'umas' && item.record.shareId) {
      return item.record.sharePath ?? `/career-plans/${item.record.shareId}`;
    }
    if (item.kind === 'schedules' && item.record.shareId) {
      return item.record.sharePath ?? `/race-schedules/${item.record.shareId}`;
    }
    return null;
  });
  const shareUrl = $derived(
    sharePath && typeof window !== 'undefined'
      ? new URL(sharePath, window.location.origin).href
      : ''
  );
  const canShareLink = $derived(
    Boolean(
      accountId &&
      onToggleLink &&
      ((item.kind === 'umas' && item.record.remotePlanId) ||
        (item.kind === 'schedules' && item.record.remoteScheduleId))
    )
  );

  async function copyCode(): Promise<void> {
    codeStatus = (await copyText(code)) ? 'copied' : 'failed';
  }

  async function copyLink(): Promise<void> {
    if (!shareUrl) return;
    linkStatus = (await copyText(shareUrl)) ? 'copied' : 'failed';
  }

  $effect(() => {
    if (codeStatus === 'idle') return;
    const timer = setTimeout(() => (codeStatus = 'idle'), 2200);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (linkStatus === 'idle') return;
    const timer = setTimeout(() => (linkStatus = 'idle'), 2200);
    return () => clearTimeout(timer);
  });
</script>

<Dialog
  open
  title={'Share ' + name}
  onclose={onClose}
>
  <div class="share-dialog">
    <div class="share-meta">
      <Badge tone="neutral">{kindLabel}</Badge>
      {#if summary}
        <span>{summary}</span>
      {/if}
    </div>

    <div class="share-section">
      <label for="setup-share-code">Share code</label>
      <p class="share-hint">
        Send this code to another player. They can paste it with Import in their setup library.
      </p>
      <textarea
        id="setup-share-code"
        readonly
        rows="4"
        value={code}
        onfocus={(event) => event.currentTarget.select()}></textarea>
      <div class="share-row">
        <Button
          size="sm"
          variant="primary"
          icon="copy"
          onclick={copyCode}
        >
          {codeStatus === 'copied' ? 'Copied code' : 'Copy code'}
        </Button>
        {#if codeStatus === 'failed'}
          <span
            class="share-error"
            role="alert"
          >
            Could not copy. Select and copy the code manually.
          </span>
        {/if}
      </div>
    </div>

    {#if canShareLink}
      <div class="share-section share-section--divider">
        <label for="setup-share-link">Share link</label>
        {#if shareUrl}
          <input
            id="setup-share-link"
            type="text"
            readonly
            value={shareUrl}
            onfocus={(event) => event.currentTarget.select()}
          />
          <div class="share-row">
            <Button
              size="sm"
              variant="secondary"
              icon="copy"
              onclick={copyLink}
            >
              {linkStatus === 'copied' ? 'Copied link' : 'Copy link'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              icon="eye-off"
              disabled={linkBusy}
              onclick={() => onToggleLink?.('private')}
            >
              Stop sharing
            </Button>
          </div>
          {#if linkStatus === 'failed'}
            <span
              class="share-error"
              role="alert"
            >
              Could not copy the link.
            </span>
          {/if}
        {:else}
          <p class="share-hint">Create an unlisted web link anyone can view and copy.</p>
          <div class="share-row">
            <Button
              size="sm"
              variant="secondary"
              icon="share"
              loading={linkBusy}
              onclick={() => onToggleLink?.('unlisted')}
            >
              Create share link
            </Button>
          </div>
        {/if}
        {#if linkError}
          <Banner
            title={linkError}
            tone="danger"
            reportable={false}
          />
        {/if}
      </div>
    {/if}

    <span
      class="sr-only"
      role="status"
      aria-live="polite"
    >
      {#if codeStatus === 'copied'}
        Copied share code to clipboard.
      {:else if linkStatus === 'copied'}
        Copied share link to clipboard.
      {/if}
    </span>
  </div>

  {#snippet actions()}
    <Button
      variant="secondary"
      onclick={onClose}
    >
      Done
    </Button>
  {/snippet}
</Dialog>

<style>
  .share-dialog {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    min-width: min(440px, 80vw);
  }

  .share-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
    font-size: var(--font-xs);
    color: var(--text-secondary);
  }

  .share-section {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-2);
  }

  .share-section--divider {
    padding-top: var(--space-3);
    border-top: 1px solid var(--border-subtle);
  }

  label {
    font-size: var(--font-xs);
    font-weight: 600;
    color: var(--text-primary);
  }

  .share-hint {
    margin: 0;
    font-size: var(--font-xs);
    color: var(--text-secondary);
  }

  textarea,
  input {
    box-sizing: border-box;
    width: 100%;
    padding: var(--space-2);
    border: 1px solid var(--border-primary);
    border-radius: var(--radius-md);
    background: var(--bg-secondary);
    color: var(--text-primary);
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: var(--font-xs);
    line-height: 1.4;
  }

  textarea {
    resize: vertical;
    word-break: break-all;
  }

  .share-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .share-error {
    font-size: var(--font-xs);
    color: var(--color-danger);
  }
</style>
