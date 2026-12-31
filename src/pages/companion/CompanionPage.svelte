<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import Button from '@/components/controls/Button.svelte';
  import Banner from '@/components/feedback/Banner.svelte';
  import PageFrame from '@/layouts/PageFrame.svelte';
  import { verifiedTrainerOptions } from '@/lib/profile/trainer-name';
  import { router } from '@/routes/router';
  import { authRepository } from '@/services/auth/auth-repository';
  import { authReady, authUser, recordsAccess } from '@/services/auth/auth-state';
  import type { LinkedAccount } from '@/services/auth/auth-types';
  import { theme, toggleTheme } from '@/stores/theme';
  import CareerHelperPanel from './career/CareerHelperPanel.svelte';
  import CareerPlannerPanel from './career/CareerPlannerPanel.svelte';
  import AppearanceDialog from './appearance/AppearanceDialog.svelte';
  import {
    loadCompanionText,
    saveCompanionText,
    TEXT_WEIGHT_STYLES,
    type CompanionText
  } from './appearance/appearance';
  import { groupStats, splitStats } from './career/display/training-grid';
  import type { TrainingBlock } from './career/display/training-layout';
  import {
    readEditorTab,
    type EditorTab,
    type LayoutEditSource
  } from './career/display/editor-tabs';
  import { LayoutHistory } from './career/display/layout-history.svelte';
  import LayoutsEditor from './career/display/LayoutsEditor.svelte';
  import HudPalette from './career/display/HudPalette.svelte';
  import HudSidebar from './career/display/HudSidebar.svelte';
  import BlockInspector from './career/display/BlockInspector.svelte';
  import { HudCanvas, setHudCanvas } from './career/display/hud-canvas.svelte';
  import { hudScaleFactor } from './career/display/hud-look';
  import LookEditor from './career/display/LookEditor.svelte';
  import { isWidgetId, type HudWidget, type WidgetId } from './career/widgets/widget';
  import {
    loadTrainingDisplay,
    readTrainingDisplay,
    withLayoutFit,
    saveTrainingDisplay,
    updateWidgets,
    type TrainingDisplay
  } from './career/display/training-display';
  import { connectCareerSelection, type SelectionStatus } from './career/sync/selection-sync';
  import type { SetupStepId, SetupUmaRecord } from './career/setup/setup-library';
  import { CompanionBridgeSession, DEFAULT_COMPANION_WS_ENDPOINT } from './companion-bridge.svelte';
  import { inspectLiveCareerPresence } from './companion-career-session';
  import type { DesktopWindowAction } from './companion-live-state';
  import {
    isCompanionPipMode,
    isDocumentPipSupported,
    openCompanionPipWindow
  } from './companion-pip';
  import {
    chooseCompanionStageLayout,
    COMPANION_DESIGN_WIDTH,
    computeCompanionStageGeometry,
    createStageHeightStabilizer,
    createViewportWidthStabilizer
  } from './companion-scale';
  import {
    applyCompanionRailSide,
    clearCompanionRailSide,
    railSideFromWindowLayout,
    readStoredCompanionRailSide
  } from './companion-rail-sync';
  import { readStoredCompanionSession } from './companion-sessions';
  import TrainerLinks from './connection/TrainerLinks.svelte';
  import { UmapyonConnection } from './connection/umapyon-connection.svelte';
  import UmapyonNotice from './connection/UmapyonNotice.svelte';
  import UploadHealthNotice from './connection/UploadHealthNotice.svelte';
  import CompanionBridgePanel from './CompanionBridgePanel.svelte';
  import CompanionSidebar from './CompanionSidebar.svelte';
  import { umapyonBridge } from '@/services/umapyon/umapyon-bridge';
  import { umapyonTitleBar, type UmapyonCommand } from '@/services/umapyon/umapyon-title-bar';
  import { ConnectedPcs } from './connected-pcs.svelte';
  import {
    companionStatus,
    companionTabs,
    shortTabLabel,
    type CompanionTab
  } from './companion-navigation';
  import CompanionRacesPanel from './races/CompanionRacesPanel.svelte';
  import CompanionRunsPanel from './CompanionRunsPanel.svelte';
  import CompanionSyncPanel from './CompanionSyncPanel.svelte';
  import { runOneShotHeadlessScreenshot } from './screenshot-worker';
  import { isUmapyonWebview } from '@/services/umapyon/umapyon-webview';

  function initialTabFromUrl(
    pathname: string,
    search: string
  ): {
    tab: CompanionTab;
    explicit: boolean;
  } {
    const params = new URLSearchParams(search);
    if (params.get('setup') === '1') return { tab: 'settings', explicit: true };
    if (pathname === '/companion/career') return { tab: 'career', explicit: true };
    if (pathname === '/companion/setup') return { tab: 'setup', explicit: true };
    if (pathname === '/companion/planner') return { tab: 'setup', explicit: true };
    if (pathname === '/companion/settings') return { tab: 'settings', explicit: true };
    if (pathname === '/companion/races') return { tab: 'races', explicit: true };
    if (pathname === '/companion/runs') return { tab: 'runs', explicit: true };
    if (pathname === '/companion/sync') return { tab: 'sync', explicit: true };
    return { tab: 'career', explicit: false };
  }

  const initialSearch = typeof window !== 'undefined' ? window.location.search : '';
  const isPipWindow = isCompanionPipMode(initialSearch);
  // Umapyon has always-on-top for this, and its script does not reach the floating page's frame.
  const canFloat =
    typeof window !== 'undefined' &&
    !isPipWindow &&
    !isUmapyonWebview() &&
    isDocumentPipSupported();

  const openUmapyonSettings = umapyonBridge()?.openSettings;

  const requestedRoute =
    typeof window !== 'undefined'
      ? initialTabFromUrl(window.location.pathname, initialSearch)
      : { tab: 'settings' as CompanionTab, explicit: false };
  const initialRoute =
    openUmapyonSettings && requestedRoute.tab === 'settings'
      ? { tab: 'career' as CompanionTab, explicit: false }
      : requestedRoute;

  let activeTab = $state<CompanionTab>(initialRoute.tab);
  let setupDraft = $state.raw<SetupUmaRecord | null>(null);
  let setupStep = $state<SetupStepId | null>(null);
  let userSelectedTab = $state(initialRoute.explicit);
  let autoJumpedToCareer = $state(false);
  let verifiedAccounts = $state<LinkedAccount[]>([]);
  let selectedAccountId = $state('');
  let accountsLoaded = $state(false);
  let accountsError = $state('');
  let careerSync = $state.raw<ReturnType<typeof connectCareerSelection>>();
  let selectionStatus = $state<SelectionStatus>({ kind: 'ready' });
  let companionToken = $state<string | null>(readStoredCompanionSession()?.token ?? null);
  const connectedPcs = new ConnectedPcs((token) => (companionToken = token));

  let initialEndpoint = $state(DEFAULT_COMPANION_WS_ENDPOINT);
  let initialToken = $state('');
  let initialTtlMinutes = $state(15);

  let viewportEl = $state<HTMLDivElement>();
  let stageEl = $state<HTMLElement>();
  let windowHeight = $state(1000);
  let availWidth = $state(COMPANION_DESIGN_WIDTH);
  let availHeight = $state(1000);
  let stageNaturalHeight = $state(900);
  let careerCockpitActive = $state(false);
  let appearanceOpen = $state(false);
  let appearance = $state.raw(loadCompanionText());
  let appearanceSaveFailed = $state(false);
  let trainingDisplay = $state.raw(loadTrainingDisplay());
  let editingHeights = $state<TrainingDisplay['fitHeights']>({});
  let editingLayout = $state(false);
  let previewingLayout = $state(false);
  let displayDraft = $state<TrainingDisplay | null>(null);
  let editorTab = $state<EditorTab>('widgets');
  let editSource = $state.raw<LayoutEditSource | null>(null);
  let selectedBlock = $state<TrainingBlock>();
  let editorSide = $state<'left' | 'right'>('left');
  let editOnOpen = $state(false);
  let widgetToEdit = $state<WidgetId>();
  let displaySaveFailed = $state(false);
  let careerEndView = $state<'reroll' | 'finish' | null>(null);
  let pipOpening = $state(false);
  let pipFloating = $state(false);
  let pipError = $state('');
  let pipHandle: { close: () => void } | null = null;
  let pageUnmounted = false;

  const layoutHistory = new LayoutHistory();
  const canvas = new HudCanvas();
  setHudCanvas(canvas);
  const session = new CompanionBridgeSession();
  const umapyon = new UmapyonConnection(session);
  const heightStabilizer = createStageHeightStabilizer(900);
  const widthStabilizer = createViewportWidthStabilizer(COMPANION_DESIGN_WIDTH);
  const weightStyle = $derived(TEXT_WEIGHT_STYLES[appearance.weight]);
  const windowOpacity = $derived(
    session.connectionState === 'connected' ? (session.desktopStatus?.windowOpacity ?? null) : null
  );

  const unlinkedTrainerId = $derived.by(() => {
    const seen = session.detectedTrainerId;
    const isLinked = verifiedAccounts.some((account) => account.account_id === seen);

    return seen && !isLinked ? seen : null;
  });

  function changeAppearance(next: CompanionText) {
    if (appearance.size !== next.size) heightStabilizer.reset();

    appearance = next;
    appearanceSaveFailed = !saveCompanionText(next);
  }

  function changeHudScale(scale: number) {
    if (displayDraft) {
      displayDraft = {
        ...displayDraft,
        look: { ...displayDraft.look, scale }
      };
      return;
    }

    const next: TrainingDisplay = {
      ...trainingDisplay,
      look: { ...trainingDisplay.look, scale }
    };
    trainingDisplay = next;
    displaySaveFailed = !saveTrainingDisplay(next);
  }

  function saveDisplay(next: TrainingDisplay) {
    if (next !== trainingDisplay) {
      heightStabilizer.reset();
    }

    trainingDisplay = next;
    displaySaveFailed = !saveTrainingDisplay(next);
    closeLayout();
  }

  function closeLayout() {
    editingLayout = false;
    previewingLayout = false;
    displayDraft = null;
    editSource = null;
    selectedBlock = undefined;
  }

  function editLayout(source: LayoutEditSource) {
    editingHeights = {
      ...trainingDisplay.fitHeights,
      [stageLayout]: layoutFitHeight ?? stageNaturalHeight
    };
    displayDraft = readTrainingDisplay(trainingDisplay);
    layoutHistory.start(JSON.stringify(displayDraft));
    editSource = source;
    editorTab = 'widgets';
    widgetToEdit = undefined;
    editOnOpen = false;
    editingLayout = true;
  }

  function saveLayout() {
    if (displayDraft) saveDisplay(readTrainingDisplay(displayDraft));
  }

  function updateLayout(next: TrainingDisplay) {
    if (!displayDraft) {
      saveDisplay(next);
      return;
    }

    displayDraft = withLayoutFit(next, stageLayout, layoutFitHeight ?? stageNaturalHeight);
  }

  function selectBlock(block: TrainingBlock | undefined) {
    selectedBlock = block;
    if (!block) editorTab = 'widgets';
  }

  function arrangeStats(apart: boolean) {
    const grid = displayDraft?.grids[stageLayout];
    const placed = canvas.surface?.placed ?? [];
    if (!displayDraft) return;

    const current = { ...grid };
    for (const block of placed) {
      const rect = canvas.surface?.rect(block);
      if (rect) current[block] = { ...current[block], ...rect };
    }

    const next = {
      ...displayDraft.grids,
      [stageLayout]: apart ? splitStats(current, stageLayout) : groupStats(current)
    };
    updateLayout({ ...displayDraft, grids: next });
  }

  function openLayoutEditor() {
    editOnOpen = true;
    if (!hasLiveCareer) {
      // The sample turn gives the editor something to arrange.
      const url = new URL(window.location.href);
      url.searchParams.set('sample', '1');
      window.history.replaceState(null, '', url);
    }

    selectTab('career');
  }

  function restoreStep(step: string | undefined) {
    if (step !== undefined) displayDraft = readTrainingDisplay(JSON.parse(step));
  }

  function undoLayout() {
    if (displayDraft) restoreStep(layoutHistory.undo(JSON.stringify(displayDraft)));
  }

  function redoLayout() {
    restoreStep(layoutHistory.redo());
  }

  function handleEditorKeys(event: KeyboardEvent) {
    if (!editingLayout || event.defaultPrevented) return;
    if (document.querySelector('dialog[open], :popover-open')) return;

    if (event.key === 'Escape' && previewingLayout) {
      event.preventDefault();
      previewingLayout = false;
      return;
    }

    const typing =
      event.target instanceof Element &&
      event.target.closest('input:not([type]), input[type="text"]');
    if (typing || !(event.ctrlKey || event.metaKey)) return;

    const key = event.key.toLowerCase();
    if (key === 'z' && !event.shiftKey) undoLayout();
    else if (key === 'y' || key === 'z') redoLayout();
    else return;

    event.preventDefault();
  }

  function escapeLayout() {
    if (selectedBlock) selectBlock(undefined);
    else if (displayDraft && !layoutHistory.changed(JSON.stringify(displayDraft))) closeLayout();
  }

  function applyWidgets(widgets: HudWidget[]) {
    if (displayDraft) updateLayout(updateWidgets(displayDraft, widgets));
  }

  $effect(() => {
    if (!editingLayout) return;
    if (activeTab === 'career' && careerCockpitActive && careerEndView === null) return;

    closeLayout();
  });

  $effect(() => {
    if (!editingLayout || !displayDraft) return;

    // Dragging a slider or a color ends as one step.
    const step = JSON.stringify(displayDraft);
    const timer = setTimeout(() => layoutHistory.record(step), 300);
    return () => clearTimeout(timer);
  });

  const liveCareerPresence = $derived(inspectLiveCareerPresence(session));
  const hasLiveCareer = $derived(liveCareerPresence.hasActivity);
  const liveTurnNumber = $derived(liveCareerPresence.turnNumber);
  const fitViewportHeight = $derived(
    activeTab === 'career' && (careerEndView !== null || hasLiveCareer || careerCockpitActive)
  );
  const stageLayout = $derived(
    chooseCompanionStageLayout(availWidth, windowHeight, fitViewportHeight, appearance.size)
  );
  const fillsWindow = $derived(fitViewportHeight && careerEndView === 'finish');
  const layoutFitHeight = $derived.by(() => {
    if (!careerCockpitActive || careerEndView !== null) return undefined;
    if (editingLayout) return editingHeights[stageLayout];

    return trainingDisplay.fitHeights[stageLayout];
  });

  const activeDisplay = $derived(displayDraft ?? trainingDisplay);
  const hudScale = $derived(hudScaleFactor(activeDisplay.look.scale));

  const stageGeometry = $derived(
    computeCompanionStageGeometry({
      availWidth,
      availHeight,
      layout: stageLayout,
      naturalHeight: fillsWindow ? undefined : (layoutFitHeight ?? stageNaturalHeight) + 2,
      userScale: hudScale
    })
  );
  const railSide = $derived(railSideFromWindowLayout(session.desktopStatus?.windowLayout));

  // The Companion has its own sidebar, so the one of the site makes room for it.
  $effect.pre(() => {
    if (pipFloating) return;

    document.documentElement.dataset.companionSidebar = 'own';
    return () => {
      delete document.documentElement.dataset.companionSidebar;
    };
  });

  let FeedbackDialog =
    $state<typeof import('@/components/feedback/SuggestionDialog.svelte').default>();
  let feedbackOpen = $state(false);

  async function openFeedback(): Promise<void> {
    try {
      FeedbackDialog ??= (await import('@/components/feedback/SuggestionDialog.svelte')).default;
      feedbackOpen = true;
    } catch (error: unknown) {
      console.warn('Feedback could not be loaded. Opening it again will retry.', error);
    }
  }

  const recordsTab = $derived(activeTab === 'runs' || activeTab === 'sync');
  const stageWidth = $derived(stageGeometry.stageWidth);
  const stageScale = $derived(fitViewportHeight ? stageGeometry.scale : 1);

  // A part that went back into its panel or a hidden block has no settings to show.
  $effect(() => {
    if (selectedBlock && isWidgetId(selectedBlock)) {
      const id = selectedBlock;
      if (!displayDraft?.widgets.some((widget) => widget.id === id && widget.visible)) {
        selectBlock(undefined);
      }
    }
  });

  $effect(() => {
    const target = selectedBlock;
    previewingLayout;
    const viewport = viewportEl;
    const stage = stageEl;
    if (!editingLayout || !target || !viewport || !stage) return;

    const frame = requestAnimationFrame(() => {
      const panel = stage.querySelector<HTMLElement>(`[data-training-block="${target}"]`);
      if (!panel) return;

      const bounds = viewport.getBoundingClientRect();
      const top = bounds.top + 32;
      const rect = panel.getBoundingClientRect();
      if (rect.top >= bounds.top && rect.bottom <= bounds.bottom) return;

      const space = Math.max(0, bounds.bottom - top - rect.height);
      viewport.scrollTop += rect.top - top - space / 2;
    });

    return () => cancelAnimationFrame(frame);
  });

  const pageTitle = $derived.by(() => {
    switch (activeTab) {
      case 'career':
        return 'Career Helper - Companion - uma.moe';
      case 'setup':
        return 'Setup - Companion - uma.moe';
      case 'settings':
        return 'Settings - Companion - uma.moe';
      case 'races':
        return 'Races - Companion - uma.moe';
      case 'runs':
        return 'Runs - Companion - uma.moe';
      case 'sync':
        return 'Sync - Companion - uma.moe';
    }
  });

  function currentWindowKey(): string {
    if (typeof window === 'undefined') return '0x0';
    return `${window.innerWidth}x${window.innerHeight}`;
  }

  function measureViewport(): void {
    const winW = typeof window !== 'undefined' ? window.innerWidth : 0;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 0;
    const winKey = `${winW}x${winH}`;
    const rawW =
      viewportEl && viewportEl.clientWidth > 0
        ? viewportEl.clientWidth
        : winW > 0
          ? Math.max(320, winW - 52)
          : availWidth;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const nextW = widthStabilizer.reconcile(rawW, now, winKey);
    if (nextW !== availWidth) {
      availWidth = nextW;
    }
    const nextH =
      viewportEl && viewportEl.clientHeight > 0 && fitViewportHeight
        ? viewportEl.clientHeight
        : winH > 0
          ? winH
          : availHeight;
    if (nextH !== availHeight) {
      availHeight = nextH;
    }
  }

  function measureStage(): void {
    if (!stageEl || stageEl.offsetHeight <= 0) return;
    if (stageEl.dataset.stageLayout !== stageLayout) return;
    if (editingLayout && editingHeights[stageLayout] !== undefined) return;

    let overlayHeight = 0;
    const overlays = stageEl.querySelectorAll<HTMLElement>('[data-companion-overlay]');
    for (const overlay of overlays) {
      const parent = overlay.parentElement;
      const gap = parent ? parseFloat(getComputedStyle(parent).rowGap) || 0 : 0;
      overlayHeight += overlay.offsetHeight + gap;
    }

    // On the first switch to the other layout, measure it once before its panels move.
    if (editingLayout) {
      const toolbar = stageEl.querySelector<HTMLElement>('.layout-toolbar');
      editingHeights[stageLayout] = Math.max(
        480,
        stageEl.offsetHeight - overlayHeight - (toolbar?.offsetHeight ?? 0)
      );
      return;
    }

    const next = Math.max(480, stageEl.offsetHeight - overlayHeight);
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const contextKey = `${currentWindowKey()}|${stageLayout}|${activeTab}|${fitViewportHeight ? 1 : 0}|${careerEndView ?? 'turn'}`;
    const stabilized = heightStabilizer.reconcile(next, now, contextKey);
    if (stabilized !== stageNaturalHeight) {
      stageNaturalHeight = stabilized;
    }
  }

  onMount(() => {
    const search = typeof window !== 'undefined' ? window.location.search : '';
    void runOneShotHeadlessScreenshot(search);
    const initialPairing = session.activate(search);
    if (initialPairing) {
      initialEndpoint = initialPairing.endpoint;
      initialToken = initialPairing.token;
      initialTtlMinutes = initialPairing.ttlMinutes;
    }

    measureViewport();
    measureStage();

    const handleWindowResize = (): void => {
      measureViewport();
      measureStage();
    };
    const handlePipPageHide = (): void => {
      session.stop();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', handleWindowResize);
      if (isPipWindow) {
        window.addEventListener('pagehide', handlePipPageHide);
      }
    }

    return () => {
      pageUnmounted = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', handleWindowResize);
        if (isPipWindow) {
          window.removeEventListener('pagehide', handlePipPageHide);
        }
      }
      if (pipHandle) {
        const handle = pipHandle;
        pipHandle = null;
        handle.close();
      }
      session.stop();
      umapyon.dispose();
      if (!readStoredCompanionRailSide()) {
        clearCompanionRailSide();
      }
    };
  });

  $effect(() => {
    // The replay viewer sizes itself and can change height during playback.
    if (activeTab === 'races') return;

    const viewport = viewportEl;
    const stage = stageEl;
    if (typeof ResizeObserver === 'undefined') return;
    // Measurements can resize the fixed stage. Keep those writes out of observer delivery.
    let pending = 0;
    function scheduleMeasurement() {
      if (pending) return;

      pending = requestAnimationFrame(() => {
        pending = 0;
        measureViewport();
        measureStage();
      });
    }

    const ro = new ResizeObserver(scheduleMeasurement);
    if (viewport) ro.observe(viewport);
    if (stage) ro.observe(stage);
    scheduleMeasurement();

    return () => {
      ro.disconnect();
      cancelAnimationFrame(pending);
    };
  });

  function handlePipClosed(): void {
    pipHandle = null;
    pipOpening = false;
    pipFloating = false;
    if (!pageUnmounted && session.paused) {
      session.resume();
    }
  }

  async function handleOpenPip(): Promise<void> {
    if (pipOpening || pipFloating || !canFloat) return;
    pipOpening = true;
    pipError = '';
    try {
      const handle = await openCompanionPipWindow({
        onClose: handlePipClosed
      });
      if (pageUnmounted) {
        handle.close();
        return;
      }
      pipHandle = handle;
      pipFloating = true;
      session.pause();
    } catch (reason: unknown) {
      pipFloating = false;
      if (reason instanceof DOMException && reason.name === 'AbortError') {
        return;
      }
      pipError =
        reason instanceof Error ? reason.message : 'Could not open floating companion window.';
    } finally {
      pipOpening = false;
    }
  }

  function handleReturnFromPip(): void {
    const handle = pipHandle;
    pipHandle = null;
    pipOpening = false;
    pipFloating = false;
    if (handle) {
      handle.close();
    } else if (session.paused) {
      session.resume();
    }
  }

  $effect(() => {
    stageLayout;
    careerEndView;
    editingLayout;
    if (typeof requestAnimationFrame === 'undefined') return;

    const raf = requestAnimationFrame(() => {
      measureViewport();
      measureStage();
    });

    return () => cancelAnimationFrame(raf);
  });

  $effect(() => {
    if (typeof document === 'undefined') return;
    if (session.desktopStatus) {
      applyCompanionRailSide(railSideFromWindowLayout(session.desktopStatus.windowLayout), true);
      return;
    }
    const existing = readStoredCompanionRailSide();
    applyCompanionRailSide(existing ?? 'right', false);
  });

  $effect(() => {
    const account = selectedAccountId;
    if (!account || !$authUser) {
      selectionStatus = { kind: 'ready' };
      careerSync = undefined;
      return;
    }

    selectionStatus = { kind: 'loading' };
    const sync = connectCareerSelection(account, (status) => (selectionStatus = status));
    careerSync = sync;
    return () => sync.dispose();
  });

  $effect(() => {
    session.setUploadToken(companionToken);
  });

  $effect(() => {
    if (!$authReady) return;

    const status = session.connectionState === 'connected' ? session.desktopStatus : null;
    const userId = $authUser?.id ?? null;
    const isFollower = session.standbyOtherTab;
    untrack(() => umapyon.follow(status, userId, !isFollower));
  });

  let setupReported = false;
  // Umapyon opens this page at startup until setup is done, and there is no setup page to finish here.
  $effect(() => {
    if (!openUmapyonSettings || setupReported || session.connectionState !== 'connected') return;
    if (session.desktopStatus?.setupCompleted !== false) return;

    setupReported = true;
    session.updateDesktopSettings({ setupCompleted: true });
  });

  $effect(() => {
    if (userSelectedTab || openUmapyonSettings) return;
    if (session.desktopStatus?.silentMode) {
      activeTab = 'settings';
    } else if (session.desktopStatus && !session.desktopStatus.setupCompleted && !hasLiveCareer) {
      activeTab = 'settings';
    }
  });

  $effect(() => {
    if (activeTab !== 'career') {
      careerCockpitActive = false;
      careerEndView = null;
    }
  });

  $effect(() => {
    if (!hasLiveCareer) {
      autoJumpedToCareer = false;
      return;
    }
    if (userSelectedTab) return;
    if (!autoJumpedToCareer) {
      autoJumpedToCareer = true;
      if (activeTab !== 'career') {
        activeTab = 'career';
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search);
          params.delete('setup');
          const query = params.toString();
          window.history.replaceState(
            null,
            '',
            query ? `/companion/career?${query}` : '/companion/career'
          );
        }
      }
    }
  });

  async function reloadLinkedAccounts(preferredAccountId?: string): Promise<void> {
    if (!$authUser) {
      verifiedAccounts = [];
      selectedAccountId = '';
      accountsError = '';
      return;
    }

    const accounts = await authRepository.linkedAccounts(true);
    const verified = accounts.filter((account) => account.verification_status === 'verified');
    verifiedAccounts = verified;
    if (
      preferredAccountId &&
      verified.some((account) => account.account_id === preferredAccountId)
    ) {
      selectedAccountId = preferredAccountId;
    } else if (!verified.some((account) => account.account_id === selectedAccountId)) {
      selectedAccountId = verified[0]?.account_id ?? '';
    }
    accountsError = '';
  }

  async function handleAccountVerified(accountId: string): Promise<void> {
    try {
      await reloadLinkedAccounts(accountId);
      session.announceLinkedTrainer();
    } catch (reason: unknown) {
      accountsError =
        reason instanceof Error ? reason.message : 'Could not load linked trainer accounts.';
    }
  }

  $effect(() => {
    if (!$authReady) return;
    if (!$authUser) {
      verifiedAccounts = [];
      selectedAccountId = '';
      accountsError = '';
      return;
    }

    let cancelled = false;
    void reloadLinkedAccounts()
      .catch((reason: unknown) => {
        if (cancelled) return;
        accountsError =
          reason instanceof Error ? reason.message : 'Could not load linked trainer accounts.';
      })
      .finally(() => {
        if (!cancelled) accountsLoaded = true;
      });

    return () => {
      cancelled = true;
    };
  });

  const titleBar = umapyonTitleBar();

  function runTitleBarCommand(command: UmapyonCommand): void {
    switch (command.action) {
      case 'select-tab': {
        const tab = companionTabs($recordsAccess).find(({ id }) => id === command.id);
        if (tab) selectTab(tab.id);
        break;
      }
      case 'sign-in':
        void router.navigate('/login', { search: { returnTo: '/companion' } });
        break;
      case 'toggle-theme':
        toggleTheme();
        break;
      case 'open-appearance':
        appearanceOpen = true;
        break;
      case 'send-feedback':
        void openFeedback();
        break;
      case 'select-trainer':
        if (verifiedAccounts.some((account) => account.account_id === command.id))
          selectedAccountId = command.id;
        break;
      case 'refresh-pcs':
        if ($authUser) void connectedPcs.refresh();
        break;
      case 'remove-pc':
        void connectedPcs.remove(command.id);
        break;
      case 'remove-all-pcs':
        void connectedPcs.removeAll();
        break;
    }
  }

  onMount(() => titleBar?.listen(runTitleBarCommand));

  $effect(() => {
    if (!titleBar) return;

    titleBar.publish({
      theme: $theme,
      tabs: companionTabs($recordsAccess).map((tab) => ({
        id: tab.id,
        label: shortTabLabel(tab),
        selected: tab.id === activeTab,
        badge:
          tab.id === 'career' && hasLiveCareer && liveTurnNumber !== null
            ? `T${liveTurnNumber}`
            : null
      })),
      status: companionStatus(session.connectionState, session.desktopStatus),
      account:
        !$authReady || ($authUser && !accountsLoaded)
          ? { kind: 'loading' }
          : !$authUser
            ? { kind: 'signed-out' }
            : {
                kind: 'signed-in',
                trainers: verifiedTrainerOptions(verifiedAccounts).map(({ value, label }) => ({
                  id: value,
                  label,
                  selected: value === selectedAccountId
                }))
              },
      pcs: $authUser ? connectedPcs.published : null
    });
  });

  $effect(() => {
    if (titleBar && $authReady && !$authUser) untrack(() => connectedPcs.clear());
  });

  function openCareerSetup(step?: SetupStepId, draft?: SetupUmaRecord): void {
    setupDraft = draft ?? null;
    setupStep = step ?? null;
    selectTab('setup');
  }

  $effect(() => {
    if (activeTab === 'races' && $authReady && !$recordsAccess)
      selectTab(openUmapyonSettings ? 'career' : 'settings');
  });

  function selectTab(next: CompanionTab): void {
    if (next === 'races' && !$recordsAccess) return;
    if (next === 'settings' && openUmapyonSettings) {
      openUmapyonSettings();
      return;
    }

    if (next !== 'setup') {
      setupStep = null;
      setupDraft = null;
    }

    userSelectedTab = true;
    activeTab = next;
    viewportEl?.scrollTo({ top: 0 });

    if (typeof window === 'undefined') return;
    const nextPath =
      next === 'career'
        ? '/companion/career'
        : next === 'setup'
          ? '/companion/setup'
          : next === 'settings'
            ? '/companion/settings'
            : next === 'races'
              ? '/companion/races'
              : next === 'runs'
                ? '/companion/runs'
                : '/companion/sync';
    const params = new URLSearchParams(window.location.search);
    if (next !== 'settings') {
      params.delete('setup');
      params.delete('section');
    }

    if (next !== 'setup') params.delete('library');

    const query = params.toString();
    window.history.replaceState(null, '', query ? `${nextPath}?${query}` : nextPath);
  }
