import { appHttp } from '@/services/http/app-http';
import type { GameRegion } from './companion-live-state';
export type { GameRegion } from './companion-live-state';

export interface CompanionSessionSummary {
  session_id: string;
  device_name: string;
  token_prefix: string;
  scopes: string[];
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface CreateCompanionSessionResponse {
  session_id: string;
  device_name: string;
  token: string;
  token_prefix: string;
  scopes: string[];
  created_at: string;
}

export interface CompanionSyncPrefs {
  account_id: string;
  sync_support_roster: boolean;
  sync_cm_results: boolean;
  sync_loh_results: boolean;
  sync_achievements: boolean;
  sync_gacha_pulls: boolean;
  sync_training_runs: boolean;
  sync_replays: boolean;
  sync_events: boolean;
  sync_trainees?: boolean;
  sync_economy?: boolean;
  sync_profile_live: boolean;
  allow_anon_aggregates: boolean;
  updated_at: string;
}

export type UpdateCompanionSyncPrefs = Omit<CompanionSyncPrefs, 'account_id' | 'updated_at'>;

export interface TrainingRunRow {
  run_id: string;
  account_id: string;
  trained_chara_id: number | null;
  card_id: number | null;
  scenario_id: number;
  region: 'global' | 'jp' | string;
  run_mode: 'manual' | 'independent';
  status: 'in_progress' | 'completed' | 'abandoned' | string;
  has_turn_log: boolean;
  turn_count: number;
  last_turn: number | null;
  r2_key: string | null;
  r2_prefix: string | null;
  r2_turns_prefix: string | null;
  r2_log_key?: string | null;
  r2_archived_key: string | null;
  r2_size_bytes: number | null;
  rank_score: number | null;
  luck_score: number | null;
  historical_log_score?: number | null;
  historical_log_score_runs?: number | null;
  current_log_score?: number | null;
  log_score_locked_at?: string | null;
  verification?: 'verified' | 'unverified';
  verification_reason?: string;
  kept_until?: string;
  final_stats: Record<string, unknown>;
  deck: unknown[];
  parents: unknown[];
  sparks: Record<string, unknown>;
  summary_metrics: Record<string, unknown>;
  share_id: string | null;
  visibility: 'private' | 'unlisted' | 'public';
  share_scope: 'summary_only' | 'full_replay';
  redact_trainer: boolean;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TrainingRunDetail extends TrainingRunRow {
  turn_log?: unknown;
  share_cdn_url?: string;
}

export type UpdateRunShareRequest = {
  visibility: 'private' | 'unlisted' | 'public';
  share_scope?: 'summary_only' | 'full_replay';
  redact_trainer?: boolean;
};

export interface RunShareResponse {
  run_id: string;
  visibility: string;
  share_scope: string;
  redact_trainer: boolean;
  share_id: string | null;
  share_cdn_url: string | null;
}

export interface RaceReplayRow {
  replay_id: string;
  account_id: string;
  race_kind: string;
  race_id: number | null;
  cm_id: number | null;
  round_no?: number | null;
  race_num?: number | null;
  room_id?: number | null;
  course_id?: number | null;
  random_seed?: number | null;
  r2_key: string | null;
  r2_size_bytes: number | null;
  sim_status?: string | null;
  verification?: 'verified' | 'unverified';
  verification_reason?: string;
  summary: Record<string, unknown>;
  share_id: string | null;
  visibility: 'private' | 'unlisted' | 'public';
  redact_trainer: boolean;
  recorded_at: string;
  created_at: string;
  updated_at: string;
}

export interface ReplayListFilters {
  race_kind?: string;
  cm_id?: number;
  limit?: number;
  offset?: number;
}

export type CareerRaceVisibility = 'private' | 'unlisted' | 'public';

export interface CareerRaceSetListFilters {
  limit?: number;
  offset?: number;
}

export interface CareerRaceSetSummary {
  set_id: string;
  account_id: string;
  is_career_known: boolean;
  region: GameRegion | string;
  recorded_at: string;
  signed: boolean;
  replay_ids: string[];
  turns: number[];
  race_ids: number[];
  ranks: number[];
  visibility: CareerRaceVisibility;
  redact_trainer: boolean;
  packed: boolean;
}

export interface CareerRaceItem {
  replay_id: string;
  turn: number;
  race_id: number;
  rank: number;
}

export interface CareerRaceSetDetailResponse extends CareerRaceSetSummary {
  races: CareerRaceItem[];
}

export interface CareerRaceDetailResponse {
  set_id: string;
  replay_id: string;
  account_id: string;
  region: GameRegion | string;
  turn: number | null;
  race_id: number | null;
  rank: number | null;
  visibility: CareerRaceVisibility;
  redact_trainer: boolean;
  recorded_at: string;
  sim_status?: string;
  sim_engine_build?: string;
  payload?: unknown;
}

export type UpdateCareerRaceShareRequest = {
  visibility: CareerRaceVisibility;
  redact_trainer?: boolean;
};

export interface CareerRaceShareResponse {
  set_id: string;
  visibility: CareerRaceVisibility;
  redact_trainer: boolean;
}

export interface DeleteCareerRaceSetResponse {
  deleted: boolean;
  set_id: string;
}

export interface PublicCareerRaceShareResponse {
  set_id: string;
  replay_id: string;
  account_id: string | null;
  region: GameRegion | string;
  turn: number | null;
  race_id: number | null;
  rank: number | null;
  visibility: CareerRaceVisibility;
  redact_trainer: boolean;
  recorded_at: string;
  sim_status?: string;
  is_owner: boolean;
  payload?: unknown;
}

export interface AnalyticsRollupEntry {
  scenario_id: number;
  run_mode: 'manual' | 'independent';
  run_count: number;
  best_rank_score: number;
  avg_rank_score: number;
  total_sparks_3star: number;
  avg_luck_score: number | null;
  last_run_at: string | null;
}

export interface AnalyticsSummaryResponse {
  account_id: string;
  manual: AnalyticsRollupEntry[];
  independent: AnalyticsRollupEntry[];
}

export interface AutomationAttestationStatus {
  attested: boolean;
  policy_version: string | null;
  accepted_at: string | null;
}

export interface LohAccountResponse {
  results: unknown[];
  chara_stats: unknown[];
}

export interface TtClassCutoffSummary {
  team_class: number;
  promotion_rank: number;
  keep_rank: number;
  demotion_rank: number;
  promotion_point: number;
  keep_point: number;
  demotion_point: number;
  max_observed_rank: number;
  estimated_class_players: number | null;
  sample_count: number;
  observed_at: string;
}

export interface TtCutoffsResponse {
  region: string;
  term_id: number | null;
  estimated_total_players: number | null;
  classes: TtClassCutoffSummary[];
  history: unknown[];
}

export interface TtVolumeTermSummary {
  term_id: number;
  estimated_total_players: number | null;
  classes: TtClassCutoffSummary[];
}

export interface TtVolumeResponse {
  region: string;
  terms: TtVolumeTermSummary[];
}

export interface CompanionExportBundle {
  account_id: string;
  exported_at: string;
  prefs: CompanionSyncPrefs;
  support_roster: unknown[];
  cm_results: unknown[];
  cm_chara_stats: unknown[];
  loh_results: unknown[];
  loh_chara_stats: unknown[];
  achievements: unknown[];
  gacha_pulls: unknown[];
  training_runs: TrainingRunRow[];
  race_replays: RaceReplayRow[];
  career_race_sets?: CareerRaceSetSummary[];
  event_records: unknown[];
  analytics_rollup: unknown[];
  automation_attested: boolean;
  r2_objects: {
    runs_prefix: string;
    replays_prefix: string;
    raw_run_keys: string[];
    archived_run_keys: string[];
    replay_keys: string[];
  };
}

export interface CompanionDeleteSummary {
  account_id: string;
  deleted_postgres_rows: number;
  deleted_r2_objects: number;
  r2_cleanup_performed: boolean;
}

export interface HeartbeatResponse {
  account_id: string;
  server_time: string;
  prefs: CompanionSyncPrefs;
}

export interface SupportRosterEntry {
  account_id: string;
  region?: GameRegion;
  support_card_id: number;
  limit_break: number;
  level: number;
  experience: number;
  updated_at: string;
}

export interface PublicRunShareResponse {
  share_id: string;
  run_id: string;
  account_id: string | null;
  trained_chara_id: number | null;
  card_id: number | null;
  scenario_id: number;
  region: string;
  run_mode: 'manual' | 'independent';
  status: string;
  has_turn_log: boolean;
  turn_count: number;
  visibility: string;
  share_scope: string;
  redact_trainer: boolean;
  rank_score: number | null;
  luck_score: number | null;
  historical_log_score?: number | null;
  historical_log_score_runs?: number | null;
  current_log_score?: number | null;
  log_score_locked_at?: string | null;
  final_stats: Record<string, unknown>;
  deck: unknown[];
  parents: unknown[];
  sparks: Record<string, unknown>;
  summary_metrics: Record<string, unknown>;
  completed_at: string | null;
  cdn_url: string;
  is_owner?: boolean;
  turn_log?: unknown;
}

export interface TrainingRunDerivedEntry {
  run_id: string;
  schema_version: number;
  luck_summary: Record<string, unknown>;
  race_receipts: unknown[];
  updated_at: string;
}

export interface EconomySnapshotEntry {
  region: string;
  carats: number;
  monies: number;
  support_pt: number;
  friend_pt: number;
  club_pt: number;
  items: Record<string, unknown>;
  captured_at: string;
}

export interface EconomyResponse {
  account_id: string;
  latest: EconomySnapshotEntry[];
  history: EconomySnapshotEntry[];
}

export interface RunListFilters {
  scenario_id?: number;
  region?: 'global' | 'jp';
  run_mode?: 'manual' | 'independent';
  status?: 'in_progress' | 'completed' | 'abandoned';
  visibility?: 'private' | 'unlisted' | 'public';
  limit?: number;
  offset?: number;
}

const enc = (value: string) => encodeURIComponent(value);

export const companionRepository = {
  getPrefs: (accountId: string, signal?: AbortSignal) =>
    appHttp.request<CompanionSyncPrefs>(`/api/v4/companion/prefs/${enc(accountId)}`, {
      signal,
      cache: 'no-store'
    }),

  updatePrefs: (accountId: string, body: UpdateCompanionSyncPrefs) =>
    appHttp.request<CompanionSyncPrefs>(`/api/v4/companion/prefs/${enc(accountId)}`, {
      method: 'PUT',
      body
    }),

  getAnalytics: (accountId: string) =>
    appHttp.request<AnalyticsSummaryResponse>(`/api/v4/companion/analytics/${enc(accountId)}`),

  getSupportRoster: (accountId: string, region: GameRegion = 'global') =>
    appHttp.request<SupportRosterEntry[]>(`/api/v4/companion/roster/${enc(accountId)}`, {
      query: { region }
    }),

  getPublicRunShare: (shareId: string, includeLog = true) =>
    appHttp.request<PublicRunShareResponse>(`/api/v4/companion/shares/runs/${enc(shareId)}`, {
      cache: 'no-store',
      query: { include_log: includeLog ? 'true' : undefined }
    }),

  listRuns: (accountId: string, filters: RunListFilters = {}) =>
    appHttp.request<TrainingRunRow[]>(`/api/v4/companion/runs/${enc(accountId)}`, {
      cache: 'no-store',
      query: {
        scenario_id: filters.scenario_id,
        region: filters.region,
        run_mode: filters.run_mode,
        status: filters.status,
        visibility: filters.visibility,
        limit: filters.limit,
        offset: filters.offset
      }
    }),

  getRunDetail: (accountId: string, runId: string, includeLog = false) =>
    appHttp.request<TrainingRunDetail>(`/api/v4/companion/runs/${enc(accountId)}/${enc(runId)}`, {
      cache: 'no-store',
      query: { include_log: includeLog ? 'true' : undefined }
    }),

  getTrainingDerived: (accountId: string, runIds: readonly string[], signal?: AbortSignal) =>
    appHttp.request<Record<string, TrainingRunDerivedEntry>>(
      `/api/v4/companion/training-derived/${enc(accountId)}`,
      {
        query: { ids: runIds.join(',') },
        signal
      }
    ),

  getEconomy: (accountId: string, region?: GameRegion, signal?: AbortSignal) =>
    appHttp.request<EconomyResponse>(`/api/v4/companion/economy/${enc(accountId)}`, {
      query: { region },
      signal
    }),

  updateRunShare: (accountId: string, runId: string, body: UpdateRunShareRequest) =>
    appHttp.request<RunShareResponse>(
      `/api/v4/companion/runs/${enc(accountId)}/${enc(runId)}/share`,
      { method: 'PATCH', body }
    ),

  deleteRun: (accountId: string, runId: string) =>
    appHttp.request<{ deleted: boolean; run_id: string }>(
      `/api/v4/companion/runs/${enc(accountId)}/${enc(runId)}`,
      { method: 'DELETE' }
    ),

  listReplays: (accountId: string, filters: ReplayListFilters = {}) =>
    appHttp.request<RaceReplayRow[]>(`/api/v4/companion/replays/${enc(accountId)}`, {
      query: {
        race_kind: filters.race_kind,
        cm_id: filters.cm_id,
        limit: filters.limit,
        offset: filters.offset
      }
    }),

  deleteReplay: (accountId: string, replayId: string) =>
    appHttp.request<{ deleted: boolean; replay_id: string }>(
      `/api/v4/companion/replays/${enc(accountId)}/${enc(replayId)}`,
      { method: 'DELETE' }
    ),

  listCareerRaceSets: (
    accountId: string,
    filters: CareerRaceSetListFilters = {},
    signal?: AbortSignal
  ) =>
    appHttp.request<CareerRaceSetSummary[]>(`/api/v4/companion/career-races/${enc(accountId)}`, {
      cache: 'no-store',
      query: {
        limit: filters.limit,
        offset: filters.offset
      },
      signal
    }),

  getCareerRaceSet: (accountId: string, setId: string, signal?: AbortSignal) =>
    appHttp.request<CareerRaceSetDetailResponse>(
      `/api/v4/companion/career-races/${enc(accountId)}/${enc(setId)}`,
      { cache: 'no-store', signal }
    ),

  getCareerRace: (
    accountId: string,
    setId: string,
    replayId: string,
    includePayload = true,
    signal?: AbortSignal
  ) =>
    appHttp.request<CareerRaceDetailResponse>(
      `/api/v4/companion/career-races/${enc(accountId)}/${enc(setId)}/${enc(replayId)}`,
      {
        cache: 'no-store',
        query: { include_payload: includePayload },
        signal
      }
    ),

  updateCareerRaceShare: (accountId: string, setId: string, body: UpdateCareerRaceShareRequest) =>
    appHttp.request<CareerRaceShareResponse>(
      `/api/v4/companion/career-races/${enc(accountId)}/${enc(setId)}/share`,
      { method: 'PATCH', body, cache: 'no-store' }
    ),

  deleteCareerRaceSet: (accountId: string, setId: string) =>
    appHttp.request<DeleteCareerRaceSetResponse>(
      `/api/v4/companion/career-races/${enc(accountId)}/${enc(setId)}`,
      { method: 'DELETE' }
    ),

  getSharedCareerRace: (
    setId: string,
    replayId: string,
    includePayload = true,
    signal?: AbortSignal
  ) =>
    appHttp.request<PublicCareerRaceShareResponse>(
      `/api/v4/companion/shares/career-races/${enc(setId)}/${enc(replayId)}`,
      {
        cache: 'no-store',
        query: { include_payload: includePayload },
        signal
      }
    ),

  getAttestation: (accountId: string) =>
    appHttp.request<AutomationAttestationStatus>(
      `/api/v4/companion/automation/attestation/${enc(accountId)}`
    ),

  recordAttestation: (accountId: string, policyVersion: string) =>
    appHttp.request<AutomationAttestationStatus>(
      `/api/v4/companion/automation/attestation/${enc(accountId)}`,
      { method: 'POST', body: { policy_version: policyVersion } }
    ),

  exportData: (accountId: string) =>
    appHttp.request<CompanionExportBundle>(`/api/v4/companion/export/${enc(accountId)}`),

  deleteAllData: (accountId: string) =>
    appHttp.request<CompanionDeleteSummary>(`/api/v4/companion/data/${enc(accountId)}`, {
      method: 'DELETE'
    }),

  getLohResults: (accountId: string) =>
    appHttp.request<LohAccountResponse>(`/api/v4/companion/loh/${enc(accountId)}`),

  getLohBorders: (heroesId: number, region = 'global') =>
    appHttp.request<unknown[]>(`/api/v4/companion/loh/borders/${heroesId}`, {
      query: { region }
    }),

  getTtCutoffs: (region = 'global', termId?: number) =>
    appHttp.request<TtCutoffsResponse>('/api/v4/companion/tt/cutoffs', {
      query: { region, term_id: termId }
    }),

  getTtVolume: (region = 'global', limit = 26) =>
    appHttp.request<TtVolumeResponse>('/api/v4/companion/tt/volume', {
      query: { region, limit }
    }),

  getEvents: (accountId: string, eventType?: string) =>
    appHttp.request<unknown[]>(`/api/v4/companion/events/${enc(accountId)}`, {
      query: { event_type: eventType }
    }),

  heartbeat: (accountId: string) =>
    appHttp.request<HeartbeatResponse>(`/ingest/companion/heartbeat?account_id=${enc(accountId)}`, {
      method: 'POST',
      body: {}
    }),

  listSessions: (includeRevoked = false) =>
    appHttp.request<CompanionSessionSummary[]>('/api/v4/companion/sessions', {
      query: { include_revoked: includeRevoked ? 'true' : undefined }
    }),

  createSession: (deviceName?: string) =>
    appHttp.request<CreateCompanionSessionResponse>('/api/v4/companion/sessions', {
      method: 'POST',
      body: deviceName?.trim() ? { device_name: deviceName.trim() } : {}
    }),

  revokeSession: (sessionId: string) =>
    appHttp.request<{ status: string; session_id: string }>(
      `/api/v4/companion/sessions/${enc(sessionId)}`,
      { method: 'DELETE' }
    ),

  revokeAllSessions: () =>
    appHttp.request<{ status: string; revoked_count: number }>('/api/v4/companion/sessions', {
      method: 'DELETE'
    })
};
