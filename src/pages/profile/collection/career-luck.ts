import type { TrainingRunDetail } from '@/pages/companion/companion-repository';
import { analyzeTrainingRun } from '@/pages/training/training-analysis';
import type { Catalog } from '@/pages/training/logs/log-repository';
import { statNames } from '@/pages/training/logs/compare';
import { hintResults } from '@/pages/training/report/hints/hint-results';
import { careerSteps } from '@/pages/training/report/turns';
import { defaultPreference, placementLuck } from '@/pages/training/report/placement-luck';
import { grandmasters } from '@/pages/training/report/scenario/grandmasters';
import { goddess } from '@/pages/training/report/scenario/snapshot';
import { observedRolls, type TrainingRoll } from '@/pages/training/report/rolls';
import { scenarioLabel } from '@/lib/game-data/scenarios';

type Result = { hits: number; attempts: number } & (
  | { trials: readonly TrainingRoll[]; expected: number; percentile: number }
  | { trials: null; expected: null; percentile: null }
);

function measured(trials: TrainingRoll[], lower = false): Result {
  const hits = trials.reduce((sum, t) => sum + Number(t.hit), 0);
  const { percentile, expected } = observedRolls(
    trials.map((t) => t.chance),
    hits
  );
  return {
    trials,
    hits,
    attempts: trials.length,
    expected,
    percentile: lower ? 1 - percentile : percentile
  };
}

function observed(hits: number, attempts: number): Result {
  return { hits, attempts, trials: null, expected: null, percentile: null };
}

export function fewerIsBetter(metric: string) {
  return metric === 'Failures' || metric === 'Off specialty';
}

export function careerLuck(run: TrainingRunDetail, catalog: Pick<Catalog, 'types' | 'training'>) {
  const report = analyzeTrainingRun(run, null, catalog.types, catalog.training);
  const steps = careerSteps(report.turns);
  const result = new Map<string, Result>();
  const cards = report.placementCards;
  const preferred = defaultPreference(cards);
  const { rows, boards } = placementLuck({ steps, cards, preferred });
  for (const [key, name] of [
    ['friendship', 'Friendship'],
    ['stack', 'Stacked friendship'],
    ['on', 'On specialty'],
    ['off', 'Off specialty']
  ] as const) {
    const row = rows.find((item) => item.metric === key);
    if (row?.trials.length)
      result.set(name, {
        trials: row.trials,
        hits: row.hits.length,
        attempts: row.trials.length,
        expected: row.expected,
        percentile: fewerIsBetter(name) ? 1 - row.percentile : row.percentile
      });
  }
  for (const [index, name] of statNames.entries()) {
    const trials: TrainingRoll[] = [];
    for (const [turn, board] of boards) {
      const ready = board.cards.filter((c) =>
        cards.some((s) => s.id === c.id && s.facility === index)
      );
      if (!ready.length) continue;
      const chance = 1 - ready.reduce((p, c) => p * (1 - c.chance), 1);
      trials.push({ turn, chance, hit: ready.some((c) => c.on) });
    }

    if (!trials.length) continue;
    const value = measured(trials);
    if (index === preferred) result.set('Preferred', value);
    result.set('Preferred ' + name, value);
  }

  const risks: TrainingRoll[] = [];
  let scenarioTurns = 0;
  let specials = 0;
  let bursts = 0;
  for (const { row, risk } of steps) {
    if (
      row.action === 'training' &&
      !row.inferred &&
      row.outcome !== null &&
      risk !== null &&
      risk > 0 &&
      risk < 100
    ) {
      risks.push({ turn: row.turn, chance: risk / 100, hit: row.outcome });
    }
    const facilities = row.offeredFacilities;
    if (
      facilities.length !== 5 ||
      !facilities.every((f, i) => f.facility === i && f.partnersRecorded)
    )
      continue;

    if (run.scenario_id === 1) {
      scenarioTurns++;
      if (row.scenario?.facilities.size) specials++;
    } else if (row.scenario?.unity) {
      scenarioTurns++;
      if (row.scenario.unity.burst) bursts++;
      if (row.scenario.unity.spirit) specials++;
    } else if (row.scenario?.offersRecorded) {
      scenarioTurns++;
      if (row.scenario.facilities.size) specials++;
    }
  }

  if (risks.length) result.set('Failures', measured(risks, true));
  const hints = hintResults(report);
  if (hints.completeBoards) {
    result.set('Hint offers', observed(hints.boardsWithHints, hints.completeBoards));
  }

  if (hints.placement) {
    const { onStat, total, expected, percentile } = hints.placement;
    const trials = hints.offers.flatMap(({ turn, placement }) => {
      if (placement.kind !== 'measured') return [];

      return [{ turn, chance: placement.chance, hit: placement.onStat }];
    });

    result.set('On-stat hints', { trials, hits: onStat, attempts: total, expected, percentile });
  }

  if (scenarioTurns) {
    if (run.scenario_id === 2) {
      result.set('Spirit training', observed(specials, scenarioTurns));
      result.set('Spirit bursts', observed(bursts, scenarioTurns));
    } else {
      const label =
        run.scenario_id === 1 ? 'Happy Meek' : scenarioLabel(run.scenario_id) + ' bonuses';
      result.set(label, observed(specials, scenarioTurns));
    }
  }

  if (run.scenario_id === 5) {
    const gm = grandmasters(steps);
    for (const summary of gm.summary) {
      if (!summary.ties) continue;
      result.set(goddess[summary.color] + ' ties', {
        trials: summary.trials,
        hits: summary.wins,
        attempts: summary.ties,
        expected: summary.roll.expected,
        percentile: summary.roll.percentile
      });
    }
    for (const offer of gm.offers.slice(0, 3)) {
      if (offer.total)
        result.set(offer.name + ' shards', {
          trials: offer.trials,
          hits: offer.hits.length,
          attempts: offer.total,
          expected: offer.expected,
          percentile: offer.percentile
        });
    }
    if (gm.wit.rolls.length)
      result.set('Double Wit shards', {
        trials: gm.wit.rolls.map((r) => ({ turn: r.turn, chance: gm.wit.chance, hit: r.doubled })),
        hits: gm.wit.wins,
        attempts: gm.wit.rolls.length,
        expected: gm.wit.expected,
        percentile: gm.wit.percentile
      });
  }
  return result;
}