</script>

{#if FeedbackDialog}
  <FeedbackDialog
    bind:open={feedbackOpen}
    companion
  />
{/if}

<svelte:window
  onresize={measureViewport}
  onkeydown={handleEditorKeys}
/>

<svelte:head>
  <title>{pageTitle}</title>
</svelte:head>

<PageFrame
  routeId="companion"
  pageTitle="Companion"
  width="wide"
  fullBleed
  fill
  adsEnabled={false}
  labelledby="companion-page-title"
>
  <div
    class="companion-window"
    bind:clientHeight={windowHeight}
  >
    {#if pipFloating}
      <main class="companion-pip-placeholder">
        <div class="companion-pip-placeholder-card">
          <h1 id="companion-page-title">Companion is floating</h1>
          <p>Live companion updates are running in the floating window.</p>
          <Button
            variant="primary"
            size="sm"
            onclick={handleReturnFromPip}
          >
            Return here
          </Button>
        </div>
      </main>
    {:else}
      <h1
        id="companion-page-title"
        class="sr-only"
      >
        Companion
      </h1>
      <div class="companion-body">
        {#if displayDraft && editSource && !previewingLayout}
          <div
            class="companion-editor"
            class:right={editorSide === 'right'}
            data-floating-editor
            data-overlay-interactive
            style:--companion-text-size={`${appearance.size}px`}
          >
            <HudSidebar
              tab={editorTab}
              block={selectedBlock}
              side={editorSide}
              canUndo={layoutHistory.canUndo}
              canRedo={layoutHistory.canRedo}
              ontab={(tab) => (editorTab = readEditorTab(tab))}
              onundo={undoLayout}
              onredo={redoLayout}
              onflipside={() => (editorSide = editorSide === 'left' ? 'right' : 'left')}
              onpreview={() => (previewingLayout = true)}
              oncancel={closeLayout}
              ondone={saveLayout}
            >
              {#if selectedBlock}
                <BlockInspector
                  bind:draft={displayDraft}
                  block={selectedBlock}
                  names={editSource.names}
                  onstats={arrangeStats}
                  oneditcode={() => {
                    if (selectedBlock && isWidgetId(selectedBlock)) {
                      widgetToEdit = selectedBlock;
                      selectBlock(undefined);
                    }
                  }}
                  onclose={() => selectBlock(undefined)}
                />
              {:else if editorTab === 'layouts'}
                <LayoutsEditor
                  bind:draft={displayDraft}
                  layout={stageLayout}
                />
              {:else if editorTab === 'look'}
                <LookEditor bind:draft={displayDraft} />
              {:else}
                <HudPalette
                  widgets={displayDraft.widgets}
                  source={editSource}
                  editing={widgetToEdit}
                  oneditclose={() => (widgetToEdit = undefined)}
                  onselect={selectBlock}
                  onwidgets={applyWidgets}
                />
              {/if}
            </HudSidebar>
          </div>
        {/if}
        <div
          bind:this={viewportEl}
          class="companion-viewport"
        >
          <main
            bind:this={stageEl}
            class="companion-shell"
            class:companion-shell--planning={!fitViewportHeight &&
              !recordsTab &&
              activeTab !== 'races'}
            class:companion-shell--races={activeTab === 'races'}
            class:companion-shell--records={recordsTab}
            class:companion-shell--results={careerEndView !== null}
            data-companion-stage
            style:--companion-text-size={`${appearance.size}px`}
            style:font-weight={weightStyle.weight}
            style:-webkit-text-stroke-width={weightStyle.stroke}
            data-stage-layout={stageLayout}
            data-scale={stageScale}
            style:width={fitViewportHeight ? `${stageWidth}px` : '100%'}
            style:min-height={fillsWindow ? `${stageGeometry.stageHeight}px` : undefined}
            style:zoom={fitViewportHeight ? stageScale : undefined}
            style:--edit-control-zoom={1 / stageScale}
          >
            {#if pipError}
              <Banner
                title="Floating window unavailable"
                tone="warning"
                dismissible
                reportable={false}
                ondismiss={() => (pipError = '')}
              >
                {pipError}
              </Banner>
            {/if}

            {#if accountsError}
              <Banner
                title="Account lookup failed"
                tone="warning"
                reportable={false}
              >
                {accountsError}
              </Banner>
            {/if}

            {#if activeTab !== 'career'}
              <UmapyonNotice
                state={umapyon.state}
                onConnectAgain={() => umapyon.connectAgain()}
              />
              <UploadHealthNotice
                health={session.desktopStatus?.uploadHealth ?? null}
                origin={session.companionHttpOrigin}
                onUpdated={(health) => session.setUploadHealth(health)}
              />
              {#if $authUser}
                <TrainerLinks
                  {unlinkedTrainerId}
                  onLinked={handleAccountVerified}
                  onAllowed={() => session.announceLinkedTrainer()}
                />
              {/if}
            {/if}

            {#if activeTab === 'career' || activeTab === 'setup'}
              {#if selectionStatus.kind === 'error'}
                <div
                  class="companion-live-bar"
                  role="status"
                >
                  <span>Career sync unavailable. Changes are saved on this device.</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onclick={() => careerSync?.refresh()}
                  >
                    Retry
                  </Button>
                </div>
              {:else if selectionStatus.kind === 'local'}
                <div
                  class="companion-live-bar"
                  role="status"
                >
                  <span>Use “{selectionStatus.name}” on all devices?</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onclick={() => careerSync?.useLocal()}
                  >
                    Sync to account
                  </Button>
                </div>
              {/if}
            {/if}

            {#if hasLiveCareer && activeTab !== 'career'}
              <div class="companion-live-bar">
                <span>
                  Live career active{liveTurnNumber !== null ? ` (Turn ${liveTurnNumber})` : ''}.
                </span>
                <Button
                  variant="primary"
                  size="sm"
                  icon="gamepad"
                  onclick={() => selectTab('career')}
                >
                  Open Career Helper
                </Button>
              </div>
            {/if}

            {#if displaySaveFailed && (activeTab === 'settings' || activeTab === 'career')}
              <Banner
                title="Training display"
                tone="warning"
                reportable={false}
              >
                Your changes apply to this tab. The browser could not save them for next time.
              </Banner>
            {/if}

            {#if activeTab === 'settings'}
              <CompanionBridgePanel
                {session}
                uploads={umapyon.state}
                onAppearance={() => (appearanceOpen = true)}
                onCustomizeTraining={openLayoutEditor}
                accountId={selectedAccountId}
                isSignedIn={Boolean($authUser)}
                {companionToken}
                verifiedAccountIds={verifiedAccounts.map((account) => account.account_id)}
                onTokenChanged={(token) => (companionToken = token)}
                onAccountVerified={handleAccountVerified}
                onOpenCareerHelper={() => selectTab('career')}
                {initialEndpoint}
                {initialToken}
                {initialTtlMinutes}
              />
            {:else if activeTab === 'setup'}
              <CareerPlannerPanel
                accountId={selectedAccountId}
                isSignedIn={Boolean($authUser)}
                initialStep={setupStep}
                initialDraft={setupDraft}
                onOpenSetup={() => selectTab('settings')}
                onOpenCareerHelper={() => selectTab('career')}
                {session}
              />
            {:else if activeTab === 'career'}
              <CareerHelperPanel
                {session}
                display={displayDraft ?? trainingDisplay}
                {editingLayout}
                bind:previewingLayout
                onEditLayout={editLayout}
                onChangeLayout={updateLayout}
                onEscapeLayout={escapeLayout}
                {selectedBlock}
                onSelectBlock={selectBlock}
                editRequested={editOnOpen}
                accountId={selectedAccountId}
                {stageLayout}
                onOpenSetup={() => selectTab('settings')}
                onOpenCareerSetup={openCareerSetup}
                onCockpitActiveChange={(active) => (careerCockpitActive = active)}
                onCareerEndViewChange={(view) => (careerEndView = view)}
              />
            {:else if activeTab === 'races'}
              {#if $recordsAccess}
                {#key selectedAccountId}
                  <CompanionRacesPanel
                    {session}
                    accountId={selectedAccountId}
                    isSignedIn={Boolean($authUser)}
                    onOpenSettings={() => selectTab('settings')}
                  />
                {/key}
              {/if}
            {:else if activeTab === 'runs'}
              <CompanionRunsPanel
                accountId={selectedAccountId}
                isSignedIn={Boolean($authUser)}
                onOpenSettings={() => selectTab('settings')}
              />
            {:else}
              <CompanionSyncPanel
                accountId={selectedAccountId}
                isSignedIn={Boolean($authUser)}
                onOpenSettings={() => selectTab('settings')}
              />
            {/if}
          </main>

          {#if appearanceOpen}
            <AppearanceDialog
              text={appearance}
              textSaveFailed={appearanceSaveFailed}
              {windowOpacity}
              hudScale={activeDisplay.look.scale}
              ontext={changeAppearance}
              onopacity={(value) => session.updateDesktopSettings({ windowOpacity: value })}
              onhudscale={changeHudScale}
              onclose={() => (appearanceOpen = false)}
            />
          {/if}
        </div>
        {#if !titleBar}
          <CompanionSidebar
            {activeTab}
            side={railSide}
            autoHide={activeTab === 'career' && careerCockpitActive}
            liveTurnNumber={hasLiveCareer ? liveTurnNumber : null}
            connectionState={session.connectionState}
            desktopStatus={session.desktopStatus}
            {verifiedAccounts}
            bind:selectedAccountId
            {canFloat}
            onSelectTab={selectTab}
            onAppearance={() => (appearanceOpen = true)}
            onWindowAction={(action) => session.sendWindowAction(action)}
            onFloat={() => void handleOpenPip()}
            onFeedback={() => void openFeedback()}
          />
        {/if}
        {#if editingLayout && previewingLayout}
          <div class="preview-bar">
            <Button
              variant="secondary"
              size="sm"
              onclick={() => (previewingLayout = false)}
            >
              Keep editing
            </Button>
            <Button
              variant="primary"
              size="sm"
              onclick={saveLayout}
            >
              Done
            </Button>
          </div>
        {/if}
      </div>
    {/if}
  </div>
</PageFrame>

<style>
  @import './companion.css';
</style>
