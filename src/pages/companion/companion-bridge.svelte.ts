import { ClientBridge, validateDescriptor } from '@/services/client/client-bridge';
import {
  clientConnection,
  clientLastEnvelope,
  clientLastEvent
} from '@/services/client/client-state';
import type {
  ClientConnectionDescriptor,
  ClientConnectionState,
  ClientTransport
} from '@/services/client/client-types';
import { LoopbackWebSocketTransport } from '@/services/client/websocket-transport';
import { isWindowOpacity } from './appearance/appearance';
import {
  broadcastCompanionTeamTrialMatch,
  listCompanionTeamTrials,
  rememberCompanionHttpOrigin
} from '@/lib/race/capture/companion-team-trials';
import {
  extractDetectedTrainerId,
  MAX_ENVELOPE_LOG,
  summarizeEnvelope,
  type CompanionEnvelopeSummary
} from './companion-envelope-summary';
import {
  CompanionIngestForwarder,
  writeStoredActiveRun,
  type AccountNotLinkedNotice,
  type ActiveManualRunState,
  type BatchIngestPoster,
  type IngestForwarderSnapshot,
  type IngestPoster
} from './companion-ingest-forwarder';
import {
  isClearedCareerRacePreview,
  isSameSparkRun,
  veteransDeltaCardIds,
  parseDesktopCompanionStatus,
  parseFollowedFriendRentalList,
  parseLiveCareerEvent,
  careerPacketLineage,
  careerPacketFinalSkills,
  careerPacketRunId,
  careerPacketTrainee,
  extractPacketWinSaddleIds,
  parseLiveCareerFactors,
  parseLiveCareerInspiration,
  parseLiveCareerPacket,
  parseLiveCareerPhase,
  parseLiveCareerRacePreview,
  parseLiveEventEffects,
  parseLiveFollowedFriendRentals,
  parseLiveIdleTraining,
  parseLivePreCareerState,
  parseLiveRaceData,
  parseLiveRaceLifecycle,
  parseLiveRaceResult,
  parseLiveTeamTrialMatch,
  parseLiveTrainingSelect,
  parseLiveTrainingTurn,
  parseScreenshotRenderRequest,
  shouldAcceptCareerPacket,
  toDesktopWireWindowAction,
  toDesktopWireWindowLayout,
  withEventCharaInfo,
  withKnownWinSaddleIds,
  type ChoiceRewardOptionPayload,
  type DesktopCompanionStatus,
  type DesktopWindowAction,
  type DesktopWindowLayout,
  type LiveAptitudesPayload,
  type LiveCareerEventPayload,
  type LiveCareerFactorsPayload,
  type LiveCareerInspirationPayload,
  type LiveCareerPacketPayload,
  type LiveCareerPhasePayload,
  type LiveCareerRacePreviewPayload,
  type LiveEventEffectsPayload,
  type LiveFollowedFriendRentalPayload,
  type LiveIdleTrainingPayload,
  type LivePreCareerStatePayload,
  type LiveRaceDataPayload,
  type LiveRaceLifecyclePayload,
  type LiveRaceResultPayload,
  type LiveSkillShopOverlay,
  type LiveSkillTipPayload,
  type LiveTeamTrialMatchPayload,
  type LiveTrainingSelectPayload,
  type LiveTrainingTurnPayload,
  type PreCareerHighlightCommandPayload,
  type ScreenshotHotkey,
  type ScreenshotLayout
} from './companion-live-state';
import { handleCompanionScreenshotRequest } from './screenshot-worker';
import {
  INITIAL_CAREER_SESSION,
  isCareerSessionFinished,
  isLateCareerSessionFrame,
  isSkillBuyingPhase,
  readCareerSessionState,
  transitionCareerSession,
  type CareerSessionFrame,
  type CareerSessionState
} from './companion-career-session';
import type { WorkerInboundMessage, WorkerOutboundMessage } from './companion-worker';

const PAIRING_STORAGE_KEY = 'uma:companion-pairing';
const LEADER_LOCK_NAME = 'uma:companion-bridge-leader';
const LEADER_CHANNEL_NAME = 'uma:companion-bridge';
const AUTO_PAIR_TIMEOUT_MS = 2500;
const AUTO_PAIR_RETRY_MS = 4000;

export const DEFAULT_COMPANION_WS_ENDPOINT = 'ws://127.0.0.1:42420/ws';

export interface CompanionBridgeConnectInput {
  endpoint: string;
  token: string;
  ttlMinutes: number;
}

export interface CompanionAuthTokens {
  companionToken: string | null;
  bearerToken: string | null;
}

export interface DesktopSettingsPatch {
  silentMode?: boolean;
  setupCompleted?: boolean;
  openOnGameStart?: boolean;
  windowOpacity?: number;
  windowLayout?: DesktopWindowLayout;
  companionBrowser?: string;
  discordRpc?: boolean;
  screenshotLayout?: ScreenshotLayout;
  screenshotAutoSave?: boolean;
  screenshotShowLooped?: boolean;
  screenshotHotkey?: ScreenshotHotkey;
  closeWindow?: boolean;
  relaunchWindow?: boolean;
}

export type { DesktopWindowAction };

type FetchLike = typeof fetch;

export interface TurnHistoryEntry {
  turn: number;
  cardId: number;
  scenarioId: number;
  stats: [number, number, number, number, number];
  energy: number;
  skillPoints: number;
  fans: number;
  mood: number;
  evaluationValue: number | null;
  facilityLevels?: [number, number, number, number, number];
  offeredGains?: Array<[number, number, number, number, number]>;
  offeredFailRates?: [number, number, number, number, number];
  offeredRainbowFlags?: [boolean, boolean, boolean, boolean, boolean];
  skillIds?: number[];
  aptitudes?: LiveAptitudesPayload | null;
  skillTips?: LiveSkillTipPayload[];
  eventStoryIds?: number[];
  raceResult?: {
    programId: number;
    resultRank: number;
    statGains: [number, number, number, number, number];
    skillPoints: number;
    energyDelta: number;
    fans: number;
  };
  timestamp: string;
}

interface MirroredBridgeState {
  connectionState: ClientConnectionState;
  lastError: string;
  lastEventAt: string | null;
  companionHttpOrigin: string;
  envelopes: CompanionEnvelopeSummary[];
  desktopHandlesUploads: boolean;
  desktopStatus: DesktopCompanionStatus | null;
  tokenHandedOff: boolean;
  careerSession: CareerSessionState;
  liveTurn: LiveTrainingTurnPayload | null;
  liveTurnAt: string | null;
  livePacket: LiveCareerPacketPayload | null;
  livePacketAt: string | null;
  liveEvent: LiveCareerEventPayload | null;
  liveEventEffects: LiveEventEffectsPayload | null;
  liveTrainingSelect: LiveTrainingSelectPayload | null;
  liveFactors: LiveCareerFactorsPayload | null;
  liveRacePreview: LiveCareerRacePreviewPayload | null;
  liveRace: LiveRaceDataPayload | null;
  lastRaceResult: LiveRaceResultPayload | null;
  inspirationEvents: Array<[number, LiveCareerInspirationPayload]>;
  livePhase: LiveCareerPhasePayload | null;
  livePreCareer: LivePreCareerStatePayload | null;
  liveIdleTraining: LiveIdleTrainingPayload | null;
  followedFriendRentals: LiveFollowedFriendRentalPayload[];
  liveSkillShopOverlay: LiveSkillShopOverlay | null;
  liveTeamTrial: LiveTeamTrialMatchPayload | null;
  teamTrialArchiveCount: number;
  liveTurnHistory: TurnHistoryEntry[];
  activeRun: ActiveManualRunState | null;
  detectedTrainerId: string | null;
  accountNotLinked: AccountNotLinkedNotice | null;
  sessionUnauthorized: boolean;
  syncPendingCount: number;
  syncUploadedCount: number;
  syncFailedCount: number;
  lastSyncAt: string | null;
  lastSyncError: string;
}

type LeaderChannelMessage =
  | { type: 'leader-released' }
  | { type: 'request-state' }
  | { type: 'state-sync'; state: MirroredBridgeState }
  | { type: 'proxy-command'; command: Record<string, unknown> }
  | { type: 'proxy-snapshot' }
  | { type: 'proxy-auto-pair'; endpoint: string }
  | { type: 'proxy-disconnect' };

export class CompanionBridgeSession {
  active = $state(false);
  paused = $state(false);
  connectionState = $state<ClientConnectionState>('not-installed');
  lastError = $state('');
  lastEventAt = $state<string | null>(null);
  companionHttpOrigin = $state('http://127.0.0.1:42420');
  envelopes = $state.raw<CompanionEnvelopeSummary[]>([]);
  autoSyncEnabled = $state(true);
  desktopHandlesUploads = $state(false);
  desktopStatus = $state<DesktopCompanionStatus | null>(null);
  tokenHandedOff = $state(false);
  careerSession = $state.raw<CareerSessionState>(INITIAL_CAREER_SESSION);
  liveTurn = $state.raw<LiveTrainingTurnPayload | null>(null);
  liveTurnAt = $state<string | null>(null);
  livePacket = $state.raw<LiveCareerPacketPayload | null>(null);
  livePacketAt = $state<string | null>(null);
  liveEvent = $state.raw<LiveCareerEventPayload | null>(null);
  liveEventEffects = $state.raw<LiveEventEffectsPayload | null>(null);
  liveTrainingSelect = $state.raw<LiveTrainingSelectPayload | null>(null);
  liveFactors = $state.raw<LiveCareerFactorsPayload | null>(null);
  liveRacePreview = $state.raw<LiveCareerRacePreviewPayload | null>(null);
  liveRace = $state.raw<LiveRaceDataPayload | null>(null);
  lastRaceResult = $state.raw<LiveRaceResultPayload | null>(null);
  inspirationEventsByTurn = $state.raw<ReadonlyMap<number, LiveCareerInspirationPayload>>(
    new Map()
  );
  livePhase = $state.raw<LiveCareerPhasePayload | null>(null);
  livePreCareer = $state.raw<LivePreCareerStatePayload | null>(null);
  liveIdleTraining = $state.raw<LiveIdleTrainingPayload | null>(null);
  followedFriendRentals = $state.raw<LiveFollowedFriendRentalPayload[]>([]);
  liveSkillShopOverlay = $state.raw<LiveSkillShopOverlay | null>(null);
  liveTeamTrial = $state.raw<LiveTeamTrialMatchPayload | null>(null);
  teamTrialArchiveCount = $state(0);
  eventEffectsCache = $state.raw<ReadonlyMap<number, ChoiceRewardOptionPayload[]>>(new Map());
  liveTurnHistory = $state.raw<TurnHistoryEntry[]>([]);
  activeRun = $state<ActiveManualRunState | null>(null);
  detectedTrainerId = $state<string | null>(null);
  accountNotLinked = $state<AccountNotLinkedNotice | null>(null);
  sessionUnauthorized = $state(false);
  isBackgroundWorkerActive = $state(false);
  standbyOtherTab = $state(false);
  syncPendingCount = $state(0);
  syncUploadedCount = $state(0);
  syncFailedCount = $state(0);
  lastSyncAt = $state<string | null>(null);
  lastSyncError = $state('');

