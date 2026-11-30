import { number, pct } from '../cm-data';
import { rangeActivationShares, type SkillLearners } from './cm-skill-analysis';

/** What a distance range holds of one skill, as `skillBucketMetrics` counts it. */
export type RangeCounts = { procs: number; entries: number; wins: number; teamWins: number };

export type RangeFigure = {
  label: string;
  share: string;
  /** The count the share comes from, empty while the skill's distances are still loading. */
  count: string;
  hint: string;
};

const MISSING = '-';

function shareText(share: number | undefined): string {
  return share === undefined ? MISSING : pct(share);
}

function shareOf(part: number, whole: number): number | undefined {
  return whole > 0 ? part / whole : undefined;
}

/** The figures under a skill's chart for the inspected distance. Each leads with a share and names its count. */
export function rangeFigures({
  counts,
  totalEvents,
  learners
}: {
  counts: RangeCounts | undefined;
  totalEvents: number;
  learners: SkillLearners;
}): RangeFigure[] {
  const firstActivations = counts
    ? rangeActivationShares(counts.entries, learners)
    : { ofActivated: undefined, ofLearners: undefined };

  return [
    {
      label: 'Activation events',
      share: shareText(counts && shareOf(counts.procs, totalEvents)),
      count: counts ? number(counts.procs) + ' events' : '',
      hint: 'Every activation here, repeats included, as a share of all of the skill’s activations'
    },
    {
      label: 'Of activated',
      share: shareText(firstActivations.ofActivated),
      count: counts ? number(counts.entries) + ' runners' : '',
      hint: 'Runners whose first activation fell here, as a share of the runners that activated the skill at all'
    },
    {
      label: 'Of learners',
      share: shareText(firstActivations.ofLearners),
      count: counts ? 'of ' + number(learners.learned) : '',
      hint: 'Runners whose first activation fell here, as a share of every runner that learned the skill: the share of activated runners times the activation rate'
    },
    {
      label: 'Individual win rate',
      share: shareText(counts && shareOf(counts.wins, counts.entries)),
      count: counts ? number(counts.wins) + ' wins' : '',
      hint: 'How often the runners whose first activation fell here won the race'
    },
    {
      label: 'Team win rate',
      share: shareText(counts && shareOf(counts.teamWins, counts.entries)),
      count: counts ? number(counts.teamWins) + ' wins' : '',
      hint: 'How often the team of a runner whose first activation fell here won the race'
    }
  ];
}
