<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import Badge from '@/components/Badge.svelte';
  import Button from '@/components/controls/Button.svelte';
  import Checkbox from '@/components/controls/Checkbox.svelte';
  import SegmentedControl from '@/components/controls/SegmentedControl.svelte';
  import TextField from '@/components/controls/TextField.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import StatTile from '@/components/game/StatTile.svelte';
  import Icon from '@/components/Icon.svelte';
  import Disclosure from '@/components/overlays/Disclosure.svelte';
  import { copyText } from '@/lib/clipboard';
  import { umaPortrait } from '@/lib/game-assets/art-links';
  import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
  import { scenarioLabel } from '@/lib/game-data/scenarios';
  import { authRepository } from '@/services/auth/auth-repository';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import { CompanionBridgeSession, DEFAULT_COMPANION_WS_ENDPOINT } from './companion-bridge.svelte';
  import { formatDesktopWindowLayout, type DesktopWindowLayout } from './companion-live-state';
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
  let heartbeatBusy = $state(false);
  let heartbeatError = $state('');
  let heartbeatResult = $state<HeartbeatResponse | null>(null);

  const layoutOptions = [
    { value: 'career-slot', label: 'Career Slot', short: 'Slot' },
    { value: 'beside-game', label: 'Side-by-Side', short: 'Tile' },
    { value: 'right-half', label: '1/2', short: '1/2' },
    { value: 'right-third', label: '1/3', short: '1/3' },
    { value: 'full', label: 'Full', short: 'Full' }
  ];

  let characters = $state.raw<ReadonlyMap<number, CharacterData>>(new Map());

  onMount(() => {
    let active = true;
    void loadCharacters()
      .then((map) => {
        if (active) characters = map;
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  });

  const isConnected = $derived(session.connectionState === 'connected');
  const desktop = $derived(session.desktopStatus);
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
      ? 'Discord Rich Presence paused'
      : (desktop?.discordRpcDetails ??
          (liveTraineeLabel
            ? `Training ${liveTraineeLabel}${liveScenarioText ? ` · ${liveScenarioText}` : ''}`
            : 'Training Oguri Cap · Grandmasters'))
  );
  const discordPreviewState = $derived(
    !discordRpcEnabled
      ? 'Cleared on Discord until re-enabled'
      : (desktop?.discordRpcState ??
          (session.livePacket || session.liveTurn
            ? `Turn ${session.livePacket?.turn ?? session.liveTurn?.turn}/78 · Live Career`
            : 'Turn 42/78 · 19,840 (UG) · 5-Stat 4,310'))
  );
  const discordPreviewImage = $derived(
    !discordRpcEnabled
      ? '/logo.webp'
      : (desktop?.discordRpcImage ?? umaPortrait(liveCardId ?? 100601))
  );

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
      /* session.lastError holds the validation or transport failure. */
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
      <div class="setup-heading-copy">
        <h2 id="setup-steps-heading">Quick Setup</h2>
        <span class="setup-head-sub">
          Pair desktop bridge, link trainer, and choose window mode
        </span>
      </div>
      <div class="setup-actions">
        <Button
          variant="ghost"
          size="sm"
          icon="refresh"
          loading={connecting}
          onclick={() => void handleAutoPair()}
        >
          {isConnected ? 'Reconnect' : 'Detect Companion'}
        </Button>
      </div>
    </div>

    <ol class="setup-steps">
      <li class="setup-step">
        <div class="setup-step-head">
          <strong>1. Account</strong>
          <span
            class="step-dot"
            class:step-dot--ready={Boolean((isSignedIn && accountId) || desktop?.uploadKey)}
            class:step-dot--pending={Boolean(isSignedIn && !accountId && !desktop?.uploadKey)}
          ></span>
        </div>
        <p>
          {#if !isSignedIn && desktop?.uploadKey}
            Desktop upload key is active. Sign in here only to view runs or manage linked accounts.
          {:else if !isSignedIn}
            Sign in on uma.moe to enable automatic run and veteran uploads.
          {:else if !accountId}
            Link and verify your Trainer ID below.
          {:else}
            Verified Trainer ID {accountId}.
          {/if}
        </p>
        {#if !isSignedIn}
          <div class="setup-step-actions">
            <Button
              variant={desktop?.uploadKey ? 'secondary' : 'primary'}
              size="sm"
              href="/login?returnTo=/companion"
            >
              Sign In
            </Button>
          </div>
        {/if}
      </li>

      <li class="setup-step">
        <div class="setup-step-head">
          <strong>2. Upload Key</strong>
          <span
            class="step-dot"
            class:step-dot--ready={Boolean(desktop?.uploadKey || session.tokenHandedOff)}
            class:step-dot--pending={isSignedIn && !desktop?.uploadKey}
          ></span>
        </div>
        <p>
          {#if desktop?.uploadKey}
            Desktop app holds your upload key and syncs directly in the background.
          {:else if session.tokenHandedOff}
            Upload key sent to desktop companion.
          {:else if !isSignedIn}
            Sign in first so this page can send an upload key to the companion app.
          {:else}
            Send a scoped upload key automatically so background and silent uploads work with no
            manual paste.
          {/if}
        </p>
        {#if isSignedIn && !desktop?.uploadKey}
          <div class="setup-step-actions">
            <Button
              variant="secondary"
              size="sm"
              loading={keySetupBusy}
              onclick={() => void ensureAndPushUploadKey()}
            >
              {companionToken ? 'Send Key to App' : 'Create & Send Key'}
            </Button>
          </div>
        {/if}
      </li>

      <li class="setup-step">
        <div class="setup-step-head">
          <strong>3. Desktop Bridge</strong>
          <span
            class="step-dot"
            class:step-dot--ready={isConnected}
            class:step-dot--pending={session.connectionState === 'pairing' ||
              session.connectionState === 'reconnecting'}
          ></span>
        </div>
        <p>
          {#if isConnected}
            Connected to uma.moe Companion {desktop ? `v${desktop.companionVersion}` : ''}.
          {:else}
            Waiting for local companion app on 127.0.0.1:42420.
          {/if}
        </p>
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

  <div
    class="mode-grid"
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
            size={20}
          />
          <h3>Career Helper</h3>
        </div>
        {#if desktop?.setupCompleted && !desktop.silentMode}
          <Badge tone="accent">Active</Badge>
        {:else}
          <Badge tone="neutral">Recommended</Badge>
        {/if}
      </div>

      <p class="setup-muted">
        Docked live companion beside the game with UmaLauncher training metrics and UmaLadder pace
        scoring.
      </p>

      <ul class="mode-points">
        <li>5-facility matrix with overcap gains, fail %, useful bond, and EV score</li>
        <li>Support deck bond meters, race countdowns, and scenario trackers</li>
        <li>One-click handoff to Build Optimizer, Race Simulator, and GameTora</li>
      </ul>

      <div class="mode-layout-row">
        <span>Window size</span>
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

      <div class="mode-footer">
        <Button
          variant="primary"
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
            size={20}
          />
          <h3>Silent Mode</h3>
        </div>
        {#if silentModeActive}
          <Badge tone="success">Active</Badge>
        {:else}
          <Badge tone="neutral">Upload Only</Badge>
        {/if}
      </div>

      <p class="setup-muted">
        Zero companion UI and no window popup when playing. Data uploads quietly in the background.
      </p>

      <ul class="mode-points">
        <li>Automatic veterans, career runs, CM results, and profile sync</li>
        <li>No companion window opens on startup or when launching Uma Musume</li>
        <li>Reopen anytime from the system tray icon or uma.moe/companion</li>
      </ul>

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
              href="/login?returnTo=/companion"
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
          variant={silentModeActive ? 'secondary' : 'primary'}
          size="sm"
          icon="eye-off"
          loading={keySetupBusy}
          disabled={!isConnected}
          title={!isConnected
            ? 'Start uma.moe Companion on this PC to change desktop mode'
            : undefined}
          onclick={() => void handleChooseSilentMode(true)}
        >
          {silentModeActive ? 'Hide Window to Tray' : 'Enable Silent Mode & Hide'}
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
  </div>

  <section
    class="setup-card discord-rpc-card"
    aria-labelledby="discord-rpc-heading"
  >
    <div class="setup-head">
      <div class="discord-rpc-title">
        <Icon
          name="discord"
          size={18}
        />
        <h2 id="discord-rpc-heading">Discord "Now Playing" Rich Presence</h2>
        <Badge tone={!discordRpcEnabled ? 'neutral' : discordRpcConnected ? 'success' : 'warning'}>
          {!discordRpcEnabled
            ? 'Paused'
            : discordRpcConnected
              ? 'Live in Discord'
              : isConnected
                ? 'Waiting for Discord / Game'
                : 'Desktop App Required'}
        </Badge>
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
        aria-label="Discord Now Playing live preview"
      >
        <div class="discord-embed-kicker">
          {!discordRpcEnabled
            ? 'PRESENCE PAUSED'
            : discordPreviewIsLive
              ? 'PLAYING A GAME'
              : 'PLAYING A GAME · SAMPLE PREVIEW'}
        </div>
        <div class="discord-embed-body">
          <div class="discord-embed-art">
            <img
              src={discordPreviewImage}
              alt="Active trainee portrait"
              width="64"
              height="64"
            />
            <img
              class="discord-embed-small-badge"
              src="/logo.webp"
              alt="uma.moe"
              width="22"
              height="22"
            />
          </div>
          <div class="discord-embed-copy">
            <strong>uma.moe</strong>
            <span>{discordPreviewDetails}</span>
            <span>{discordPreviewState}</span>
            <small>Elapsed timer updates live per turn</small>
          </div>
        </div>
        <div class="discord-embed-buttons">
          <a
            href={accountId ? `/profile/${accountId}` : '/companion'}
            class="discord-embed-btn"
          >
            {accountId ? 'View Trainer Profile' : 'uma.moe Companion'}
          </a>
        </div>
      </div>

      <div class="discord-rpc-meta">
        <p class="setup-muted">
          Automatically displays your current trainee portrait, scenario, turn progress, estimated
          rating grade, 5-stat sum, and elapsed timer directly on your Discord profile while
          Umamusume is running.
        </p>
        <ul class="discord-rpc-bullets">
          <li>Connects locally via Discord desktop IPC with zero tokens or OAuth permissions.</li>
          <li>
            Automatically switches to menus when idle and clears immediately when the game closes.
          </li>
          <li>Also toggleable anytime from the system tray menu.</li>
        </ul>
      </div>
    </div>
  </section>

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
    title="Companion Sessions & Device Tokens"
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
    title="Manual Pairing & Bridge Diagnostics"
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
