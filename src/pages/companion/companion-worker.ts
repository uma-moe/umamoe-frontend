import { LoopbackWebSocketTransport } from '@/services/client/websocket-transport';
import type {
  ClientConnectionDescriptor,
  ClientConnectionState,
  ClientTransportStatus
} from '@/services/client/client-types';
import { postIngestBatchDirect } from './companion-batch-client';
import {
  extractDetectedTrainerId,
  summarizeEnvelope,
  type CompanionEnvelopeSummary
} from './companion-envelope-summary';
import {
  CompanionIngestForwarder,
  type ActiveManualRunState,
  type IngestForwarderSnapshot
} from './companion-ingest-forwarder';
import {
  isClearedCareerRacePreview,
  parseDesktopCompanionStatus,
  parseLiveCareerEvent,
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
  veteransDeltaCardIds,
  withEventCharaInfo,
  type DesktopCompanionStatus,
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
  type LiveTeamTrialMatchPayload,
  type LiveTrainingSelectPayload,
  type LiveTrainingTurnPayload,
  type ScreenshotRenderRequestPayload
} from './companion-live-state';

export type WorkerInboundMessage =
  | { type: 'connect'; descriptor: ClientConnectionDescriptor }
  | { type: 'disconnect' }
  | { type: 'request-snapshot' }
  | { type: 'send-command'; command: Record<string, unknown> }
  | { type: 'use-cloud-fallback' }
  | { type: 'set-account'; accountId: string; activeRun?: ActiveManualRunState | null }
  | { type: 'set-auto-sync'; enabled: boolean }
  | { type: 'set-auth'; companionToken: string | null; bearerToken: string | null }
  | { type: 'clear-account-not-linked' }
  | { type: 'finalize-run'; overrides?: Record<string, unknown> }
  | { type: 'flush'; requestId: number };

export type WorkerOutboundMessage =
  | { type: 'connection'; state: ClientConnectionState; timestamp?: string }
  | { type: 'envelope-summary'; summary: CompanionEnvelopeSummary }
  | { type: 'detected-trainer'; accountId: string }
  | { type: 'desktop-status'; status: DesktopCompanionStatus }
  | { type: 'token-handed-off' }
  | { type: 'career-turn'; turn: LiveTrainingTurnPayload; timestamp: string }
  | { type: 'career-packet'; packet: LiveCareerPacketPayload; timestamp: string }
  | { type: 'career-event'; event: LiveCareerEventPayload; timestamp: string }
  | { type: 'career-event-effects'; effects: LiveEventEffectsPayload; timestamp: string }
  | { type: 'career-training-select'; selection: LiveTrainingSelectPayload; timestamp: string }
  | {
      type: 'career-factors';
      factors: LiveCareerFactorsPayload;
      timestamp: string;
    }
  | {
      type: 'career-race-preview';
      preview: LiveCareerRacePreviewPayload | null;
      timestamp: string;
    }
  | { type: 'career-race-result'; result: LiveRaceResultPayload; timestamp: string }
  | { type: 'career-inspiration'; inspiration: LiveCareerInspirationPayload; timestamp: string }
  | { type: 'career-phase'; phase: LiveCareerPhasePayload; timestamp: string }
  | { type: 'career-pre-career'; state: LivePreCareerStatePayload; timestamp: string }
  | { type: 'career-idle-training'; training: LiveIdleTrainingPayload; timestamp: string }
  | { type: 'veterans-added'; cardIds: number[] }
  | {
      type: 'friends-rentals';
      rentals: LiveFollowedFriendRentalPayload[];
      timestamp: string;
    }
  | { type: 'team-trials-match'; match: LiveTeamTrialMatchPayload; timestamp: string }
  | { type: 'race-data'; race: LiveRaceDataPayload; timestamp: string }
  | { type: 'race-lifecycle'; lifecycle: LiveRaceLifecyclePayload; timestamp: string }
  | { type: 'screenshot-request'; request: ScreenshotRenderRequestPayload }
  | { type: 'sync-snapshot'; snapshot: IngestForwarderSnapshot }
  | { type: 'session-unauthorized' }
  | { type: 'pairing-rejected'; endpoint: string }
  | { type: 'error'; message: string }
  | { type: 'flushed'; requestId: number };

const RECONNECT_DELAY_MS = 1200;

let companionToken: string | null = null;
let bearerToken: string | null = null;
let currentDescriptor: ClientConnectionDescriptor | null = null;
let manualDisconnect = false;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let connectingPromise: Promise<void> | null = null;
let socketOpen = false;
let userAutoSyncEnabled = true;
let desktopStatus: DesktopCompanionStatus | null = null;
let handedOffToken: string | null = null;
let latestCareerPacket: LiveCareerPacketPayload | null = null;

function post(message: WorkerOutboundMessage): void {
  self.postMessage(message);
}

