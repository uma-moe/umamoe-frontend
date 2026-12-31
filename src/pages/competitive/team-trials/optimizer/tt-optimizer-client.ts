import { appHttp } from '@/services/http/app-http';
import {
  backendErrorMessage,
  HttpError,
  retryAfterSeconds as parseRetryAfterHeader,
  type HttpRequestOptions
} from '@/services/http/http-client';
import { slotEffectiveCandidate, type TtLineupState } from './tt-lineup-inference';
import {
  aptitudeGradeForCategory,
  isEligibleForCategory,
  statTotal,
  styleAptitudeForStyle,
  TT_CATEGORIES,
  TT_CATEGORY_META,
  TT_ELIGIBLE_MIN_APTITUDE,
  veteranToRunnerInput,
  type TtCategory,
  type TtRunnerWire,
  type TtVeteranCandidate
} from './tt-veterans';

export const MAX_TT_CANDIDATES = 150;
export const TT_EVAL_BATCH_SIZE = 16;
export const DEFAULT_TT_SIMULATIONS = 150;
export const MIN_TT_SIMULATIONS = 50;
export const MAX_TT_SIMULATIONS = 500;
export const MAX_TT_TEAM_MATCHUPS = 32;

const SESSION_CACHE_STORAGE_KEY = 'uma:tt-eval-cache:v1';
const MAX_SESSION_CACHE_ENTRIES = 1200;

export interface TtCategoryRequest {
  category: TtCategory;
  candidate_indices: number[];
  baseline_indices?: number[];
  course_ids?: number[];
}

export interface TtTeamMatchupRequest {
  category: TtCategory;
  runner_indices: [number, number, number];
  ace_index?: number;
}

export interface TtEvaluateRequest {
  candidates: TtRunnerWire[];
  categories: TtCategoryRequest[];
  simulations_per_candidate?: number;
  support_card_bonus?: number;
  self_evaluate?: number;
  opponent_evaluate?: number;
  seed?: number;
  team_matchups?: TtTeamMatchupRequest[];
}

export interface TtScoreBreakdown {
  placing: number;
  margin: number;
  white_skills: number;
  gold_skills: number;
  unique_skills: number;
  strong_start: number;
  bonuses: number;
}

export interface TtCandidateCategoryMetrics {
  candidate_index: number;
  mean_score: number;
  p25_score: number;
  p75_score: number;
  stdev_score: number;
  win_rate: number;
  top3_rate: number;
  full_spurt_rate: number;
  stamina_collapse_rate: number;
  expected_skill_procs: number;
  score_breakdown: TtScoreBreakdown;
}

export interface TtCategoryResult {
  category: TtCategory;
  course_ids: number[];
  metrics: TtCandidateCategoryMetrics[];
}

export interface TtTeamMatchupResult {
  category: TtCategory;
  total_mean_score: number;
  team_win_rate: number;
  per_runner_mean_scores: [number, number, number];
}

export interface TtEvaluateResponse {
  schema_version: number;
  engine_build: string;
  simulations_per_candidate: number;
  seed: number;
  categories: TtCategoryResult[];
  team_matchup_results?: TtTeamMatchupResult[];
}

export interface TtEvaluationSettings {
  simulationsPerCandidate: number;
  supportCardBonus: number;
  selfEvaluate: number;
  opponentEvaluate: number;
  seed?: number;
}

export interface TtEvaluationPlan {
  selectedCandidates: TtVeteranCandidate[];
  eligibleByCategory: Record<TtCategory, TtVeteranCandidate[]>;
  baselineByCategory: Record<TtCategory, TtVeteranCandidate[]>;
  totalUniqueBuilds: number;
  droppedBuilds: number;
}

export type TtMetricsMatrix = Record<TtCategory, Map<string, TtCandidateCategoryMetrics>>;

export class TtOptimizerClientError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code?: string,
    public readonly retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'TtOptimizerClientError';
  }
}

export function createEmptyMetricsMatrix(): TtMetricsMatrix {
  return {
    sprint: new Map(),
    mile: new Map(),
    medium: new Map(),
    long: new Map(),
    dirt: new Map()
  };
}

