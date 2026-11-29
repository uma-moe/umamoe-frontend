import type {
  ComparedRaces,
  RangedRoomEstimate,
  TeamComparison,
  TeamDifference
} from '../../simulator-repository';
import { replayTeamColors } from '@/pages/competitive/race-analysis/replay/team-colors';

/** The replay's team colours, then four more in the same pastel range, so eight teams keep apart. */
const TEAM_COLORS = [...replayTeamColors, '#e3c26a', '#e88fae', '#8d9ff0', '#a9c46a'];

export const teamColor = (index: number) => TEAM_COLORS[index % TEAM_COLORS.length]!;

export type DifferenceVerdict = 'better' | 'worse' | 'unclear';

/** `team` minus `baseline` room by room for the figure `pick` reads, whichever way round the pair is listed. */
function pairedAgainst(
  comparison: TeamComparison,
  team: number,
  baseline: number,
  pick: (difference: TeamDifference) => RangedRoomEstimate | undefined
): RangedRoomEstimate | undefined {
  for (const difference of comparison.differences) {
    if (difference.team === team && difference.against === baseline) return pick(difference);
    if (difference.team !== baseline || difference.against !== team) continue;

    const listed = pick(difference);
    if (!listed) return undefined;

    return { ...listed, mean: -listed.mean, ci: [-listed.ci[1], -listed.ci[0]] };
  }

  return undefined;
}

/** `team`'s win rate minus `baseline`'s, room by room. */
export function differenceAgainst(comparison: TeamComparison, team: number, baseline: number) {
  return pairedAgainst(comparison, team, baseline, (difference) => difference.win_rate);
}

/** Lengths `team`'s runner `member` finished ahead of `baseline`'s runner in the same place, room by room. */
export function lengthsAgainst(
  comparison: TeamComparison,
  team: number,
  baseline: number,
  member: number
) {
  return pairedAgainst(
    comparison,
    team,
    baseline,
    (difference) => difference.members[member]?.lengths
  );
}

/** Better or worse only when the whole 95% range lies on one side of an even result. */
export function differenceVerdict(difference: RangedRoomEstimate): DifferenceVerdict {
  if (difference.ci[0] > 0) return 'better';
  if (difference.ci[1] < 0) return 'worse';

  return 'unclear';
}

/** A share of rooms as a percent with one decimal: 0.4213 → `42.1%`. */
export function percent(share: number): string {
  return (share * 100).toFixed(1) + '%';
}

/** A difference of win rates as rooms in every 100, without its sign: -0.027 → `2.7`. */
function roomsInHundred(share: number): string {
  return Math.abs(share * 100).toFixed(1);
}

function moreOrFewer(share: number): string {
  return roomsInHundred(share) + (share < 0 ? ' fewer' : ' more');
}

/** A difference in wins: `2.7 more wins per 100 rooms`. */
export function differenceText(difference: RangedRoomEstimate): string {
  if (roomsInHundred(difference.mean) === '0.0') return 'The same wins';

  return moreOrFewer(difference.mean) + ' wins per 100 rooms';
}

/** Where the difference likely lies, in the same words: `likely 4.7 fewer to 0.7 more`. */
export function differenceRangeText(difference: RangedRoomEstimate): string {
  return 'likely ' + moreOrFewer(difference.ci[0]) + ' to ' + moreOrFewer(difference.ci[1]);
}

/** The team or teams with the most wins; none while every team won equally often. */
export function leadingTeams(comparison: TeamComparison): number[] {
  const rates = comparison.teams.map((team) => team.win_rate.mean);
  const best = Math.max(...rates);
  if (rates.every((rate) => rate === best)) return [];

  return rates.flatMap((rate, index) => (rate === best ? [index] : []));
}

/** The share of rooms she finished without running out of HP. */
export function survivalShare(races: ComparedRaces): number {
  if (races.exhausted_at.length === 0) return 0;

  const survived = races.exhausted_at.filter((distance) => distance === null).length;
  return survived / races.exhausted_at.length;
}

/** Game lengths with a sign and one decimal: `+0.3 L`, `-1.2 L`, `0.0 L`. */
export function signedLengthsText(lengths: number): string {
  const rounded = Number(lengths.toFixed(1));
  if (rounded === 0) return '0.0 L';

  return (rounded > 0 ? '+' : '-') + Math.abs(rounded).toFixed(1) + ' L';
}
