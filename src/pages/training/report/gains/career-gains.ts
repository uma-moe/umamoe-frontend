import type { TrainingRunDetail } from '@/pages/companion/companion-repository';
import { statNames, valueAt } from '../../logs/compare';
import { finalStats } from '../../logs/log-repository';
import type { AnalyzedTurnRow } from '../../training-analysis';
import type { GainValues } from './gain-records';
import { finalActionGains, gainSources, turnGainTotals, type GainSource } from './turn-gains';

type Finish = Pick<TrainingRunDetail, 'status' | 'last_turn' | 'final_stats' | 'summary_metrics'>;
type Metric = 'Stats' | 'SP';

function recordedFinish(run: Finish) {
  const values: GainValues = {};
  if (run.status !== 'completed') return values;

  const stats = finalStats(run.final_stats);
  if (stats) {
    for (const [index, stat] of statNames.entries()) values[stat] = stats[index];
  }

  const sp = run.summary_metrics?.unspent_sp ?? run.summary_metrics?.skill_points;
  if (typeof sp === 'number' && Number.isSafeInteger(sp) && sp >= 0) values.SP = sp;

  return values;
}

function emptyTotals() {
  // Events and inheritance need two readings to distinguish a measured zero from a missing result.
  const sources: Record<GainSource, number | null> = {
    Training: 0,
    Race: 0,
    Events: null,
    Inheritance: null,
    Unattributed: 0
  };

  return { sources, measured: 0, gains: 0, decreases: 0 };
}

function add(target: ReturnType<typeof emptyTotals>, source: GainSource, amount?: number) {
  if (amount == null) return;

  const gain = Math.max(amount, 0);
  target.sources[source] = (target.sources[source] ?? 0) + gain;
  target.gains += gain;
  target.decreases += Math.min(amount, 0);
}

function balance(
  turns: AnalyzedTurnRow[],
  metric: Metric,
  totals: ReturnType<typeof emptyTotals>,
  finish?: number
) {
  const first = turns.find((turn) => valueAt(turn, metric) != null);
  const last = turns.findLast((turn) => valueAt(turn, metric) != null);
  const opening = valueAt(first, metric);
  const closing = finish ?? valueAt(last, metric);
  const net = totals.gains + totals.decreases;
  const outside = opening != null && closing != null ? closing - opening - net : null;

  return {
    ...totals,
    opening,
    closing,
    net,
    outside,
    finished: finish != null
  };
}

export function careerGains(turns: AnalyzedTurnRow[], run: Finish) {
  const stats = emptyTotals();
  const sp = emptyTotals();
  const finish = recordedFinish(run);
  const last = turns.at(-1);
  const hasFinalStats = statNames.every((key) => finish[key] != null);
  const finalSum = hasFinalStats
    ? statNames.reduce((sum, key) => sum + (finish[key] ?? 0), 0)
    : undefined;
  const throughFinish =
    last != null && last.turn === run.last_turn && (hasFinalStats || finish.SP != null);

  for (const [index, row] of turns.entries()) {
    const next = turns[index + 1];
    const isFinish = throughFinish && row === last;
    const totals = isFinish ? finalActionGains(row, finish) : turnGainTotals(row, next)?.totals;
    if (!totals) continue;

    if (row.recorded.stats && (isFinish ? hasFinalStats : next?.recorded.stats)) stats.measured++;
    if (row.recorded.sp && (isFinish ? finish.SP != null : next?.recorded.sp)) sp.measured++;

    for (const source of gainSources) {
      const values = totals[source];

      // A gain in one stat must not hide a loss in another.
      for (const key of statNames) add(stats, source, values[key]);
      add(sp, source, values.SP);
    }
  }

  return {
    stats: balance(turns, 'Stats', stats, finalSum),
    sp: balance(turns, 'SP', sp, finish.SP),
    intervals: Math.max(0, last?.turn ?? 0, run.last_turn ?? 0)
  };
}

export type CareerGains = ReturnType<typeof careerGains>;