function cloneMetricsMatrix(source: TtMetricsMatrix): TtMetricsMatrix {
  return {
    sprint: new Map(source.sprint),
    mile: new Map(source.mile),
    medium: new Map(source.medium),
    long: new Map(source.long),
    dirt: new Map(source.dirt)
  };
}

export function buildMetricsCacheKey(params: {
  buildSignature: string;
  category: TtCategory;
  supportCardBonus: number;
  selfEvaluate: number;
  opponentEvaluate: number;
  simulationsPerCandidate: number;
}): string {
  return JSON.stringify([
    params.buildSignature,
    params.category,
    params.supportCardBonus,
    params.selfEvaluate,
    params.opponentEvaluate,
    params.simulationsPerCandidate
  ]);
}

export class TtEvaluationCache {
  private readonly memory = new Map<string, TtCandidateCategoryMetrics>();
  private hydrated = false;

  private hydrate(): void {
    if (this.hydrated) return;
    this.hydrated = true;
    if (typeof window === 'undefined') return;
    try {
      const raw = window.sessionStorage.getItem(SESSION_CACHE_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;
      for (const entry of parsed) {
        if (
          Array.isArray(entry) &&
          entry.length === 2 &&
          typeof entry[0] === 'string' &&
          entry[1] &&
          typeof entry[1] === 'object'
        ) {
          this.memory.set(entry[0], entry[1] as TtCandidateCategoryMetrics);
        }
      }
    } catch {
      return;
    }
  }

  private persist(): void {
    if (typeof window === 'undefined') return;
    try {
      const entries = [...this.memory.entries()];
      const bounded =
        entries.length > MAX_SESSION_CACHE_ENTRIES
          ? entries.slice(entries.length - MAX_SESSION_CACHE_ENTRIES)
          : entries;
      window.sessionStorage.setItem(SESSION_CACHE_STORAGE_KEY, JSON.stringify(bounded));
    } catch {
      return;
    }
  }

  get(key: string): TtCandidateCategoryMetrics | undefined {
    this.hydrate();
    return this.memory.get(key);
  }

  set(key: string, metrics: TtCandidateCategoryMetrics): void {
    this.hydrate();
    this.memory.delete(key);
    this.memory.set(key, metrics);
    if (this.memory.size > MAX_SESSION_CACHE_ENTRIES) {
      const oldest = this.memory.keys().next().value;
      if (oldest !== undefined) this.memory.delete(oldest);
    }
  }

  flush(): void {
    this.persist();
  }

  clear(): void {
    this.memory.clear();
    this.hydrated = true;
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.removeItem(SESSION_CACHE_STORAGE_KEY);
    } catch {
      return;
    }
  }
}

export const sharedTtEvaluationCache = new TtEvaluationCache();

function buildHeuristicScore(candidate: TtVeteranCandidate, category: TtCategory): number {
  const apt = aptitudeGradeForCategory(candidate, category);
  const styleApt = styleAptitudeForStyle(candidate, candidate.runningStyle).value;
  const ratingPart =
    candidate.rankScore !== null ? candidate.rankScore : statTotal(candidate) * 2.2;
  const aptitudeBonus = apt.distance * 550 + apt.ground * 550 + styleApt * 150;
  const skillBonus = candidate.skills.length * 60;
  return ratingPart + aptitudeBonus + skillBonus;
}

