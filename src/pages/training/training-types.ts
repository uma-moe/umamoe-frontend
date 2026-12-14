export interface TrainingManifest {
  schema_version: number;
  generated_at: string;
  dataset_version: string;
  total_runs: number;
  manual_runs?: number;
  independent_runs?: number;
  turns_analyzed?: number;
  files?: string[];
}

import type { SupportLevelState as DeckCardSlot } from '@/lib/game-data/support-cards/specialty';
export type { DeckCardSlot };

export interface PercentileBand {
  p10: number;
  p25: number;
  p50: number;
  p75: number;
  p90: number;
  p95: number;
  p99: number;
}

export interface ScenarioOverviewRow {
  scenario_id: number;
  total_runs: number;
  manual_runs: number;
  independent_runs: number;
  turn_log_runs: number;
  unique_players: number;
  unique_decks: number;
  best_score: number;
  avg_score: number;
  score_percentiles: PercentileBand;
  avg_stat_sum: number;
  avg_unspent_sp: number;
  avg_races: number;
  best_fans: number;
}

export interface TrainingRunFeedRow {
  run_id: string;
  share_id: string | null;
  player_label: string;
  card_id: number;
  scenario_id: number;
  region: string;
  run_mode: 'manual' | 'independent' | string;
  has_turn_log: boolean;
  turn_count: number;
  races_run: number;
  rank_score: number;
  parse_pct: number;
  stat_sum: number;
  stats: [number, number, number, number, number];
  unspent_sp: number;
  fans: number;
  deck_hash: string;
  deck_cards: DeckCardSlot[];
  sparks_3star: number;
  white_sparks: number;
  luck_score: number;
  completed_at: string;
  is_mine?: boolean;
}

export interface TrainingOverviewOutput {
  schema_version: number;
  generated_at: string;
  dataset_version: string;
  total_runs: number;
  manual_runs: number;
  independent_runs: number;
  turn_log_runs: number;
  turns_analyzed: number;
  unique_players: number;
  unique_decks: number;
  best_score: number;
  best_stat_sum: number;
  best_fans: number;
  scenarios: ScenarioOverviewRow[];
  latest_runs: TrainingRunFeedRow[];
  top_runs_30d: TrainingRunFeedRow[];
}

export interface DeckPerformanceRow {
  deck_hash: string;
  cards: DeckCardSlot[];
  type_counts: [number, number, number, number, number, number, number];
  type_label: string;
  scenarios: number[];
  trainees: number[];
  runs: number;
  manual_runs: number;
  independent_runs: number;
  unique_players: number;
  best_score: number;
  avg_score: number;
  p50_score: number;
  p90_score: number;
  score_floor: number;
  best_stat_sum: number;
  avg_stat_sum: number;
  avg_stats: [number, number, number, number, number];
  avg_unspent_sp: number;
  avg_races: number;
  best_fans: number;
  avg_fans: number;
  avg_3star_sparks: number;
  avg_parse_pct: number;
  hinted_skill_ids: number[];
  sample_run_ids: string[];
  has_mine?: boolean;
}

export interface DecksOutput {
  schema_version: number;
  generated_at: string;
  total_decks: number;
  decks: DeckPerformanceRow[];
}

export interface CardSkillHintStat {
  skill_id: number;
  runs_seen: number;
  rate_pct: number;
  baseline_rate_pct: number;
  excess_rate_pct: number;
  avg_hint_level: number;
}

export interface CardSynergyEntry {
  partner_card_id: number;
  co_runs: number;
  avg_score: number;
}

export interface CardLimitBreakSlice {
  limit_break: number;
  runs: number;
  avg_score: number;
  p90_score: number;
  avg_stat_sum: number;
  score_lift: number;
}

