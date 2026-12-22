import { statNames } from '../logs/compare';
import type { LuckRow } from './placement-luck';
import type { InheritanceReport } from './inheritance/inheritance-report.svelte';
import type { analyzeRisk } from './turns';
import type { grandmasters } from './scenario/grandmasters';
import type { hintResults } from './hints/hint-results';

export interface LuckReading {
  name: string;
  percentile: number | null;
  neutral?: boolean;
}

export function trainingLuck({
  placements,
  preferred,
  risk,
  hints,
  inheritance
}: {
  placements: LuckRow[];
  preferred: number;
  risk: ReturnType<typeof analyzeRisk>;
  hints: ReturnType<typeof hintResults>;
  inheritance: InheritanceReport['rows'];
}): LuckReading[] {
  const names = {
    friendship: 'Any friendship',
    preferred: statNames[preferred] + ' friendship',
    stack: 'Double friendship',
    on: 'On stat',
    off: 'Off stat',
    absent: 'Absent'
  };
  const rows: LuckReading[] = placements.map((row) => ({
    name: names[row.metric],
    percentile: row.trials.length ? row.percentile : null,
    neutral: row.metric === 'off' || row.metric === 'absent'
  }));

  // Fewer failures are better. Split the probability of tying the run equally.
  const atRisk = risk.eligible.some((turn) => turn.rate > 0 && turn.rate < 100);
  const tie = risk.probabilities[risk.failures] ?? 0;
  rows.push(
    { name: 'Training success', percentile: atRisk ? risk.atLeast - tie / 2 : null },
    { name: 'On-stat hints', percentile: hints.placement?.percentile ?? null }
  );

  for (const { event, result } of inheritance) {
    const year = event.turn === 31 ? 'Classic' : 'Senior';
    rows.push(
      { name: year + ' sparks', percentile: result?.odds.percentile ?? null },
      {
        name: year + ' whites',
        percentile: result?.whiteTrials ? result.whiteOdds.percentile : null
      }
    );
  }

  return rows;
}

export function scenarioLuck(report: ReturnType<typeof grandmasters>): LuckReading[] {
  const colors = { red: 'Red', blue: 'Blue', yellow: 'Yellow' };
  const rows: LuckReading[] = report.summary.map(({ color, ties, roll }) => ({
    name: colors[color] + ' Wisdom ties',
    percentile: ties ? roll.percentile : null,
    neutral: true
  }));

  for (const [index, offer] of report.offers.entries()) {
    const source = report.summary[index];
    const label = source ? colors[source.color] : offer.name;
    rows.push({
      name: label + ' shards',
      percentile: offer.total ? offer.percentile : null,
      neutral: true
    });
  }

  if (report.wit.rolls.length) {
    const afterColors = report.summary.length * 2;
    rows.splice(afterColors, 0, { name: 'Double Wit shards', percentile: report.wit.percentile });
  }

  return rows;
}