  readonly #transport: ClientTransport | null;
  readonly #bridge: ClientBridge | null;
  readonly #fetcher: FetchLike;
  readonly #forwarder: CompanionIngestForwarder | null;
  readonly #useWorkerMode: boolean;

  #worker: Worker | null = null;
  #leaderChannel: BroadcastChannel | null = null;
  #releaseLeaderLock: (() => void) | null = null;
  #leaderWaitController: AbortController | null = null;
  #broadcastQueued = false;
  #flushCounter = 0;
  #flushWaiters = new Map<number, () => void>();
  #accountId = '';
  #authTokens: CompanionAuthTokens = { companionToken: null, bearerToken: null };
  #userAutoSyncEnabled = true;
  #handedOffToken: string | null = null;
  #unsubscribers: Array<() => void> = [];
  #autoPairTimer: ReturnType<typeof setTimeout> | undefined;
  #pairingInFlight = false;
  #manualDisconnect = false;
  #initialSearch = '';
  #activationGeneration = 0;
  #pendingRaceResult: LiveRaceResultPayload | null = null;

  constructor(
    transport?: ClientTransport,
    autoReconnect = true,
    fetcher?: FetchLike,
    poster?: IngestPoster,
    batchPoster?: BatchIngestPoster
  ) {
    this.#fetcher = fetcher ?? ((input, init) => window.fetch(input, init));
    // The Umapyon Mac webview tunnels loopback calls from page scripts only, so a worker socket would never connect.
    const isInsideUmapyonWebview = '__umapyonBridge' in window;
    const canUseWorker =
      !transport &&
      !poster &&
      !batchPoster &&
      typeof Worker !== 'undefined' &&
      !isInsideUmapyonWebview;
    this.#useWorkerMode = canUseWorker;

    if (canUseWorker) {
      this.#transport = null;
      this.#bridge = null;
      this.#forwarder = null;
    } else {
      this.#transport = transport ?? new LoopbackWebSocketTransport();
      this.#bridge = new ClientBridge(this.#transport, { autoReconnect });
      this.#forwarder = new CompanionIngestForwarder({
        poster,
        batchPoster,
        onSessionUnauthorized: () => {
          this.sessionUnauthorized = true;
        }
      });
    }
  }

  setAccountId(accountId: string): void {
    const clean = accountId.trim();
    this.#accountId = clean;
    this.accountNotLinked = null;

    if (this.#forwarder) {
      this.#forwarder.setAccountId(clean);
      return;
    }

    if (this.#worker) {
      this.#postToWorker({
        type: 'set-account',
        accountId: clean,
        activeRun: readStoredActiveRunFromSession(clean)
      });
    }
  }

  setAuthTokens(tokens: CompanionAuthTokens): void {
    this.#authTokens = {
      companionToken: tokens.companionToken?.trim() || null,
      bearerToken: tokens.bearerToken?.trim() || null
    };
    if (this.#authTokens.companionToken) {
      this.sessionUnauthorized = false;
    }
    if (this.#worker) {
      this.#postToWorker({
        type: 'set-auth',
        companionToken: this.#authTokens.companionToken,
        bearerToken: this.#authTokens.bearerToken
      });
      return;
    }
    this.#maybeHandoffTokenDirect();
  }

  setAutoSyncEnabled(enabled: boolean): void {
    this.#userAutoSyncEnabled = enabled;
    this.autoSyncEnabled = enabled;
    if (this.#forwarder) {
      this.#forwarder.setEnabled(enabled && !this.desktopHandlesUploads);
      return;
    }
    this.#postToWorker({ type: 'set-auto-sync', enabled });
  }

  sendCompanionToken(token: string): boolean {
    const trimmed = token.trim();
    if (!trimmed || this.connectionState !== 'connected') return false;
    this.#handedOffToken = trimmed;
    this.tokenHandedOff = true;
    return this.#sendCommand({ type: 'companion.token', token: trimmed });
  }

  updateDesktopSettings(patch: DesktopSettingsPatch): boolean {
    if (this.connectionState !== 'connected') return false;
    const command: Record<string, unknown> = { type: 'companion.settings' };
    if (patch.windowOpacity !== undefined) {
      if (
        !isWindowOpacity(this.desktopStatus?.windowOpacity) ||
        !isWindowOpacity(patch.windowOpacity)
      )
        return false;

      command.windowOpacity = patch.windowOpacity;
    }

    if (patch.silentMode !== undefined) command.silentMode = patch.silentMode;
    if (patch.setupCompleted !== undefined) command.setupCompleted = patch.setupCompleted;
    if (patch.openOnGameStart !== undefined) command.openOnGameStart = patch.openOnGameStart;
    if (patch.windowLayout !== undefined) {
      command.windowLayout = toDesktopWireWindowLayout(patch.windowLayout);
    }
    if (patch.companionBrowser !== undefined) command.companionBrowser = patch.companionBrowser;
    if (patch.discordRpc !== undefined) command.discordRpc = patch.discordRpc;
    if (patch.screenshotLayout !== undefined) command.screenshotLayout = patch.screenshotLayout;
    if (patch.screenshotAutoSave !== undefined) {
      command.screenshotAutoSave = patch.screenshotAutoSave;
    }
    if (patch.screenshotShowLooped !== undefined) {
      command.screenshotShowLooped = patch.screenshotShowLooped;
    }
    if (patch.screenshotHotkey !== undefined) command.screenshotHotkey = patch.screenshotHotkey;
    if (patch.closeWindow !== undefined) command.closeWindow = patch.closeWindow;
    if (patch.relaunchWindow !== undefined) command.relaunchWindow = patch.relaunchWindow;

    if (this.desktopStatus) {
      this.desktopStatus = {
        ...this.desktopStatus,
        silentMode: patch.silentMode ?? this.desktopStatus.silentMode,
        setupCompleted: patch.setupCompleted ?? this.desktopStatus.setupCompleted,
        openOnGameStart: patch.openOnGameStart ?? this.desktopStatus.openOnGameStart,
        windowLayout: patch.windowLayout ?? this.desktopStatus.windowLayout,
        companionBrowser: patch.companionBrowser ?? this.desktopStatus.companionBrowser,
        discordRpc: patch.discordRpc ?? this.desktopStatus.discordRpc,
        screenshotLayout: patch.screenshotLayout ?? this.desktopStatus.screenshotLayout,
        screenshotAutoSave: patch.screenshotAutoSave ?? this.desktopStatus.screenshotAutoSave,
        screenshotShowLooped: patch.screenshotShowLooped ?? this.desktopStatus.screenshotShowLooped,
        screenshotHotkey: patch.screenshotHotkey ?? this.desktopStatus.screenshotHotkey
      };
    }

    return this.#sendCommand(command);
  }

  async triggerScreenshotCopy(): Promise<{ ok: boolean; error?: string }> {
    if (this.connectionState !== 'connected' || !this.companionHttpOrigin) {
      return { ok: false, error: 'Desktop companion is not connected.' };
    }
    try {
      const response = await this.#fetcher(`${this.companionHttpOrigin}/api/screenshot/trigger`, {
        method: 'POST'
      });
      if (!response.ok) {
        const text = (await response.text()).trim();
        return { ok: false, error: text || `Screenshot trigger failed (${response.status}).` };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Could not reach desktop companion.' };
    }
  }

  sendWindowAction(action: DesktopWindowAction): boolean {
    if (this.connectionState !== 'connected') return false;
    if (this.desktopStatus) {
      if (
        action === 'right-half' ||
        action === 'right-third' ||
        action === 'full' ||
        action === 'beside-game' ||
        action === 'career-slot' ||
        action === 'pop-out'
      ) {
        this.desktopStatus = { ...this.desktopStatus, windowLayout: action };
      } else if (action === 'game-windowed') {
        this.desktopStatus = { ...this.desktopStatus, gameDisplayMode: 'windowed' };
      } else if (action === 'game-bordered-full') {
        this.desktopStatus = { ...this.desktopStatus, gameDisplayMode: 'bordered-full' };
      } else if (action === 'game-borderless') {
        this.desktopStatus = { ...this.desktopStatus, gameDisplayMode: 'borderless' };
      } else if (action === 'toggle-topmost') {
        this.desktopStatus = {
          ...this.desktopStatus,
          alwaysOnTop: !this.desktopStatus.alwaysOnTop
        };
      } else if (action === 'topmost-on') {
        this.desktopStatus = { ...this.desktopStatus, alwaysOnTop: true };
      } else if (action === 'topmost-off') {
        this.desktopStatus = { ...this.desktopStatus, alwaysOnTop: false };
      }
    }
    return this.#sendCommand({
      type: 'companion.window',
      action: toDesktopWireWindowAction(action)
    });
  }

  sendPreCareerHighlight(payload: PreCareerHighlightCommandPayload): boolean {
    if (this.connectionState !== 'connected') return false;
    return this.#sendCommand({
      type: 'companion.pre_career_highlight',
      active: payload.active,
      slot1: payload.slot1,
      slot2: payload.slot2
    });
  }

  dismissActiveEvent(): void {
    this.liveEvent = null;
    this.liveEventEffects = null;
    this.#scheduleStateBroadcast();
  }

  dismissLiveFactors(): void {
    this.liveFactors = null;
    this.#scheduleStateBroadcast();
  }

  mergeEventEffectsCache(entries: ReadonlyMap<number, ChoiceRewardOptionPayload[]>): void {
    if (entries.size === 0) return;
    const next = new Map(this.eventEffectsCache);
    for (const [storyId, choices] of entries) {
      if (!next.has(storyId)) next.set(storyId, choices);
    }
    this.eventEffectsCache = next;
    if (this.liveEvent && !this.liveEventEffects) {
      const hit = next.get(this.liveEvent.story_id);
      if (hit) {
        this.liveEventEffects = {
          story_id: this.liveEvent.story_id,
          cached: true,
          choices: hit
        };
      }
    }
  }

  clearLiveCareer(): void {
    this.liveTurn = null;
    this.liveTurnAt = null;
    this.livePacket = null;
    this.livePacketAt = null;
    this.liveEvent = null;
    this.liveEventEffects = null;
    this.liveTrainingSelect = null;
    this.liveFactors = null;
    this.liveRacePreview = null;
    this.liveRace = null;
    this.lastRaceResult = null;
    this.inspirationEventsByTurn = new Map();
    this.livePhase = null;
    this.livePreCareer = null;
    this.followedFriendRentals = [];
    this.liveSkillShopOverlay = null;
    this.liveTeamTrial = null;
    this.teamTrialArchiveCount = 0;
    this.#pendingRaceResult = null;
    this.liveTurnHistory = [];
    this.careerSession = transitionCareerSession(this.careerSession, { type: 'cleared' });
    this.#scheduleStateBroadcast();
  }

  clearAccountNotLinked(): void {
    this.accountNotLinked = null;
    if (this.#forwarder) {
      this.#forwarder.clearAccountNotLinked();
      return;
    }
    this.#postToWorker({ type: 'clear-account-not-linked' });
  }

  finalizeActiveRun(): boolean {
    if (this.#forwarder) {
      return this.#forwarder.finalizeActiveRun();
    }
    if (!this.#worker || !this.activeRun || this.activeRun.uploadedTurns.length === 0) {
      return false;
    }
    this.#postToWorker({ type: 'finalize-run' });
    return true;
  }

  async flushSync(): Promise<void> {
    if (this.#forwarder) {
      await this.#forwarder.flush();
      return;
    }
    if (!this.#worker) return;
    const requestId = ++this.#flushCounter;
    await new Promise<void>((resolve) => {
      this.#flushWaiters.set(requestId, resolve);
      this.#postToWorker({ type: 'flush', requestId });
    });
  }

  activate(search = ''): CompanionBridgeConnectInput | null {
    if (this.active) return readSavedPairing();
    this.#activationGeneration += 1;
    this.active = true;
    this.paused = false;
    this.#manualDisconnect = false;
    this.lastError = '';
    this.#initialSearch = search;

    if (this.#useWorkerMode) {
      this.#setupLeaderChannel();
      void this.#acquireLeaderAndBoot();
      return parsePairingFromSearch(search) ?? readSavedPairing();
    }

    if (this.#transport && this.#forwarder) {
      this.#unsubscribers.push(
        clientConnection.subscribe((value) => {
          this.connectionState = value;
          if (value === 'connected') {
            this.#maybeHandoffTokenDirect();
            void this.#refreshTeamTrialArchiveCount();
            void this.#refreshFollowedFriendRentals();
          } else {
            this.#handedOffToken = null;
            if (value === 'not-installed' || value === 'detected' || value === 'cloud-fallback') {
              this.liveRace = null;
            }
          }
        }),
        clientLastEvent.subscribe((value) => {
          this.lastEventAt = value;
        }),
        this.#transport.subscribe((envelope) => {
          if (envelope.type === 'client.status') {
            const parsedStatus = parseDesktopCompanionStatus(envelope.payload);
            if (parsedStatus) {
              this.#applyDesktopStatus(parsedStatus);
              this.#maybeHandoffTokenDirect();
            }
          } else if (envelope.type === 'training.turn') {
            const parsedTurn = parseLiveTrainingTurn(envelope);
            if (parsedTurn) {
              this.#applyLiveTurn(parsedTurn, envelope.timestamp);
            }
          } else if (envelope.type === 'career.packet') {
            const parsedPacket = parseLiveCareerPacket(envelope);
            if (parsedPacket) {
              this.#receiveLivePacket(parsedPacket, envelope.timestamp);
            }
          } else if (envelope.type === 'career.event') {
            const parsedEvent = parseLiveCareerEvent(envelope);
            if (parsedEvent) {
              this.#applyLiveEvent(parsedEvent);
            }
          } else if (envelope.type === 'career.event_effects') {
            const parsedEffects = parseLiveEventEffects(envelope);
            if (parsedEffects) {
              this.#applyLiveEventEffects(parsedEffects);
            }
          } else if (envelope.type === 'career.training_select') {
            const parsedSelection = parseLiveTrainingSelect(envelope);
            if (parsedSelection) {
              this.#applyLiveTrainingSelect(parsedSelection);
            }
          } else if (envelope.type === 'career.factors') {
            const parsedFactors = parseLiveCareerFactors(envelope);
            if (parsedFactors) {
              this.#applyLiveFactors(parsedFactors);
            }
          } else if (envelope.type === 'career.race_preview') {
            if (isClearedCareerRacePreview(envelope)) {
              this.#applyLiveRacePreview(null);
            } else {
              const parsedPreview = parseLiveCareerRacePreview(envelope);
              if (parsedPreview) {
                this.#applyLiveRacePreview(parsedPreview);
              }
            }
          } else if (envelope.type === 'career.race_result') {
            const parsedResult = parseLiveRaceResult(envelope);
            if (parsedResult) {
              this.#applyLiveRaceResult(parsedResult);
            }
          } else if (envelope.type === 'career.inspiration') {
            const parsedInspiration = parseLiveCareerInspiration(envelope);
            if (parsedInspiration) {
              this.#applyLiveInspiration(parsedInspiration);
            }
          } else if (envelope.type === 'career.phase') {
            const parsedPhase = parseLiveCareerPhase(envelope);
            if (parsedPhase) {
              this.#applyLivePhase(parsedPhase);
            }
          } else if (envelope.type === 'career.pre_career') {
            const parsedPreCareer = parseLivePreCareerState(envelope);
            if (parsedPreCareer) {
              this.livePreCareer = parsedPreCareer;
            }
          } else if (envelope.type === 'career.idle_training') {
            const parsedTraining = parseLiveIdleTraining(envelope);
            if (parsedTraining) {
              this.liveIdleTraining = parsedTraining;
            }
          } else if (envelope.type === 'friends.rentals_snapshot') {
            const parsedRentals = parseLiveFollowedFriendRentals(envelope);
            if (parsedRentals) {
              this.followedFriendRentals = parsedRentals;
            }
          } else if (envelope.type === 'team_trials.match') {
            const parsedMatch = parseLiveTeamTrialMatch(envelope);
            if (parsedMatch) {
              this.#applyLiveTeamTrial(parsedMatch);
            }
          } else if (envelope.type === 'race.data') {
            const parsedRace = parseLiveRaceData(envelope);
            if (parsedRace) {
              this.#applyLiveRaceData(parsedRace);
            }
          } else if (envelope.type === 'race.lifecycle') {
            const parsedLifecycle = parseLiveRaceLifecycle(envelope);
            if (parsedLifecycle) {
              this.#applyLiveRaceLifecycle(parsedLifecycle);
            }
          } else if (envelope.type === 'screenshot.request') {
            const parsedReq = parseScreenshotRenderRequest(envelope);
            if (parsedReq) {
              void handleCompanionScreenshotRequest(
                this.companionHttpOrigin,
                parsedReq,
                this.#fetcher
              );
            }
          } else if (envelope.type === 'veterans.delta') {
            this.#handleVeteransAdded(veteransDeltaCardIds(envelope));
          }

          const detected = extractDetectedTrainerId(envelope);
          if (detected) this.detectedTrainerId = detected;
          this.#recordEnvelopeSummary(summarizeEnvelope(envelope));
          this.#forwarder?.ingestEnvelope(envelope);
          clientLastEnvelope.set(null);
        }),
        this.#forwarder.subscribe((snap) => this.#applyForwarderSnapshot(snap))
      );
      this.#forwarder.setEnabled(this.#userAutoSyncEnabled && !this.desktopHandlesUploads);
    }

    return this.#startPairingFromSearchOrSaved(search);
  }

  async autoPair(endpoint = DEFAULT_COMPANION_WS_ENDPOINT): Promise<boolean> {
    if (!this.active || this.#pairingInFlight) return false;
    if (this.standbyOtherTab) {
      this.#postChannel({ type: 'proxy-auto-pair', endpoint });
      return true;
    }

    this.#manualDisconnect = false;
    this.#clearAutoPairTimer();
    this.#pairingInFlight = true;
    this.lastError = '';
    const generation = this.#activationGeneration;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AUTO_PAIR_TIMEOUT_MS);

    try {
      const pairUrl = pairUrlFromWsEndpoint(endpoint);
      const origin = typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1';
      const response = await this.#fetcher(pairUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`Pairing handshake returned HTTP ${response.status}.`);
      }

      const data = (await response.json()) as {
        endpoint?: unknown;
        token?: unknown;
        expiresAt?: unknown;
        ttlMinutes?: unknown;
      };

      const resolvedEndpoint =
        typeof data.endpoint === 'string' && data.endpoint.trim()
          ? data.endpoint.trim()
          : endpoint.trim();
      const token = typeof data.token === 'string' ? data.token.trim() : '';
      const ttlMinutes =
        typeof data.ttlMinutes === 'number' && data.ttlMinutes > 0 ? data.ttlMinutes : 15;
      const expiresAt =
        typeof data.expiresAt === 'string' && Number.isFinite(Date.parse(data.expiresAt))
          ? data.expiresAt
          : new Date(Date.now() + ttlMinutes * 60_000).toISOString();

      const descriptor: ClientConnectionDescriptor = {
        endpoint: resolvedEndpoint,
        token,
        expiresAt
      };
      validateDescriptor(descriptor);
      if (!this.active || this.standbyOtherTab || generation !== this.#activationGeneration) {
        return false;
      }
      savePairing({ endpoint: resolvedEndpoint, token, ttlMinutes });
      await this.#connectDescriptor(descriptor);
      return true;
    } catch (reason: unknown) {
      if (generation === this.#activationGeneration) {
        this.#setConnectionState('not-installed');
        if (reason instanceof Error && reason.message.includes('device')) {
          this.lastError = reason.message;
        }
        if (this.active && !this.standbyOtherTab) {
          this.#autoPairTimer = setTimeout(() => {
            void this.autoPair(endpoint);
          }, AUTO_PAIR_RETRY_MS);
        }
      }
      return false;
    } finally {
      clearTimeout(timer);
      this.#pairingInFlight = false;
    }
  }

  async connect(input: CompanionBridgeConnectInput): Promise<void> {
    if (!this.active) this.activate();
    this.#manualDisconnect = false;
    this.#clearAutoPairTimer();
    this.lastError = '';

    const ttlMinutes = Math.max(1, Math.min(1440, Number(input.ttlMinutes) || 15));
    const descriptor: ClientConnectionDescriptor = {
      endpoint: input.endpoint.trim(),
      token: input.token.trim(),
      expiresAt: new Date(Date.now() + ttlMinutes * 60_000).toISOString()
    };

    try {
      validateDescriptor(descriptor);
      savePairing({ ...input, ttlMinutes });
      await this.#connectDescriptor(descriptor);
    } catch (reason: unknown) {
      this.lastError =
        reason instanceof Error ? reason.message : 'Could not connect to local companion.';
      throw reason;
    }
  }

  disconnect(): void {
    this.#manualDisconnect = true;
    this.#clearAutoPairTimer();
    this.lastError = '';
    this.#handedOffToken = null;
    this.liveRace = null;
    if (this.#bridge) {
      this.#bridge.disconnect();
    } else if (this.#worker) {
      this.#postToWorker({ type: 'disconnect' });
      this.#scheduleStateBroadcast();
    } else if (this.standbyOtherTab) {
      this.#postChannel({ type: 'proxy-disconnect' });
    }
  }

  requestSnapshot(): void {
    if (this.#bridge) {
      this.#bridge.requestSnapshot();
    } else if (this.#worker) {
      this.#postToWorker({ type: 'request-snapshot' });
    } else if (this.standbyOtherTab) {
      this.#postChannel({ type: 'proxy-snapshot' });
    }
  }

  useCloudFallback(): void {
    this.#manualDisconnect = true;
    this.#clearAutoPairTimer();
    this.lastError = '';
    this.#handedOffToken = null;
    this.liveRace = null;
    if (this.#bridge) {
      this.#bridge.useCloudFallback();
    } else {
      this.#postToWorker({ type: 'use-cloud-fallback' });
      this.#scheduleStateBroadcast();
    }
  }

  clearLog(): void {
    this.envelopes = [];
    clientLastEnvelope.set(null);
  }

  pause(): void {
    if (!this.active || this.paused) return;
    this.paused = true;
    this.#teardown(true);
  }

  resume(): CompanionBridgeConnectInput | null {
    if (!this.paused) return null;
    this.paused = false;
    return this.activate(this.#initialSearch);
  }

  stop(): void {
    this.#clearAutoPairTimer();
    if (!this.active && !this.paused) return;
    this.paused = false;
    this.#teardown(false);
  }

  #teardown(keepPreservedState: boolean): void {
    this.#activationGeneration += 1;
    this.#clearAutoPairTimer();
    this.active = false;
    this.#handedOffToken = null;
    this.#broadcastQueued = false;

    if (this.#leaderWaitController) {
      this.#leaderWaitController.abort();
      this.#leaderWaitController = null;
    }

    if (this.#bridge) {
      this.#bridge.disconnect();
    }

    for (const unsubscribe of this.#unsubscribers) unsubscribe();
    this.#unsubscribers = [];

    if (this.#worker) {
      this.#postToWorker({ type: 'disconnect' });
      this.#worker.terminate();
      this.#worker = null;
      this.isBackgroundWorkerActive = false;
    }

    for (const resolve of this.#flushWaiters.values()) resolve();
    this.#flushWaiters.clear();

    const wasLeader = this.#releaseLeaderLock !== null;
    if (this.#releaseLeaderLock) {
      this.#releaseLeaderLock();
      this.#releaseLeaderLock = null;
    }
    if (wasLeader && this.#leaderChannel) {
      this.#postChannel({ type: 'leader-released' });
    }

    this.#leaderChannel?.close();
    this.#leaderChannel = null;
    this.standbyOtherTab = false;
    this.envelopes = [];
    this.liveTurn = null;
    this.liveTurnAt = null;
    this.livePacket = null;
    this.livePacketAt = null;
    this.liveEvent = null;
    this.liveEventEffects = null;
    this.liveTrainingSelect = null;
    this.liveFactors = null;
    this.liveRacePreview = null;
    this.liveRace = null;
    this.lastRaceResult = null;
    this.inspirationEventsByTurn = new Map();
    this.livePhase = null;
    this.livePreCareer = null;
    this.followedFriendRentals = [];
    this.liveSkillShopOverlay = null;
    this.liveTeamTrial = null;
    this.teamTrialArchiveCount = 0;
    this.#pendingRaceResult = null;
    this.liveTurnHistory = [];
    this.careerSession = transitionCareerSession(this.careerSession, { type: 'cleared' });
    this.liveIdleTraining = null;
    this.desktopStatus = null;
    this.desktopHandlesUploads = false;
    this.tokenHandedOff = false;
    clientLastEnvelope.set(null);
    this.lastError = '';
    this.#setConnectionState('not-installed');

    if (!keepPreservedState) {
      this.#initialSearch = '';
      this.#accountId = '';
      this.#authTokens = { companionToken: null, bearerToken: null };
      this.#userAutoSyncEnabled = true;
      this.autoSyncEnabled = true;
      this.#forwarder?.setAccountId('');
      this.#forwarder?.setEnabled(true);
    }
  }

  #sendCommand(command: Record<string, unknown>): boolean {
    if (this.#bridge) {
      this.#bridge.send(command);
      return true;
    }
    if (this.#worker) {
      this.#postToWorker({ type: 'send-command', command });
      this.#scheduleStateBroadcast();
      return true;
    }
    if (this.standbyOtherTab && this.#leaderChannel) {
      this.#postChannel({ type: 'proxy-command', command });
      return true;
    }
    return false;
  }

  // A new veteran of the live career's card means the career ended. Returns whether it did.
  #handleVeteransAdded(veteranCardIds: number[]): boolean {
    // card_id 0 means the frame did not carry one.
    const liveCardId =
      this.livePacket?.card_id ||
      this.liveTurn?.card_id ||
      this.livePhase?.card_id ||
      this.liveFactors?.card_id ||
      0;
    if (liveCardId <= 0 || !veteranCardIds.includes(liveCardId)) return false;

    this.#endFinishedCareer(liveCardId);
    return true;
  }

  #endFinishedCareer(cardId: number): void {
    const runId = this.#liveRunId();

    this.#clearRunState();
    this.careerSession = transitionCareerSession(this.careerSession, {
      type: 'career-finished',
      cardId,
      runId
    });
  }

  #liveRunId(): number | null {
    return careerPacketRunId(this.livePacket) ?? this.livePhase?.single_mode_chara_id ?? null;
  }

  #clearRunState(): void {
    this.liveTurn = null;
    this.liveTurnAt = null;
    this.livePacket = null;
    this.livePacketAt = null;
    this.liveEvent = null;
    this.liveEventEffects = null;
    this.liveTrainingSelect = null;
    this.liveFactors = null;
    this.liveRacePreview = null;
    this.lastRaceResult = null;
    this.inspirationEventsByTurn = new Map();
    this.livePhase = null;
    this.liveSkillShopOverlay = null;
    this.#pendingRaceResult = null;
    this.liveTurnHistory = [];
  }

  // Late frames of a finished career must not bring it back.
  #isLateFrameOfFinishedCareer(frame: CareerSessionFrame): boolean {
    return isLateCareerSessionFrame(this.careerSession, frame);
  }

  #clearStaleRacePreview(turn: number): void {
    if (
      this.liveRacePreview &&
      turn > 0 &&
      this.liveRacePreview.turn > 0 &&
      this.liveRacePreview.turn !== turn
    ) {
      this.liveRacePreview = null;
    }
  }

  #applyLiveTurn(turn: LiveTrainingTurnPayload, timestamp: string): void {
    const isLateFrame = this.#isLateFrameOfFinishedCareer({
      cardId: turn.card_id,
      turn: turn.turn,
      runId: null
    });
    if (isLateFrame) return;

    this.careerSession = transitionCareerSession(this.careerSession, { type: 'run-frame' });
    this.#clearStaleRacePreview(turn.turn);
    const prevTurn = this.liveTurn;
    const isNewRun =
      turn.turn <= 1 ||
      (prevTurn !== null &&
        prevTurn.card_id > 0 &&
        turn.card_id > 0 &&
        prevTurn.card_id !== turn.card_id);
    if (isNewRun) {
      if (this.inspirationEventsByTurn.size > 0) {
        this.inspirationEventsByTurn = new Map();
      }
      this.livePhase = null;
      this.liveSkillShopOverlay = null;
      this.liveRacePreview = null;
    } else if (this.liveSkillShopOverlay && turn.turn > this.liveSkillShopOverlay.turn) {
      this.liveSkillShopOverlay = null;
    }
    this.liveTurn = turn;
    this.liveTurnAt = timestamp;
    if (
      this.liveFactors &&
      (turn.turn <= 3 ||
        (turn.turn <= 72 && turn.card_id > 0 && turn.card_id !== this.liveFactors.card_id))
    ) {
      this.liveFactors = null;
    }
    const levels: [number, number, number, number, number] = [0, 0, 0, 0, 0];
    const offered: Array<[number, number, number, number, number]> = [
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0]
    ];
    let hasLevels = false;
    let hasOffers = false;
    const failRates: [number, number, number, number, number] = [0, 0, 0, 0, 0];
    let hasFailRates = false;
    for (const fac of turn.facilities) {
      if (fac.facility >= 0 && fac.facility < 5) {
        if (typeof fac.level === 'number' && fac.level > 0) {
          levels[fac.facility] = fac.level;
          hasLevels = true;
        }
        if (fac.gains.some((g) => g > 0)) {
          offered[fac.facility] = [...fac.gains];
          hasOffers = true;
        }
        if (typeof fac.fail_rate === 'number' && Number.isFinite(fac.fail_rate)) {
          failRates[fac.facility] = Math.max(0, Math.trunc(fac.fail_rate));
          hasFailRates = true;
        }
      }
    }
    this.#recordHistoryEntry({
      turn: turn.turn,
      cardId: turn.card_id,
      scenarioId: turn.scenario_id,
      stats: [...turn.stats],
      energy: turn.energy,
      skillPoints: turn.skill_points,
      fans: turn.fans,
      mood: turn.mood,
      evaluationValue: turn.evaluation_value,
      facilityLevels: hasLevels ? levels : undefined,
      offeredGains: hasOffers ? offered : undefined,
      offeredFailRates: hasFailRates ? failRates : undefined,
      skillIds: turn.skills.map((s) => s.skill_id),
      aptitudes: turn.aptitudes
        ? {
            distance: [...turn.aptitudes.distance],
            style: [...turn.aptitudes.style],
            ground: [...turn.aptitudes.ground]
          }
        : undefined,
      timestamp
    });
  }

  // Returns whether the live packet changed.
  #receiveLivePacket(packet: LiveCareerPacketPayload, timestamp: string): boolean {
    const isLateFrame = this.#isLateFrameOfFinishedCareer({
      cardId: packet.card_id,
      turn: packet.turn,
      runId: careerPacketRunId(packet)
    });
    if (isLateFrame) return false;

    this.careerSession = transitionCareerSession(this.careerSession, { type: 'run-frame' });
    if (shouldAcceptCareerPacket(this.livePacket, packet)) {
      this.#applyLivePacket(packet, timestamp);
      return true;
    }

    const refreshedPacket = withEventCharaInfo(this.livePacket, packet);
    if (!refreshedPacket) return false;

    this.livePacket = refreshedPacket;
    this.livePacketAt = timestamp;
    return true;
  }

  // After training is over, buying skills sends a home packet but the player is still in the shop.
  #phaseAfterFinalPurchase(packet: LiveCareerPacketPayload): LiveCareerPhasePayload | null {
    const phase = this.livePhase;
    if (!phase || !isSkillBuyingPhase(phase.phase) || phase.card_id !== packet.card_id) return null;

    const packetRunId = careerPacketRunId(packet);
    const isAnotherRun =
      packetRunId !== null &&
      phase.single_mode_chara_id !== null &&
      packetRunId !== phase.single_mode_chara_id;
    if (isAnotherRun) return null;

    const finalSkills = careerPacketFinalSkills(packet);
    return finalSkills && { ...phase, ...finalSkills, capture_id: packet.capture_id };
  }

  #applyLivePacket(packet: LiveCareerPacketPayload, timestamp: string): void {
    const phaseAfterPurchase = this.#phaseAfterFinalPurchase(packet);
    const prevPacket = this.livePacket;
    const isNewRun =
      packet.turn <= 1 ||
      (prevPacket !== null &&
        prevPacket.card_id > 0 &&
        packet.card_id > 0 &&
        prevPacket.card_id !== packet.card_id);
    this.livePacket = isNewRun ? packet : withKnownWinSaddleIds(prevPacket, packet);
    this.livePacketAt = timestamp;
    if (packet.kind === 'home') {
      this.liveEvent = null;
      this.liveEventEffects = null;
      this.liveTrainingSelect = null;
      this.liveSkillShopOverlay = null;
      this.liveRacePreview = null;
      if (this.livePhase && this.livePhase.phase !== 'training') {
        this.livePhase = null;
      }
      if (isNewRun && this.inspirationEventsByTurn.size > 0) {
        this.inspirationEventsByTurn = new Map();
      }
      if (this.liveFactors && (packet.turn <= 72 || packet.card_id !== this.liveFactors.card_id)) {
        this.liveFactors = null;
      }
      if (phaseAfterPurchase) this.#applyLivePhase(phaseAfterPurchase);
    }
    const common =
      packet.data.single_mode_load_common &&
      typeof packet.data.single_mode_load_common === 'object' &&
      !Array.isArray(packet.data.single_mode_load_common)
        ? (packet.data.single_mode_load_common as Record<string, unknown>)
        : null;
    const rawChara =
      packet.data.chara_info && typeof packet.data.chara_info === 'object'
        ? (packet.data.chara_info as Record<string, unknown>)
        : common?.chara_info && typeof common.chara_info === 'object'
          ? (common.chara_info as Record<string, unknown>)
          : null;
    const rawHome =
      packet.data.home_info && typeof packet.data.home_info === 'object'
        ? (packet.data.home_info as Record<string, unknown>)
        : common?.home_info && typeof common.home_info === 'object'
          ? (common.home_info as Record<string, unknown>)
          : null;
    if (rawChara && typeof rawChara.speed === 'number') {
      const n = (v: unknown, fb = 0) =>
        typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : fb;
      const rawSkills = Array.isArray(rawChara.skill_array)
        ? rawChara.skill_array
            .map((s) =>
              s && typeof s === 'object' ? n((s as Record<string, unknown>).skill_id) : 0
            )
            .filter((id) => id > 0)
        : undefined;
      const cmdToFac = (cmdId: number): number => {
        if (cmdId === 101 || cmdId === 601 || cmdId === 1101 || cmdId === 2101) return 0;
        if (cmdId === 105 || cmdId === 602 || cmdId === 1102 || cmdId === 2102) return 1;
        if (cmdId === 102 || cmdId === 603 || cmdId === 1103 || cmdId === 2103) return 2;
        if (cmdId === 103 || cmdId === 604 || cmdId === 1104 || cmdId === 2104) return 3;
        if (cmdId === 106 || cmdId === 605 || cmdId === 1105 || cmdId === 2105) return 4;
        return -1;
      };
      const levels: [number, number, number, number, number] = [0, 0, 0, 0, 0];
      let hasLevels = false;
      if (Array.isArray(rawChara.training_level_info_array)) {
        for (const item of rawChara.training_level_info_array) {
          if (!item || typeof item !== 'object') continue;
          const rec = item as Record<string, unknown>;
          const cid = n(rec.command_id);
          // Skip temporary Summer Camp Lv.5 overrides (601..605) when reading persistent base levels.
          if (cid >= 601 && cid <= 605) continue;
          const f = cmdToFac(cid);
          const lvl = n(rec.level);
          if (f >= 0 && lvl > 0) {
            levels[f] = lvl;
            hasLevels = true;
          }
        }
      }
      const offered: Array<[number, number, number, number, number]> = [
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0]
      ];
      let hasOffers = false;
      const failRates: [number, number, number, number, number] = [0, 0, 0, 0, 0];
      let hasFailRates = false;
      if (Array.isArray(rawHome?.command_info_array)) {
        for (const cmd of rawHome.command_info_array) {
          if (!cmd || typeof cmd !== 'object') continue;
          const rec = cmd as Record<string, unknown>;
          const f = cmdToFac(n(rec.command_id));
          if (f < 0) continue;
          if (typeof rec.failure_rate === 'number' && Number.isFinite(rec.failure_rate)) {
            failRates[f] = Math.max(0, Math.trunc(rec.failure_rate));
            hasFailRates = true;
          }
          if (!Array.isArray(rec.params_inc_dec_info_array)) continue;
          for (const p of rec.params_inc_dec_info_array) {
            if (!p || typeof p !== 'object') continue;
            const pr = p as Record<string, unknown>;
            const t = n(pr.target_type);
            const v = n(pr.value);
            if (t >= 1 && t <= 5 && v > 0) {
              offered[f]![t - 1] = (offered[f]![t - 1] ?? 0) + v;
              hasOffers = true;
            }
          }
        }
      }
      this.#recordHistoryEntry({
        turn: packet.turn,
        cardId: packet.card_id,
        scenarioId: packet.scenario_id,
        stats: [
          n(rawChara.speed),
          n(rawChara.stamina),
          n(rawChara.power),
          n(rawChara.guts),
          n(rawChara.wiz)
        ],
        energy: n(rawChara.vital, 100),
        skillPoints: n(rawChara.skill_point),
        fans: packet.fans || n(rawChara.fans),
        mood: n(rawChara.motivation, 3),
        evaluationValue:
          this.liveTurn?.turn === packet.turn ? this.liveTurn.evaluation_value : null,
        facilityLevels: hasLevels ? levels : undefined,
        offeredGains: hasOffers ? offered : undefined,
        offeredFailRates: hasFailRates ? failRates : undefined,
        skillIds: rawSkills,
        aptitudes: extractHistoryAptitudes(rawChara),
        skillTips: extractHistorySkillTips(rawChara.skill_tips_array),
        timestamp
      });
    }
  }

  #applyLiveEvent(event: LiveCareerEventPayload): void {
    if (isCareerSessionFinished(this.careerSession)) return;

    if (event.cleared || (event.story_id <= 0 && event.choice_count === 0)) {
      this.liveEvent = null;
      this.liveEventEffects = null;
      return;
    }
    const prevEvent = this.liveEvent;
    const sameStory = prevEvent !== null && prevEvent.story_id === event.story_id;
    const mergedEvent: LiveCareerEventPayload = sameStory
      ? {
          ...prevEvent,
          ...event,
          turn: event.turn > 1 || prevEvent.turn <= 1 ? event.turn : prevEvent.turn,
          card_id: event.card_id || prevEvent.card_id,
          scenario_id: event.scenario_id || prevEvent.scenario_id,
          support_card_id: event.support_card_id || prevEvent.support_card_id,
          chara_id: event.chara_id || prevEvent.chara_id,
          choices: event.choices?.length ? event.choices : prevEvent.choices
        }
      : event;
    this.liveEvent = mergedEvent;

    const keepExistingEffects =
      sameStory &&
      Boolean(this.liveEventEffects) &&
      (this.liveEventEffects!.story_id === 0 ||
        this.liveEventEffects!.story_id === mergedEvent.story_id);
    if (!keepExistingEffects) {
      const cached = this.eventEffectsCache.get(mergedEvent.story_id);
      this.liveEventEffects = cached
        ? { story_id: mergedEvent.story_id, cached: true, choices: cached }
        : null;
    }

    const prev = this.liveTurnHistory;
    const last = prev[prev.length - 1];
    if (last && last.turn === mergedEvent.turn && last.cardId === mergedEvent.card_id) {
      const existing = last.eventStoryIds ?? [];
      if (!existing.includes(mergedEvent.story_id)) {
        this.liveTurnHistory = [
          ...prev.slice(0, -1),
          { ...last, eventStoryIds: [...existing, mergedEvent.story_id] }
        ];
      }
    }
  }

  #applyLiveTrainingSelect(selection: LiveTrainingSelectPayload): void {
    if (isCareerSessionFinished(this.careerSession)) return;

    this.liveTrainingSelect = selection;
  }

  #applyLiveEventEffects(effects: LiveEventEffectsPayload): void {
    if (isCareerSessionFinished(this.careerSession)) return;

    if (effects.story_id > 0) {
      const next = new Map(this.eventEffectsCache);
      next.set(effects.story_id, effects.choices);
      this.eventEffectsCache = next;
    }
    if (!this.liveEvent || effects.story_id === 0 || this.liveEvent.story_id === effects.story_id) {
      this.liveEventEffects = effects;
    }
  }

  #applyLiveFactors(factors: LiveCareerFactorsPayload): void {
    const prev = this.liveFactors;
    let merged: LiveCareerFactorsPayload = factors;
    if (prev && isSameSparkRun(prev, factors)) {
      const incomingHasStats = factors.stats.some((v) => v > 0);
      merged = {
        capture_id: factors.capture_id,
        trained_chara_id: factors.trained_chara_id || prev.trained_chara_id,
        card_id: factors.card_id || prev.card_id,
        scenario_id: factors.scenario_id || prev.scenario_id,
        rank_score: factors.rank_score || prev.rank_score,
        rarity: incomingHasStats ? factors.rarity : prev.rarity || factors.rarity,
        stats: incomingHasStats ? factors.stats : prev.stats,
        aptitudes: factors.aptitudes ?? prev.aptitudes,
        factors: factors.factors.length > 0 ? factors.factors : prev.factors,
        candidate_factors: factors.candidate_factors,
        lineage: factors.lineage ?? prev.lineage,
        reroll_count: Math.max(factors.reroll_count, prev.reroll_count),
        max_reroll_count: factors.max_reroll_count ?? prev.max_reroll_count,
        skill_ids: factors.skill_ids.length > 0 ? factors.skill_ids : prev.skill_ids,
        win_saddle_ids:
          factors.win_saddle_ids.length > 0 ? factors.win_saddle_ids : prev.win_saddle_ids,
        stage: factors.stage
      };
    }

    merged = this.#fillFactorsFromLiveRun(merged);

    const packet = this.livePacket;
    if (
      !merged.lineage &&
      packet?.card_id === merged.card_id &&
      packet.scenario_id === merged.scenario_id
    ) {
      merged = { ...merged, lineage: careerPacketLineage(packet) };
    }

    this.liveFactors = merged;
    this.liveRacePreview = null;
  }

  // The spark screen response can carry only the rank score and the rolled factors.
  #fillFactorsFromLiveRun(factors: LiveCareerFactorsPayload): LiveCareerFactorsPayload {
    // An earlier run's turn and packet can still be here if this run's phase frame was missed.
    const runCardId =
      factors.card_id ||
      this.livePhase?.card_id ||
      this.livePacket?.card_id ||
      this.liveTurn?.card_id ||
      0;
    const isSameRun = (source: { card_id: number }): boolean =>
      source.card_id === 0 || source.card_id === runCardId;

    const turn = this.liveTurn && isSameRun(this.liveTurn) ? this.liveTurn : null;
    const packet = this.livePacket && isSameRun(this.livePacket) ? this.livePacket : null;
    if (!turn && !packet) return factors;

    // The last training.turn can predate the final skill shop, so prefer a packet at least as recent.
    const isPacketCurrent = packet !== null && (!turn || packet.turn >= turn.turn);
    const trainee = isPacketCurrent ? careerPacketTrainee(packet) : null;
    const liveSkillIds = trainee?.skillIds.length
      ? trainee.skillIds
      : (turn?.skills.map((skill) => skill.skill_id) ?? []);

    const filled: LiveCareerFactorsPayload = {
      ...factors,
      card_id: runCardId,
      scenario_id: factors.scenario_id || turn?.scenario_id || packet?.scenario_id || 0,
      rank_score: factors.rank_score || turn?.evaluation_value || 0,
      aptitudes: factors.aptitudes ?? trainee?.aptitudes ?? turn?.aptitudes ?? null,
      skill_ids: factors.skill_ids.length > 0 ? factors.skill_ids : liveSkillIds,
      win_saddle_ids:
        factors.win_saddle_ids.length > 0
          ? factors.win_saddle_ids
          : extractPacketWinSaddleIds(packet)
    };

    const hasStats = factors.stats.some((stat) => stat > 0);
    if (hasStats) return filled;

    return {
      ...filled,
      stats: trainee?.stats ?? turn?.stats ?? factors.stats,
      rarity: turn?.star || factors.rarity
    };
  }

  #applyLiveRacePreview(preview: LiveCareerRacePreviewPayload | null): void {
    if (isCareerSessionFinished(this.careerSession)) return;

    this.liveRacePreview = preview;
  }

  #applyLiveRaceData(race: LiveRaceDataPayload): void {
    if (race.active) {
      this.liveRace = race;
      return;
    }

    if (this.liveRace && this.liveRace.capture_id === race.capture_id) {
      this.liveRace = null;
    }
  }

  #applyLiveRaceLifecycle(lifecycle: LiveRaceLifecyclePayload): void {
    if (lifecycle.cleared) {
      this.liveRace = null;
      return;
    }

    if (
      lifecycle.state === 'ended' &&
      this.liveRace &&
      (!lifecycle.capture_id || this.liveRace.capture_id === lifecycle.capture_id)
    ) {
      this.liveRace = null;
    }
  }

  #applyLiveRaceResult(result: LiveRaceResultPayload): void {
    if (isCareerSessionFinished(this.careerSession)) return;

    this.lastRaceResult = result;
    const prev = this.liveTurnHistory;
    const last = prev[prev.length - 1];
    const prior = prev.length >= 2 ? (prev[prev.length - 2] ?? null) : null;
    const lastIsPostRaceEntry =
      last !== undefined &&
      ((result.turn > 0 && last.turn === result.turn + 1) ||
        (prior !== null &&
          last.fans > prior.fans &&
          (result.turn === 0 || last.turn === result.turn)));

    if (lastIsPostRaceEntry && last) {
      this.#pendingRaceResult = null;
      this.liveTurnHistory = [
        ...prev.slice(0, -1),
        {
          ...last,
          raceResult: {
            programId: result.program_id,
            resultRank: result.result_rank,
            statGains: [...result.stat_gains],
            skillPoints: result.skill_points,
            energyDelta: result.energy_delta,
            fans: result.fans
          }
        }
      ];
    } else {
      this.#pendingRaceResult = result;
    }
  }

  #applyLiveInspiration(inspiration: LiveCareerInspirationPayload): void {
    if (isCareerSessionFinished(this.careerSession)) return;

    const existingFirst = this.inspirationEventsByTurn.values().next().value as
      LiveCareerInspirationPayload | undefined;
    const isNewRun =
      inspiration.turn <= 1 ||
      (existingFirst !== undefined &&
        existingFirst.card_id > 0 &&
        inspiration.card_id > 0 &&
        existingFirst.card_id !== inspiration.card_id);
    const next = isNewRun
      ? new Map<number, LiveCareerInspirationPayload>()
      : new Map(this.inspirationEventsByTurn);
    next.set(inspiration.turn, inspiration);
    this.inspirationEventsByTurn = next;
  }

  // An idle run can start with a phase frame while an earlier run is still on screen.
  #isPhaseOfAnotherRun(phase: LiveCareerPhasePayload): boolean {
    const liveRunId = this.#liveRunId();
    if (liveRunId !== null && phase.single_mode_chara_id !== null) {
      return phase.single_mode_chara_id !== liveRunId;
    }

    const liveCardIds = [this.liveTurn, this.livePacket, this.livePhase, this.liveFactors]
      .map((source) => source?.card_id ?? 0)
      .filter((cardId) => cardId > 0);
    return phase.card_id > 0 && liveCardIds.length > 0 && !liveCardIds.includes(phase.card_id);
  }

  #applyLivePhase(phasePayload: LiveCareerPhasePayload): void {
    const isLateFrame = this.#isLateFrameOfFinishedCareer({
      cardId: phasePayload.card_id,
      turn: phasePayload.turn,
      runId: phasePayload.single_mode_chara_id
    });
    if (isLateFrame) return;

    // Without a card, the companion does not know the run yet, so the last one stays finished.
    if (phasePayload.card_id > 0) {
      this.careerSession = transitionCareerSession(this.careerSession, { type: 'run-frame' });
    }
    if (this.#isPhaseOfAnotherRun(phasePayload)) this.#clearRunState();
    this.#clearStaleRacePreview(phasePayload.turn);
    this.livePhase = phasePayload;
    if (phasePayload.phase === 'training') {
      this.liveSkillShopOverlay = null;
      return;
    }
    if (
      phasePayload.skill_points !== null ||
      phasePayload.skills.length > 0 ||
      phasePayload.skill_tips.length > 0
    ) {
      const overlay: LiveSkillShopOverlay = {
        turn: phasePayload.turn || this.liveTurn?.turn || this.livePacket?.turn || 1,
        card_id: phasePayload.card_id || this.liveTurn?.card_id || this.livePacket?.card_id || 0,
        scenario_id:
          phasePayload.scenario_id ||
          this.liveTurn?.scenario_id ||
          this.livePacket?.scenario_id ||
          1,
        skill_points: phasePayload.skill_points,
        stats: phasePayload.stats ? [...phasePayload.stats] : null,
        aptitudes: phasePayload.aptitudes,
        skills: phasePayload.skills.map((s) => ({ ...s })),
        skill_tips: phasePayload.skill_tips.map((t) => ({ ...t }))
      };
      this.liveSkillShopOverlay = overlay;
      if (
        this.liveTurn &&
        (phasePayload.card_id === 0 ||
          this.liveTurn.card_id === 0 ||
          phasePayload.card_id === this.liveTurn.card_id)
      ) {
        this.liveTurn = {
          ...this.liveTurn,
          skill_points: phasePayload.skill_points ?? this.liveTurn.skill_points,
          stats: phasePayload.stats ? [...phasePayload.stats] : this.liveTurn.stats,
          skills:
            phasePayload.skills.length > 0
              ? phasePayload.skills.map((s) => ({ ...s }))
              : this.liveTurn.skills
        };
      }
    }
  }

  #applyLiveTeamTrial(match: LiveTeamTrialMatchPayload): void {
    const isNew = this.liveTeamTrial?.fileName !== match.fileName;
    this.liveTeamTrial = match;
    if (isNew) {
      this.teamTrialArchiveCount = Math.max(this.teamTrialArchiveCount + 1, 1);
      broadcastCompanionTeamTrialMatch(match, this.companionHttpOrigin);
    }
  }

  async #refreshTeamTrialArchiveCount(): Promise<void> {
    if (!this.active) return;
    const entries = await listCompanionTeamTrials(this.companionHttpOrigin, {
      fetcher: this.#fetcher
    });
    if (!this.active || entries === null) return;
    this.teamTrialArchiveCount = Math.max(entries.length, this.liveTeamTrial ? 1 : 0);
    this.#scheduleStateBroadcast();
  }

  async #refreshFollowedFriendRentals(): Promise<void> {
    if (!this.active || !this.companionHttpOrigin) return;
    try {
      const response = await this.#fetcher(`${this.companionHttpOrigin}/api/friends/rentals`, {
        cache: 'no-store'
      });
      if (!response.ok || !this.active) return;
      const body = (await response.json()) as { rentals?: unknown } | unknown[];
      const list = Array.isArray(body) ? body : body?.rentals;
      const parsed = parseFollowedFriendRentalList(list);
      if (!this.active) return;
      if (parsed.length > 0 || this.followedFriendRentals.length === 0) {
        this.followedFriendRentals = parsed;
        this.#scheduleStateBroadcast();
      }
    } catch {
      return;
    }
  }

  #recordHistoryEntry(entry: TurnHistoryEntry): void {
    const prev = this.liveTurnHistory;
    const last = prev[prev.length - 1];
    if (
      !last ||
      last.cardId !== entry.cardId ||
      last.scenarioId !== entry.scenarioId ||
      entry.turn < last.turn
    ) {
      this.#pendingRaceResult = null;
      this.liveTurnHistory = [entry];
      return;
    }

    let nextEntry = entry;
    const pending = this.#pendingRaceResult;
    if (
      pending &&
      !nextEntry.raceResult &&
      entry.turn > last.turn &&
      (pending.turn === 0 || entry.turn === pending.turn || entry.turn === pending.turn + 1)
    ) {
      nextEntry = {
        ...entry,
        raceResult: {
          programId: pending.program_id,
          resultRank: pending.result_rank,
          statGains: [...pending.stat_gains],
          skillPoints: pending.skill_points,
          energyDelta: pending.energy_delta,
          fans: pending.fans
        }
      };
      this.#pendingRaceResult = null;
    }

    if (last.turn === nextEntry.turn) {
      this.liveTurnHistory = [
        ...prev.slice(0, -1),
        {
          ...nextEntry,
          evaluationValue: nextEntry.evaluationValue ?? last.evaluationValue,
          facilityLevels: nextEntry.facilityLevels ?? last.facilityLevels,
          offeredGains: nextEntry.offeredGains ?? last.offeredGains,
          offeredFailRates: nextEntry.offeredFailRates ?? last.offeredFailRates,
          offeredRainbowFlags: nextEntry.offeredRainbowFlags ?? last.offeredRainbowFlags,
          skillIds: nextEntry.skillIds ?? last.skillIds,
          aptitudes: nextEntry.aptitudes ?? last.aptitudes,
          skillTips: nextEntry.skillTips ?? last.skillTips,
          eventStoryIds: last.eventStoryIds,
          raceResult: nextEntry.raceResult ?? last.raceResult
        }
      ];
      return;
    }
    this.liveTurnHistory = [...prev, nextEntry].slice(-80);
  }

  #applyDesktopStatus(status: DesktopCompanionStatus): void {
    this.desktopStatus = status;
    this.desktopHandlesUploads = status.uploadKey;
    if (status.uploadKey) {
      this.tokenHandedOff = true;
    }
    if (this.#forwarder) {
      this.#forwarder.setEnabled(this.#userAutoSyncEnabled && !status.uploadKey);
    }
  }

  #maybeHandoffTokenDirect(): void {
    const token = this.#authTokens.companionToken;
    if (!token || this.connectionState !== 'connected') return;
    if (!this.desktopStatus || this.desktopStatus.uploadKey) return;
    if (this.#handedOffToken === token) return;
    this.sendCompanionToken(token);
  }

  #startPairingFromSearchOrSaved(search: string): CompanionBridgeConnectInput | null {
    const fromUrl = parsePairingFromSearch(search);
    if (fromUrl) {
      void this.connect(fromUrl).catch(() => undefined);
      return fromUrl;
    }

    const saved = readSavedPairing();
    if (saved) {
      void this.connect(saved).catch(() => {
        if (this.active && !this.standbyOtherTab) void this.autoPair(saved.endpoint);
      });
      return saved;
    }

    void this.autoPair(DEFAULT_COMPANION_WS_ENDPOINT);
    return null;
  }

  async #connectDescriptor(descriptor: ClientConnectionDescriptor): Promise<void> {
    try {
      this.companionHttpOrigin = httpOriginFromWsEndpoint(descriptor.endpoint);
      rememberCompanionHttpOrigin(this.companionHttpOrigin);
    } catch {
      /* Keep previous HTTP origin on invalid endpoint. */
    }
    if (this.#bridge) {
      await this.#bridge.connect(descriptor);
      return;
    }
    this.#postToWorker({ type: 'connect', descriptor });
  }

  #postChannel(message: LeaderChannelMessage): void {
    if (!this.#leaderChannel) return;
    try {
      this.#leaderChannel.postMessage(message);
    } catch {
      /* Channel may already be closing or payload uncloneable. */
    }
  }

  #snapshotMirroredState(): MirroredBridgeState {
    return {
      connectionState: this.connectionState,
      lastError: this.lastError,
      lastEventAt: this.lastEventAt,
      companionHttpOrigin: this.companionHttpOrigin,
      envelopes: this.envelopes.slice(0, MAX_ENVELOPE_LOG),
      desktopHandlesUploads: this.desktopHandlesUploads,
      desktopStatus: this.desktopStatus ? $state.snapshot(this.desktopStatus) : null,
      tokenHandedOff: this.tokenHandedOff,
      careerSession: $state.snapshot(this.careerSession),
      liveTurn: this.liveTurn,
      liveTurnAt: this.liveTurnAt,
      livePacket: this.livePacket,
      livePacketAt: this.livePacketAt,
      liveEvent: this.liveEvent,
      liveEventEffects: this.liveEventEffects,
      liveTrainingSelect: this.liveTrainingSelect,
      liveFactors: this.liveFactors,
      liveRacePreview: this.liveRacePreview,
      liveRace: this.liveRace,
      lastRaceResult: this.lastRaceResult,
      inspirationEvents: Array.from(this.inspirationEventsByTurn.entries()),
      livePhase: this.livePhase,
      livePreCareer: this.livePreCareer,
      liveIdleTraining: this.liveIdleTraining,
      followedFriendRentals: this.followedFriendRentals,
      liveSkillShopOverlay: this.liveSkillShopOverlay,
      liveTeamTrial: this.liveTeamTrial,
      teamTrialArchiveCount: this.teamTrialArchiveCount,
      liveTurnHistory: this.liveTurnHistory,
      activeRun: this.activeRun ? $state.snapshot(this.activeRun) : null,
      detectedTrainerId: this.detectedTrainerId,
      accountNotLinked: this.accountNotLinked ? $state.snapshot(this.accountNotLinked) : null,
      sessionUnauthorized: this.sessionUnauthorized,
      syncPendingCount: this.syncPendingCount,
      syncUploadedCount: this.syncUploadedCount,
      syncFailedCount: this.syncFailedCount,
      lastSyncAt: this.lastSyncAt,
      lastSyncError: this.lastSyncError
    };
  }

  #scheduleStateBroadcast(): void {
    if (!this.#worker || !this.#leaderChannel || this.standbyOtherTab || this.#broadcastQueued) {
      return;
    }
    this.#broadcastQueued = true;
    queueMicrotask(() => {
      this.#broadcastQueued = false;
      if (!this.active || !this.#worker || !this.#leaderChannel || this.standbyOtherTab) return;
      this.#postChannel({ type: 'state-sync', state: this.#snapshotMirroredState() });
    });
  }

  #applyMirroredState(state: MirroredBridgeState): void {
    this.#setConnectionState(state.connectionState);
    this.lastError = state.lastError;
    this.lastEventAt = state.lastEventAt;
    clientLastEvent.set(state.lastEventAt);
    this.companionHttpOrigin = state.companionHttpOrigin;
    this.envelopes = state.envelopes;
    this.desktopHandlesUploads = state.desktopHandlesUploads;
    this.desktopStatus = state.desktopStatus;
    this.tokenHandedOff = state.tokenHandedOff;
    this.careerSession = readCareerSessionState(state.careerSession);
    this.liveTurn = state.liveTurn;
    this.liveTurnAt = state.liveTurnAt;
    this.livePacket = state.livePacket;
    this.livePacketAt = state.livePacketAt;
    this.liveEvent = state.liveEvent;
    this.liveEventEffects = state.liveEventEffects;
    this.liveTrainingSelect = state.liveTrainingSelect;
    this.liveFactors = state.liveFactors;
    this.liveRacePreview = state.liveRacePreview;
    this.liveRace = state.liveRace;
    this.lastRaceResult = state.lastRaceResult;
    this.inspirationEventsByTurn = new Map(state.inspirationEvents);
    this.livePhase = state.livePhase;
    this.livePreCareer = state.livePreCareer;
    this.liveIdleTraining = state.liveIdleTraining;
    this.followedFriendRentals = state.followedFriendRentals;
    this.liveSkillShopOverlay = state.liveSkillShopOverlay;
    this.liveTeamTrial = state.liveTeamTrial;
    this.teamTrialArchiveCount = state.teamTrialArchiveCount;
    this.liveTurnHistory = state.liveTurnHistory;
    this.activeRun = state.activeRun;
    this.detectedTrainerId = state.detectedTrainerId;
    this.accountNotLinked = state.accountNotLinked;
    this.sessionUnauthorized = state.sessionUnauthorized;
    this.syncPendingCount = state.syncPendingCount;
    this.syncUploadedCount = state.syncUploadedCount;
    this.syncFailedCount = state.syncFailedCount;
    this.lastSyncAt = state.lastSyncAt;
    this.lastSyncError = state.lastSyncError;
  }

  #setupLeaderChannel(): void {
    if (typeof BroadcastChannel === 'undefined' || this.#leaderChannel) return;
    this.#leaderChannel = new BroadcastChannel(LEADER_CHANNEL_NAME);
    this.#leaderChannel.onmessage = (event: MessageEvent<LeaderChannelMessage>) => {
      const data = event.data;
      if (!data || !this.active) return;

      if (this.standbyOtherTab) {
        if (data.type === 'state-sync') {
          this.#applyMirroredState(data.state);
        } else if (data.type === 'leader-released') {
          this.#waitForLeaderLock();
        }
        return;
      }

      if (!this.#worker) return;
      switch (data.type) {
        case 'request-state':
          this.#postChannel({ type: 'state-sync', state: this.#snapshotMirroredState() });
          break;
        case 'proxy-command':
          this.#postToWorker({ type: 'send-command', command: data.command });
          break;
        case 'proxy-snapshot':
          this.#postToWorker({ type: 'request-snapshot' });
          break;
        case 'proxy-auto-pair':
          void this.autoPair(data.endpoint);
          break;
        case 'proxy-disconnect':
          this.disconnect();
          break;
      }
    };
  }

  #waitForLeaderLock(): void {
    if (!this.active || !this.standbyOtherTab) return;
    if (
      this.#leaderWaitController ||
      typeof navigator === 'undefined' ||
      !navigator.locks?.request
    ) {
      return;
    }

    const generation = this.#activationGeneration;
    const controller = new AbortController();
    this.#leaderWaitController = controller;
    void navigator.locks
      .request(LEADER_LOCK_NAME, { signal: controller.signal }, async () => {
        if (this.#leaderWaitController === controller) {
          this.#leaderWaitController = null;
        }
        if (!this.active || generation !== this.#activationGeneration) return;
        this.standbyOtherTab = false;
        this.#startWorker();

        try {
          await new Promise<void>((resolve) => {
            this.#releaseLeaderLock = resolve;
          });
        } finally {
          this.#releaseLeaderLock = null;
        }
      })
      .finally(() => {
        if (this.#leaderWaitController === controller) {
          this.#leaderWaitController = null;
        }
        if (
          generation === this.#activationGeneration &&
          !this.standbyOtherTab &&
          this.#leaderChannel
        ) {
          this.#postChannel({ type: 'leader-released' });
        }
      })
      .catch(() => {
        if (this.#leaderWaitController === controller) {
          this.#leaderWaitController = null;
        }
      });
  }

  async #acquireLeaderAndBoot(): Promise<void> {
    if (!this.active) return;

    if (typeof navigator !== 'undefined' && navigator.locks?.request) {
      const generation = this.#activationGeneration;
      let acquired = false;
      void navigator.locks
        .request(LEADER_LOCK_NAME, { ifAvailable: true }, async (lock) => {
          if (!this.active || generation !== this.#activationGeneration) return;
          if (!lock) {
            this.standbyOtherTab = true;
            this.isBackgroundWorkerActive = false;
            this.#postChannel({ type: 'request-state' });
            this.#waitForLeaderLock();
            return;
          }

          acquired = true;
          this.standbyOtherTab = false;
          this.#startWorker();

          try {
            await new Promise<void>((resolve) => {
              this.#releaseLeaderLock = resolve;
            });
          } finally {
            this.#releaseLeaderLock = null;
          }
        })
        .finally(() => {
          if (acquired && generation === this.#activationGeneration && this.#leaderChannel) {
            this.#postChannel({ type: 'leader-released' });
          }
        })
        .catch(() => undefined);
      return;
    }

    this.standbyOtherTab = false;
    this.#startWorker();
  }

  #startWorker(): void {
    if (this.#worker || !this.active) return;
    const worker = new Worker(new URL('./companion-worker.ts', import.meta.url), {
      type: 'module'
    });
    this.#worker = worker;
    this.isBackgroundWorkerActive = true;

    worker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      const msg = event.data;
      switch (msg.type) {
        case 'connection': {
          const becameConnected = msg.state === 'connected' && this.connectionState !== 'connected';
          this.#setConnectionState(msg.state);
          if (
            msg.state === 'not-installed' ||
            msg.state === 'detected' ||
            msg.state === 'cloud-fallback'
          ) {
            this.liveRace = null;
          }
          if (msg.timestamp) {
            this.lastEventAt = msg.timestamp;
            clientLastEvent.set(msg.timestamp);
          }
          if (becameConnected) {
            void this.#refreshTeamTrialArchiveCount();
            void this.#refreshFollowedFriendRentals();
          }
          this.#scheduleStateBroadcast();
          break;
        }
        case 'envelope-summary':
          this.#recordEnvelopeSummary(msg.summary);
          this.lastEventAt = msg.summary.timestamp;
          clientLastEvent.set(msg.summary.timestamp);
          this.#scheduleStateBroadcast();
          break;
        case 'detected-trainer':
          this.detectedTrainerId = msg.accountId;
          this.#scheduleStateBroadcast();
          break;
        case 'desktop-status':
          this.#applyDesktopStatus(msg.status);
          this.#scheduleStateBroadcast();
          break;
        case 'token-handed-off':
          this.tokenHandedOff = true;
          this.#scheduleStateBroadcast();
          break;
        case 'career-turn':
          this.#applyLiveTurn(msg.turn, msg.timestamp);
          this.#scheduleStateBroadcast();
          break;
        case 'career-packet':
          if (this.#receiveLivePacket(msg.packet, msg.timestamp)) {
            this.#scheduleStateBroadcast();
          }
          break;
        case 'career-event':
          this.#applyLiveEvent(msg.event);
          this.#scheduleStateBroadcast();
          break;
        case 'career-event-effects':
          this.#applyLiveEventEffects(msg.effects);
          this.#scheduleStateBroadcast();
          break;
        case 'career-training-select':
          this.#applyLiveTrainingSelect(msg.selection);
          this.#scheduleStateBroadcast();
          break;
        case 'career-factors':
          this.#applyLiveFactors(msg.factors);
          this.#scheduleStateBroadcast();
          break;
        case 'career-race-preview':
          this.#applyLiveRacePreview(msg.preview);
          this.#scheduleStateBroadcast();
          break;
        case 'career-race-result':
          this.#applyLiveRaceResult(msg.result);
          this.#scheduleStateBroadcast();
          break;
        case 'career-inspiration':
          this.#applyLiveInspiration(msg.inspiration);
          this.#scheduleStateBroadcast();
          break;
        case 'career-phase':
          this.#applyLivePhase(msg.phase);
          this.#scheduleStateBroadcast();
          break;
        case 'career-pre-career':
          this.livePreCareer = msg.state;
          this.#scheduleStateBroadcast();
          break;
        case 'career-idle-training':
          this.liveIdleTraining = msg.training;
          this.#scheduleStateBroadcast();
          break;
        case 'veterans-added':
          if (this.#handleVeteransAdded(msg.cardIds)) {
            this.#scheduleStateBroadcast();
          }
          break;
        case 'friends-rentals':
          this.followedFriendRentals = msg.rentals;
          this.#scheduleStateBroadcast();
          break;
        case 'team-trials-match':
          this.#applyLiveTeamTrial(msg.match);
          this.#scheduleStateBroadcast();
          break;
        case 'race-data':
          this.#applyLiveRaceData(msg.race);
          this.#scheduleStateBroadcast();
          break;
        case 'race-lifecycle':
          this.#applyLiveRaceLifecycle(msg.lifecycle);
          this.#scheduleStateBroadcast();
          break;
        case 'screenshot-request':
          void handleCompanionScreenshotRequest(
            this.companionHttpOrigin,
            msg.request,
            this.#fetcher
          );
          break;
        case 'sync-snapshot':
          this.#applyForwarderSnapshot(msg.snapshot);
          if (this.#accountId) {
            writeStoredActiveRun(this.#accountId, msg.snapshot.activeRun);
          }
          this.#scheduleStateBroadcast();
          break;
        case 'session-unauthorized':
          this.sessionUnauthorized = true;
          this.#scheduleStateBroadcast();
          break;
        case 'pairing-rejected':
          clearSavedPairing();
          if (this.active && !this.standbyOtherTab && !this.#manualDisconnect) {
            this.#clearAutoPairTimer();
            const targetEndpoint = msg.endpoint || DEFAULT_COMPANION_WS_ENDPOINT;
            this.#autoPairTimer = setTimeout(() => {
              void this.autoPair(targetEndpoint);
            }, 300);
          }
          break;
        case 'error':
          this.lastError = msg.message;
          this.#scheduleStateBroadcast();
          break;
        case 'flushed': {
          const resolve = this.#flushWaiters.get(msg.requestId);
          if (resolve) {
            this.#flushWaiters.delete(msg.requestId);
            resolve();
          }
          break;
        }
      }
    };

    worker.onerror = (event) => {
      this.lastError = event.message || 'Companion background worker failed.';
      this.#scheduleStateBroadcast();
    };

    this.#postToWorker({
      type: 'set-auth',
      companionToken: this.#authTokens.companionToken,
      bearerToken: this.#authTokens.bearerToken
    });
    this.#postToWorker({ type: 'set-auto-sync', enabled: this.#userAutoSyncEnabled });
    if (this.#accountId) {
      this.#postToWorker({
        type: 'set-account',
        accountId: this.#accountId,
        activeRun: readStoredActiveRunFromSession(this.#accountId)
      });
    }

    this.#startPairingFromSearchOrSaved(this.#initialSearch);
  }

  #postToWorker(message: WorkerInboundMessage): void {
    this.#worker?.postMessage(message);
  }

  #setConnectionState(next: ClientConnectionState): void {
    this.connectionState = next;
    clientConnection.set(next);
  }

  #recordEnvelopeSummary(summary: CompanionEnvelopeSummary): void {
    const alreadyLogged = this.envelopes.some(
      (item) => item.messageId === summary.messageId && item.sequence === summary.sequence
    );
    if (!alreadyLogged) {
      this.envelopes = [summary, ...this.envelopes].slice(0, MAX_ENVELOPE_LOG);
    }
  }

  #applyForwarderSnapshot(snap: IngestForwarderSnapshot): void {
    this.activeRun = snap.activeRun;
    if (snap.detectedAccountId) {
      this.detectedTrainerId = snap.detectedAccountId;
    }
    this.accountNotLinked = snap.accountNotLinked;
    this.syncPendingCount = snap.pendingCount;
    this.syncUploadedCount = snap.uploadedCount;
    this.syncFailedCount = snap.failedCount;
    this.lastSyncAt = snap.lastUploadedAt;
    this.lastSyncError = snap.lastError;
  }

  #clearAutoPairTimer(): void {
    if (this.#autoPairTimer) clearTimeout(this.#autoPairTimer);
    this.#autoPairTimer = undefined;
  }
}

