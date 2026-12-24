import { isBorrowedVeteran } from '@/lib/veterans/records/borrowed-veteran';
import type { ClientEnvelope } from '@/services/client/generated/client-envelope';
import {
  postIngestBatchDirect,
  type BatchIngestItem,
  type BatchIngestResponse
} from './companion-batch-client';
import { extractDetectedTrainerId } from './companion-envelope-summary';
import { normalizeRegion, parseLiveCharacters } from './companion-live-state';
import { type CompanionIngestResponse } from './companion-repository';

export type IngestPoster = (
  endpointPath: string,
  accountId: string,
  body: Record<string, unknown> | unknown[]
) => Promise<CompanionIngestResponse>;

export type BatchIngestPoster = (
  items: BatchIngestItem[],
  accountId?: string
) => Promise<BatchIngestResponse>;

export interface AccountNotLinkedNotice {
  accountId: string | null;
  message: string;
}

export interface ActiveManualRunState {
  runId: string;
  cardId: number | null;
  scenarioId: number;
  region: 'global' | 'jp';
  startedAt: string;
  lastTurn: number;
  uploadedTurns: number[];
  lastStats: Record<string, unknown>;
  deck: unknown[];
  summaryMetrics: Record<string, unknown>;
}

export interface IngestForwarderSnapshot {
  enabled: boolean;
  accountId: string;
  detectedAccountId: string | null;
  accountNotLinked: AccountNotLinkedNotice | null;
  activeRun: ActiveManualRunState | null;
  pendingCount: number;
  uploadedCount: number;
  failedCount: number;
  lastUploadedAt: string | null;
  lastError: string;
}

const ACTIVE_RUN_STORAGE_PREFIX = 'uma:companion-active-run:';
const MAX_SENT_KEYS = 4096;
const MAX_ACHIEVEMENTS_BATCH = 2000;
const MAX_RETRY_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 250;
const DEFAULT_BATCH_WINDOW_MS = 120;
const DEFAULT_MAX_BATCH_SIZE = 25;

const ENDPOINT_TO_BATCH_TYPE: Record<string, string> = {
  '/ingest/training-run/turn': 'training_run_turn',
  '/ingest/training-run': 'training_run',
  '/ingest/veteran': 'veterans',
  '/ingest/veteran/append': 'veterans_append',
  '/ingest/profile': 'profile',
  '/ingest/support-roster': 'support_roster',
  '/ingest/trainees': 'trainees',
  '/ingest/gacha-pulls': 'gacha_pulls',
  '/ingest/cm-result': 'cm_result',
  '/ingest/cm-chara-stats': 'cm_chara_stats',
  '/ingest/loh-result': 'loh_result',
  '/ingest/loh-rankings': 'loh_rankings',
  '/ingest/tt-cutoff': 'tt_cutoff',
  '/ingest/event-record': 'event_record',
  '/ingest/play-rewards': 'play_rewards',
  '/ingest/economy': 'economy',
  '/ingest/race-replay': 'race_replay',
  '/ingest/achievements': 'achievements'
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value);
  return null;
}

function createRunUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function statsArrayToObject(stats: unknown): Record<string, unknown> {
  if (Array.isArray(stats) && stats.length >= 5) {
    return {
      speed: Number(stats[0] ?? 0),
      stamina: Number(stats[1] ?? 0),
      power: Number(stats[2] ?? 0),
      guts: Number(stats[3] ?? 0),
      wit: Number(stats[4] ?? 0)
    };
  }
  return isRecord(stats) ? { ...stats } : {};
}

function extractDeckIds(deck: unknown): unknown[] {
  if (!Array.isArray(deck)) return [];
  return deck.map((item) => {
    if (isRecord(item) && typeof item.support_card_id === 'number') {
      return item.support_card_id;
    }
    return item;
  });
}

const BLUE_STAT_LABELS: Record<number, string> = {
  1: 'Speed',
  2: 'Stamina',
  3: 'Power',
  4: 'Guts',
  5: 'Wit'
};

const PINK_APTITUDE_NAMES: Record<number, string> = {
  11: 'Turf',
  12: 'Dirt',
  21: 'Front',
  22: 'Pace',
  23: 'Late',
  24: 'End',
  31: 'Sprint',
  32: 'Mile',
  33: 'Medium',
  34: 'Long'
};

function resolveFactorStars(factorId: number | null, explicitLevel: number | null): number {
  if (explicitLevel !== null && explicitLevel >= 1 && explicitLevel <= 3) return explicitLevel;
  if (factorId !== null && factorId > 0) {
    const tail = factorId % 10;
    if (tail >= 1 && tail <= 3) return tail;
  }
  return 0;
}

function classifySparkFactor(
  factorId: number,
  explicitLevel: number | null
):
  | { kind: 'blue'; label: string; stars: number }
  | { kind: 'pink'; label: string; stars: number }
  | { kind: 'green'; stars: number }
  | { kind: 'white'; stars: number }
  | null {
  if (factorId <= 0) return null;
  const encoded =
    factorId % 10 === 0 && explicitLevel !== null && explicitLevel >= 1 && explicitLevel <= 3
      ? factorId * 10 + explicitLevel
      : factorId;
  const stars = Math.max(1, Math.min(3, resolveFactorStars(encoded, explicitLevel) || 1));
  if (encoded >= 100 && encoded < 600) {
    const label = BLUE_STAT_LABELS[Math.floor(encoded / 100)];
    if (label) return { kind: 'blue', label, stars };
  }
  const pinkLabel = PINK_APTITUDE_NAMES[Math.floor(encoded / 100)];
  if (pinkLabel) return { kind: 'pink', label: pinkLabel, stars };
  if (encoded >= 10_000_000 && encoded < 20_000_000) return { kind: 'green', stars };
  return { kind: 'white', stars };
}

function countThreeStarSparks(factors: unknown): number {
  if (!Array.isArray(factors)) return 0;
  let total = 0;
  for (const item of factors) {
    if (typeof item === 'number') {
      if (resolveFactorStars(asInt(item), null) === 3) total += 1;
      continue;
    }
    if (!isRecord(item)) continue;
    const factorId = asInt(item.factor_id);
    const level = asInt(item.level) ?? asInt(item.rarity);
    if (resolveFactorStars(factorId, level) === 3) total += 1;
  }
  return total;
}

