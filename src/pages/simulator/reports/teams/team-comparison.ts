import type { RangedRoomEstimate, TeamComparison } from '../../simulator-repository';
import { replayTeamColors } from '@/pages/competitive/race-analysis/replay/team-colors';

/** The replay's team colours, then four more in the same pastel range, so eight teams keep apart. */
const TEAM_COLORS = [...replayTeamColors, '#e3c26a', '#e88fae', '#8d9ff0', '#a9c46a'];

export const teamColor = (index: number) => TEAM_COLORS[index % TEAM_COLORS.length]!;

export type DifferenceVerdict = 'better' | 'worse' | 'unclear';

/** `team`'s win rate minus `baseline`'s, room by room, whichever way round the pair is listed. */
export function differenceAgainst(
  comparison: TeamComparison,
  team: number,
  baseline: number
): RangedRoomEstimate | undefined {
  for (const difference of comparison.differences) {
    if (difference.team === team && difference.against === baseline) return difference.win_rate;
    if (difference.team !== baseline || difference.against !== team) continue;

    const listed = difference.win_rate;
    return { ...listed, mean: -listed.mean, ci: [-listed.ci[1], -listed.ci[0]] };
  }

  return undefined;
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

/** A difference of win rates as wins in every 100 rooms with its sign: -0.027 → `−2.7`, and `0.0` when even. */
function signedWins(share: number): string {
  const size = Math.abs(share * 100).toFixed(1);
  if (size === '0.0') return size;

  return (share > 0 ? '+' : '−') + size;
}

/** A difference in wins: `−2.7 wins per 100 rooms`. */
export function differenceText(difference: RangedRoomEstimate): string {
  return signedWins(difference.mean) + ' wins per 100 rooms';
}

/** Where the difference likely lies: `likely −4.7 to +0.7`. */
export function differenceRangeText(difference: RangedRoomEstimate): string {
  return 'likely ' + signedWins(difference.ci[0]) + ' to ' + signedWins(difference.ci[1]);
}

/** The team or teams with the most wins; none while every team won equally often. */
export function leadingTeams(comparison: TeamComparison): number[] {
  const rates = comparison.teams.map((team) => team.win_rate.mean);
  const best = Math.max(...rates);
  if (rates.every((rate) => rate === best)) return [];

  return rates.flatMap((rate, index) => (rate === best ? [index] : []));
}
