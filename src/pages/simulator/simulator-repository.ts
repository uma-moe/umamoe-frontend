/**
 * The backend calls the simulator page makes.
 *
 * Requests use the shared browser-verification pipeline. Local development
 * credentials are injected by Vite's proxy and never enter browser code.
 *
 * `request` is injected so calls can be asserted without a network.
 */

import { appHttp } from '@/services/http/app-http';
import { HttpError, type HttpRequestOptions } from '@/services/http/http-client';
import type { SimulatorReplay } from './simulator-results';
import {
  normalizeReportResponse,
  expandReportTraces,
  type SimulationReport,
  type BuildComparison
} from './reports/simulation-report';
import type { DetailedReplay } from '@/lib/race/capture/race-diagnostics';
import { validateSimulatorResponse } from './simulator-response';
const workerValidated = new WeakSet<object>();

/** Monte Carlo response fields the debug view reads; the rest stays in `raw`. */
export interface MonteCarloResult {
  schema_version: number;
  engine_build: string;
  runs: number;
  seeds: number[];
  /** Each run's gates by source input. Under randomized gates they differ from the sent `frame_order`. */
  gates?: number[][];
  /** Each run's moods by source input. Under `cmMoods` they differ from the sent `motivation`. */
  moods?: number[][];
  finish_order: number[][];
  finish_times: number[][];
  final_hp?: number[][];
  last_spurt_decisions?: number[][];
  hp_deficit?: number[][];
  max_hp?: number[][];
  spurt_calculation_times?: number[][][];
  spurt_calculation_distances?: number[][][];
  check_hp?: number[][][];
  full_spurt_need_hp?: number[][][];
  spurt_calculation_results?: number[][][];
  /** Recovery minus drain each runner received, as a share of her maximum HP: over the race, and before her first spurt check. */
  hp_effect_rate?: number[][];
  hp_effect_rate_before_first_spurt?: (number | null)[][];
  report?: SimulationReport;
  first_replay?: SimulatorReplay;
  skill_procs?: SimulatorProcTrace[];
  skills?: {
    source_input_index: number;
    skill_id: number;
    runs_triggered: number;
    trigger_probability: number;
    total_activations: number;
    mean_activation_distance_m: number | null;
  }[];
}

/** Source, skill, alternative, tick, elapsed seconds, metres, duration, flags, effect offset/count. */
export type SimulatorProc = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number
];
export interface SimulatorProcTrace {
  activations: SimulatorProc[];
  effects: [number, number, number, number][];
}

/** `/api/sim/stamina` result. Every field is present in a successful response. */
export interface StaminaResult {
  model: string;
  course_id: number;
  seed: number;
  survived: boolean;
  full_spurt: boolean;
  max_hp: number;
  remaining_hp: number;
  hp_deficit: number;
  minimum_hp: number;
  consumed_hp: number;
  recovered_hp: number;
  debuff_hp_loss: number;
  wasted_recovery_hp: number;
  effects_applied: number;
  /** Her own skills that fired, passives at the start; missing from simulators older than skill racing. */
  skill_activations?: Array<{ skill_id: number; time_seconds: number; distance_m: number }>;
  /**
   * What each fired skill did to her HP at the finish, against the same race with it switched off and both with a full
   * last spurt; missing from simulators older than this measure.
   */
  skill_hp?: Array<{ skill_id: number; hp: number }>;
  exhausted_at: { time_seconds: number; distance_m: number } | null;
  finish_time_seconds: number;
  last_spurt_start_distance_m: number | null;
  last_spurt_decision: number;
  spurt_calculation_times: number[];
  spurt_calculation_distances: number[];
  check_hp: number[];
  full_spurt_need_hp: number[];
  spurt_calculation_results: number[];
  /** Mean seconds a race spends in each mode, by the course's 24 sections, and the share of races that had it at all. */
  mode_seconds?: Record<string, number[]>;
  mode_races?: Record<string, number>;
  /** Share of races in which each of her own skills fired, by skill ID. */
  skill_races?: Record<string, number>;
  /** Every sampled race, when several were asked for; the fields above are then its median race. */
  distribution?: StaminaDistribution;
}

