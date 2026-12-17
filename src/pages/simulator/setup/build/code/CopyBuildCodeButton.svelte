<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import { copyText } from '@/lib/clipboard';
  import { encodeBuildCode, type BuildCode } from './build-code';

  let { currentCode }: { currentCode: () => BuildCode | undefined } = $props();

  const labels = {
    idle: 'Copy build code',
    copying: 'Copying…',
    copied: 'Copied',
    failed: 'Copy failed'
  };

  let status = $state<keyof typeof labels>('idle');

  async function copy() {
    status = 'copying';

    try {
      const setup = currentCode();
      if (!setup) {
        status = 'failed';
        return;
      }

      const code = await encodeBuildCode(setup);
      status = (await copyText(code)) ? 'copied' : 'failed';
    } catch {
      status = 'failed';
    }
  }

  $effect(() => {
    if (status !== 'copied' && status !== 'failed') return;

    const timer = setTimeout(() => (status = 'idle'), 2000);
    return () => clearTimeout(timer);
  });
</script>

<Button
  variant="secondary"
  size="sm"
  icon={status === 'copied' ? 'check' : 'copy'}
  disabled={status === 'copying'}
  ariaLabel={labels[status]}
  onclick={copy}
>
  <span aria-live="polite">
    {#if status === 'idle'}
      Copy <span class="detail">build</span>
      {' '}code
    {:else}
      {labels[status]}
    {/if}
  </span>
</Button>

<style>
  [aria-live] {
    display: inline-block;
    min-width: 7.8em;
    white-space: nowrap;
  }

  @container race-form (max-width: 380px) {
    [aria-live] {
      min-width: 5em;
    }

    .detail {
      display: none;
    }
  }
</style>
