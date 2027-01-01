<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';

  interface Props {
    open: boolean;
    title: string;
    raceCount: number;
    deleting: boolean;
    error?: string;
    oncancel: () => void;
    onconfirm: () => void;
  }

  let { open, title, raceCount, deleting, error = '', oncancel, onconfirm }: Props = $props();

  const countLabel = $derived(raceCount === 1 ? '1 race' : `${raceCount} races`);
</script>

<Dialog
  {open}
  title="Delete career race set"
  icon="trash"
  compact
  maxWidth="420px"
  onclose={() => {
    if (!deleting) oncancel();
  }}
>
  <div class="career-races-dialog-body">
    <p>
      Delete <strong>{title}</strong>
      ({countLabel}) from cloud storage? This removes any shared links for races in this set.
    </p>
    {#if error}
      <p role="alert">{error}</p>
    {/if}
  </div>

  {#snippet actions()}
    <Button
      size="sm"
      variant="secondary"
      disabled={deleting}
      onclick={oncancel}
    >
      Cancel
    </Button>
    <Button
      size="sm"
      variant="danger"
      icon="trash"
      loading={deleting}
      onclick={onconfirm}
    >
      Delete set
    </Button>
  {/snippet}
</Dialog>

<style>
  @import './career-race-dialog.css';
</style>