/** Sampled HP races side by side, one entry per race in seed order. */
export interface StaminaDistribution {
  seeds: number[];
  /** From the first spurt check; null when she never reached one. */
  check_hp: Array<number | null>;
  full_spurt_need_hp: Array<number | null>;
  check_distance_m: Array<number | null>;
  first_spurt_result: Array<number | null>;
  last_spurt_decision: number[];
  remaining_hp: number[];
  hp_deficit: number[];
  exhausted_distance_m: Array<number | null>;
  finish_time_seconds: number[];
  recovered_hp: number[];
  debuff_hp_loss: number[];
  wasted_recovery_hp: number[];
  /** HP used running, recovered and lost to debuffs by the first spurt check. */
  consumed_before_check_hp: Array<number | null>;
  recovered_before_check_hp: Array<number | null>;
  debuff_before_check_hp: Array<number | null>;
  /** Scheduled HP changes as a share of maximum HP: by the first check, and all of them. */
  effect_rate_before_check: number[];
  effect_rate: number[];
  /**
   * On a full spurt from the first check: HP to spare at the tighter of the check and the finish, negative when short,
   * and the least maximum HP that leaves her nothing short. Null when she never reached a check or no amount does.
   */
  full_spurt_margin_hp: Array<number | null>;
  needed_max_hp: Array<number | null>;
  /** How much later she finished than in the same race with HP to spare; zero when she had enough. */
  hp_loss_seconds: number[];
  rushed: boolean[];
  /** Whether she got into a position fight in each race. */
  spot_struggle?: boolean[];
  /** HP across the course: percentiles of the races at evenly spaced distances. */
  hp_band: { distance_m: number[]; p10: number[]; p50: number[]; p90: number[] };
  /** Index of the median race, whose fields the result carries. */
  median: number;
}

/** One estimated metric from the optimize report or a validation pass. */
export interface OptimizeEstimate {
  samples: number;
  mean: number;
  standard_error: number;
}

/** Per-scenario metrics for a finalist. */
export interface OptimizeScenarioResult {
  name: string;
  fitness: OptimizeEstimate;
  win_rate: OptimizeEstimate;
  team_win_rate: OptimizeEstimate;
  finish_time_seconds: OptimizeEstimate;
  skill_activations: OptimizeEstimate;
  /** Her finishing place, 1 for a win. Newer services only. */
  place?: OptimizeEstimate;
  /** Her HP at the finish as a share of her maximum; 0 when she ran out. Newer services only. */
  hp_left?: OptimizeEstimate;
  /** How often she had the HP for her fastest last spurt, 0 to 1. Newer services only. */
  full_spurt?: OptimizeEstimate;
  /** Team Trials only: her raw TT points per race, before the account's bonuses. */
  team_trials_score?: OptimizeTeamTrialsScore;
}

export interface OptimizeTeamTrialsScore {
  /** Every part, place, margin and leading her style against the optimizer's skill-less pack included. */
  all: OptimizeEstimate;
  /** Only what her own race decides: skill activations, start, time against the course's mark and rushing. */
  own: OptimizeEstimate;
}

/** How a build did over every race: overall fitness and each scenario's metrics. */
export interface OptimizeEvaluation {
  fitness: OptimizeEstimate;
  scenarios: Array<OptimizeScenarioResult>;
}

/** One step of the order the tree search bought a build in. */
export interface OptimizeLineStep {
  /** Indices into the request's purchases: a skill and the prerequisites it pulled in. */
  purchases: Array<number>;
  /** Fitness this step added; seconds saved when the objective is finish time. */
  gain: number;
}

/** A finalist's build, search estimate and optional validation estimate. */
export interface OptimizeFinalist {
  build: { purchases: Array<number>; stats: Array<number> };
  sp_cost: number;
  search: OptimizeEvaluation;
  validation: OptimizeEvaluation | null;
  /** Fitness over her build as it is, seed by seed on the search seeds; seconds saved per race. Tree search only. */
  gain?: OptimizeEstimate;
  /** The same on the fresh validation seeds. */
  validation_gain?: OptimizeEstimate;
  /** The order the tree bought it in. */
  line?: Array<OptimizeLineStep>;
  /** What each purchase adds to the best build on its own (what builds on it left out). Most first. */
  contributions?: Array<OptimizeContribution>;
  /** Her win rate with it less with the first finalist's, paired by seed in the check races (0–1); absent for the first. */
  win_rate_vs_pick?: OptimizeEstimate;
}

