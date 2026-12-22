<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import ToastRegion from '@/components/feedback/ToastRegion.svelte';
  import type { ReplaySharing } from './replay-access.svelte';

  let { sharing }: { sharing: ReplaySharing } = $props();
  const prompt = $derived(sharing.prompt);
  const pending = $derived(prompt && sharing.pending.has(prompt.id));
</script>

<ToastRegion
  toasts={sharing.notice ? [sharing.notice] : []}
  ondismiss={() => (sharing.notice = undefined)}
/>

{#if prompt}
  <Dialog
    open
    compact
    maxWidth="420px"
    title={'Share ' + prompt.title}
    onclose={() => (sharing.prompt = undefined)}
  >
    {#if prompt.kind === 'enable'}
      <p>Unlisted replays include recorded names and runner builds.</p>
      {#if prompt.error}
        <p role="alert">{prompt.error}</p>
      {/if}
    {:else}
      <TextField
        id="replay-url"
        label="Replay link"
        readonly
        value={prompt.link}
      />
    {/if}
    {#snippet actions()}
      <Button
        size="sm"
        variant="secondary"
        disabled={pending}
        onclick={() => (sharing.prompt = undefined)}
      >
        {prompt.kind === 'enable' ? 'Cancel' : 'Close'}
      </Button>
      {#if prompt.kind === 'enable'}
        <Button
          size="sm"
          icon="share"
          loading={pending}
          onclick={() => sharing.change({ ...prompt, visibility: 'unlisted', copyLink: true })}
        >
          Create and copy link
        </Button>
      {:else}
        <Button
          size="sm"
          icon="copy"
          onclick={() => sharing.copy(prompt, prompt.link)}
        >
          Copy link
        </Button>
      {/if}
    {/snippet}
  </Dialog>
{/if}

<style>
  p {
    margin: 0;
    font-size: var(--font-sm);
    line-height: 1.5;
  }
  p[role='alert'] {
    color: var(--color-danger);
  }
</style>
