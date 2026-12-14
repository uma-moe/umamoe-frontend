<script lang="ts">
  import { onMount } from 'svelte';
  import { router } from '@/routes/router';
  import { authRepository } from '@/services/auth/auth-repository';
  import { authReady, authUser } from '@/services/auth/auth-state';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import type { ClientConnectionState } from '@/services/client/client-types';
  import CompanionChromeHeader from './CompanionChromeHeader.svelte';
  import type { DesktopCompanionStatus, DesktopWindowAction } from './companion-live-state';
  import {
    createCompanionChromeBridge,
    type CompanionChromeBridgeController
  } from './companion-rail-sync';

  interface Props {
    connect?: boolean;
    height?: number;
  }

  let { connect = true, height = $bindable(0) }: Props = $props();

  let connectionState = $state<ClientConnectionState>('connected');
  let desktopStatus = $state<DesktopCompanionStatus | null>(null);
  let liveTurnNumber = $state<number | null>(null);
  let verifiedAccounts = $state<LinkedAccount[]>([]);
  let selectedAccountId = $state('');
  let bridgeController: CompanionChromeBridgeController | null = null;

  onMount(() => {
    if (!connect) return;

    bridgeController = createCompanionChromeBridge({
      onState: (next) => {
        connectionState = next.connectionState;
        desktopStatus = next.desktopStatus;
        liveTurnNumber = next.liveTurnNumber;
      }
    });
    return () => {
      bridgeController?.stop();
      bridgeController = null;
    };
  });

  $effect(() => {
    if (!$authReady) return;
    if (!$authUser) {
      verifiedAccounts = [];
      selectedAccountId = '';
      return;
    }
    let cancelled = false;
    void authRepository
      .linkedAccounts(false)
      .then((accounts) => {
        if (cancelled) return;
        const verified = accounts.filter((account) => account.verification_status === 'verified');
        verifiedAccounts = verified;
        if (!verified.some((account) => account.account_id === selectedAccountId)) {
          selectedAccountId = verified[0]?.account_id ?? '';
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  });

  function handleWindowAction(action: DesktopWindowAction): void {
    bridgeController?.sendWindowAction(action);
  }
</script>

<div
  bind:offsetHeight={height}
  class="companion-shell-header-wrap"
  data-companion-shell-header
>
  <CompanionChromeHeader
    activeTab=""
    navigationLinks
    hasLiveCareer={liveTurnNumber !== null}
    {liveTurnNumber}
    {connectionState}
    {desktopStatus}
    {verifiedAccounts}
    bind:selectedAccountId
    returnTo={router.route.pathname}
    onWindowAction={handleWindowAction}
  />
</div>

<style>
  .companion-shell-header-wrap {
    position: sticky;
    top: 0;
    flex: none;
    z-index: var(--z-header);
    padding: 4px 6px;
    background: var(--page-backdrop);
  }
</style>