export interface OptimizeContribution {
  /** Index into the request's purchases, as a one-item list. */
  purchases: Array<number>;
  gain: OptimizeEstimate;
}

/** One purchase, screened: what it saves bought alone, and as the last one in with everything else on offer. */
export interface OptimizeImpact {
  purchase: number;
  alone: OptimizeEstimate;
  together?: OptimizeEstimate;
  /** What real CM races say it adds, in the same unit, before any race of the search. */
  evidence?: { mean: number; error: number };
  /** What the search values it at, weighed against the evidence. Newer services only. */
  value?: OptimizeEstimate;
  /**
   * `best_build`: what it adds to the best build, or would add on top of it, SP aside. `screening`: the mean of
   * alone and together, when it could not join the best build or the race cap left it unraced there.
   */
  valued_at?: 'best_build' | 'screening';
}

export interface OptimizeScreenStats {
  builds: number;
  combinations: number;
  /** Her time saved with everything on offer, SP aside. */
  full: OptimizeEstimate;
  full_cost: number;
}

/** How far the tree search went. */
export interface OptimizeTreeStats {
  depth: number;
  nodes: number;
  expanded: number;
  /** Branches dropped because even their best case could not catch the leader. */
  cut: number;
  /** Builds reached again in another buying order. */
  transpositions: number;
}

export interface OptimizeReport {
  schema_version: number;
  backend: string;
  candidates_evaluated: number;
  fully_evaluated_candidates: number;
  simulations: number;
  exhaustive: boolean;
  search_seeds: Array<number>;
  validation_seeds: Array<number>;
  finalists: Array<OptimizeFinalist>;
  /** Her build as it is, on the search seeds. */
  baseline?: OptimizeEvaluation;
  tree?: OptimizeTreeStats;
  /** Every purchase's screened impact. Screen search only. */
  impacts?: Array<OptimizeImpact>;
  screen?: OptimizeScreenStats;
}

/** Where a search's real CM fields came from, and how well the model behind its evidence picks CM winners. */
export interface OptimizeFields {
  /** The CM course the fields were taken from. */
  course_id: number;
  fields: number;
  held_out_races: number;
  winner_accuracy: number;
  winner_accuracy_without_skills: number;
}

/** `/api/sim/optimize` result. */
/** A skill on offer that can never fire for her here, and what rules it out. */
export interface OptimizeInert {
  /** Index into the request's purchases. */
  purchase: number;
  /** track, distance, ground, going, season, weather, direction, race grade, running style, slope or corners. */
  why: string[];
}

/** How often a skill fired over the theory's draws, and where it first fired on average, in metres. */
export interface TheoryFire {
  rate: number;
  mean_m: number | null;
}

/** What a skill of a theorized build adds to it: the build against the build without it and what needs it. */
export interface TheorySkillWorth {
  /** Index into the request's purchases, at the top of its chain. */
  purchase: number;
  lengths: number;
  /** Win points (0–1) it adds, by the model learned from real CM fields (schema 9 on). */
  win?: number;
  fire: TheoryFire;
}

/**
 * A finalist raced beside the theory's pick in her real CM fields, seed for seed: her win rate with it (0–1), what it
 * won over the pick per race (0 for the pick), and that gain's standard error.
 */
export interface RacedWins {
  win_rate: number;
  over_pick: number;
  error: number;
}

/** A finalist as the theory values it: lengths gained over her build as it is, and each skill's part. */
export interface TheoryBuild {
  purchases: number[];
  lengths: number;
  /** Win points (0–1) it gains her by the model learned from real CM fields (schema 9 on); schema 10 searches by it. */
  win?: number;
  /** HP she has left at the finish, below zero when she runs out. */
  hp_left: number;
  skills: TheorySkillWorth[];
  /** What it won in the races of her real CM fields that ranked the finalists, when races ranked them. */
  raced?: RacedWins;
}