export function prepareEvaluationPlan(options: {
  veterans: readonly TtVeteranCandidate[];
  lineup: TtLineupState;
  extraCandidates?: readonly TtVeteranCandidate[];
  includeOffAptitude?: boolean;
  maxCandidates?: number;
}): TtEvaluationPlan {
  const maxCandidates = Math.max(
    1,
    Math.min(MAX_TT_CANDIDATES, options.maxCandidates ?? MAX_TT_CANDIDATES)
  );
  const includeOffAptitude = options.includeOffAptitude ?? false;

  const bySignature = new Map<string, TtVeteranCandidate>();
  const slottedSignatures = new Set<string>();
  const baselineByCategory: Record<TtCategory, TtVeteranCandidate[]> = {
    sprint: [],
    mile: [],
    medium: [],
    long: [],
    dirt: []
  };
  const slottedByCategory: Record<TtCategory, Set<string>> = {
    sprint: new Set(),
    mile: new Set(),
    medium: new Set(),
    long: new Set(),
    dirt: new Set()
  };

  for (const category of TT_CATEGORIES) {
    for (let slotIndex = 0; slotIndex < 3; slotIndex += 1) {
      const effective = slotEffectiveCandidate(options.lineup.slots[category][slotIndex]!);
      if (!effective) continue;
      if (!bySignature.has(effective.buildSignature)) {
        bySignature.set(effective.buildSignature, effective);
      }
      const canonical = bySignature.get(effective.buildSignature)!;
      slottedSignatures.add(canonical.buildSignature);
      slottedByCategory[category].add(canonical.buildSignature);
      baselineByCategory[category].push(canonical);
    }
  }

  for (const item of [...options.veterans, ...(options.extraCandidates ?? [])]) {
    if (!bySignature.has(item.buildSignature)) {
      bySignature.set(item.buildSignature, item);
    }
  }

  const allBuilds = [...bySignature.values()];
  const rankedByCategory: Record<TtCategory, TtVeteranCandidate[]> = {
    sprint: [],
    mile: [],
    medium: [],
    long: [],
    dirt: []
  };

  for (const category of TT_CATEGORIES) {
    rankedByCategory[category] = allBuilds
      .filter(
        (candidate) =>
          includeOffAptitude ||
          slottedByCategory[category].has(candidate.buildSignature) ||
          isEligibleForCategory(candidate, category, TT_ELIGIBLE_MIN_APTITUDE)
      )
      .sort(
        (a, b) =>
          buildHeuristicScore(b, category) - buildHeuristicScore(a, category) ||
          a.buildSignature.localeCompare(b.buildSignature)
      );
  }

  const bestPerCategoryChara: Record<TtCategory, TtVeteranCandidate[]> = {
    sprint: [],
    mile: [],
    medium: [],
    long: [],
    dirt: []
  };
  const guaranteedUnion = new Map<string, TtVeteranCandidate>();

  for (const sig of slottedSignatures) {
    const slotted = bySignature.get(sig);
    if (slotted) guaranteedUnion.set(sig, slotted);
  }

  for (const category of TT_CATEGORIES) {
    const seenChara = new Set<number | string>();
    for (const candidate of rankedByCategory[category]) {
      const charaKey = candidate.charaId > 0 ? candidate.charaId : candidate.buildSignature;
      if (seenChara.has(charaKey)) continue;
      seenChara.add(charaKey);
      bestPerCategoryChara[category].push(candidate);
      guaranteedUnion.set(candidate.buildSignature, candidate);
    }
  }

  const selectedMap = new Map<string, TtVeteranCandidate>();

  if (guaranteedUnion.size <= maxCandidates) {
    for (const [sig, candidate] of guaranteedUnion) {
      selectedMap.set(sig, candidate);
    }

    const cursors: Record<TtCategory, number> = {
      sprint: 0,
      mile: 0,
      medium: 0,
      long: 0,
      dirt: 0
    };
    let progressed = true;
    while (selectedMap.size < maxCandidates && progressed) {
      progressed = false;
      for (const category of TT_CATEGORIES) {
        const list = rankedByCategory[category];
        while (
          cursors[category] < list.length &&
          selectedMap.has(list[cursors[category]!]!.buildSignature)
        ) {
          cursors[category] += 1;
        }
        if (cursors[category] < list.length) {
          const next = list[cursors[category]!]!;
          selectedMap.set(next.buildSignature, next);
          cursors[category] += 1;
          progressed = true;
          if (selectedMap.size >= maxCandidates) break;
        }
      }
    }
  } else {
    for (const sig of slottedSignatures) {
      if (selectedMap.size >= maxCandidates) break;
      const slotted = bySignature.get(sig);
      if (slotted) selectedMap.set(sig, slotted);
    }

    const cursors: Record<TtCategory, number> = {
      sprint: 0,
      mile: 0,
      medium: 0,
      long: 0,
      dirt: 0
    };
    let progressed = true;
    while (selectedMap.size < maxCandidates && progressed) {
      progressed = false;
      for (const category of TT_CATEGORIES) {
        const list = bestPerCategoryChara[category];
        while (
          cursors[category] < list.length &&
          selectedMap.has(list[cursors[category]!]!.buildSignature)
        ) {
          cursors[category] += 1;
        }
        if (cursors[category] < list.length) {
          const next = list[cursors[category]!]!;
          selectedMap.set(next.buildSignature, next);
          cursors[category] += 1;
          progressed = true;
          if (selectedMap.size >= maxCandidates) break;
        }
      }
    }
  }

  const selectedCandidates = [...selectedMap.values()];
  const eligibleByCategory: Record<TtCategory, TtVeteranCandidate[]> = {
    sprint: [],
    mile: [],
    medium: [],
    long: [],
    dirt: []
  };
  for (const category of TT_CATEGORIES) {
    eligibleByCategory[category] = rankedByCategory[category].filter((candidate) =>
      selectedMap.has(candidate.buildSignature)
    );
  }

  const totalEligibleUnique = new Set<string>();
  for (const category of TT_CATEGORIES) {
    for (const candidate of rankedByCategory[category]) {
      totalEligibleUnique.add(candidate.buildSignature);
    }
  }

  return {
    selectedCandidates,
    eligibleByCategory,
    baselineByCategory,
    totalUniqueBuilds: totalEligibleUnique.size,
    droppedBuilds: Math.max(0, totalEligibleUnique.size - selectedCandidates.length)
  };
}