export type CareerLuck = ReturnType<typeof careerLuck>;

export function summarizeRuns(
  data: ReadonlyMap<string, CareerLuck>,
  ids: string[],
  preferred: string
) {
  const wanted = preferred === 'auto' ? 'Preferred' : 'Preferred ' + preferred;
  const groups = new Map<string, { id: string; result: Result }[]>();
  for (const id of ids) {
    for (const [metric, result] of data.get(id) ?? []) {
      if (metric.startsWith('Preferred') && metric !== wanted) continue;
      const list = groups.get(metric) ?? [];
      list.push({ id, result });
      groups.set(metric, list);
    }
  }

  return Array.from(groups, ([metric, runs]) => {
    const hits = runs.reduce((n, r) => n + r.result.hits, 0);
    const attempts = runs.reduce((n, r) => n + r.result.attempts, 0);
    const expected = runs.some((r) => r.result.expected === null)
      ? null
      : runs.reduce((n, r) => n + (r.result.expected ?? 0), 0);
    const points = runs.map(({ id, result }) => ({
      id,
      value: result.percentile ?? result.hits / result.attempts,
      ...result
    }));
    const sorted = [...points].sort((a, b) => a.value - b.value);
    const middle = (sorted.length - 1) / 2;
    const median =
      ((sorted[Math.floor(middle)]?.value ?? 0) + (sorted[Math.ceil(middle)]?.value ?? 0)) / 2;
    const training = [
      'Friendship',
      'Stacked friendship',
      'On specialty',
      'Off specialty',
      'Failures',
      'Hint offers',
      'On-stat hints',
      wanted
    ].includes(metric);
    return {
      metric,
      training,
      median,
      hits,
      attempts,
      expected,
      points,
      best: sorted.at(-1),
      worst: sorted[0]
    };
  });
}

// A placement can affect several measures at once. Count each aspect of the run once.
export function aggregateTrainingLuck(data: ReadonlyMap<string, CareerLuck>, ids: string[]) {
  const scores = ids.flatMap((id) => {
    const run = data.get(id);
    if (!run) return [];

    const measures = ['Friendship', 'On specialty', 'Failures', 'Double Wit shards'];
    const breakdown = [];
    for (const name of measures) {
      const reading = run.get(name);
      if (reading?.percentile == null) continue;
      if (!reading.trials.some((roll) => roll.chance > 0 && roll.chance < 1)) continue;

      breakdown.push({
        name,
        percentile: reading.percentile,
        hits: reading.hits,
        expected: reading.expected
      });
    }

    if (!breakdown.length) return [];

    const total = breakdown.reduce((sum, measure) => sum + measure.percentile, 0);
    return [{ id, value: (100 * total) / breakdown.length, breakdown }];
  });

  if (!scores.length) return null;

  const average = scores.reduce((sum, point) => sum + point.value, 0) / scores.length;
  const best = scores.reduce((a, b) => (a.value >= b.value ? a : b));
  const worst = scores.reduce((a, b) => (a.value <= b.value ? a : b));

  return { scores, average, best, worst, above: scores.filter((point) => point.value > 50).length };
}