/** A purchase bought on her own, with what it needs, as the theory values it. */
export interface TheoryOffer {
  purchase: number;
  lengths: number;
  /** Win points (0–1) it gains her on her own, by the model learned from real CM fields (schema 9 on). */
  win?: number;
  fire: TheoryFire;
  /** `physics`: what the solo race values; `prior`: what acts on the field, from recorded CM races. */
  source: 'physics' | 'prior';
  effect: string;
  /** It fires only after enough of her other skills have. */
  count_gated: boolean;
}

/** What the theory assumes of her race beyond her own skills. */
export interface TheoryField {
  position_fight_seconds: number;
  rushed_chance: number;
  /** HP a real field takes from her beyond the solo race, as a share of her max HP. */
  drain_mean: number;
  drain_spread: number;
  base_hp_left: number;
}

/**
 * The theory's answer: worth of the finalists, in their order, and of every purchase alone, in lengths (2.5 m) and,
 * from schema 9, win points. `unit` names what the search maximised: lengths, or from schema 10 win points.
 */
export interface OptimizeTheory {
  unit: 'lengths' | 'win';
  search_draws: number;
  report_draws: number;
  builds_valued: number;
  lengths_per_second: number;
  runners_per_length: number;
  /** The race's phases in metres: opening, middle, late, last spurt. */
  phase_bounds: number[];
  field: TheoryField;
  /** The most worth first: in her real CM fields, by her win rate in the ranking races. */
  finalists: TheoryBuild[];
  offers: TheoryOffer[];
  /** Races of her real CM fields that ranked the finalists by her win rate; 0 or absent when none did. */
  ranking_races?: number;
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

function isFire(value: unknown): value is TheoryFire {
  return (
    isRecord(value) && isNumber(value.rate) && (value.mean_m === null || isNumber(value.mean_m))
  );
}

function isRacedWins(value: unknown): value is RacedWins {
  return (
    isRecord(value) &&
    isNumber(value.win_rate) &&
    isNumber(value.over_pick) &&
    isNumber(value.error)
  );
}

/** Whether a response's `theory` has the shape the page reads, so a partial or older one is not read as an answer. */
export function isOptimizeTheory(value: unknown): value is OptimizeTheory {
  if (!isRecord(value) || !Array.isArray(value.finalists) || !Array.isArray(value.offers))
    return false;
  if (!Array.isArray(value.phase_bounds) || !value.phase_bounds.every(isNumber)) return false;

  const builds = value.finalists.every(
    (build) =>
      isRecord(build) &&
      isNumber(build.lengths) &&
      isNumber(build.hp_left) &&
      (build.raced === undefined || isRacedWins(build.raced)) &&
      Array.isArray(build.skills) &&
      build.skills.every(
        (skill) =>
          isRecord(skill) &&
          isNumber(skill.purchase) &&
          isNumber(skill.lengths) &&
          isFire(skill.fire)
      )
  );
  const offers = value.offers.every(
    (offer) =>
      isRecord(offer) &&
      isNumber(offer.purchase) &&
      isNumber(offer.lengths) &&
      isFire(offer.fire) &&
      (offer.source === 'physics' || offer.source === 'prior')
  );
  return builds && offers && isRecord(value.field) && isNumber(value.builds_valued);
}

/** V5's own move scores, timing observations and exact paired measurements. Scores are not lengths. */
export interface V5PurchaseValue {
  purchase: number;
  held: boolean;
  score: number;
  source: 'v5' | 'ranker' | 'posterior' | 'recovery_races';
  seconds?: number;
  win?: number;
  fire: TheoryFire & { races: number };
  measured?: { gain: number; standard_error: number };
}

export interface V5BuildValues {
  purchases: number[];
  timing_races: number;
  skills: V5PurchaseValue[];
}

export interface OptimizeModel {
  model: string;
  error?: string;
  races: number;
  budget: number;
  lobbies: number;
  rooms: number;
  build?: {
    model: string;
    model_sha256: string;
    ranker_sha256?: string;
    course_prior: boolean;
    seconds: number;
    /** What each skill is worth in V5's two end builds: its optimized build and its runner-up, when it had one. */
    explanation: {
      phase_bounds: number[];
      optimized: V5BuildValues;
      runner_up?: V5BuildValues;
    };
  };
}

/** Validate the V5 report before reading it into the optimizer. */
export function isOptimizeModel(value: unknown): value is OptimizeModel {
  const index = (v: unknown) => isNumber(v) && Number.isSafeInteger(v) && v >= 0;
  const optionalNumber = (v: unknown) => v === undefined || isNumber(v);
  const values = (v: unknown): boolean =>
    isRecord(v) &&
    Array.isArray(v.purchases) &&
    v.purchases.every(index) &&
    index(v.timing_races) &&
    Array.isArray(v.skills) &&
    v.skills.every(
      (s) =>
        isRecord(s) &&
        index(s.purchase) &&
        typeof s.held === 'boolean' &&
        isNumber(s.score) &&
        ['v5', 'ranker', 'posterior', 'recovery_races'].includes(String(s.source)) &&
        optionalNumber(s.seconds) &&
        optionalNumber(s.win) &&
        isFire(s.fire) &&
        isRecord(s.fire) &&
        index(s.fire.races) &&
        s.fire.rate >= 0 &&
        s.fire.rate <= 1 &&
        (s.measured === undefined ||
          (isRecord(s.measured) &&
            isNumber(s.measured.gain) &&
            isNumber(s.measured.standard_error) &&
            s.measured.standard_error >= 0))
    );
  if (
    !isRecord(value) ||
    typeof value.model !== 'string' ||
    !index(value.races) ||
    !index(value.budget) ||
    !index(value.lobbies) ||
    !index(value.rooms)
  )
    return false;
  const b = value.build;
  if (
    !isRecord(b) ||
    typeof b.model !== 'string' ||
    typeof b.model_sha256 !== 'string' ||
    (b.ranker_sha256 !== undefined && typeof b.ranker_sha256 !== 'string') ||
    typeof b.course_prior !== 'boolean' ||
    !isNumber(b.seconds)
  )
    return false;
  const e = b.explanation;
  return (
    isRecord(e) &&
    Array.isArray(e.phase_bounds) &&
    e.phase_bounds.length === 5 &&
    e.phase_bounds.every((n, i, a) => isNumber(n) && (i === 0 || n > a[i - 1])) &&
    values(e.optimized) &&
    (e.runner_up === undefined || values(e.runner_up))
  );
}

export interface OptimizeResult {
  schema_version: number;
  mode: string;
  /** The theory's worth of the finalists and of every purchase, when the theory searched (schema 8). */
  theory?: OptimizeTheory;
  model?: OptimizeModel;
  /**
   * What gains measure: seconds she saves (`finish_time`, and older services that do not say), runners beaten in real
   * CM fields (`field_place`), team win rate (`team_win`), raw Team Trials points including placement (`tt_points`),
   * own raw Team Trials points only (`tt_own_points`), or career Uma skill rating (`rating`).
   */
  objective?: 'finish_time' | 'field_place' | 'team_win' | 'tt_points' | 'tt_own_points' | 'rating';
  fields?: OptimizeFields;
  /** Skills on offer that can never fire for her in these races, left out of the search. */
  inert?: Array<OptimizeInert>;
  /**
   * Skills on offer the simulator cannot race, left out instead of failing the search; `why` is `unknown skill`,
   * `unsupported skill` or `needs a skill it cannot process`.
   */
  cant_process?: Array<OptimizeInert>;
  runs_per_variation_per_scenario: number;
  validation_runs_per_finalist_per_scenario: number;
  report: OptimizeReport;
}

export type RunningStyleSimName = 'Nige' | 'Senko' | 'Sashi' | 'Oikomi' | 'Oonige';

export type CareerPreRaceShortCircuit =
  | 'none'
  | 'scan_disabled'
  | 'baseline_safe'
  | 'free_style_safe'
  | 'single_skill_safe'
  | 'combos_disabled';

export interface CareerPreRaceThreatResult {
  source_input_index: number;
  win_pct: number;
  avg_place: number;
}

export interface CareerPreRaceOddsSummaryResult {
  runs: number;
  target_rank: number;
  goal_protection_rank: number | null;
  win_count: number;
  win_pct: number;
  target_pass_count: number;
  target_pass_pct: number;
  fail_count: number;
  fail_pct: number;
  raw_target_pass_pct: number;
  raw_fail_pct: number;
  reroll_count: number;
  reroll_pct: number;
  top3_pct: number;
  top5_pct: number;
  avg_place: number;
  best_place: number;
  worst_place: number;
  finish_histogram: [number, number, number, number, number];
  full_spurt_pct: number;
  survived_pct: number;
  avg_hp_deficit: number;
  hp_shortage: boolean;
  top_threats: CareerPreRaceThreatResult[];
}

export interface CareerPreRaceStyleOutcomeResult {
  running_style: RunningStyleSimName;
  summary: CareerPreRaceOddsSummaryResult;
  target_gain_pct: number;
  win_gain_pct: number;
  meets_safe_target: boolean;
}

export interface CareerPreRaceSkillOutcomeResult {
  id: string;
  skill_ids: number[];
  sp_cost: number;
  summary: CareerPreRaceOddsSummaryResult;
  target_gain_pct: number;
  win_gain_pct: number;
  fail_drop_pct: number;
  gain_per_100_sp: number;
  meets_safe_target: boolean;
}

export interface CareerPreRaceComboOutcomeResult {
  id: string;
  candidate_ids: [string, string];
  skill_ids: number[];
  sp_cost: number;
  summary: CareerPreRaceOddsSummaryResult;
  target_gain_pct: number;
  win_gain_pct: number;
  fail_drop_pct: number;
  gain_per_100_sp: number;
  meets_safe_target: boolean;
}

export interface CareerPreRaceApiResult {
  schema_version: 1;
  engine_build: string;
  source_input_index: number;
  runs: number;
  seeds: number[];
  target_rank: number;
  goal_protection_rank: number | null;
  safe_target_pct: number;
  baseline: CareerPreRaceOddsSummaryResult;
  baseline_result?: MonteCarloResult;
  styles: CareerPreRaceStyleOutcomeResult[];
  skills: CareerPreRaceSkillOutcomeResult[];
  combos: CareerPreRaceComboOutcomeResult[];
  short_circuit: CareerPreRaceShortCircuit;
  checked_skill_count: number;
  checked_combo_count: number;
  warnings?: Array<{
    code: string;
    message: string;
    race?: number;
    runner?: number;
    skill_id?: number;
  }>;
}

export interface SimulatorRun<T> {
  result: T;
  raw: string;
}

export interface SimulatorRunRequest {
  body: Record<string, unknown>;
  signal?: AbortSignal;
  rateLimitNotice?: boolean;
}

export interface SimulatorBatchResult {
  schema_version: number;
  engine_builds: Record<string, string>;
  results: { seed: number; finish_order?: number[]; error?: string }[];
}

/** One runner of a generated field, as `/api/sim/field` returns her. */
export interface FieldRunnerResult {
  card_id?: number;
  chara_id?: number;
  stats: { speed: number; stamina: number; power: number; guts: number; wisdom: number };
  running_style: string;
  motivation: number;
  aptitudes: { distance: number[]; running_style: number[]; ground: number[] };
  skills: Array<{ skill_id: number; level: number }>;
  frame_order: number;
  team_member_id?: number;
  team_id: number;
  fan_count?: number | null;
  is_mob: boolean;
  /** Skills the model re-spent because another course stood in for the race's own; absent on a build as she ran it. */
  refit?: { removed: number[]; added: number[] };
}

export interface FieldTeamResult {
  team_id: number;
  kind: 'player' | 'mob';
  runners: FieldRunnerResult[];
}

/** `/api/sim/field` result: the mode's layout, the runners, and where the room came from. */
export interface FieldResult {
  schema_version: number;
  source: { kind: 'rooms' | 'pack'; course_id: number; from_course_id?: number };
  layout: { teams: number; team_size: number; mobs: number; mob_team_size: number };
  teams: FieldTeamResult[];
}

/** An average over the rooms a team raced. */
export interface RoomEstimate {
  samples: number;
  mean: number;
  standard_error: number;
}

/** A win rate or a difference of win rates, with its 95% range as `[lower, upper]`. */
export interface RangedRoomEstimate extends RoomEstimate {
  ci: [number, number];
}

/** One runner of a compared team, in the order the team listed her. */
export interface ComparedMember {
  win_rate: RangedRoomEstimate;
  /** 1 for a win. */
  place: RoomEstimate;
  seconds_behind: RoomEstimate;
  /** Seconds on the race's shown clock. */
  finish_time: RoomEstimate;
  /** Game lengths behind the room's winner, 0 for a win. */
  lengths_behind: RoomEstimate;
  races: ComparedRaces;
  /** `mean_distance` is where her skill first fired, averaged over the rooms it fired in, null when it never did. */
  skills: Array<{ skill_id: number; proc_rate: number; mean_distance: number | null }>;
}

/** An HP skill applied to a runner: `hp` is what it changed, `late` once she was in the late race. */
export interface ComparedHpEvent {
  skill_id: number;
  hp: number;
  late: boolean;
}

/** One runner's race in every room, in room order: the same rooms in the same order for every team. */
export interface ComparedRaces {
  place: number[];
  finish_time: number[];
  lengths_behind: number[];
  max_hp: number[];
  /** HP at her own finish. */
  final_hp: number[];
  /** Course distance where her HP ran out before the finish. */
  exhausted_at: (number | null)[];
  /** The engine's last spurt decision at her finish: 1 full, 2 short, 4 or 8 none. */
  spurt: number[];
  spurt_start: (number | null)[];
  check_distance: (number | null)[];
  check_hp: (number | null)[];
  need_hp: (number | null)[];
  /** The first spurt check's decision, as `spurt` codes it. */
  check_result: (number | null)[];
  rushed_seconds: number[];
  late_start: boolean[];
  start_delay: number[];
  hp_events: ComparedHpEvent[][];
  /** Base64 of `hp_curve_points` bytes a room: HP as a share of her maximum times 250 at evenly spaced distances. */
  hp_curve: string;
}

export interface ComparedTeam {
  name: string;
  /** The share of rooms one of its three won. */
  win_rate: RangedRoomEstimate;
  members: ComparedMember[];
}

/** `team` minus `against`, room by room: both raced the same rooms, seeds and gates. */
export interface TeamDifference {
  team: number;
  against: number;
  win_rate: RangedRoomEstimate;
  /** Each runner against the same runner of `against`: lengths she finished ahead, positive when ahead. */
  members: Array<{ lengths: RangedRoomEstimate }>;
}

export interface SimulatorInputWarning {
  code: string;
  message: string;
  /** For team comparisons, the team's index. */
  race?: number;
  runner?: number;
  skill_id?: number;
}

/** `/api/sim/teams` result: every team in request order, and every pair of them compared. */
export interface TeamComparison {
  schema_version: number;
  engine_build: string;
  source: {
    course_id: number;
    from_course_id?: number;
    distinct_rooms: number;
    /** Opponents borrowed from another course: how many distinct builds there were, and how many got stamina moved. */
    fit?: { runners: number; stamina: number };
  };
  seed: number;
  rooms: number;
  hp_curve_points: number;
  teams: ComparedTeam[];
  differences: TeamDifference[];
  warnings?: SimulatorInputWarning[];
}

export type SimulatorHttpRequest = (
  path: string,
  options?: HttpRequestOptions
) => Promise<string | ArrayBuffer>;

export async function decodeSimulatorBody(
  bytes: string | ArrayBuffer,
  signal?: AbortSignal,
  validation?: { path: string; body: Record<string, unknown> }
): Promise<unknown> {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  if (typeof Worker === 'undefined') {
    if (typeof bytes === 'string') return normalizeReportResponse(JSON.parse(bytes));
    return normalizeReportResponse(
      (await import('@msgpack/msgpack')).decode(new Uint8Array(bytes))
    );
  }

  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./reports/simulation-report.worker.ts', import.meta.url), {
      type: 'module'
    });

    const cleanup = () => {
      worker.terminate();
      signal?.removeEventListener('abort', abort);
    };

    const abort = () => {
      cleanup();
      reject(new DOMException('Cancelled', 'AbortError'));
    };

    signal?.addEventListener('abort', abort, { once: true });
    worker.onmessage = async (e) => {
      try {
        const message = e.data;
        worker.terminate();
        if (message.error) throw new Error(message.error);
        await expandReportTraces(message.value);
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
        if (message.validated && message.value && typeof message.value === 'object')
          workerValidated.add(message.value);
        cleanup();
        resolve(message.value);
      } catch (error) {
        cleanup();
        reject(error);
      }
    };

    worker.onerror = () => {
      cleanup();
      reject(new Error('Could not decode the simulation response.'));
    };

    worker.postMessage({ bytes, validation }, typeof bytes === 'string' ? [] : [bytes]);
  });
}