const transport = new LoopbackWebSocketTransport();
const forwarder = new CompanionIngestForwarder({
  batchPoster: (items, accountId) =>
    postIngestBatchDirect(items, accountId, {
      companionToken,
      bearerToken
    }),
  onSessionUnauthorized: () => post({ type: 'session-unauthorized' })
});

function syncForwarderEnabled(): void {
  const desktopHandlesUploads = Boolean(desktopStatus?.uploadKey);
  forwarder.setEnabled(userAutoSyncEnabled && !desktopHandlesUploads);
}

function maybeHandoffCompanionToken(): void {
  if (!socketOpen || !companionToken || !desktopStatus || desktopStatus.uploadKey) return;
  if (handedOffToken === companionToken) return;
  handedOffToken = companionToken;
  transport.send({ type: 'companion.token', token: companionToken });
  post({ type: 'token-handed-off' });
}

forwarder.subscribe((snapshot) => {
  post({ type: 'sync-snapshot', snapshot });
});

transport.subscribe((envelope) => {
  if (envelope.type === 'client.status') {
    const parsedStatus = parseDesktopCompanionStatus(envelope.payload);
    if (parsedStatus) {
      desktopStatus = parsedStatus;
      syncForwarderEnabled();
      post({ type: 'desktop-status', status: parsedStatus });
      maybeHandoffCompanionToken();
    }
  } else if (envelope.type === 'training.turn') {
    const parsedTurn = parseLiveTrainingTurn(envelope);
    if (parsedTurn) {
      post({ type: 'career-turn', turn: parsedTurn, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'career.packet') {
    const parsedPacket = parseLiveCareerPacket(envelope);
    if (parsedPacket && shouldAcceptCareerPacket(latestCareerPacket, parsedPacket)) {
      latestCareerPacket = parsedPacket;
      post({ type: 'career-packet', packet: parsedPacket, timestamp: envelope.timestamp });
    } else if (parsedPacket && withEventCharaInfo(latestCareerPacket, parsedPacket)) {
      post({ type: 'career-packet', packet: parsedPacket, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'career.event') {
    const parsedEvent = parseLiveCareerEvent(envelope);
    if (parsedEvent) {
      post({ type: 'career-event', event: parsedEvent, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'career.event_effects') {
    const parsedEffects = parseLiveEventEffects(envelope);
    if (parsedEffects) {
      post({ type: 'career-event-effects', effects: parsedEffects, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'career.training_select') {
    const parsedSelection = parseLiveTrainingSelect(envelope);
    if (parsedSelection) {
      post({
        type: 'career-training-select',
        selection: parsedSelection,
        timestamp: envelope.timestamp
      });
    }
  } else if (envelope.type === 'career.factors') {
    const parsedFactors = parseLiveCareerFactors(envelope);
    if (parsedFactors) {
      post({ type: 'career-factors', factors: parsedFactors, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'career.race_preview') {
    if (isClearedCareerRacePreview(envelope)) {
      post({ type: 'career-race-preview', preview: null, timestamp: envelope.timestamp });
    } else {
      const parsedPreview = parseLiveCareerRacePreview(envelope);
      if (parsedPreview) {
        post({
          type: 'career-race-preview',
          preview: parsedPreview,
          timestamp: envelope.timestamp
        });
      }
    }
  } else if (envelope.type === 'career.race_result') {
    const parsedResult = parseLiveRaceResult(envelope);
    if (parsedResult) {
      post({ type: 'career-race-result', result: parsedResult, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'career.inspiration') {
    const parsedInspiration = parseLiveCareerInspiration(envelope);
    if (parsedInspiration) {
      post({
        type: 'career-inspiration',
        inspiration: parsedInspiration,
        timestamp: envelope.timestamp
      });
    }
  } else if (envelope.type === 'career.phase') {
    const parsedPhase = parseLiveCareerPhase(envelope);
    if (parsedPhase) {
      post({ type: 'career-phase', phase: parsedPhase, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'career.pre_career') {
    const parsedPreCareer = parseLivePreCareerState(envelope);
    if (parsedPreCareer) {
      post({ type: 'career-pre-career', state: parsedPreCareer, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'career.idle_training') {
    const parsedTraining = parseLiveIdleTraining(envelope);
    if (parsedTraining) {
      post({
        type: 'career-idle-training',
        training: parsedTraining,
        timestamp: envelope.timestamp
      });
    }
  } else if (envelope.type === 'friends.rentals_snapshot') {
    const parsedRentals = parseLiveFollowedFriendRentals(envelope);
    if (parsedRentals) {
      post({ type: 'friends-rentals', rentals: parsedRentals, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'team_trials.match') {
    const parsedMatch = parseLiveTeamTrialMatch(envelope);
    if (parsedMatch) {
      post({ type: 'team-trials-match', match: parsedMatch, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'race.data') {
    const parsedRace = parseLiveRaceData(envelope);
    if (parsedRace) {
      post({ type: 'race-data', race: parsedRace, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'race.lifecycle') {
    const parsedLifecycle = parseLiveRaceLifecycle(envelope);
    if (parsedLifecycle) {
      post({ type: 'race-lifecycle', lifecycle: parsedLifecycle, timestamp: envelope.timestamp });
    }
  } else if (envelope.type === 'screenshot.request') {
    const parsedReq = parseScreenshotRenderRequest(envelope);
    if (parsedReq) {
      post({ type: 'screenshot-request', request: parsedReq });
    }
  } else if (envelope.type === 'veterans.delta') {
    const veteranCardIds = veteransDeltaCardIds(envelope);
    if (veteranCardIds.length > 0) {
      if (latestCareerPacket && veteranCardIds.includes(latestCareerPacket.card_id)) {
        latestCareerPacket = null;
      }

      post({ type: 'veterans-added', cardIds: veteranCardIds });
    }
  }

  forwarder.ingestEnvelope(envelope);
  const detected = extractDetectedTrainerId(envelope);
  if (detected) {
    post({ type: 'detected-trainer', accountId: detected });
  }
  post({ type: 'envelope-summary', summary: summarizeEnvelope(envelope) });
  if (
    envelope.type === 'error' &&
    !Array.isArray(envelope.payload) &&
    envelope.payload.code === 'PROTOCOL_VERSION'
  ) {
    post({ type: 'connection', state: 'version-incompatible', timestamp: envelope.timestamp });
  } else {
    post({ type: 'connection', state: 'connected', timestamp: envelope.timestamp });
  }
});

transport.subscribeStatus((status: ClientTransportStatus) => {
  if (status === 'open') {
    socketOpen = true;
    handedOffToken = null;
    post({ type: 'connection', state: 'connected' });
    maybeHandoffCompanionToken();
    return;
  }
  socketOpen = false;
  handedOffToken = null;
  if (status !== 'closed' || manualDisconnect) return;

  if (!currentDescriptor || Date.parse(currentDescriptor.expiresAt) <= Date.now()) {
    post({ type: 'connection', state: 'detected' });
    if (currentDescriptor) {
      post({ type: 'pairing-rejected', endpoint: currentDescriptor.endpoint });
    }
    return;
  }

  post({ type: 'connection', state: 'reconnecting' });
  clearReconnect();
  reconnectTimer = setTimeout(() => {
    if (!currentDescriptor || manualDisconnect) return;
    void connectDescriptor(currentDescriptor).catch(() => undefined);
  }, RECONNECT_DELAY_MS);
});

function clearReconnect(): void {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
}

async function connectDescriptor(descriptor: ClientConnectionDescriptor): Promise<void> {
  if (connectingPromise) return connectingPromise;
  currentDescriptor = descriptor;
  manualDisconnect = false;
  clearReconnect();
  post({ type: 'connection', state: 'pairing' });

  connectingPromise = transport
    .connect(descriptor)
    .then(() => post({ type: 'connection', state: 'connected' }))
    .catch((reason: unknown) => {
      const msg =
        reason instanceof Error ? reason.message : 'Could not connect to local companion.';
      post({ type: 'connection', state: 'not-installed' });
      post({ type: 'error', message: msg });
      if (!manualDisconnect) {
        post({ type: 'pairing-rejected', endpoint: descriptor.endpoint });
      }
      throw reason;
    })
    .finally(() => {
      connectingPromise = null;
    });

  return connectingPromise;
}

self.onmessage = (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  switch (msg.type) {
    case 'connect':
      void connectDescriptor(msg.descriptor).catch(() => undefined);
      break;
    case 'disconnect':
      manualDisconnect = true;
      socketOpen = false;
      handedOffToken = null;
      clearReconnect();
      transport.disconnect();
      post({ type: 'connection', state: currentDescriptor ? 'detected' : 'not-installed' });
      break;
    case 'request-snapshot':
      transport.requestSnapshot();
      break;
    case 'send-command':
      transport.send(msg.command);
      break;
    case 'use-cloud-fallback':
      manualDisconnect = true;
      socketOpen = false;
      handedOffToken = null;
      clearReconnect();
      transport.disconnect();
      post({ type: 'connection', state: 'cloud-fallback' });
      break;
    case 'set-account':
      forwarder.setAccountId(msg.accountId);
      if (msg.activeRun) {
        forwarder.setActiveRun(msg.activeRun);
      }
      break;
    case 'set-auto-sync':
      userAutoSyncEnabled = msg.enabled;
      syncForwarderEnabled();
      break;
    case 'set-auth':
      companionToken = msg.companionToken;
      bearerToken = msg.bearerToken;
      maybeHandoffCompanionToken();
      break;
    case 'clear-account-not-linked':
      forwarder.clearAccountNotLinked();
      break;
    case 'finalize-run':
      forwarder.finalizeActiveRun(msg.overrides);
      break;
    case 'flush':
      void forwarder.flush().finally(() => {
        post({ type: 'flushed', requestId: msg.requestId });
      });
      break;
  }
};
