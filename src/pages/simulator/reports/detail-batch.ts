import type { MonteCarloResult } from '../simulator-repository';

/**
 * How many of a batch's races carry per-race detail: skill procs, telemetry, diagnostics and crossings. The
 * simulator keeps them for a large batch's first races only, while every race reports its finish.
 */
export function detailedRuns(result: MonteCarloResult): number {
  return Math.min(result.runs, result.report?.samples ?? result.skill_procs?.length ?? result.runs);
}

/**
 * The races of a batch that carry per-race detail, as a batch of their own: every per-race list cut to those races.
 * Views that read detail take this, so their race counts and their detail always agree; a batch detailed in full is
 * returned as it is.
 */
export function detailBatch(result: MonteCarloResult): MonteCarloResult {
  const count = detailedRuns(result);
  if (count >= result.runs) return result;

  const first = <Row>(rows: Row[] | undefined) => rows?.slice(0, count);

  return {
    ...result,
    runs: count,
    seeds: result.seeds.slice(0, count),
    gates: first(result.gates),
    moods: first(result.moods),
    finish_order: result.finish_order.slice(0, count),
    finish_times: result.finish_times.slice(0, count),
    final_hp: first(result.final_hp),
    last_spurt_decisions: first(result.last_spurt_decisions),
    hp_deficit: first(result.hp_deficit),
    max_hp: first(result.max_hp),
    spurt_calculation_times: first(result.spurt_calculation_times),
    spurt_calculation_distances: first(result.spurt_calculation_distances),
    check_hp: first(result.check_hp),
    full_spurt_need_hp: first(result.full_spurt_need_hp),
    spurt_calculation_results: first(result.spurt_calculation_results),
    hp_effect_rate: first(result.hp_effect_rate),
    hp_effect_rate_before_first_spurt: first(result.hp_effect_rate_before_first_spurt)
  };
}
