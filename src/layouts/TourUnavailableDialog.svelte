<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';

  interface Props {
    onclose: () => void;
  }

  let { onclose }: Props = $props();
</script>

<Dialog
  open
  title="Tour unavailable"
  {onclose}
>
  <p>
    The guided tour could not be loaded. Reload this page, then use the help button to try again.
  </p>
  <Button
    size="sm"
    variant="secondary"
    onclick={() => location.reload()}
  >
    Reload page
  </Button>
</Dialog>