export interface SupportCardAnalyticsRow {
  support_card_id: number;
  card_type: string;
  scenario_id: number;
  limit_break: number;
  runs: number;
  turn_log_runs: number;
  usage_share_pct: number;
  avg_score: number;
  p90_score: number;
  best_score: number;
  score_lift_vs_scenario: number;
  avg_stat_sum: number;
  avg_races: number;
  avg_appearances_per_run: number;
  specialty_rate_pct: number;
  rainbow_turns_per_run: number;
  avg_bond_at_turn_24: number | null;
  median_turn_to_orange_bond: number | null;
  attributed_stat_gain_per_run: [number, number, number, number, number];
  attributed_sp_gain_per_run: number;
  hint_rates: CardSkillHintStat[];
  top_synergies: CardSynergyEntry[];
  lb_breakdown: CardLimitBreakSlice[];
  top_run_ids: string[];
}

export interface SupportCardsOutput {
  schema_version: number;
  generated_at: string;
  total_rows: number;
  cards: SupportCardAnalyticsRow[];
}

export interface TurnPercentilePoint {
  turn: number;
  sample_count: number;
  stat_sum: PercentileBand;
  score: PercentileBand;
  stats_p50: [number, number, number, number, number];
  stats_p90: [number, number, number, number, number];
  sp_p50: number;
  sp_p90: number;
  fans_p50: number;
  orange_bonds_p50: number;
}

export interface PhaseBenchmark {
  phase: string;
  train_pct: number;
  rest_pct: number;
  race_pct: number;
  recreation_pct: number;
  infirmary_pct: number;
  rainbow_rate_pct: number;
  avg_stat_gain_per_turn: number;
}

export interface ScenarioBenchmarks {
  scenario_id: number;
  sample_runs: number;
  turn_log_runs: number;
  score_percentiles: PercentileBand;
  stat_sum_percentiles: PercentileBand;
  turn_curves: TurnPercentilePoint[];
  phase_benchmarks: PhaseBenchmark[];
}

export interface BenchmarksOutput {
  schema_version: number;
  generated_at: string;
  scenarios: ScenarioBenchmarks[];
}

export interface TraineeMetaRow {
  card_id: number;
  scenario_id: number;
  runs: number;
  unique_players: number;
  best_score: number;
  avg_score: number;
  p50_score: number;
  p90_score: number;
  avg_stat_sum: number;
  avg_stats: [number, number, number, number, number];
  avg_races: number;
  avg_fans: number;
  spark_3star_rate_pct: number;
  top_deck_hashes: string[];
  top_card_ids: number[];
  top_hinted_skills: Array<[number, number]>;
}

export interface TraineesOutput {
  schema_version: number;
  generated_at: string;
  trainees: TraineeMetaRow[];
}

export interface BorrowParentEntry {
  parent_key: string;
  trained_chara_id: number | null;
  card_id: number;
  lender_account_id: string | null;
  lender_name: string | null;
  borrow_count: number;
  unique_borrowers: number;
  avg_child_score: number;
  best_child_score: number;
  blue_stars: number;
  pink_stars: number;
  green_stars: number;
  white_count: number;
  factor_ids: number[];
  scenarios: number[];
}

export interface SparkLuckEntry {
  run_id: string;
  share_id: string | null;
  player_label: string;
  card_id: number;
  scenario_id: number;
  luck_score: number;
  rank_score: number;
  blue_stars: number;
  pink_stars: number;
  green_stars: number;
  white_count: number;
  white_3star_count: number;
  completed_at: string;
}

export interface RunsFeedOutput {
  schema_version: number;
  generated_at: string;
  total_runs: number;
  runs: TrainingRunFeedRow[];
}

export interface TrainingAnalyticsDataset {
  isPreview: boolean;
  sourceLabel: string;
  overview: TrainingOverviewOutput;
  decks: DecksOutput;
  cards: SupportCardsOutput;
  benchmarks: BenchmarksOutput;
  trainees: TraineesOutput;
  runs: RunsFeedOutput;
}

export type TrainingTab = 'overview' | 'decks' | 'runs' | 'cards' | 'schedule';