export function httpOriginFromWsEndpoint(wsEndpoint: string): string {
  const parsed = new URL(wsEndpoint.trim());
  if (!['ws:', 'wss:'].includes(parsed.protocol)) {
    throw new Error('Pairing endpoint must use WebSocket transport.');
  }
  if (!['127.0.0.1', '[::1]', 'localhost'].includes(parsed.hostname)) {
    throw new Error('Pairing endpoint must stay on this device.');
  }
  const httpProtocol = parsed.protocol === 'wss:' ? 'https:' : 'http:';
  return `${httpProtocol}//${parsed.host}`;
}

export function pairUrlFromWsEndpoint(wsEndpoint: string): string {
  return `${httpOriginFromWsEndpoint(wsEndpoint)}/pair`;
}

export function parsePairingFromSearch(search: string): CompanionBridgeConnectInput | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const endpoint = params.get('endpoint')?.trim();
  const token = params.get('token')?.trim();
  if (!endpoint || !token) return null;
  const ttlRaw = Number(params.get('ttl') ?? 15);
  return {
    endpoint,
    token,
    ttlMinutes: Number.isFinite(ttlRaw) && ttlRaw > 0 ? ttlRaw : 15
  };
}

function readStoredActiveRunFromSession(accountId: string): ActiveManualRunState | null {
  if (!accountId || typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`uma:companion-active-run:${accountId}`);
    return raw ? (JSON.parse(raw) as ActiveManualRunState) : null;
  } catch {
    return null;
  }
}