function summarizeRunSparks(factors: unknown, threeStarCount: number): Record<string, unknown> {
  if (!Array.isArray(factors) || factors.length === 0) return {};
  let blueStat: string | null = null;
  let blueStars = 0;
  let pinkType: string | null = null;
  let pinkStars = 0;
  let greenStars = 0;
  let whiteCount = 0;
  const compactFactors: Array<{ factor_id: number; level: number }> = [];

  for (const item of factors.slice(0, 64)) {
    let factorId: number | null = null;
    let level: number | null = null;
    if (typeof item === 'number') {
      factorId = asInt(item);
    } else if (isRecord(item)) {
      factorId = asInt(item.factor_id);
      level = asInt(item.level) ?? asInt(item.rarity);
    }
    if (factorId === null || factorId <= 0) continue;
    const stars = resolveFactorStars(factorId, level);
    compactFactors.push({ factor_id: factorId, level: stars });
    const decoded = classifySparkFactor(factorId, level);
    if (!decoded) continue;
    if (decoded.kind === 'blue' && decoded.stars >= blueStars) {
      blueStat = decoded.label;
      blueStars = decoded.stars;
    } else if (decoded.kind === 'pink' && decoded.stars >= pinkStars) {
      pinkType = decoded.label;
      pinkStars = decoded.stars;
    } else if (decoded.kind === 'green') {
      greenStars = Math.max(greenStars, decoded.stars);
    } else if (decoded.kind === 'white') {
      whiteCount += 1;
    }
  }

  return {
    ...(blueStat ? { blue_stat: blueStat } : {}),
    ...(blueStars > 0 ? { blue_stars: blueStars } : {}),
    ...(pinkType ? { pink_type: pinkType } : {}),
    ...(pinkStars > 0 ? { pink_stars: pinkStars } : {}),
    ...(greenStars > 0 ? { green_stars: greenStars } : {}),
    white_count: whiteCount,
    total_3star_count: threeStarCount,
    ...(compactFactors.length > 0 ? { factors: compactFactors } : {})
  };
}

function compactAchievementMeta(
  kind: 'trophy' | 'title' | 'mission',
  entry: Record<string, unknown>
): Record<string, unknown> {
  if (kind === 'title') {
    const step = asInt(entry.step);
    return step !== null && step > 0 ? { step } : {};
  }
  if (kind === 'mission') {
    const progress = asInt(entry.progress);
    return {
      category: 'mission',
      completed: entry.completed === true,
      ...(progress !== null && progress >= 0 ? { progress } : {})
    };
  }
  const ids = new Set<number>();
  if (Array.isArray(entry.chara_ids)) {
    for (const rawId of entry.chara_ids) {
      const parsed = asInt(rawId);
      if (parsed !== null && parsed > 0) ids.add(parsed);
    }
  }
  if (ids.size === 0) return {};
  return { chara_ids: [...ids].sort((a, b) => a - b) };
}

function inferGachaCardRarity(cardType: number, itemId: number, explicit: number | null): number {
  if (explicit !== null && explicit >= 1 && explicit <= 3) return explicit;
  if (cardType === 2) {
    if (itemId >= 30_000) return 3;
    if (itemId >= 20_000) return 2;
  }
  return 1;
}

