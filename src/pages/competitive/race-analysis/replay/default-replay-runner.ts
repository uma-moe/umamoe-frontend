import type { ParsedRaceCapture, RaceRunner } from '@/lib/race/capture/race-capture-parser';
import { skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
import { score } from '../../analysis-view';

export interface DefaultReplayRunnerOptions {
  skillCatalog?: Map<number, SkillData>;
  preferredRunners?: readonly RaceRunner[];
}

function runnerSp(runner: RaceRunner, skillCatalog?: Map<number, SkillData>): number {
  if (!skillCatalog) return -1;
  return skillPointTotal(skillCatalog, runner.skillIds) ?? -1;
}

/** Picks the runner with the highest total skill points, falling back to score and finish order. */
export function highestSpRunner(
  runners: readonly RaceRunner[],
  skillCatalog?: Map<number, SkillData>
): RaceRunner | undefined {
  let best: RaceRunner | undefined;

  for (const runner of runners) {
    if (!best) {
      best = runner;
      continue;
    }

    const spDiff = runnerSp(runner, skillCatalog) - runnerSp(best, skillCatalog);
    if (spDiff !== 0) {
      if (spDiff > 0) best = runner;
      continue;
    }

    const scoreDiff = score(runner) - score(best);
    if (scoreDiff !== 0) {
      if (scoreDiff > 0) best = runner;
      continue;
    }

    const skillCountDiff = runner.skillIds.length - best.skillIds.length;
    if (skillCountDiff !== 0) {
      if (skillCountDiff > 0) best = runner;
      continue;
    }

    const finishDiff =
      (runner.result?.finishOrder ?? Infinity) - (best.result?.finishOrder ?? Infinity);
    if (finishDiff < 0) best = runner;
  }

  return best;
}

/**
 * Picks the default runner to focus in a replay: the highest-SP runner from the preferred team,
 * otherwise from the player's own Umas, otherwise from the full race field.
 */
export function defaultReplayRunner(
  capture: ParsedRaceCapture,
  options: DefaultReplayRunnerOptions = {}
): RaceRunner | undefined {
  if (options.preferredRunners && options.preferredRunners.length > 0) {
    return highestSpRunner(options.preferredRunners, options.skillCatalog);
  }

  const playerRunners = capture.runners.filter((runner) => runner.isPlayer);
  const candidates = playerRunners.length > 0 ? playerRunners : capture.runners;
  return highestSpRunner(candidates, options.skillCatalog);
}
