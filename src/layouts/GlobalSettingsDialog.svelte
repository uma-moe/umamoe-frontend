<script lang="ts">
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { virtualScrolling, setVirtualScrolling } from '@/stores/virtual-scrolling';

  let { open = $bindable(false) }: { open?: boolean } = $props();
</script>

<Dialog
  bind:open
  title="Global settings"
  icon="tune"
  description="Applies across the site. Saved on this device."
>
  <Checkbox
    id="global-virtual-scrolling"
    label="Virtual scrolling"
    ariaLabel="Virtual scrolling"
    checked={$virtualScrolling}
    onchange={setVirtualScrolling}
    description="Render nearby items to keep long lists fast. Turn off to keep all loaded items on the page."
  />
</Dialog>