export function createSimulatorRepository(request: SimulatorHttpRequest) {
  async function post<T>(
    path: string,
    { body, signal, rateLimitNotice }: SimulatorRunRequest
  ): Promise<SimulatorRun<T>> {
    let bytes: string | ArrayBuffer;
    const binary =
      body.output_format === 'msgpack' ||
      path.endsWith('/comparison') ||
      (path.endsWith('/career-pre-race') && body.output_format !== 'json');
    try {
      bytes = await request(path, {
        method: 'POST',
        headers: { accept: binary ? 'application/msgpack' : 'application/json' },
        browserProof: !import.meta.env.DEV,
        body,
        ...(signal ? { signal } : {}),
        ...(rateLimitNotice === undefined ? {} : { rateLimitNotice }),
        responseType: binary ? 'arrayBuffer' : 'text'
      });
    } catch (error) {
      // Keep framework rejection details and explain authentication at the shared boundary.
      if (error instanceof HttpError && (error.status === 401 || error.status === 403)) {
        error.message =
          import.meta.env.DEV || import.meta.env.MODE === 'development'
            ? 'Local simulator authentication failed. Configure an authorized SIMULATOR_API_KEY in .env.development.local and restart the local server.'
            : 'Simulator access could not be confirmed. Retry browser verification or sign in again.';
      } else if (error instanceof HttpError && error.status === 404) {
        error.message =
          'The configured backend does not provide the simulator API. Check the local simulator proxy target.';
      } else if (
        error instanceof HttpError &&
        typeof error.body === 'string' &&
        error.body.trim() !== ''
      ) {
        error.message = `${error.status} ${error.statusText}: ${error.body.trim()}`;
      } else if (
        error instanceof HttpError &&
        error.body &&
        typeof error.body === 'object' &&
        'error' in error.body &&
        typeof error.body.error === 'string'
      ) {
        error.message = error.body.error;
      }

      throw error;
    }

    let result: T;
    try {
      result = (await decodeSimulatorBody(bytes, signal, { path, body })) as T;
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new Error('The simulator returned an incompatible response body.');
    }

    if (typeof result !== 'object' || result === null || !workerValidated.has(result))
      validateSimulatorResponse(path, body, result);
    return { result, raw: typeof bytes === 'string' ? bytes : '' };
  }

  return {
    batch: (run: SimulatorRunRequest) => post<SimulatorBatchResult>('/api/sim/batch', run),
    monteCarlo: (run: SimulatorRunRequest) => post<MonteCarloResult>('/api/sim/monte-carlo', run),
    comparison: (run: SimulatorRunRequest) => post<BuildComparison>('/api/sim/comparison', run),
    careerPreRace: (run: SimulatorRunRequest) =>
      post<CareerPreRaceApiResult>('/api/sim/career-pre-race', run),
    // One race with full diagnostics; `/race` takes the normalized race as `input`.
    detailedReplay: (run: SimulatorRunRequest) =>
      post<DetailedReplay>('/api/sim/race', { ...run, body: { input: run.body } }),
    stamina: (run: SimulatorRunRequest) => post<StaminaResult>('/api/sim/stamina', run),
    optimize: (run: SimulatorRunRequest) => post<OptimizeResult>('/api/sim/optimize', run),
    field: (run: SimulatorRunRequest) => post<FieldResult>('/api/sim/field', run),
    teams: (run: SimulatorRunRequest) => post<TeamComparison>('/api/sim/teams', run)
  };
}

export const simulatorRepository = createSimulatorRepository((path, options) =>
  appHttp.request<string | ArrayBuffer>(path, options)
);
