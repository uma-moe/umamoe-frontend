import { trialDistribution } from './rolls';
import type { AnalyzedTurnRow, RunActionCounts } from '../training-analysis';
import { decision, difference, valueAt, statNames, type Metric } from '../logs/compare';

export type TurnFilterKey = 'all' | keyof RunActionCounts;

export interface TurnLogFilters {
  phase: string;
  action: TurnFilterKey;
  keyTurns: boolean;
  values: string;
  columns: string;
}

export function isKeyTurn(row: AnalyzedTurnRow) {
  const wisdom = row.scenario?.tree?.active;
  return (
    Boolean(wisdom) ||
    row.isRainbow ||
    row.failed ||
    row.action === 'race' ||
    row.hintsGained.length > 0
  );
}

export function matchesTurnFilter(row: AnalyzedTurnRow, action: TurnFilterKey) {
  if (action === 'all') return true;
  if (action === 'rainbow') return row.isRainbow;
  if (action === 'failed') return row.failed;
  if (row.action !== 'training') return row.action === action;

  return row.facility !== null && statNames[row.facility]?.toLowerCase() === action;
}

function observedResult(row: AnalyzedTurnRow, next?: AnalyzedTurnRow) {
  if (row.action !== 'training') return null;
  if (row.outcome !== null) return row.outcome;
  if (!row.recorded.stats || !next?.recorded.stats) return null;
  if (row.failed) return true;
  return next.statSum > row.statSum ? false : null;
}

export function careerSteps(turns: AnalyzedTurnRow[]) {
  return turns.map((row, index) => {
    const following = turns[index + 1];
    const next = following?.turn === row.turn + 1 ? following : undefined;
    const gain = (metric: Metric) => difference(valueAt(next, metric), valueAt(row, metric));
    const fans = next?.recorded.fans && row.recorded.fans ? next.fans - row.fans : null;
    const mood = next?.recorded.mood && row.recorded.mood ? next.mood - row.mood : null;
    const skills =
      next?.recorded.skills && row.recorded.skills
        ? next.learned.filter(
            (s) => !row.learned.some((p) => p.skillId === s.skillId && p.level >= s.level)
          )
        : [];
    const added =
      next?.recorded.conditions && row.recorded.conditions
        ? next.conditions.filter((id) => !row.conditions.includes(id))
        : [];
    const removed =
      next?.recorded.conditions && row.recorded.conditions
        ? row.conditions.filter((id) => !next.conditions.includes(id))
        : [];
    const chosen = row.offeredFacilities.find((f) => f.isChosen);
    const failure = observedResult(row, next);
    const rate = row.failRate;
    const risk = rate !== null && Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : null;
    return {
      row,
      next,
      gain,
      fans,
      mood,
      skills,
      added,
      removed,
      chosen,
      failure,
      risk,
      action: decision(row) ?? 'Unknown'
    };
  });
}
export type CareerStep = ReturnType<typeof careerSteps>[number];

export function failureDistribution(rates: number[]) {
  return trialDistribution(rates.map((rate) => rate / 100));
}

export function analyzeRisk(steps: CareerStep[], includeInferred: boolean) {
  const training = steps.filter((s) => s.row.action === 'training');
  const eligible = training.flatMap((step) => {
    if (step.risk === null || step.failure === null || (!includeInferred && step.row.inferred))
      return [];
    return [
      {
        turn: step.row.turn,
        rate: step.risk,
        failed: step.failure,
        inferred: step.row.inferred || step.row.outcome === null,
        action: step.action
      }
    ];
  });
  const { expected, probabilities } = failureDistribution(eligible.map((t) => t.rate));
  const failures = eligible.filter((t) => t.failed).length;
  const enough = eligible.some((t) => t.rate > 0);
  const atMost = probabilities.slice(0, failures + 1).reduce((a, b) => a + b, 0);
  const atLeast = probabilities.slice(failures).reduce((a, b) => a + b, 0);
  const uncertain = training.filter((step) => step.row.inferred).length;
  return {
    training,
    eligible,
    expected,
    failures,
    probabilities,
    atMost,
    atLeast,
    enough,
    uncertain,
    estimated: eligible.filter((roll) => roll.inferred).length,
    missingOddsFailures: training.filter((step) => step.failure === true && step.risk === null)
      .length
  };
}

export function opportunities(steps: CareerStep[]) {
  const offers = steps.filter((s) => s.row.offeredFacilities.length);
  const hints = offers.filter((s) =>
    s.row.offeredFacilities.some((f) => f.partners.some((p) => p.hasHint))
  );
  const rests = steps.filter((s) => s.row.action === 'rest' && s.gain('Energy') !== null);
  return { offers, hints, rests };
}
