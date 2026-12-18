<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import SelectField from '@/components/controls/SelectField.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import StatTile from '@/components/game/StatTile.svelte';
  import Icon from '@/components/Icon.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { copyText } from '@/lib/clipboard';
  import { rankTextIcon, umaPortrait } from '@/lib/game-assets/art-links';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { authRepository } from '@/services/auth/auth-repository';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import { CompanionBridgeSession, DEFAULT_COMPANION_WS_ENDPOINT } from './companion-bridge.svelte';
  import {
    formatDesktopWindowLayout,
    type DesktopWindowLayout,
    type ScreenshotHotkey,
    type ScreenshotLayout
  } from './companion-live-state';
  import { companionRepository, type HeartbeatResponse } from './companion-repository';
  import { defaultBrowserDeviceName, ensureCompanionSession } from './companion-sessions';
  import CompanionIntegrationsBar from './CompanionIntegrationsBar.svelte';
  import CompanionSessionsPanel from './CompanionSessionsPanel.svelte';

  interface Props {
    session: CompanionBridgeSession;
    accountId: string;
    isSignedIn: boolean;
    companionToken: string | null;
    verifiedAccountIds?: string[];
    onTokenChanged?: (token: string | null) => void;
    onAccountVerified?: (accountId: string) => Promise<void> | void;
    onOpenCareerHelper?: () => void;
    onCustomizeTraining: () => void;
    onAppearance: () => void;
    initialEndpoint?: string;
    initialToken?: string;
    initialTtlMinutes?: number;
  }

  let {
    session,
    accountId,
    isSignedIn,
    companionToken,
    verifiedAccountIds = [],
    onTokenChanged,
    onAccountVerified,
    onOpenCareerHelper,
    onCustomizeTraining,
    onAppearance,
    initialEndpoint = DEFAULT_COMPANION_WS_ENDPOINT,
    initialToken = '',
    initialTtlMinutes = 15
  }: Props = $props();

  let linkAccountIdInput = $state('');
  let linkingAccount = $state<LinkedAccount | null>(null);
  let linkBusy = $state(false);
  let verifyBusy = $state(false);
  let linkFeedback = $state('');
  let linkError = $state('');
  let verifyCooldownSeconds = $state(0);
  let verifyCooldownTimer: ReturnType<typeof setInterval> | null = null;

  let endpoint = $state(DEFAULT_COMPANION_WS_ENDPOINT);
  let token = $state('');
  let ttlMinutesText = $state('15');
  let connecting = $state(false);
  let keySetupBusy = $state(false);
  let keySetupError = $state('');
  let modeFeedback = $state('');
  let modeFeedbackTone = $state<'success' | 'warning' | 'info'>('success');
  let silentConfirmLocalOnly = $state(false);
  let pendingSilentClose = $state(true);
  let selectedLayout = $state<DesktopWindowLayout>('right-half');
  let selectedBrowser = $state('auto');
  let screenshotLayout = $state<ScreenshotLayout>('vertical');
  let screenshotAutoSave = $state(false);
  let screenshotShowLooped = $state(false);
  let screenshotHotkey = $state<ScreenshotHotkey>('F9');
  let screenshotCopyBusy = $state(false);
  let screenshotCopyNote = $state('');
  let heartbeatBusy = $state(false);
  let heartbeatError = $state('');
  let heartbeatResult = $state<HeartbeatResponse | null>(null);

  const allLayoutOptions = [
    { value: 'career-slot', label: 'Career Slot', short: 'Slot' },
    { value: 'beside-game', label: 'Side-by-Side', short: 'Tile' },
    { value: 'right-half', label: '1/2', short: '1/2' },
    { value: 'right-third', label: '1/3', short: '1/3' },
    { value: 'full', label: 'Full', short: 'Full' }
  ];

  const screenshotLayoutOptions = [
    { value: 'vertical', label: 'Vertical' },
    { value: 'compact', label: 'Compact (2-col)' }
  ];

  const screenshotHotkeyOptions = [
    { value: 'F9', label: 'F9 (in-game)' },
    { value: 'F10', label: 'F10 (in-game)' },
    { value: 'Ctrl+Shift+C', label: 'Ctrl+Shift+C (in-game)' },
    { value: 'off', label: 'Off' }
  ];

  let characters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());
  let nowUnixSec = $state(Math.floor(Date.now() / 1000));

  onMount(() => {
    let active = true;
    void loadCharacters()
      .then((map) => {
        if (active) characters = map;
      })
      .catch(() => undefined);
    const clockTimer = setInterval(() => {
      nowUnixSec = Math.floor(Date.now() / 1000);
    }, 1000);
    return () => {
      active = false;
      clearInterval(clockTimer);
    };
  });

  function formatElapsed(startedAt: number | null, nowSec: number): string {
    const secs = startedAt && startedAt > 0 ? Math.max(0, nowSec - startedAt) : 14 * 60 + 32;
    const hours = Math.floor(secs / 3600);
    const mins = Math.floor((secs % 3600) / 60);
    const rem = secs % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(rem).padStart(2, '0');
    return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function discordButtonHref(url: string): string {
    if (url.startsWith('https://uma.moe/')) {
      return url.slice('https://uma.moe'.length) || '/';
    }
    return url;
  }

  function isExternalHref(url: string): boolean {
    return /^https?:\/\//.test(url) && !url.startsWith('https://uma.moe/');
  }

  function scenarioMaxTurns(scenarioId: number | null): number {
    if (scenarioId === 4) return 75;
    if (scenarioId === 6) return 67;
    return 78;
  }

  const isConnected = $derived(session.connectionState === 'connected');
  const desktop = $derived(session.desktopStatus);
  const layoutOptions = $derived(
    desktop?.capabilities.careerSlot === false
      ? allLayoutOptions.filter((option) => option.value !== 'career-slot')
      : allLayoutOptions
  );
  const silentModeActive = $derived(Boolean(desktop?.silentMode));
  const discordRpcEnabled = $derived(desktop ? desktop.discordRpc : true);
  const discordRpcConnected = $derived(Boolean(desktop?.discordRpcConnected));
  const liveCardId = $derived(session.livePacket?.card_id ?? session.liveTurn?.card_id ?? null);
  const liveScenarioId = $derived(
    session.livePacket?.scenario_id ?? session.liveTurn?.scenario_id ?? null
  );
  const liveTraineeLabel = $derived(
    liveCardId ? (characters.get(liveCardId)?.name ?? `Trainee #${liveCardId}`) : null
  );
  const liveScenarioText = $derived(liveScenarioId ? scenarioLabel(liveScenarioId) : null);
  const discordPreviewIsLive = $derived(
    Boolean(
      discordRpcEnabled && (desktop?.discordRpcDetails || session.livePacket || session.liveTurn)
    )
  );
  const discordPreviewDetails = $derived(
    !discordRpcEnabled
      ? 'Rich Presence paused'
      : (desktop?.discordRpcDetails ??
          (liveTraineeLabel
            ? `${liveTraineeLabel}${liveScenarioText ? ` | ${liveScenarioText}` : ''}`
            : 'Oguri Cap | Grandmasters'))
  );
  const discordPreviewState = $derived(
    !discordRpcEnabled
      ? 'Cleared on Discord until re-enabled'
      : (desktop?.discordRpcState ??
          (session.livePacket || session.liveTurn
            ? `Turn ${session.livePacket?.turn ?? session.liveTurn?.turn}/${scenarioMaxTurns(liveScenarioId)}`
            : 'Classic Sep Late (42/78) | UG 19,840'))
  );
  const discordPreviewImage = $derived(
    !discordRpcEnabled
      ? '/logo.webp'
      : (desktop?.discordRpcImage ?? umaPortrait(liveCardId ?? 100601))
  );
  const discordPreviewLargeText = $derived(
    !discordRpcEnabled
      ? 'uma.moe Companion'
      : (desktop?.discordRpcLargeText ??
          (liveTraineeLabel && liveScenarioText
            ? `${liveScenarioText} | ${liveTraineeLabel}`
            : 'Oguri Cap [Starlight Beat] | SPD 1100 / STA 820 / POW 950 / GUT 560 / WIT 880 | Great | 1,240 SP'))
  );
  const discordPreviewSmallImage = $derived(
    !discordRpcEnabled
      ? null
      : desktop?.discordRpcDetails
        ? desktop.discordRpcSmallImage
        : discordPreviewIsLive
          ? null
          : rankTextIcon(18)
  );
  const discordPreviewSmallText = $derived(
    !discordRpcEnabled
      ? null
      : desktop?.discordRpcDetails
        ? desktop.discordRpcSmallText
        : discordPreviewIsLive
          ? liveScenarioText
            ? `${liveScenarioText} | uma.moe`
            : 'uma.moe Companion'
          : 'Rank UG (19,840) | 185,400 fans | uma.moe'
  );
  const accountStepReady = $derived(Boolean((isSignedIn && accountId) || desktop?.uploadKey));
  const accountStepPending = $derived(Boolean(isSignedIn && !accountId && !desktop?.uploadKey));
  const accountStepStatus = $derived(
    isSignedIn && accountId
      ? 'Verified'
      : !isSignedIn && desktop?.uploadKey
        ? 'Key active'
        : isSignedIn
          ? 'Link ID'
          : 'Signed out'
  );
  const uploadKeyStepReady = $derived(Boolean(desktop?.uploadKey || session.tokenHandedOff));
  const uploadKeyStepPending = $derived(Boolean(isSignedIn && !desktop?.uploadKey));
  const uploadKeyStepStatus = $derived(
    desktop?.uploadKey
      ? 'Saved'
      : session.tokenHandedOff
        ? 'Sent'
        : isSignedIn
          ? 'Not sent'
          : 'Optional'
  );
  const bridgeStepPending = $derived(
    session.connectionState === 'pairing' || session.connectionState === 'reconnecting'
  );
  const bridgeStepStatus = $derived(
    isConnected ? 'Connected' : bridgeStepPending ? 'Pairing' : 'Offline'
  );
  const discordPreviewElapsed = $derived(
    formatElapsed(desktop?.discordRpcStartedAt ?? null, nowUnixSec)
  );
  const discordPreviewButtons = $derived.by(() => {
    if (!discordRpcEnabled) return [];
    if (desktop?.discordRpcButtons && desktop.discordRpcButtons.length > 0) {
      return desktop.discordRpcButtons;
    }
    if (accountId) {
      return [
        { label: 'View Trainer Profile', url: `/profile/${accountId}` },
        { label: 'uma.moe Companion', url: '/companion' }
      ];
    }
    return [
      { label: 'uma.moe Companion', url: '/companion' },
      { label: 'Open uma.moe', url: '/' }
    ];
  });

  function toggleDiscordRpc(): void {
    if (!isConnected) return;
    const next = !discordRpcEnabled;
    session.updateDesktopSettings({ discordRpc: next });
    modeFeedback = next
      ? 'Discord Rich Presence enabled. Your active career will show on Discord.'
      : 'Discord Rich Presence paused and cleared.';
    modeFeedbackTone = 'info';
  }

  $effect(() => {
    if (!isConnected || isSignedIn || desktop?.uploadKey || silentModeActive) {
      silentConfirmLocalOnly = false;
    }
  });

  const detectedAccountCandidate = $derived(
    session.accountNotLinked?.accountId ?? session.detectedTrainerId ?? ''
  );

  const showInlineLinkCard = $derived(
    isSignedIn &&
      (!accountId ||
        Boolean(session.accountNotLinked) ||
        Boolean(
          session.detectedTrainerId && !verifiedAccountIds.includes(session.detectedTrainerId)
        ))
  );

  $effect(() => {
    if (desktop?.windowLayout) {
      selectedLayout = desktop.windowLayout;
    }
  });

  $effect(() => {
    if (desktop?.companionBrowser) {
      selectedBrowser = desktop.companionBrowser;
    }
  });

  $effect(() => {
    if (desktop) {
      screenshotLayout = desktop.screenshotLayout;
      screenshotAutoSave = desktop.screenshotAutoSave;
      screenshotShowLooped = desktop.screenshotShowLooped;
      screenshotHotkey = desktop.screenshotHotkey;
    }
  });

  async function handleTestScreenshotCopy(): Promise<void> {
    if (screenshotCopyBusy) return;
    screenshotCopyBusy = true;
    screenshotCopyNote = '';
    try {
      const res = await session.triggerScreenshotCopy();
      screenshotCopyNote = res.ok
        ? 'Copied Uma PNG to clipboard.'
        : (res.error ?? 'Could not copy Uma screenshot.');
    } finally {
      screenshotCopyBusy = false;
    }
  }

  const browserSelectOptions = $derived.by(() => {
    const defaultLabel = desktop?.defaultBrowserLabel;
    const options: { value: string; label: string; description?: string }[] = [
      {
        value: 'auto',
        label: defaultLabel ? `System default (${defaultLabel})` : 'System default'
      }
    ];
    for (const browser of desktop?.availableBrowsers ?? []) {
      options.push({
        value: browser.id,
        label: browser.label,
        description: browser.appMode ? 'App window (no tabs or URL bar)' : undefined
      });
    }
    return options;
  });

  $effect(() => {
    if (!linkAccountIdInput && detectedAccountCandidate) {
      linkAccountIdInput = detectedAccountCandidate;
    }
  });

  $effect(() => {
    if (initialEndpoint) endpoint = initialEndpoint;
    if (initialToken) token = initialToken;
    if (initialTtlMinutes) ttlMinutesText = String(initialTtlMinutes);
  });

  onDestroy(() => {
    if (verifyCooldownTimer) {
      clearInterval(verifyCooldownTimer);
      verifyCooldownTimer = null;
    }
  });

  function startVerifyCooldown(seconds = 5): void {
    if (verifyCooldownTimer) clearInterval(verifyCooldownTimer);
    verifyCooldownSeconds = seconds;
    verifyCooldownTimer = setInterval(() => {
      if (verifyCooldownSeconds <= 1) {
        verifyCooldownSeconds = 0;
        if (verifyCooldownTimer) {
          clearInterval(verifyCooldownTimer);
          verifyCooldownTimer = null;
        }
      } else {
        verifyCooldownSeconds -= 1;
      }
    }, 1000);
  }

  async function handleLinkAccount(): Promise<void> {
    const trimmed = linkAccountIdInput.trim();
    if (!/^\d{9,12}$/.test(trimmed)) {
      linkError = 'Enter a valid Trainer ID (9 to 12 digits).';
      return;
    }
    linkBusy = true;
    linkError = '';
    linkFeedback = '';
    try {
      const linked = await authRepository.linkAccount(trimmed);
      linkingAccount = linked;
      if (linked.verification_status === 'verified') {
        linkFeedback = `Trainer ID ${linked.account_id} is already verified.`;
        await onAccountVerified?.(linked.account_id);
      } else {
        linkFeedback =
          'Put the verification code in your in-game profile comment, then click Verify Comment.';
      }
    } catch (reason: unknown) {
      linkError = reason instanceof Error ? reason.message : 'Failed to start Trainer ID linking.';
    } finally {
      linkBusy = false;
    }
  }

  async function handleVerifyAccount(): Promise<void> {
    const targetId = (linkingAccount?.account_id ?? linkAccountIdInput).trim();
    if (!targetId) {
      linkError = 'Link a Trainer ID first before verifying.';
      return;
    }
    verifyBusy = true;
    linkError = '';
    linkFeedback = '';
    try {
      const result = await authRepository.verifyAccount(targetId);
      if ('account_id' in result) {
        linkingAccount = result;
        if (result.verification_status === 'verified') {
          linkFeedback = `Verified Trainer ID ${result.account_id}.`;
          await onAccountVerified?.(result.account_id);
          return;
        }
      } else if (result.status === 'verified') {
        linkFeedback = `Verified Trainer ID ${targetId}.`;
        await onAccountVerified?.(targetId);
        return;
      }
      linkError =
        'message' in result && result.message
          ? result.message
          : 'Verification comment not found yet. Wait a few seconds and try again.';
      startVerifyCooldown(5);
    } catch (reason: unknown) {
      linkError = reason instanceof Error ? reason.message : 'Verification request failed.';
      startVerifyCooldown(5);
    } finally {
      verifyBusy = false;
    }
  }

  async function handleCopyVerificationToken(code: string): Promise<void> {
    if (await copyText(code)) {
      linkFeedback = 'Verification code copied to clipboard.';
    }
  }

  async function ensureAndPushUploadKey(): Promise<boolean> {
    if (!isSignedIn) return false;
    if (desktop?.uploadKey) return true;
    keySetupBusy = true;
    keySetupError = '';
    try {
      let activeToken = companionToken;
      if (!activeToken || session.sessionUnauthorized) {
        const result = await ensureCompanionSession({
          deviceName: defaultBrowserDeviceName(),
          forceRotate: session.sessionUnauthorized
        });
        activeToken = result.session.token;
        onTokenChanged?.(activeToken);
      }
      if (activeToken && isConnected) {
        session.sendCompanionToken(activeToken);
      }
      return Boolean(activeToken);
    } catch (reason: unknown) {
      keySetupError =
        reason instanceof Error ? reason.message : 'Could not provision companion upload key.';
      return false;
    } finally {
      keySetupBusy = false;
    }
  }

  async function handleChooseCareerHelper(): Promise<void> {
    modeFeedback = '';
    if (isSignedIn && !desktop?.uploadKey) {
      await ensureAndPushUploadKey();
    }
    if (isConnected) {
      session.updateDesktopSettings({
        silentMode: false,
        setupCompleted: true,
        windowLayout: selectedLayout
      });
    }
    onOpenCareerHelper?.();
  }

  function commitSilentMode(closeWindow: boolean, localOnly = false): void {
    silentConfirmLocalOnly = false;
    if (!isConnected) {
      modeFeedbackTone = 'warning';
      modeFeedback =
        'Start the desktop companion on this PC so silent mode can be saved to the local app.';
      return;
    }
    session.updateDesktopSettings({
      silentMode: true,
      setupCompleted: true,
      closeWindow
    });
    modeFeedbackTone = 'success';
    if (localOnly) {
      modeFeedback = closeWindow
        ? 'Silent mode saved in local-only mode. Click the tray icon or visit uma.moe/companion anytime to return or add an upload key.'
        : 'Silent mode enabled in local-only mode. No companion window will open when you launch the game.';
    } else {
      modeFeedback = closeWindow
        ? 'Silent mode saved. Background uploads continue with no companion window. Click the tray icon or visit uma.moe/companion anytime to return.'
        : 'Silent mode enabled. Background uploads continue with no UI when you launch the game.';
    }
  }

  async function handleChooseSilentMode(closeWindow: boolean): Promise<void> {
    modeFeedback = '';
    if (!isConnected) {
      modeFeedbackTone = 'warning';
      modeFeedback =
        'Start the desktop companion on this PC so silent mode can be saved to the local app.';
      return;
    }
    if (isSignedIn && !desktop?.uploadKey) {
      const ok = await ensureAndPushUploadKey();
      if (!ok) return;
      commitSilentMode(silentModeActive ? true : closeWindow, false);
      return;
    }
    if (silentModeActive) {
      commitSilentMode(true, !desktop?.uploadKey);
      return;
    }
    if (!isSignedIn && !desktop?.uploadKey) {
      pendingSilentClose = closeWindow;
      silentConfirmLocalOnly = true;
      return;
    }
    commitSilentMode(closeWindow, false);
  }

  async function handleAutoPair(): Promise<void> {
    if (connecting) return;
    connecting = true;
    try {
      await session.autoPair(endpoint);
    } finally {
      connecting = false;
    }
  }

  async function handleManualConnect(): Promise<void> {
    if (connecting) return;
    connecting = true;
    try {
      const parsedTtl = Math.max(1, Math.min(1440, Number(ttlMinutesText) || 15));
      await session.connect({ endpoint, token, ttlMinutes: parsedTtl });
    } catch {
      void 0;
    } finally {
      connecting = false;
    }
  }

  async function handleHeartbeat(): Promise<void> {
    if (!accountId || heartbeatBusy) return;
    heartbeatBusy = true;
    heartbeatError = '';
    heartbeatResult = null;
    try {
      heartbeatResult = await companionRepository.heartbeat(accountId);
    } catch (reason: unknown) {
      heartbeatError = reason instanceof Error ? reason.message : 'Heartbeat request failed.';
    } finally {
      heartbeatBusy = false;
    }
  }
</script>

<div class="setup-stack">
  {#if silentModeActive}
    <Banner
      title="Silent mode is active"
      tone="info"
      reportable={false}
    >
      Background data upload runs without opening the companion window. Click the system tray icon
      or visit uma.moe/companion anytime to reopen this page.
    </Banner>
  {/if}

  {#if modeFeedback}
    <Banner
      title={modeFeedback}
      tone={modeFeedbackTone}
      reportable={false}
    />
  {/if}

  {#if keySetupError}
    <Banner
      title="Upload key error"
      tone="warning"
      reportable={false}
    >
      {keySetupError}
    </Banner>
  {/if}

  {#if session.lastError}
    <Banner
      title="Connection notice"
      tone="warning"
      reportable={false}
    >
      {session.lastError}
    </Banner>
  {/if}

  <section
    class="setup-card"
    aria-labelledby="setup-steps-heading"
  >
    <div class="setup-head">
      <h2 id="setup-steps-heading">Companion Settings</h2>
      {#if __APP_ENVIRONMENT__ !== 'production'}
        <Button
          variant="secondary"
          size="sm"
          href="/companion/alpha"
        >
          Alpha guide
        </Button>
      {/if}
    </div>

    <ol class="setup-steps">
      <li class="setup-step">
        <div>
          <div class="setup-step-head">
            <strong>Desktop app</strong>
            <span
              class="step-status"
              class:step-status--ready={isConnected}
              class:step-status--pending={bridgeStepPending}
            >
              {bridgeStepStatus}
            </span>
          </div>
          <p>
            {#if isConnected}
              Live game data connected{desktop ? ` (v${desktop.companionVersion})` : ''}.
              {#if __APP_ENVIRONMENT__ === 'beta' && desktop?.branch === 'live'}
                For the alpha, switch Umapyon to Branch &gt; Beta in the Windows tray.
              {/if}
            {:else}
              Start Companion on this PC to follow turns live.
            {/if}
          </p>
        </div>
        <Button
          variant={isConnected ? 'secondary' : 'primary'}
          size="sm"
          icon="refresh"
          loading={connecting}
          onclick={() => void handleAutoPair()}
        >
          {isConnected ? 'Reconnect' : 'Detect Companion'}
        </Button>
      </li>
      <li class="setup-step">
        <div>
          <div class="setup-step-head">
            <strong>Account</strong>
            <span
              class="step-status"
              class:step-status--ready={accountStepReady}
              class:step-status--pending={accountStepPending}
            >
              {accountStepStatus}
            </span>
          </div>
          <p>
            {#if !isSignedIn && desktop?.uploadKey}
              Sign in to view uploaded runs or linked accounts.
            {:else if !isSignedIn}
              Sign in to sync runs and veterans.
            {:else if !accountId}
              Link and verify your Trainer ID below.
            {:else}
              Trainer ID {accountId} verified.
            {/if}
          </p>
        </div>
        {#if !isSignedIn}
          <Button
            variant="secondary"
            size="sm"
            href="/login?returnTo=/companion/settings"
          >
            Sign In
          </Button>
        {/if}
      </li>
      <li class="setup-step">
        <div>
          <div class="setup-step-head">
            <strong>Upload key</strong>
            <span
              class="step-status"
              class:step-status--ready={uploadKeyStepReady}
              class:step-status--pending={uploadKeyStepPending}
            >
              {uploadKeyStepStatus}
            </span>
          </div>
          <p>
            {#if desktop?.uploadKey}
              The desktop app can upload in the background.
            {:else if session.tokenHandedOff}
              Sent to the desktop app.
            {:else if !isSignedIn}
              Available after sign-in for automatic uploads.
            {:else}
              Send a key to allow automatic uploads.
            {/if}
          </p>
        </div>
        {#if isSignedIn && !desktop?.uploadKey}
          <Button
            variant="secondary"
            size="sm"
            loading={keySetupBusy}
            onclick={() => void ensureAndPushUploadKey()}
          >
            {companionToken ? 'Send Key' : 'Create Key'}
          </Button>
        {/if}
      </li>
    </ol>
  </section>

  {#if showInlineLinkCard}
    <section
      class="setup-card"
      aria-labelledby="inline-link-trainer-heading"
    >
      <div class="setup-head">
        <h2 id="inline-link-trainer-heading">Link &amp; Verify Trainer ID</h2>
      </div>
      <p class="setup-muted">
        {#if session.accountNotLinked}
          Uploads for Trainer ID {session.accountNotLinked.accountId} are paused until it is verified
          on this account.
        {:else if detectedAccountCandidate}
          Detected Trainer ID {detectedAccountCandidate} from the live companion stream.
        {:else}
          Link and verify your Trainer ID to attribute companion uploads to your uma.moe profile.
        {/if}
      </p>

      <div class="inline-link-form">
        <div class="inline-link-input">
          <TextField
            id="inline-trainer-id"
            label="Trainer ID"
            inputmode="numeric"
            placeholder="123456789012"
            bind:value={linkAccountIdInput}
          />
        </div>
        <Button
          variant="primary"
          size="sm"
          disabled={linkBusy || verifyBusy}
          loading={linkBusy}
          onclick={() => void handleLinkAccount()}
        >
          Link Trainer ID
        </Button>
        {#if linkingAccount && linkingAccount.verification_status !== 'verified'}
          <Button
            variant="secondary"
            size="sm"
            disabled={verifyBusy || verifyCooldownSeconds > 0}
            loading={verifyBusy}
            onclick={() => void handleVerifyAccount()}
          >
            {verifyCooldownSeconds > 0 ? `Retry in ${verifyCooldownSeconds}s` : 'Verify Comment'}
          </Button>
        {/if}
      </div>

      {#if linkingAccount?.verification_token && linkingAccount.verification_status !== 'verified'}
        <div class="verify-box">
          <p class="setup-muted">
            Paste this code into your in-game Trainer Profile comment, wait a few seconds, then
            click Verify Comment.
          </p>
          <div class="setup-actions">
            <code>{linkingAccount.verification_token}</code>
            <Button
              variant="secondary"
              size="sm"
              icon="copy"
              onclick={() =>
                void handleCopyVerificationToken(linkingAccount?.verification_token ?? '')}
            >
              Copy Code
            </Button>
          </div>
        </div>
      {/if}

      {#if linkFeedback}
        <p class="setup-muted">{linkFeedback}</p>
      {/if}
      {#if linkError}
        <Banner
          title="Trainer verification"
          tone="warning"
          reportable={false}
        >
          {linkError}
        </Banner>
      {/if}
    </section>
  {/if}

  <section
    class="setup-card mode-grid"
    aria-label="Companion operating modes"
  >
    <article
      class="mode-card"
      class:mode-card--active={Boolean(desktop?.setupCompleted && !desktop.silentMode)}
    >
      <div class="mode-card-head">
        <div class="mode-card-title">
          <Icon
            name="gamepad"
            size={18}
          />
          <h3>Career Helper</h3>
        </div>
        {#if desktop?.setupCompleted && !desktop.silentMode}
          <Badge tone="success">Active</Badge>
        {/if}
      </div>

      <p class="setup-muted">View training outcomes, events and skill hints alongside the game.</p>

      <div class="mode-footer">
        <Button
          variant="secondary"
          size="sm"
          icon="gamepad"
          loading={keySetupBusy}
          onclick={() => void handleChooseCareerHelper()}
        >
          Open Career Helper
        </Button>
      </div>
    </article>

    <article
      class="mode-card"
      class:mode-card--active={silentModeActive}
    >
      <div class="mode-card-head">
        <div class="mode-card-title">
          <Icon
            name="eye-off"
            size={18}
          />
          <h3>Silent Mode</h3>
        </div>
        {#if silentModeActive}
          <Badge tone="success">Active</Badge>
        {/if}
      </div>

      <p class="setup-muted">Sync in the background. Reopen Companion from the system tray.</p>

      {#if silentConfirmLocalOnly}
        <div class="verify-box">
          <p class="setup-muted">
            {#if desktop?.localArchive}
              No cloud upload key is configured yet. Sign in or open in your browser to add a key,
              or continue in local-only mode (archives to Documents\uma-moe).
            {:else}
              No cloud upload key is configured and local archiving is off. Sign in or open in your
              browser to add a key, or continue anyway to hide the companion window.
            {/if}
          </p>
          <div
            class="silent-confirm-actions"
            class:silent-confirm-actions--three={!desktop?.capabilities.windowDocking}
          >
            <Button
              variant="primary"
              size="sm"
              href="/login?returnTo=/companion/settings"
            >
              Sign In
            </Button>
            {#if desktop?.capabilities.windowDocking}
              <Button
                variant="secondary"
                size="sm"
                icon="external"
                onclick={() => session.sendWindowAction('open_browser')}
              >
                Open in Browser
              </Button>
            {/if}
            <Button
              variant="secondary"
              size="sm"
              icon="eye-off"
              onclick={() => commitSilentMode(pendingSilentClose, true)}
            >
              Continue Local-Only
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onclick={() => (silentConfirmLocalOnly = false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      {/if}

      <div class="mode-footer">
        <Button
          variant="secondary"
          size="sm"
          icon="eye-off"
          loading={keySetupBusy}
          disabled={!isConnected}
          title={!isConnected
            ? 'Start uma.moe Companion on this PC to change desktop mode'
            : undefined}
          onclick={() => void handleChooseSilentMode(true)}
        >
          {silentModeActive ? 'Hide Window to Tray' : 'Enable & hide window'}
        </Button>
        {#if !silentModeActive && isConnected}
          <Button
            variant="ghost"
            size="sm"
            loading={keySetupBusy}
            onclick={() => void handleChooseSilentMode(false)}
          >
            Save Without Closing
          </Button>
        {/if}
      </div>
    </article>
  </section>

  <section
    class="setup-card layout-bar"
    aria-label="Companion window settings"
  >
    <div class="layout-bar-row">
      <div class="layout-bar-title">
        <Icon
          name="tune"
          size={16}
        />
        <strong>Text and opacity</strong>
      </div>
      <Button
        variant="secondary"
        size="sm"
        onclick={onAppearance}
      >
        Appearance
      </Button>
    </div>
    <div class="layout-bar-row layout-bar-row--divider">
      <div class="layout-bar-title">
        <Icon
          name="grid"
          size={16}
        />
        <strong>Career Helper</strong>
      </div>
      <Button
        variant="secondary"
        size="sm"
        onclick={onCustomizeTraining}
      >
        Customize training
      </Button>
    </div>
    <div class="layout-bar-row layout-bar-row--divider">
      <div class="layout-bar-title">
        <Icon
          name="crop"
          size={16}
        />
        <strong>Window size</strong>
      </div>
      <SegmentedControl
        label="Docked companion window size"
        compact
        options={layoutOptions}
        value={selectedLayout}
        onchange={(next) => {
          const layout = next as DesktopWindowLayout;
          selectedLayout = layout;
          if (isConnected) session.sendWindowAction(layout);
        }}
      />
    </div>

    <div class="layout-bar-row layout-bar-row--divider">
      <div class="layout-bar-title">
        <Icon
          name="compass"
          size={16}
        />
        <strong>Browser</strong>
      </div>
      <div class="browser-control-group">
        <div class="browser-select-wrap">
          <SelectField
            id="companion-browser-select"
            label="Companion browser"
            hideLabel
            options={browserSelectOptions}
            value={selectedBrowser}
            disabled={!isConnected}
            onchange={(next) => {
              selectedBrowser = next;
              if (isConnected) {
                session.updateDesktopSettings({ companionBrowser: next });
              }
            }}
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          disabled={!isConnected || silentModeActive}
          onclick={() => {
            if (isConnected) {
              session.updateDesktopSettings({
                companionBrowser: selectedBrowser,
                relaunchWindow: true
              });
            }
          }}
        >
          Reopen
        </Button>
      </div>
    </div>
  </section>

  <section
    class="setup-card layout-bar"
    aria-label="In-game Uma screenshot settings"
  >
    <div class="layout-bar-row">
      <div class="layout-bar-title">
        <Icon
          name="image"
          size={16}
        />
        <strong>Uma screenshots</strong>
      </div>
      <SegmentedControl
        label="Uma screenshot layout"
        compact
        options={screenshotLayoutOptions}
        value={screenshotLayout}
        onchange={(next) => {
          const layout = next as ScreenshotLayout;
          screenshotLayout = layout;
          if (isConnected) session.updateDesktopSettings({ screenshotLayout: layout });
        }}
      />
    </div>

    <div class="layout-bar-row layout-bar-row--divider">
      <div class="layout-bar-title">
        <Icon
          name="copy"
          size={16}
        />
        <strong>In-game hotkey</strong>
      </div>
      <div class="browser-control-group">
        <div class="browser-select-wrap">
          <SelectField
            id="companion-screenshot-hotkey"
            label="Uma screenshot hotkey"
            hideLabel
            options={screenshotHotkeyOptions}
            value={screenshotHotkey}
            disabled={!isConnected}
            onchange={(next) => {
              const hk = next as ScreenshotHotkey;
              screenshotHotkey = hk;
              if (isConnected) session.updateDesktopSettings({ screenshotHotkey: hk });
            }}
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon="copy"
          loading={screenshotCopyBusy}
          disabled={!isConnected}
          onclick={() => void handleTestScreenshotCopy()}
        >
          Copy latest
        </Button>
      </div>
    </div>

    <div class="shot-settings-checks">
      <Checkbox
        id="companion-shot-autosave"
        label="Also save PNG to Pictures\uma.moe"
        checked={screenshotAutoSave}
        disabled={!isConnected}
        onchange={(checked) => {
          screenshotAutoSave = checked;
          if (isConnected) session.updateDesktopSettings({ screenshotAutoSave: checked });
        }}
      />
      <Checkbox
        id="companion-shot-looped"
        label="Include looped sparks & grandparents"
        checked={screenshotShowLooped}
        disabled={!isConnected}
        onchange={(checked) => {
          screenshotShowLooped = checked;
          if (isConnected) session.updateDesktopSettings({ screenshotShowLooped: checked });
        }}
      />
    </div>

    {#if screenshotCopyNote}
      <p class="setup-muted shot-settings-note">{screenshotCopyNote}</p>
    {/if}
  </section>

  <Disclosure
    id="discord-rpc"
    title="Discord Rich Presence"
    icon="discord"
  >
    <div class="setup-head">
      <div class="discord-rpc-title">
        <strong>Show game activity</strong>
        {#if !discordRpcEnabled}
          <Badge tone="neutral">Paused</Badge>
        {:else if discordRpcConnected}
          <Badge tone="success">Connected</Badge>
        {:else if isConnected}
          <Badge tone="warning">Waiting for Discord</Badge>
        {/if}
      </div>
      <Button
        variant={discordRpcEnabled ? 'secondary' : 'primary'}
        size="sm"
        disabled={!isConnected}
        title={!isConnected
          ? 'Connect the desktop companion to toggle Discord Rich Presence'
          : undefined}
        onclick={toggleDiscordRpc}
      >
        {discordRpcEnabled ? 'Pause Presence' : 'Enable Presence'}
      </Button>
    </div>

    <div class="discord-rpc-grid">
      <div
        class="discord-embed-preview"
        class:is-paused={!discordRpcEnabled}
        aria-label="Discord Rich Presence preview"
      >
        <div class="discord-embed-head">
          <span class="discord-embed-header">Playing</span>
          {#if !discordRpcEnabled}
            <span class="discord-embed-tag">Paused</span>
          {:else if !discordPreviewIsLive}
            <span class="discord-embed-tag">Sample</span>
          {/if}
        </div>
        <div class="discord-embed-body">
          <div class="discord-embed-art">
            <img
              src={discordPreviewImage}
              alt={discordPreviewLargeText}
              title={discordPreviewLargeText}
              width="64"
              height="64"
            />
            {#if discordRpcEnabled && discordPreviewSmallImage}
              <img
                class="discord-embed-small-badge"
                src={discordPreviewSmallImage}
                alt={discordPreviewSmallText ?? 'Rank badge'}
                title={discordPreviewSmallText ?? undefined}
                width="24"
                height="24"
              />
            {/if}
          </div>
          <div class="discord-embed-copy">
            <strong>uma.moe</strong>
            <span
              class="discord-embed-details"
              title={discordPreviewDetails}
            >
              {discordPreviewDetails}
            </span>
            <span
              class="discord-embed-state"
              title={discordPreviewState}
            >
              {discordPreviewState}
            </span>
            {#if discordRpcEnabled}
              <span class="discord-embed-elapsed">
                <Icon
                  name="gamepad"
                  size={12}
                />
                <span>{discordPreviewElapsed}</span>
              </span>
            {/if}
          </div>
        </div>
        {#if discordPreviewButtons.length > 0}
          <div class="discord-embed-buttons">
            {#each discordPreviewButtons as btn (btn.label)}
              <a
                href={discordButtonHref(btn.url)}
                target={isExternalHref(btn.url) ? '_blank' : undefined}
                rel={isExternalHref(btn.url) ? 'noopener noreferrer' : undefined}
                class="discord-embed-btn"
              >
                {btn.label}
              </a>
            {/each}
          </div>
        {/if}
      </div>

      <div class="discord-rpc-meta">
        <p class="setup-muted">
          Show your trainee, scenario, turn and rank on Discord while the game is running.
        </p>
        <dl class="discord-rpc-spec">
          <div class="discord-spec-row">
            <dt>Portrait hover</dt>
            <dd>{discordPreviewLargeText}</dd>
          </div>
          {#if discordPreviewSmallText}
            <div class="discord-spec-row">
              <dt>Badge hover</dt>
              <dd>{discordPreviewSmallText}</dd>
            </div>
          {/if}
          {#if desktop?.discordRpcSummary}
            <div class="discord-spec-row">
              <dt>Status</dt>
              <dd>{desktop.discordRpcSummary}</dd>
            </div>
          {/if}
        </dl>
      </div>
    </div>
  </Disclosure>

  {#if desktop}
    <section
      class="setup-card"
      aria-label="Desktop companion runtime status"
    >
      <div class="setup-head">
        <h2>Desktop Status</h2>
        <div class="setup-actions">
          <Button
            variant="ghost"
            size="sm"
            icon="refresh"
            disabled={!isConnected}
            onclick={() => session.requestSnapshot()}
          >
            Request Snapshot
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onclick={() => session.disconnect()}
          >
            Disconnect
          </Button>
        </div>
      </div>

      <div class="status-tiles">
        <StatTile
          label="Game"
          value={desktop.gameRunning ? 'Running' : desktop.gameDetected ? 'Detected' : 'Not found'}
          detail={desktop.gameEdition ?? 'Waiting for Steam or DMM'}
          tone={desktop.gameRunning ? 'success' : 'neutral'}
          compact
        />
        <StatTile
          label="Plugin"
          value={desktop.pluginConnected ? 'Connected' : 'Standby'}
          detail={desktop.hookLabel || 'Hook ready'}
          tone={desktop.pluginConnected ? 'success' : 'neutral'}
          compact
        />
        <StatTile
          label="Uploads"
          value={desktop.uploadKey ? 'Desktop Direct' : 'Key Needed'}
          detail={desktop.uploadLabel || 'Background ingest'}
          tone={desktop.uploadKey ? 'success' : 'warning'}
          compact
        />
        <StatTile
          label="Mode"
          value={desktop.silentMode ? 'Silent' : 'Career UI'}
          detail={`Layout: ${formatDesktopWindowLayout(desktop.windowLayout)}`}
          tone="accent"
          compact
        />
      </div>

      <Checkbox
        id="desktop-open-on-game-start"
        label="Open companion window when Uma Musume starts"
        description="Ignored while Silent Mode is enabled."
        variant="field"
        checked={desktop.openOnGameStart}
        disabled={desktop.silentMode}
        onchange={(checked) => session.updateDesktopSettings({ openOnGameStart: checked })}
      />
    </section>
  {/if}

  <CompanionIntegrationsBar {accountId} />

  <Disclosure
    id="companion-sessions-disclosure"
    title="Sessions & keys"
    description="Manage scoped upload keys"
    icon="lock"
  >
    <CompanionSessionsPanel
      {isSignedIn}
      sessionUnauthorized={session.sessionUnauthorized}
      {onTokenChanged}
    />
  </Disclosure>

  <Disclosure
    id="companion-diagnostics-disclosure"
    title="Manual pairing & diagnostics"
    description={`${session.envelopes.length} recent envelopes`}
    icon="monitor-heart"
  >
    <div class="diag-grid">
      <section class="setup-card">
        <h3>Manual Pairing &amp; Fallback</h3>
        <div class="diag-fields">
          <TextField
            id="ws-endpoint"
            label="Loopback WebSocket endpoint"
            bind:value={endpoint}
            placeholder="ws://127.0.0.1:42420/ws"
          />
          <TextField
            id="ws-token"
            label="Short-lived pairing token"
            bind:value={token}
            placeholder="Pairing code from tray menu"
          />
          <TextField
            id="ws-ttl"
            label="Pairing TTL (minutes)"
            type="number"
            min={1}
            max={1440}
            bind:value={ttlMinutesText}
          />
        </div>

        <div class="setup-actions">
          <Button
            variant="secondary"
            size="sm"
            loading={connecting}
            onclick={() => void handleManualConnect()}
          >
            Manual Connect
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onclick={() => session.useCloudFallback()}
          >
            Cloud Fallback
          </Button>
          <Button
            variant="secondary"
            size="sm"
            loading={heartbeatBusy}
            disabled={!accountId}
            onclick={() => void handleHeartbeat()}
          >
            Test Heartbeat
          </Button>
        </div>

        <p class="setup-muted">
          {#if session.desktopHandlesUploads}
            Browser auto-forwarder paused because the desktop companion uploads directly.
          {:else}
            Browser forwarder: {session.syncUploadedCount} uploaded, {session.syncPendingCount}
            queued, {session.syncFailedCount} failed.
          {/if}
        </p>

        {#if !session.desktopHandlesUploads}
          <div class="setup-actions">
            <Button
              variant="ghost"
              size="sm"
              onclick={() => session.setAutoSyncEnabled(!session.autoSyncEnabled)}
            >
              {session.autoSyncEnabled ? 'Browser Auto-Sync: On' : 'Browser Auto-Sync: Off'}
            </Button>
            {#if session.activeRun}
              <Button
                variant="ghost"
                size="sm"
                onclick={() => session.finalizeActiveRun()}
              >
                Finalize Active Run
              </Button>
            {/if}
          </div>
        {/if}

        {#if heartbeatError}
          <Banner
            title="Heartbeat failed"
            tone="danger"
            reportable={false}
          >
            {heartbeatError}
          </Banner>
        {/if}
        {#if heartbeatResult}
          <pre class="companion-pre">{JSON.stringify(heartbeatResult, null, 2)}</pre>
        {/if}
      </section>

      <section class="setup-card">
        <div class="setup-head">
          <h3>Live Stream ({session.envelopes.length})</h3>
          <Button
            variant="ghost"
            size="sm"
            disabled={!session.envelopes.length}
            onclick={() => session.clearLog()}
          >
            Clear
          </Button>
        </div>

        {#if !session.envelopes.length}
          <p class="setup-muted">
            No envelopes received yet. Last event: {session.lastEventAt ?? '-'}.
          </p>
        {:else}
          <div class="companion-log">
            {#each session.envelopes as envelope (`${envelope.messageId}-${envelope.sequence}`)}
              <div class="companion-log-item">
                <div class="companion-log-meta">
                  <span>{envelope.type} ({envelope.mode})</span>
                  <span>
                    seq {envelope.sequence}, {envelope.byteSize >= 1024
                      ? `${(envelope.byteSize / 1024).toFixed(1)} KB`
                      : `${envelope.byteSize} B`}
                  </span>
                </div>
                <pre class="companion-pre">{envelope.preview}</pre>
              </div>
            {/each}
          </div>
        {/if}
      </section>
    </div>
  </Disclosure>
</div>

<style>
  @import './companion-setup.css';
</style>