export type TtHttpRequester = <T>(path: string, options?: HttpRequestOptions) => Promise<T>;

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(
      signal.reason ?? new DOMException('The operation was aborted.', 'AbortError')
    );
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function extractErrorDetails(error: unknown): {
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
  message: string;
} {
  if (error instanceof HttpError) {
    const body =
      error.body && typeof error.body === 'object' ? (error.body as Record<string, unknown>) : null;
    const code =
      typeof body?.error === 'string'
        ? body.error
        : typeof body?.code === 'string'
          ? body.code
          : undefined;
    const bodyRetry =
      typeof body?.retry_after === 'number' && Number.isFinite(body.retry_after)
        ? Math.max(1, Math.ceil(body.retry_after))
        : undefined;
    const headerRetry = error.response ? parseRetryAfterHeader(error.response) : undefined;
    const retryAfterSeconds = error.status === 429 ? (bodyRetry ?? headerRetry ?? 3) : undefined;
    const backendMessage = backendErrorMessage(error.body);
    return {
      status: error.status,
      code,
      retryAfterSeconds,
      message: backendMessage ?? error.message
    };
  }
  if (error instanceof Error) {
    return { message: error.message };
  }
  return { message: 'Team Trials simulation request failed.' };
}

export interface TtEvaluationBatchProgress {
  completedBatches: number;
  totalBatches: number;
  completedPairs: number;
  totalPairs: number;
  category: TtCategory;
  metrics: TtMetricsMatrix;
  engineBuild: string | null;
}

export interface EvaluateStage1Options {
  plan: TtEvaluationPlan;
  settings: TtEvaluationSettings;
  categories?: readonly TtCategory[];
  batchSize?: number;
  cache?: TtEvaluationCache;
  request?: TtHttpRequester;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
  onBatchProgress?: (progress: TtEvaluationBatchProgress) => void;
}

export interface EvaluateStage1Result {
  metrics: TtMetricsMatrix;
  cacheHits: number;
  simulatedPairs: number;
  engineBuild: string | null;
  seed: number | null;
}

export interface EvaluateStage2MatchupInput {
  category: TtCategory;
  currentTrios?: [TtVeteranCandidate, TtVeteranCandidate, TtVeteranCandidate] | null;
  optimalTrios?: [TtVeteranCandidate, TtVeteranCandidate, TtVeteranCandidate] | null;
}