function readSavedPairing(): CompanionBridgeConnectInput | null {
  try {
    const raw = window.sessionStorage.getItem(PAIRING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CompanionBridgeConnectInput> & { savedAt?: number };
    if (
      typeof parsed.endpoint !== 'string' ||
      typeof parsed.token !== 'string' ||
      !parsed.token.trim()
    )
      return null;
    const ttlMinutes =
      typeof parsed.ttlMinutes === 'number' && parsed.ttlMinutes > 0 ? parsed.ttlMinutes : 15;
    if (typeof parsed.savedAt === 'number' && Date.now() > parsed.savedAt + ttlMinutes * 60_000) {
      window.sessionStorage.removeItem(PAIRING_STORAGE_KEY);
      return null;
    }
    return { endpoint: parsed.endpoint, token: parsed.token, ttlMinutes };
  } catch {
    return null;
  }
}

function savePairing(input: CompanionBridgeConnectInput): void {
  try {
    window.sessionStorage.setItem(
      PAIRING_STORAGE_KEY,
      JSON.stringify({ ...input, savedAt: Date.now() })
    );
  } catch {
    /* Session storage may be disabled. Pairing still works for this route mount. */
  }
}

function clearSavedPairing(): void {
  try {
    window.sessionStorage.removeItem(PAIRING_STORAGE_KEY);
  } catch {
    /* Session storage may be disabled. */
  }
}

function extractHistoryAptitudes(rawChara: Record<string, unknown>): LiveAptitudesPayload | null {
  const nOpt = (v: unknown): number | null =>
    typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null;
  const turf = nOpt(rawChara.proper_ground_turf);
  const dirt = nOpt(rawChara.proper_ground_dirt);
  const short = nOpt(rawChara.proper_distance_short);
  const mile = nOpt(rawChara.proper_distance_mile);
  const middle = nOpt(rawChara.proper_distance_middle);
  const long = nOpt(rawChara.proper_distance_long);
  if (
    turf === null &&
    dirt === null &&
    short === null &&
    mile === null &&
    middle === null &&
    long === null
  ) {
    return null;
  }
  const n = (v: unknown, fb = 1): number =>
    typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : fb;
  return {
    ground: [turf ?? 1, dirt ?? 1],
    distance: [short ?? 1, mile ?? 1, middle ?? 1, long ?? 1],
    style: [
      n(rawChara.proper_running_style_nige),
      n(rawChara.proper_running_style_senko),
      n(rawChara.proper_running_style_sashi),
      n(rawChara.proper_running_style_oikomi)
    ]
  };
}

function extractHistorySkillTips(raw: unknown): LiveSkillTipPayload[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const tips: LiveSkillTipPayload[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const groupId =
      typeof rec.group_id === 'number' && Number.isFinite(rec.group_id)
        ? Math.trunc(rec.group_id)
        : 0;
    if (groupId <= 0) continue;
    const rarity =
      typeof rec.rarity === 'number' && Number.isFinite(rec.rarity) ? Math.trunc(rec.rarity) : 0;
    const level =
      typeof rec.level === 'number' && Number.isFinite(rec.level)
        ? Math.max(1, Math.trunc(rec.level))
        : 1;
    tips.push({ group_id: groupId, rarity, level });
  }
  return tips;
}