function compactRunParents(raw: unknown): unknown[] {
  if (!Array.isArray(raw)) return [];
  const compact: Record<string, unknown>[] = [];
  for (const entry of raw.slice(0, 6)) {
    if (!isRecord(entry)) continue;
    const next: Record<string, unknown> = {};
    for (const key of ['position_id', 'card_id', 'rarity', 'rank', 'talent_level']) {
      const value = asInt(entry[key]);
      if (value !== null) next[key] = value;
    }
    const rankScore = asInt(entry.rank_score) ?? asInt(entry.rank);
    if (rankScore !== null) next.rank_score = rankScore;
    if (entry.is_borrowed === true) next.is_borrowed = true;

    let blueStars = 0;
    let pinkStars = 0;
    let greenStars = 0;
    let whiteCount = 0;
    let hasDecodedFactors = false;

    const tally = (factorId: number, explicitLevel: number | null) => {
      const decoded = classifySparkFactor(factorId, explicitLevel);
      if (!decoded) return;
      hasDecodedFactors = true;
      if (decoded.kind === 'blue') blueStars += decoded.stars;
      else if (decoded.kind === 'pink') pinkStars += decoded.stars;
      else if (decoded.kind === 'green') greenStars += decoded.stars;
      else whiteCount += 1;
    };

    if (Array.isArray(entry.factor_id_array)) {
      const factorIds = entry.factor_id_array
        .map((value) => asInt(value))
        .filter((value): value is number => value !== null && value > 0)
        .slice(0, 64);
      for (const factorId of factorIds) tally(factorId, null);
      if (factorIds.length > 0) next.factor_id_array = factorIds;
    } else if (Array.isArray(entry.factor_info_array)) {
      const factorInfo = entry.factor_info_array
        .slice(0, 64)
        .map((item) => {
          if (!isRecord(item)) return null;
          const factorId = asInt(item.factor_id);
          if (factorId === null || factorId <= 0) return null;
          const level = asInt(item.level) ?? asInt(item.rarity);
          tally(factorId, level);
          return level !== null ? { factor_id: factorId, level } : { factor_id: factorId };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);
      if (factorInfo.length > 0) next.factor_info_array = factorInfo;
    }
    if (hasDecodedFactors) {
      next.blue_stars = blueStars;
      next.pink_stars = pinkStars;
      next.green_stars = greenStars;
      next.white_count = whiteCount;
    }
    if (Object.keys(next).length > 0) compact.push(next);
  }
  return compact;
}

interface InventoryUploadPlan {
  replaceAll: boolean;
  highWater: number;
}

function planInventoryUpload(incoming: number, highWater: number | null): InventoryUploadPlan {
  const shrunk = highWater !== null && incoming * 2 < highWater;
  return { replaceAll: !shrunk, highWater: Math.max(highWater ?? 0, incoming) };
}

function inventorySource(envelope: ClientEnvelope): 'memory' | 'login' {
  return envelope.inventorySource ?? 'login';
}

interface SanitizedSupportCard {
  support_card_id: number;
  limit_break: number;
  level?: number;
  experience: number;
}

function sanitizeSupportRosterCards(raw: unknown[]): SanitizedSupportCard[] {
  const byId = new Map<number, SanitizedSupportCard>();
  for (const item of raw) {
    if (!isRecord(item)) continue;
    const supportCardId = asInt(item.support_card_id);
    if (supportCardId === null || supportCardId <= 0) continue;
    const limitBreak = Math.max(0, Math.min(4, asInt(item.limit_break) ?? 0));
    const level = asInt(item.level);
    const experience = Math.max(0, asInt(item.experience) ?? 0);
    const sanitized: SanitizedSupportCard = {
      support_card_id: supportCardId,
      limit_break: limitBreak,
      ...(level !== null && level > 0 ? { level } : {}),
      experience
    };
    byId.set(supportCardId, sanitized);
  }
  return Array.from(byId.values());
}

function readStoredActiveRun(accountId: string): ActiveManualRunState | null {
  if (!accountId || typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`${ACTIVE_RUN_STORAGE_PREFIX}${accountId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveManualRunState>;
    if (typeof parsed.runId !== 'string' || !parsed.runId || typeof parsed.scenarioId !== 'number')
      return null;
    return {
      runId: parsed.runId,
      cardId: typeof parsed.cardId === 'number' ? parsed.cardId : null,
      scenarioId: parsed.scenarioId,
      region: normalizeRegion(parsed.region),
      startedAt: typeof parsed.startedAt === 'string' ? parsed.startedAt : new Date().toISOString(),
      lastTurn: typeof parsed.lastTurn === 'number' ? parsed.lastTurn : 0,
      uploadedTurns: Array.isArray(parsed.uploadedTurns)
        ? parsed.uploadedTurns.filter((n): n is number => typeof n === 'number')
        : [],
      lastStats: isRecord(parsed.lastStats) ? parsed.lastStats : {},
      deck: Array.isArray(parsed.deck) ? parsed.deck : [],
      summaryMetrics: isRecord(parsed.summaryMetrics) ? parsed.summaryMetrics : {}
    };
  } catch {
    return null;
  }
}

export function writeStoredActiveRun(accountId: string, state: ActiveManualRunState | null): void {
  if (!accountId || typeof sessionStorage === 'undefined') return;
  try {
    const key = `${ACTIVE_RUN_STORAGE_PREFIX}${accountId}`;
    if (!state) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, JSON.stringify(state));
    }
  } catch {
    /* Ignore sessionStorage quota or privacy mode errors. */
  }
}

function isRetryableStatus(status: number | undefined): boolean {
  if (status === undefined) return true;
  return status >= 500 || status === 429 || status === 408;
}

function isNonRetryableError(reason: unknown): boolean {
  if (!isRecord(reason)) return false;
  const status = typeof reason.status === 'number' ? reason.status : undefined;
  return status !== undefined && status >= 400 && status < 500 && status !== 429 && status !== 408;
}

function extractAccountNotLinked(
  reason: unknown,
  fallbackAccountId: string
): AccountNotLinkedNotice | null {
  if (!isRecord(reason)) return null;
  const status = typeof reason.status === 'number' ? reason.status : undefined;
  const body = isRecord(reason.body) ? reason.body : reason;
  const code = typeof body.code === 'string' ? body.code : undefined;
  if (status !== 403 || code !== 'account_not_linked') return null;

  const accountId =
    typeof body.account_id === 'string' && body.account_id
      ? body.account_id
      : fallbackAccountId || null;
  const message =
    typeof body.error === 'string' && body.error
      ? body.error
      : 'No verified linked account. Link and verify your trainer account first.';
  return { accountId, message };
}

interface QueuedJob {
  dedupeKey?: string;
  endpointPath: string;
  accountId: string;
  body: Record<string, unknown> | unknown[];
  attempt: number;
}

export interface CompanionIngestForwarderOptions {
  poster?: IngestPoster;
  batchPoster?: BatchIngestPoster;
  retryDelayMs?: number;
  batchWindowMs?: number;
  maxBatchSize?: number;
  enabled?: boolean;
  onSessionUnauthorized?: () => void;
}

export class CompanionIngestForwarder {
  #poster: IngestPoster | null;
  #batchPoster: BatchIngestPoster | null;
  #retryDelayMs: number;
  #batchWindowMs: number;
  #maxBatchSize: number;
  #enabled = true;
  #accountId = '';
  #detectedAccountId: string | null = null;
  #accountNotLinked: AccountNotLinkedNotice | null = null;
  #onSessionUnauthorized?: () => void;
  #activeRun: ActiveManualRunState | null = null;
  #finishedCareerCardId: number | null = null;
  #rosterHighWater = new Map<string, number>();
  #traineesHighWater = new Map<string, number>();
  #sentKeys = new Set<string>();
  #queue: QueuedJob[] = [];
  #coalesceTimer: ReturnType<typeof setTimeout> | null = null;
  #drainPromise: Promise<void> | null = null;
  #uploadedCount = 0;
  #failedCount = 0;
  #lastUploadedAt: string | null = null;
  #lastError = '';
  #listeners = new Set<(snapshot: IngestForwarderSnapshot) => void>();

  constructor(options: CompanionIngestForwarderOptions = {}) {
    if (options.poster && !options.batchPoster) {
      this.#poster = options.poster;
      this.#batchPoster = null;
    } else {
      this.#poster = options.poster ?? null;
      this.#batchPoster =
        options.batchPoster ?? ((items, accountId) => postIngestBatchDirect(items, accountId));
    }
    this.#retryDelayMs = options.retryDelayMs ?? BASE_RETRY_DELAY_MS;
    this.#batchWindowMs = options.batchWindowMs ?? DEFAULT_BATCH_WINDOW_MS;
    this.#maxBatchSize = Math.max(1, Math.min(100, options.maxBatchSize ?? DEFAULT_MAX_BATCH_SIZE));
    this.#onSessionUnauthorized = options.onSessionUnauthorized;
    if (options.enabled !== undefined) this.#enabled = options.enabled;
  }

  subscribe(listener: (snapshot: IngestForwarderSnapshot) => void): () => void {
    this.#listeners.add(listener);
    listener(this.snapshot());
    return () => this.#listeners.delete(listener);
  }

  snapshot(): IngestForwarderSnapshot {
    return {
      enabled: this.#enabled,
      accountId: this.#accountId,
      detectedAccountId: this.#detectedAccountId,
      accountNotLinked: this.#accountNotLinked ? { ...this.#accountNotLinked } : null,
      activeRun: this.#activeRun
        ? { ...this.#activeRun, uploadedTurns: [...this.#activeRun.uploadedTurns] }
        : null,
      pendingCount: this.#queue.length + (this.#drainPromise ? 1 : 0),
      uploadedCount: this.#uploadedCount,
      failedCount: this.#failedCount,
      lastUploadedAt: this.#lastUploadedAt,
      lastError: this.#lastError
    };
  }

  setEnabled(enabled: boolean): void {
    if (this.#enabled === enabled) return;
    this.#enabled = enabled;
    this.#emit();
  }

  setAccountId(accountId: string): void {
    const clean = accountId.trim();
    if (this.#accountId === clean) return;
    this.#accountId = clean;
    this.#accountNotLinked = null;
    this.#rosterHighWater.clear();
    this.#traineesHighWater.clear();
    this.#activeRun = clean ? readStoredActiveRun(clean) : null;
    this.#emit();
  }

  setActiveRun(next: ActiveManualRunState | null): void {
    this.#setActiveRun(next);
  }

  clearAccountNotLinked(): void {
    if (!this.#accountNotLinked) return;
    this.#accountNotLinked = null;
    this.#emit();
  }

  ingestEnvelope(envelope: ClientEnvelope): void {
    const detected = extractDetectedTrainerId(envelope);
    if (detected && detected !== this.#detectedAccountId) {
      this.#detectedAccountId = detected;
      this.#emit();
    }

    if (!this.#enabled || !this.#accountId) return;

    switch (envelope.type) {
      case 'training.turn':
        this.#handleTrainingTurn(envelope);
        break;
      case 'training.run':
      case 'training.independent_run':
        this.#handleTrainingRun(envelope);
        break;
      case 'veterans.delta':
        this.#handleVeteransDelta(envelope);
        break;
      case 'veterans.snapshot':
        this.#handleVeteransSnapshot(envelope);
        break;
      case 'profile.sync':
        this.#handleProfileSync(envelope);
        break;
      case 'support_roster.snapshot':
        this.#handleSupportRoster(envelope);
        break;
      case 'characters.snapshot':
        this.#handleTrainees(envelope);
        break;
      case 'account.economy':
        this.#handleEconomy(envelope);
        break;
      case 'account.play_rewards':
        this.#handlePlayRewards(envelope);
        break;
      case 'account.missions':
        this.#handleAchievements(envelope, 'mission');
        break;
      case 'gacha.pull':
        this.#handleGachaPull(envelope);
        break;
      case 'cm.result':
        this.#handleCmResult(envelope);
        break;
      case 'cm.chara_stats':
        this.#handleCmCharaStats(envelope);
        break;
      case 'loh.result':
        this.#handleLohResult(envelope);
        break;
      case 'loh.rankings':
        this.#handleLohRankings(envelope);
        break;
      case 'team_trials.cutoff':
        this.#handleTtCutoff(envelope);
        break;
      case 'events.record':
        this.#handleEventRecord(envelope);
        break;
      case 'achievements.snapshot':
        this.#handleAchievements(envelope, 'trophy');
        break;
      case 'titles.snapshot':
        this.#handleAchievements(envelope, 'title');
        break;
      case 'race.data':
        this.#handleRaceData(envelope);
        break;
      default:
        break;
    }
  }

  finalizeActiveRun(overrides: Record<string, unknown> = {}): boolean {
    if (!this.#accountId || !this.#activeRun || this.#activeRun.uploadedTurns.length === 0) {
      return false;
    }
    const run = this.#activeRun;
    this.#enqueue({
      dedupeKey: `${run.runId}:complete`,
      endpointPath: '/ingest/training-run',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        run_id: run.runId,
        region: run.region,
        scenario_id: run.scenarioId,
        card_id: run.cardId,
        run_mode: 'manual',
        status: 'completed',
        turn_count: run.uploadedTurns.length,
        last_turn: run.lastTurn,
        final_stats: run.lastStats,
        deck: run.deck,
        summary_metrics: run.summaryMetrics,
        started_at: run.startedAt,
        completed_at: new Date().toISOString(),
        ...overrides
      }
    });
    this.#setActiveRun(null);
    return true;
  }

  async flush(): Promise<void> {
    this.#clearCoalesceTimer();
    while (this.#drainPromise || this.#queue.length > 0) {
      await this.#drain();
    }
  }

  #setActiveRun(next: ActiveManualRunState | null): void {
    this.#activeRun = next;
    writeStoredActiveRun(this.#accountId, next);
    this.#emit();
  }

  #handleTrainingTurn(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const payload = envelope.payload;
    const turn = asInt(payload.turn);
    if (turn === null || turn < 1 || turn > 999) return;

    const scenarioId = asInt(payload.scenario_id) ?? 1;
    const cardId = asInt(payload.card_id);
    // A late turn of a finished career must not open a new run. A new career starts at turn 1.
    const isLateTurnOfFinishedCareer =
      this.#finishedCareerCardId !== null && turn > 1 && cardId === this.#finishedCareerCardId;
    if (isLateTurnOfFinishedCareer) return;

    this.#finishedCareerCardId = null;
    const region = normalizeRegion(envelope.region);
    const stats = statsArrayToObject(payload.stats);
    const deck = extractDeckIds(payload.deck);
    const summaryMetrics = {
      turn,
      fans: asInt(payload.fans) ?? 0,
      skill_points: asInt(payload.skill_points) ?? 0,
      energy: asInt(payload.energy) ?? 0,
      max_energy: asInt(payload.max_energy) ?? 0,
      mood: asInt(payload.mood) ?? 0
    };

    const active = this.#activeRun;
    const isSameRun =
      active !== null &&
      active.cardId === cardId &&
      active.scenarioId === scenarioId &&
      turn >= active.lastTurn;

    // The previous run never produced its veteran, so it was not finished.
    if (!isSameRun && active && active.uploadedTurns.length > 0) {
      this.finalizeActiveRun({ status: 'abandoned', completed_at: envelope.timestamp });
    }

    const current: ActiveManualRunState = isSameRun
      ? active
      : {
          runId: createRunUuid(),
          cardId,
          scenarioId,
          region,
          startedAt: envelope.timestamp,
          lastTurn: turn,
          uploadedTurns: [],
          lastStats: stats,
          deck,
          summaryMetrics
        };

    const captureId =
      typeof payload.capture_id === 'string' && payload.capture_id ? payload.capture_id : undefined;
    const dedupeKey = `${current.runId}:turn:${turn}:${captureId ?? turn}`;
    if (!current.uploadedTurns.includes(turn)) {
      current.uploadedTurns.push(turn);
      current.uploadedTurns.sort((a, b) => a - b);
    }
    current.lastTurn = Math.max(current.lastTurn, turn);
    current.region = region;
    if (Object.keys(stats).length > 0) current.lastStats = stats;
    if (deck.length > 0) current.deck = deck;
    current.summaryMetrics = summaryMetrics;
    this.#setActiveRun(current);

    this.#enqueue({
      dedupeKey,
      endpointPath: '/ingest/training-run/turn',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        run_id: current.runId,
        region,
        scenario_id: scenarioId,
        card_id: cardId,
        run_mode: 'manual',
        final_stats: current.lastStats,
        deck: current.deck,
        summary_metrics: current.summaryMetrics,
        started_at: current.startedAt,
        turn,
        capture_id: captureId,
        captured_at: envelope.timestamp,
        payload
      }
    });
  }

  #handleTrainingRun(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const payload = envelope.payload;
    const explicitMode =
      payload.run_mode === 'independent' || payload.run_mode === 'manual' ? payload.run_mode : null;
    const inferredIndependent =
      envelope.type === 'training.independent_run' ||
      envelope.source === 'idle-export' ||
      payload.auto === true ||
      payload.is_independent === true;
    const runMode: 'manual' | 'independent' =
      explicitMode ?? (inferredIndependent ? 'independent' : 'manual');

    const scenarioId = asInt(payload.scenario_id) ?? this.#activeRun?.scenarioId ?? 1;
    const cardId = asInt(payload.card_id) ?? this.#activeRun?.cardId ?? null;
    const region = normalizeRegion(payload.region ?? envelope.region);

    if (runMode === 'independent') {
      const { turn_log: _omitTurnLog, turns: _omitTurns, ...summaryOnly } = payload;
      this.#enqueue({
        dedupeKey: `ind-run:${typeof payload.run_id === 'string' ? payload.run_id : envelope.messageId}`,
        endpointPath: '/ingest/training-run',
        accountId: this.#accountId,
        attempt: 1,
        body: {
          ...summaryOnly,
          region,
          scenario_id: scenarioId,
          card_id: cardId,
          run_mode: 'independent',
          status: 'completed',
          completed_at: payload.completed_at ?? envelope.timestamp
        }
      });
      return;
    }

    const matchesActive =
      this.#activeRun !== null &&
      (this.#activeRun.cardId === cardId || cardId === null) &&
      this.#activeRun.scenarioId === scenarioId;

    const runId =
      typeof payload.run_id === 'string' && payload.run_id
        ? payload.run_id
        : matchesActive && this.#activeRun
          ? this.#activeRun.runId
          : createRunUuid();

    this.#enqueue({
      dedupeKey: `manual-run:${runId}`,
      endpointPath: '/ingest/training-run',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        ...payload,
        run_id: runId,
        region,
        scenario_id: scenarioId,
        card_id: cardId,
        run_mode: 'manual',
        status: payload.status ?? 'completed',
        completed_at: payload.completed_at ?? envelope.timestamp
      }
    });

    if (matchesActive) {
      this.#setActiveRun(null);
    }
  }

  #handleVeteransDelta(envelope: ClientEnvelope): void {
    const veterans = ownVeterans(envelope.payload);
    if (veterans.length === 0) return;

    const captureId =
      isRecord(envelope.payload) && typeof envelope.payload.capture_id === 'string'
        ? envelope.payload.capture_id
        : envelope.messageId;

    this.#enqueue({
      dedupeKey: `vet-delta:${captureId}`,
      endpointPath: '/ingest/veteran/append',
      accountId: this.#accountId,
      attempt: 1,
      body: veterans
    });

    const active = this.#activeRun;
    if (!active || active.uploadedTurns.length === 0) return;

    const match = veterans.find(
      (vet) => isRecord(vet) && active.cardId !== null && asInt(vet.card_id) === active.cardId
    );
    if (!isRecord(match)) return;

    const factors = Array.isArray(match.factor_info_array) ? match.factor_info_array : [];
    const threeStarCount = countThreeStarSparks(factors);
    const parents = compactRunParents(match.succession_chara_array);
    const deck = Array.isArray(match.support_card_list)
      ? extractDeckIds(match.support_card_list)
      : active.deck;

    this.finalizeActiveRun({
      trained_chara_id: asInt(match.trained_chara_id),
      rank_score: asInt(match.rank_score),
      sparks_3star_count: threeStarCount,
      final_stats: {
        speed: asInt(match.speed) ?? active.lastStats.speed ?? 0,
        stamina: asInt(match.stamina) ?? active.lastStats.stamina ?? 0,
        power: asInt(match.power) ?? active.lastStats.power ?? 0,
        guts: asInt(match.guts) ?? active.lastStats.guts ?? 0,
        wit: asInt(match.wiz) ?? active.lastStats.wit ?? 0
      },
      deck,
      parents,
      sparks: summarizeRunSparks(factors, threeStarCount),
      completed_at: envelope.timestamp
    });
    this.#finishedCareerCardId = active.cardId;
  }

  #handleVeteransSnapshot(envelope: ClientEnvelope): void {
    const veterans = ownVeterans(envelope.payload);
    if (veterans.length === 0) return;

    const captureId =
      isRecord(envelope.payload) && typeof envelope.payload.capture_id === 'string'
        ? envelope.payload.capture_id
        : envelope.messageId;

    this.#enqueue({
      dedupeKey: `vet-snap:${captureId}`,
      endpointPath: '/ingest/veteran',
      accountId: this.#accountId,
      attempt: 1,
      body: veterans
    });
  }

  #handleProfileSync(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const supportCardId = asInt(p.lent_support_card_id);
    const body: Record<string, unknown> = {
      name: typeof p.name === 'string' ? p.name : undefined,
      follower_num: asInt(p.follower_num),
      own_follow_num: asInt(p.own_follow_num),
      fans: asInt(p.fans)
    };
    if (supportCardId !== null && supportCardId > 0) {
      body.support_card = {
        support_card_id: supportCardId,
        limit_break_count: asInt(p.lent_support_lb) ?? 0,
        experience: asInt(p.lent_support_exp) ?? 0
      };
    }
    this.#enqueue({
      dedupeKey: `profile:${envelope.messageId}`,
      endpointPath: '/ingest/profile',
      accountId: this.#accountId,
      attempt: 1,
      body
    });
  }

  #handleSupportRoster(envelope: ClientEnvelope): void {
    const cardsRaw = Array.isArray(envelope.payload)
      ? envelope.payload
      : isRecord(envelope.payload) && Array.isArray(envelope.payload.cards)
        ? envelope.payload.cards
        : [];
    const cards = sanitizeSupportRosterCards(cardsRaw);
    if (cards.length === 0) return;

    const region = normalizeRegion(envelope.region);
    const waterKey = `${this.#accountId}:${region}`;
    const upload = planInventoryUpload(cards.length, this.#rosterHighWater.get(waterKey) ?? null);
    this.#rosterHighWater.set(waterKey, upload.highWater);

    this.#enqueue({
      dedupeKey: `roster:${envelope.messageId}`,
      endpointPath: '/ingest/support-roster',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        replace_all: upload.replaceAll,
        source: inventorySource(envelope),
        region,
        cards
      }
    });
  }

  #handleTrainees(envelope: ClientEnvelope): void {
    const trainees = parseLiveCharacters(envelope);
    if (!trainees) return;

    const region = normalizeRegion(envelope.region);
    const waterKey = `${this.#accountId}:${region}`;
    const upload = planInventoryUpload(
      trainees.length,
      this.#traineesHighWater.get(waterKey) ?? null
    );
    this.#traineesHighWater.set(waterKey, upload.highWater);

    this.#enqueue({
      dedupeKey: `trainees:${envelope.messageId}`,
      endpointPath: '/ingest/trainees',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        replace_all: upload.replaceAll,
        source: inventorySource(envelope),
        region,
        trainees
      }
    });
  }

  #handleGachaPull(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const cards = Array.isArray(p.cards) ? p.cards : [];
    if (cards.length === 0) return;

    const captureId =
      typeof p.capture_id === 'string' && p.capture_id ? p.capture_id : envelope.messageId;
    const bannerId = asInt(p.gacha_id) ?? 0;

    const pulls = cards
      .map((card, idx) => {
        if (!isRecord(card)) return null;
        const itemId = asInt(card.card_id);
        if (itemId === null) return null;
        const cardType = asInt(card.card_type) ?? 1;
        const pityCount = asInt(card.pity_count);
        return {
          pull_uid: `${captureId}:${idx}`,
          banner_id: bannerId,
          gacha_type: cardType === 2 ? 'support' : 'character',
          rarity: inferGachaCardRarity(cardType, itemId, asInt(card.rarity)),
          item_id: itemId,
          is_pickup: Boolean(card.is_pickup),
          is_free: Boolean(card.is_free),
          ...(pityCount !== null && pityCount >= 0 ? { pity_count: pityCount } : {}),
          pulled_at: envelope.timestamp
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (pulls.length === 0) return;
    this.#enqueue({
      dedupeKey: `gacha:${captureId}`,
      endpointPath: '/ingest/gacha-pulls',
      accountId: this.#accountId,
      attempt: 1,
      body: { pulls }
    });
  }

  #handleCmResult(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const cmId = asInt(p.cm_id);
    const roundNo = asInt(p.round_no);
    if (cmId === null || roundNo === null) return;

    const wins = asInt(p.wins) ?? 0;
    const races = asInt(p.races) ?? wins;
    const groupId = typeof p.group_id === 'string' && p.group_id ? p.group_id : undefined;
    const finalRank = asInt(p.final_rank);
    this.#enqueue({
      dedupeKey: `cm:${cmId}:${roundNo}:${envelope.messageId}`,
      endpointPath: '/ingest/cm-result',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        region: normalizeRegion(p.region ?? envelope.region),
        cm_id: cmId,
        round_no: roundNo,
        league: typeof p.league === 'string' && p.league ? p.league : 'graded',
        ...(groupId ? { group_id: groupId } : {}),
        wins,
        losses: Math.max(0, races - wins),
        ...(finalRank !== null && finalRank > 0 ? { final_rank: finalRank } : {}),
        ...(p.is_partial === true ? { is_partial: true } : {}),
        team_json: Array.isArray(p.team_trained_chara_ids) ? p.team_trained_chara_ids : [],
        recorded_at: envelope.timestamp
      }
    });
  }

  #handleRaceData(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const replayId =
      typeof p.replay_id === 'string' && p.replay_id.trim() ? p.replay_id.trim() : '';
    const raceKind =
      typeof p.race_kind === 'string' && p.race_kind.trim() ? p.race_kind.trim() : '';
    if (!replayId || !isRecord(p.payload)) return;
    if (
      raceKind !== 'cm' &&
      raceKind !== 'champions_meeting' &&
      raceKind !== 'room_match' &&
      raceKind !== 'tt' &&
      raceKind !== 'team_trials' &&
      raceKind !== 'loh' &&
      raceKind !== 'league_of_heroes'
    ) {
      return;
    }

    const summary = isRecord(p.summary) ? p.summary : {};
    const raceId = asInt(p.race_id) ?? asInt(summary.race_instance_id);
    const cmId = asInt(p.cm_id) ?? asInt(summary.cm_id);
    const roundNo = asInt(summary.round_no);
    const raceNum = asInt(summary.race_num);
    const roomId = asInt(summary.room_id);
    const courseId = asInt(p.course_id) ?? asInt(summary.course_id);
    const randomSeed = asInt(summary.random_seed);
    const capturedAtMs = asInt(p.captured_at_ms);
    const recordedAt =
      capturedAtMs !== null && capturedAtMs > 0
        ? new Date(capturedAtMs).toISOString()
        : envelope.timestamp;

    this.#enqueue({
      dedupeKey: `race:${replayId}`,
      endpointPath: '/ingest/race-replay',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        replay_id: replayId,
        race_kind: raceKind,
        ...(raceId !== null && raceId > 0 ? { race_id: raceId } : {}),
        ...(cmId !== null && cmId > 0 ? { cm_id: cmId } : {}),
        ...(roundNo !== null && roundNo >= 1 && roundNo <= 3 ? { round_no: roundNo } : {}),
        ...(raceNum !== null && raceNum >= 1 && raceNum <= 40 ? { race_num: raceNum } : {}),
        ...(roomId !== null && roomId > 0 ? { room_id: roomId } : {}),
        ...(courseId !== null && courseId > 0 ? { course_id: courseId } : {}),
        ...(randomSeed !== null ? { random_seed: randomSeed } : {}),
        summary,
        replay_payload: p.payload,
        recorded_at: recordedAt
      }
    });
  }

  #handleEconomy(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const captureId =
      typeof p.capture_id === 'string' && p.capture_id.trim()
        ? p.capture_id.trim()
        : envelope.messageId;
    const observedAt =
      typeof p.observed_at === 'string' && p.observed_at.trim()
        ? p.observed_at.trim()
        : typeof p.captured_at === 'string' && p.captured_at.trim()
          ? p.captured_at.trim()
          : envelope.timestamp;
    const day =
      typeof p.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.day.trim())
        ? p.day.trim()
        : observedAt.slice(0, 10);
    const region = normalizeRegion(p.region ?? envelope.region);
    const rawKind = typeof p.kind === 'string' ? p.kind : '';
    const balances = isRecord(p.balances) ? p.balances : undefined;

    if (rawKind === 'snapshot') {
      if (!balances || Object.keys(balances).length === 0) return;
      this.#enqueue({
        dedupeKey: `economy:${captureId}`,
        endpointPath: '/ingest/economy',
        accountId: this.#accountId,
        attempt: 1,
        body: {
          capture_id: captureId,
          day,
          observed_at: observedAt,
          region,
          kind: 'snapshot',
          carat_deltas: [],
          balances
        }
      });
      return;
    }

    if (rawKind === 'daily_delta' || isRecord(p.totals)) {
      const totals = isRecord(p.totals) ? p.totals : undefined;
      const caratDeltas = Array.isArray(p.carat_deltas) ? p.carat_deltas : [];
      if (!totals && caratDeltas.length === 0 && !balances) return;
      this.#enqueue({
        dedupeKey: `economy:${captureId}`,
        endpointPath: '/ingest/economy',
        accountId: this.#accountId,
        attempt: 1,
        body: {
          capture_id: captureId,
          day,
          observed_at: observedAt,
          region,
          kind: 'daily_delta',
          ...(totals ? { totals } : {}),
          carat_deltas: caratDeltas,
          ...(balances ? { balances } : {})
        }
      });
      return;
    }

    if (rawKind === 'delta' && isRecord(p.deltas)) {
      const d = p.deltas;
      const totals: Record<string, unknown> = {};
      const addSigned = (rawVal: unknown, inKey: string, outKey: string) => {
        const v = asInt(rawVal);
        if (v === null || v === 0) return;
        if (v > 0) totals[inKey] = v;
        else totals[outKey] = Math.abs(v);
      };
      addSigned(d.carats_free, 'carats_free_in', 'carats_free_out');
      addSigned(d.carats_paid, 'carats_paid_in', 'carats_paid_out');
      addSigned(d.monies, 'monies_in', 'monies_out');
      addSigned(d.support_points, 'support_points_in', 'support_points_out');
      addSigned(d.friend_points, 'friend_points_in', 'friend_points_out');
      addSigned(d.club_points, 'club_points_in', 'club_points_out');
      const tpDelta = asInt(d.tp);
      if (tpDelta !== null && tpDelta !== 0) {
        if (tpDelta < 0) totals.tp_used = Math.abs(tpDelta);
        else totals.tp_recovered = tpDelta;
      }
      const rpDelta = asInt(d.rp);
      if (rpDelta !== null && rpDelta !== 0) {
        if (rpDelta < 0) totals.rp_used = Math.abs(rpDelta);
        else totals.rp_recovered = rpDelta;
      }
      const fansDelta = asInt(d.fans);
      if (fansDelta !== null && fansDelta > 0) totals.fans_gained = fansDelta;
      if (isRecord(d.items)) {
        const itemsIn: Record<string, number> = {};
        const itemsOut: Record<string, number> = {};
        for (const [k, rawVal] of Object.entries(d.items)) {
          const v = asInt(rawVal);
          if (v === null || v === 0) continue;
          if (v > 0) itemsIn[k] = v;
          else itemsOut[k] = Math.abs(v);
        }
        if (Object.keys(itemsIn).length > 0) totals.items_in = itemsIn;
        if (Object.keys(itemsOut).length > 0) totals.items_out = itemsOut;
      }
      const caratFreeDelta = asInt(d.carats_free);
      const caratPaidDelta = asInt(d.carats_paid);
      const caratDeltas =
        (caratFreeDelta !== null && caratFreeDelta !== 0) ||
        (caratPaidDelta !== null && caratPaidDelta !== 0)
          ? [
              {
                observed_at: observedAt,
                source: typeof p.source === 'string' && p.source ? p.source : 'other',
                ...(caratFreeDelta !== null && caratFreeDelta !== 0
                  ? { free: caratFreeDelta }
                  : {}),
                ...(caratPaidDelta !== null && caratPaidDelta !== 0
                  ? { paid: caratPaidDelta }
                  : {}),
                ...(balances && asInt(balances.carats_free) !== null
                  ? { after_free: asInt(balances.carats_free) }
                  : {}),
                ...(balances && asInt(balances.carats_paid) !== null
                  ? { after_paid: asInt(balances.carats_paid) }
                  : {})
              }
            ]
          : [];
      if (Object.keys(totals).length === 0 && caratDeltas.length === 0 && !balances) return;
      this.#enqueue({
        dedupeKey: `economy:${captureId}`,
        endpointPath: '/ingest/economy',
        accountId: this.#accountId,
        attempt: 1,
        body: {
          capture_id: captureId,
          day,
          observed_at: observedAt,
          region,
          kind: 'daily_delta',
          ...(Object.keys(totals).length > 0 ? { totals } : {}),
          carat_deltas: caratDeltas,
          ...(balances ? { balances } : {})
        }
      });
      return;
    }

    const legacyBalances: Record<string, unknown> = {};
    const carats = asInt(p.carats);
    if (carats !== null && carats >= 0) legacyBalances.carats_free = carats;
    const monies = asInt(p.monies);
    if (monies !== null && monies >= 0) legacyBalances.monies = monies;
    const supportPt = asInt(p.support_pt) ?? asInt(p.support_points);
    if (supportPt !== null && supportPt >= 0) legacyBalances.support_points = supportPt;
    const friendPt = asInt(p.friend_pt) ?? asInt(p.friend_points);
    if (friendPt !== null && friendPt >= 0) legacyBalances.friend_points = friendPt;
    const clubPt = asInt(p.club_pt) ?? asInt(p.club_points);
    if (clubPt !== null && clubPt >= 0) legacyBalances.club_points = clubPt;
    if (isRecord(p.items) && Object.keys(p.items).length > 0) legacyBalances.items = p.items;
    if (Object.keys(legacyBalances).length === 0) return;

    this.#enqueue({
      dedupeKey: `economy:${captureId}`,
      endpointPath: '/ingest/economy',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        capture_id: captureId,
        day,
        observed_at: observedAt,
        region,
        kind: 'snapshot',
        carat_deltas: [],
        balances: legacyBalances
      }
    });
  }

  #handlePlayRewards(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const source = typeof p.source === 'string' ? p.source : '';
    const results = Array.isArray(p.results) ? p.results : [];
    if (!source || results.length === 0) return;

    const captureId =
      typeof p.capture_id === 'string' && p.capture_id ? p.capture_id : envelope.messageId;
    const trainedCharaId = asInt(p.trained_chara_id);
    this.#enqueue({
      dedupeKey: `play-rewards:${captureId}`,
      endpointPath: '/ingest/play-rewards',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        capture_id: captureId,
        region: normalizeRegion(p.region ?? envelope.region),
        source,
        ...(trainedCharaId !== null && trainedCharaId > 0
          ? { trained_chara_id: trainedCharaId }
          : {}),
        results,
        observed_at: typeof p.observed_at === 'string' ? p.observed_at : envelope.timestamp
      }
    });
  }

  #handleCmCharaStats(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const cmId = asInt(p.cm_id);
    const stats = Array.isArray(p.stats) ? p.stats : Array.isArray(p.entries) ? p.entries : [];
    if (cmId === null || cmId <= 0 || stats.length === 0) return;

    this.#enqueue({
      dedupeKey: `cm-stats:${cmId}:${envelope.messageId}`,
      endpointPath: '/ingest/cm-chara-stats',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        cm_id: cmId,
        region: normalizeRegion(p.region ?? envelope.region),
        stats
      }
    });
  }

  #handleLohResult(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const heroesId = asInt(p.heroes_id);
    if (heroesId === null || heroesId <= 0) return;

    this.#enqueue({
      dedupeKey: `loh-result:${heroesId}:${envelope.messageId}`,
      endpointPath: '/ingest/loh-result',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        ...p,
        heroes_id: heroesId,
        region: normalizeRegion(p.region ?? envelope.region),
        recorded_at: typeof p.recorded_at === 'string' ? p.recorded_at : envelope.timestamp
      }
    });
  }

  #handleLohRankings(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const heroesId = asInt(p.heroes_id);
    const borders = Array.isArray(p.borders) ? p.borders : [];
    const rankingEntries = Array.isArray(p.ranking_entries)
      ? p.ranking_entries
      : Array.isArray(p.entries)
        ? p.entries
        : [];
    if (
      heroesId === null ||
      heroesId <= 0 ||
      (borders.length === 0 && rankingEntries.length === 0)
    ) {
      return;
    }

    this.#enqueue({
      dedupeKey: `loh-rankings:${heroesId}:${envelope.messageId}`,
      endpointPath: '/ingest/loh-rankings',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        heroes_id: heroesId,
        region: normalizeRegion(p.region ?? envelope.region),
        borders,
        ranking_entries: rankingEntries,
        observed_at: typeof p.observed_at === 'string' ? p.observed_at : envelope.timestamp
      }
    });
  }

  #handleTtCutoff(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const termId = asInt(p.term_id);
    const teamClass = asInt(p.team_class);
    if (termId === null || teamClass === null) return;

    this.#enqueue({
      dedupeKey: `tt-cutoff:${termId}:${teamClass}:${envelope.messageId}`,
      endpointPath: '/ingest/tt-cutoff',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        ...p,
        term_id: termId,
        team_class: teamClass,
        region: normalizeRegion(p.region ?? envelope.region),
        observed_at: typeof p.observed_at === 'string' ? p.observed_at : envelope.timestamp
      }
    });
  }

  #handleEventRecord(envelope: ClientEnvelope): void {
    if (!isRecord(envelope.payload)) return;
    const p = envelope.payload;
    const eventType = typeof p.event_type === 'string' ? p.event_type : '';
    const eventId = asInt(p.event_id);
    if (!eventType || eventId === null || eventId <= 0) return;

    this.#enqueue({
      dedupeKey: `event:${eventType}:${eventId}:${envelope.messageId}`,
      endpointPath: '/ingest/event-record',
      accountId: this.#accountId,
      attempt: 1,
      body: {
        ...p,
        event_type: eventType,
        event_id: eventId,
        region: normalizeRegion(p.region ?? envelope.region),
        recorded_at: typeof p.recorded_at === 'string' ? p.recorded_at : envelope.timestamp
      }
    });
  }

  #handleAchievements(envelope: ClientEnvelope, kind: 'trophy' | 'title' | 'mission'): void {
    const raw = Array.isArray(envelope.payload) ? envelope.payload : [];
    if (raw.length === 0) return;

    const items = raw
      .map((entry) => {
        if (!isRecord(entry)) return null;
        const itemId =
          kind === 'title'
            ? asInt(entry.title_id)
            : kind === 'mission'
              ? asInt(entry.mission_id)
              : asInt(entry.trophy_id);
        if (itemId === null) return null;
        return {
          kind: kind === 'mission' ? 'achievement' : kind,
          item_id: itemId,
          meta_json: compactAchievementMeta(kind, entry),
          unlocked_at: typeof entry.unlocked_at === 'string' ? entry.unlocked_at : undefined
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (items.length === 0) return;
    for (
      let offset = 0, chunkIdx = 0;
      offset < items.length;
      offset += MAX_ACHIEVEMENTS_BATCH, chunkIdx += 1
    ) {
      const chunk = items.slice(offset, offset + MAX_ACHIEVEMENTS_BATCH);
      this.#enqueue({
        dedupeKey: `ach:${kind}:${envelope.messageId}:${chunkIdx}`,
        endpointPath: '/ingest/achievements',
        accountId: this.#accountId,
        attempt: 1,
        body: { items: chunk }
      });
    }
  }

  #enqueue(job: QueuedJob): void {
    if (job.dedupeKey) {
      if (this.#sentKeys.has(job.dedupeKey)) return;
      if (this.#sentKeys.size >= MAX_SENT_KEYS) {
        const first = this.#sentKeys.values().next().value;
        if (first !== undefined) this.#sentKeys.delete(first);
      }
      this.#sentKeys.add(job.dedupeKey);
    }

    this.#queue.push(job);
    this.#emit();
    this.#scheduleDrain();
  }

  #scheduleDrain(): void {
    if (this.#drainPromise) return;
    if (
      !this.#batchPoster ||
      this.#queue.length >= this.#maxBatchSize ||
      this.#batchWindowMs <= 0
    ) {
      this.#clearCoalesceTimer();
      void this.#drain();
      return;
    }
    if (this.#coalesceTimer) return;
    this.#coalesceTimer = setTimeout(() => {
      this.#coalesceTimer = null;
      void this.#drain();
    }, this.#batchWindowMs);
  }

  #clearCoalesceTimer(): void {
    if (this.#coalesceTimer) {
      clearTimeout(this.#coalesceTimer);
      this.#coalesceTimer = null;
    }
  }

  #drain(): Promise<void> {
    if (this.#drainPromise) return this.#drainPromise;
    this.#clearCoalesceTimer();
    this.#drainPromise = (async () => {
      this.#emit();
      try {
        while (this.#queue.length > 0) {
          if (this.#batchPoster) {
            const batchJobs = this.#queue.splice(0, this.#maxBatchSize);
            await this.#sendBatch(batchJobs);
          } else {
            const job = this.#queue.shift();
            if (!job) break;
            await this.#sendWithRetry(job);
          }
        }
      } finally {
        this.#drainPromise = null;
        this.#emit();
      }
    })();
    return this.#drainPromise;
  }

  async #sendBatch(jobs: QueuedJob[]): Promise<void> {
    if (!this.#batchPoster || jobs.length === 0) return;

    const unmapped: QueuedJob[] = [];
    const batchJobs: QueuedJob[] = [];
    const batchItems: BatchIngestItem[] = [];

    for (const job of jobs) {
      const batchType = ENDPOINT_TO_BATCH_TYPE[job.endpointPath];
      if (!batchType) {
        unmapped.push(job);
        continue;
      }
      batchJobs.push(job);
      batchItems.push({
        id: job.dedupeKey,
        account_id: job.accountId || undefined,
        type: batchType,
        payload: job.body
      });
    }

    for (const job of unmapped) {
      await this.#sendWithRetry(job);
    }
    if (batchJobs.length === 0) return;

    const maxAttempt = batchJobs.reduce((m, j) => Math.max(m, j.attempt), 1);
    const defaultAccountId = batchJobs[0]?.accountId || undefined;

    try {
      const response = await this.#batchPoster(batchItems, defaultAccountId);
      const retryableJobs: QueuedJob[] = [];

      for (let i = 0; i < batchJobs.length; i++) {
        const job = batchJobs[i];
        if (!job) continue;
        const result = response.results.find((r) => r.index === i) ?? response.results[i];
        if (!result || result.ok) {
          this.#uploadedCount += 1;
          this.#lastUploadedAt = new Date().toISOString();
          this.#lastError = '';
          this.#accountNotLinked = null;
          continue;
        }

        if (result.status === 403 && result.code === 'account_not_linked') {
          this.#failedCount += 1;
          this.#accountNotLinked = {
            accountId: result.account_id ?? (job.accountId || null),
            message:
              result.error ??
              'No verified linked account. Link and verify your trainer account first.'
          };
          this.#lastError = this.#accountNotLinked.message;
          continue;
        }

        if (isRetryableStatus(result.status) && job.attempt < MAX_RETRY_ATTEMPTS) {
          retryableJobs.push({ ...job, attempt: job.attempt + 1 });
        } else {
          this.#failedCount += 1;
          this.#lastError = result.error ?? `Batch item failed with HTTP ${result.status}.`;
        }
      }

      if (retryableJobs.length > 0) {
        await sleep(this.#retryDelayMs * maxAttempt);
        this.#queue.unshift(...retryableJobs);
      }
      this.#emit();
    } catch (reason: unknown) {
      const unlinked = extractAccountNotLinked(reason, defaultAccountId ?? '');
      if (unlinked) {
        this.#failedCount += batchJobs.length;
        this.#accountNotLinked = unlinked;
        this.#lastError = unlinked.message;
        this.#emit();
        return;
      }

      const status =
        isRecord(reason) && typeof reason.status === 'number' ? reason.status : undefined;
      if (status === 401) {
        this.#onSessionUnauthorized?.();
        this.#failedCount += batchJobs.length;
        this.#lastError =
          reason instanceof Error ? reason.message : 'Companion session unauthorized (401).';
        this.#emit();
        return;
      }

      const message = reason instanceof Error ? reason.message : 'Companion ingest batch failed.';
      if (!isNonRetryableError(reason) && maxAttempt < MAX_RETRY_ATTEMPTS) {
        await sleep(this.#retryDelayMs * maxAttempt);
        const retried = batchJobs.map((j) => ({ ...j, attempt: j.attempt + 1 }));
        this.#queue.unshift(...retried);
        return;
      }

      this.#failedCount += batchJobs.length;
      this.#lastError = message;
      this.#emit();
    }
  }

  async #sendWithRetry(job: QueuedJob): Promise<void> {
    if (!this.#poster) return;
    for (let attempt = 1; attempt <= MAX_RETRY_ATTEMPTS; attempt++) {
      try {
        await this.#poster(job.endpointPath, job.accountId, job.body);
        this.#uploadedCount += 1;
        this.#lastUploadedAt = new Date().toISOString();
        this.#lastError = '';
        this.#accountNotLinked = null;
        this.#emit();
        return;
      } catch (reason: unknown) {
        const unlinked = extractAccountNotLinked(reason, job.accountId);
        if (unlinked) {
          this.#failedCount += 1;
          this.#accountNotLinked = unlinked;
          this.#lastError = unlinked.message;
          this.#emit();
          return;
        }
        const status =
          isRecord(reason) && typeof reason.status === 'number' ? reason.status : undefined;
        if (status === 401) {
          this.#onSessionUnauthorized?.();
        }
        const message =
          reason instanceof Error ? reason.message : 'Companion ingest upload failed.';
        if (attempt >= MAX_RETRY_ATTEMPTS || isNonRetryableError(reason)) {
          this.#failedCount += 1;
          this.#lastError = message;
          this.#emit();
          return;
        }
        await sleep(this.#retryDelayMs * attempt);
      }
    }
  }

  #emit(): void {
    const snap = this.snapshot();
    for (const listener of this.#listeners) listener(snap);
  }
}

function extractVeteransList(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (isRecord(payload) && Array.isArray(payload.veterans)) return payload.veterans;
  return [];
}

function ownVeterans(payload: unknown): unknown[] {
  return extractVeteransList(payload).filter((veteran) => !isBorrowedVeteran(veteran));
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}
