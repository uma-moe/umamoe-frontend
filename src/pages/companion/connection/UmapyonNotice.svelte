<script lang="ts">
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import type { UmapyonConnectionState } from './umapyon-connection.svelte';

  interface Props {
    state: UmapyonConnectionState;
    onConnectAgain: () => void;
  }

  interface Notice {
    title: string;
    text: string;
    canConnect?: boolean;
  }

  let { state, onConnectAgain }: Props = $props();

  const notice = $derived(noticeFor(state));

  function noticeFor(connection: UmapyonConnectionState): Notice | null {
    switch (connection.kind) {
      case 'outdated':
        return {
          title: 'Update Umapyon',
          text: 'This version of Umapyon cannot prove that your careers and races are real, so they stay unverified. uma.moe will stop taking uploads from it soon. Umapyon updates itself once the game is closed. You can also use Check for updates in its tray menu.'
        };
      case 'removed':
        return {
          title: 'Umapyon is disconnected',
          text: 'You removed this PC from your account, so it does not upload anything.',
          canConnect: true
        };
      case 'banned':
        return {
          title: 'Uploads are blocked',
          text: 'This account cannot upload to uma.moe.'
        };
      case 'other-site':
        return {
          title: 'Umapyon uses another site',
          text: `Umapyon uploads to ${connection.site}. Open the companion page there, or change the branch in the Umapyon tray menu.`
        };
      case 'connecting':
        return connection.problem
          ? { title: 'Umapyon is not connected yet', text: connection.problem }
          : null;
      case 'offline':
      case 'signed-out':
      case 'connected':
        return null;
    }
  }
</script>

{#if notice}
  <Banner
    title={notice.title}
    tone="warning"
    reportable={false}
  >
    <p>{notice.text}</p>
    {#if notice.canConnect}
      <div class="action">
        <Button
          variant="primary"
          size="sm"
          onclick={onConnectAgain}
        >
          Connect again
        </Button>
      </div>
    {/if}
  </Banner>
{/if}

<style>
  p {
    margin: 0;
  }

  .action {
    margin-top: var(--space-2);
  }
</style>
