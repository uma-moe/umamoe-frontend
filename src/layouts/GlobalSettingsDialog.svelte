<script lang="ts">
  import { recordsAccess } from '@/services/auth/auth-state';
  import CollectionSettings from '@/pages/settings/CollectionSettings.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import Dialog from '@/components/overlays/Dialog.svelte';
  import { virtualScrolling, setVirtualScrolling } from '@/stores/virtual-scrolling';

  let { open = $bindable(false) }: { open?: boolean } = $props();
</script>

<Dialog
  bind:open
  title="Global settings"
  icon="tune"
  maxWidth="560px"
  compact
>
  <Checkbox
    id="global-virtual-scrolling"
    label="Virtual scrolling"
    ariaLabel="Virtual scrolling"
    checked={$virtualScrolling}
    onchange={setVirtualScrolling}
    description="Load nearby rows as you scroll through long lists."
  />
  {#if open && $recordsAccess}
    <CollectionSettings />
  {/if}
</Dialog>