export interface EvaluateStage2CategoryComparison {
  category: TtCategory;
  current: TtTeamMatchupResult | null;
  optimal: TtTeamMatchupResult | null;
}

export interface EvaluateStage2Options {
  matchups: readonly EvaluateStage2MatchupInput[];
  settings: TtEvaluationSettings;
  request?: TtHttpRequester;
  signal?: AbortSignal;
  onStatus?: (message: string) => void;
}

export function createTtOptimizerClient(
  defaultRequest: TtHttpRequester = (path, options) => appHttp.request(path, options)
) {
  let queueTail: Promise<unknown> = Promise.resolve();

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = queueTail.then(task, task);
    queueTail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  async function postTtEvaluate(
    body: TtEvaluateRequest,
    options?: {
      request?: TtHttpRequester;
      signal?: AbortSignal;
      onStatus?: (message: string) => void;
    }
  ): Promise<TtEvaluateResponse> {
    const requester = options?.request ?? defaultRequest;
    const maxRetries = 2;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        return await requester<TtEvaluateResponse>('/api/sim/tt-evaluate', {
          method: 'POST',
          body: body as unknown as Record<string, unknown>,
          browserProof: true,
          signal: options?.signal
        });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') throw error;
        const details = extractErrorDetails(error);
        if (details.status === 429) {
          const waitSec = Math.min(15, Math.max(1, details.retryAfterSeconds ?? 3));
          const retryable =
            attempt < maxRetries &&
            (details.code === 'run_in_progress' || (details.retryAfterSeconds ?? 60) <= 15);
          if (retryable) {
            options?.onStatus?.(`Simulator busy, retrying in ${waitSec}s...`);
            await sleepAbortable(waitSec * 1000, options?.signal);
            continue;
          }
          throw new TtOptimizerClientError(
            details.code === 'run_in_progress'
              ? 'Another simulation is currently running. Wait a moment and retry.'
              : `Rate limit reached. Retry after ${details.retryAfterSeconds ?? 60}s.`,
            429,
            details.code,
            details.retryAfterSeconds
          );
        }
        if (details.status === 404) {
          throw new TtOptimizerClientError(
            'Roster evaluation is not available yet.',
            404,
            details.code
          );
        }
        throw new TtOptimizerClientError(details.message, details.status, details.code);
      }
    }

    throw new TtOptimizerClientError('Team Trials simulation did not complete.');
  }

  function evaluateCategories(options: EvaluateStage1Options): Promise<EvaluateStage1Result> {
    return enqueue(async () => {
      const cache = options.cache ?? sharedTtEvaluationCache;
      const sims = Math.min(
        MAX_TT_SIMULATIONS,
        Math.max(MIN_TT_SIMULATIONS, Math.round(options.settings.simulationsPerCandidate))
      );
      const supportCardBonus = Math.max(0, Math.round(options.settings.supportCardBonus));
      const selfEvaluate = Math.max(0, Math.round(options.settings.selfEvaluate));
      const opponentEvaluate = Math.max(0, Math.round(options.settings.opponentEvaluate));
      const batchSize = Math.max(
        1,
        Math.min(MAX_TT_CANDIDATES, Math.round(options.batchSize ?? TT_EVAL_BATCH_SIZE))
      );
      const seed = options.settings.seed ?? 1;

      const metrics = createEmptyMetricsMatrix();
      let cacheHits = 0;

      const targetCategories =
        options.categories && options.categories.length > 0 ? options.categories : TT_CATEGORIES;

      interface CategoryEvalBatch {
        category: TtCategory;
        candidates: TtVeteranCandidate[];
        baselineCount: number;
      }

      const batches: CategoryEvalBatch[] = [];

      for (const category of targetCategories) {
        const uncachedBaseline: TtVeteranCandidate[] = [];
        const uncachedEligible: TtVeteranCandidate[] = [];
        const seenUncached = new Set<string>();

        const inspectCandidate = (candidate: TtVeteranCandidate, isBaseline: boolean) => {
          const cacheKey = buildMetricsCacheKey({
            buildSignature: candidate.buildSignature,
            category,
            supportCardBonus,
            selfEvaluate,
            opponentEvaluate,
            simulationsPerCandidate: sims
          });
          const cached = cache.get(cacheKey);
          if (cached) {
            if (!metrics[category].has(candidate.buildSignature)) {
              metrics[category].set(candidate.buildSignature, cached);
              cacheHits += 1;
            }
            return;
          }
          if (seenUncached.has(candidate.buildSignature)) return;
          seenUncached.add(candidate.buildSignature);
          if (isBaseline) uncachedBaseline.push(candidate);
          else uncachedEligible.push(candidate);
        };

        for (const candidate of options.plan.baselineByCategory[category]) {
          inspectCandidate(candidate, true);
        }
        for (const candidate of options.plan.eligibleByCategory[category]) {
          inspectCandidate(candidate, false);
        }

        const combined = [...uncachedBaseline, ...uncachedEligible];
        if (combined.length === 0) continue;

        for (let offset = 0; offset < combined.length; offset += batchSize) {
          const slice = combined.slice(offset, offset + batchSize);
          const baselineInSlice = Math.max(
            0,
            Math.min(slice.length, uncachedBaseline.length - offset)
          );
          batches.push({
            category,
            candidates: slice,
            baselineCount: baselineInSlice
          });
        }
      }

      const totalPairs = batches.reduce((sum, batch) => sum + batch.candidates.length, 0);

      if (batches.length === 0) {
        return {
          metrics,
          cacheHits,
          simulatedPairs: 0,
          engineBuild: null,
          seed: options.settings.seed ?? null
        };
      }

      let completedPairs = 0;
      let lastEngineBuild: string | null = null;
      let lastSeed: number | null = seed;

      for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
        if (options.signal?.aborted) {
          throw (
            options.signal.reason ?? new DOMException('The operation was aborted.', 'AbortError')
          );
        }

        const batch = batches[batchIndex]!;
        const meta = TT_CATEGORY_META[batch.category];
        options.onStatus?.(
          `Batch ${batchIndex + 1}/${batches.length} · ${meta.label} (${batch.candidates.length} builds)...`
        );

        const wireCandidates = batch.candidates.map((candidate, index) =>
          veteranToRunnerInput(candidate, index)
        );
        const baselineIndices: number[] = [];
        const candidateIndices: number[] = [];
        for (let index = 0; index < batch.candidates.length; index += 1) {
          if (index < batch.baselineCount) baselineIndices.push(index);
          else candidateIndices.push(index);
        }

        const categoryReq: TtCategoryRequest = {
          category: batch.category,
          candidate_indices: candidateIndices,
          ...(baselineIndices.length > 0 ? { baseline_indices: baselineIndices } : {})
        };

        const requestBody: TtEvaluateRequest = {
          candidates: wireCandidates,
          categories: [categoryReq],
          simulations_per_candidate: sims,
          support_card_bonus: supportCardBonus,
          self_evaluate: selfEvaluate,
          opponent_evaluate: opponentEvaluate,
          seed
        };

        const response = await postTtEvaluate(requestBody, {
          request: options.request,
          signal: options.signal,
          onStatus: options.onStatus
        });

        lastEngineBuild = response.engine_build;
        lastSeed = response.seed;

        for (const catResult of response.categories) {
          for (const item of catResult.metrics) {
            const candidate = batch.candidates[item.candidate_index];
            if (!candidate) continue;
            metrics[catResult.category].set(candidate.buildSignature, item);
            const cacheKey = buildMetricsCacheKey({
              buildSignature: candidate.buildSignature,
              category: catResult.category,
              supportCardBonus,
              selfEvaluate,
              opponentEvaluate,
              simulationsPerCandidate: sims
            });
            cache.set(cacheKey, item);
          }
        }
        cache.flush();

        completedPairs += batch.candidates.length;
        options.onBatchProgress?.({
          completedBatches: batchIndex + 1,
          totalBatches: batches.length,
          completedPairs,
          totalPairs,
          category: batch.category,
          metrics: cloneMetricsMatrix(metrics),
          engineBuild: lastEngineBuild
        });
      }

      return {
        metrics,
        cacheHits,
        simulatedPairs: completedPairs,
        engineBuild: lastEngineBuild,
        seed: lastSeed
      };
    });
  }

  function evaluateTeamMatchups(
    options: EvaluateStage2Options
  ): Promise<EvaluateStage2CategoryComparison[]> {
    return enqueue(async () => {
      const sims = Math.min(
        MAX_TT_SIMULATIONS,
        Math.max(MIN_TT_SIMULATIONS, Math.round(options.settings.simulationsPerCandidate))
      );
      const wireIndexBySignature = new Map<string, number>();
      const wireCandidates: TtRunnerWire[] = [];

      const ensureWireIndex = (candidate: TtVeteranCandidate): number => {
        const existing = wireIndexBySignature.get(candidate.buildSignature);
        if (existing !== undefined) return existing;
        const nextIndex = wireCandidates.length;
        wireIndexBySignature.set(candidate.buildSignature, nextIndex);
        wireCandidates.push(veteranToRunnerInput(candidate, nextIndex));
        return nextIndex;
      };

      const matchupRequests: TtTeamMatchupRequest[] = [];
      const meta: Array<{ category: TtCategory; kind: 'current' | 'optimal' }> = [];

      for (const entry of options.matchups) {
        if (entry.currentTrios && matchupRequests.length < MAX_TT_TEAM_MATCHUPS) {
          const indices: [number, number, number] = [
            ensureWireIndex(entry.currentTrios[0]),
            ensureWireIndex(entry.currentTrios[1]),
            ensureWireIndex(entry.currentTrios[2])
          ];
          matchupRequests.push({
            category: entry.category,
            runner_indices: indices,
            ace_index: 0
          });
          meta.push({ category: entry.category, kind: 'current' });
        }
        if (entry.optimalTrios && matchupRequests.length < MAX_TT_TEAM_MATCHUPS) {
          const indices: [number, number, number] = [
            ensureWireIndex(entry.optimalTrios[0]),
            ensureWireIndex(entry.optimalTrios[1]),
            ensureWireIndex(entry.optimalTrios[2])
          ];
          matchupRequests.push({
            category: entry.category,
            runner_indices: indices,
            ace_index: 0
          });
          meta.push({ category: entry.category, kind: 'optimal' });
        }
      }

      if (matchupRequests.length === 0) {
        return options.matchups.map((entry) => ({
          category: entry.category,
          current: null,
          optimal: null
        }));
      }

      options.onStatus?.(`Verifying ${matchupRequests.length} team matchups...`);

      const response = await postTtEvaluate(
        {
          candidates: wireCandidates,
          categories: [],
          simulations_per_candidate: sims,
          support_card_bonus: Math.max(0, Math.round(options.settings.supportCardBonus)),
          self_evaluate: Math.max(0, Math.round(options.settings.selfEvaluate)),
          opponent_evaluate: Math.max(0, Math.round(options.settings.opponentEvaluate)),
          ...(options.settings.seed !== undefined ? { seed: options.settings.seed } : {}),
          team_matchups: matchupRequests
        },
        {
          request: options.request,
          signal: options.signal,
          onStatus: options.onStatus
        }
      );

      const byCategory = new Map<TtCategory, EvaluateStage2CategoryComparison>();
      for (const entry of options.matchups) {
        byCategory.set(entry.category, { category: entry.category, current: null, optimal: null });
      }

      const results = response.team_matchup_results ?? [];
      for (let i = 0; i < meta.length; i += 1) {
        const tag = meta[i]!;
        const result = results[i];
        const bucket = byCategory.get(tag.category);
        if (!bucket || !result) continue;
        if (tag.kind === 'current') bucket.current = result;
        else bucket.optimal = result;
      }

      return options.matchups.map((entry) => byCategory.get(entry.category)!);
    });
  }

  return {
    evaluateCategories,
    evaluateTeamMatchups
  };
}

export const ttOptimizerClient = createTtOptimizerClient();
