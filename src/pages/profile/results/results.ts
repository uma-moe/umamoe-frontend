import { mergeFields, type Field } from './race-fields';
import { courseLabel, type MeetingCatalog } from '@/lib/game-data/profile/profile-catalog';
import { recordLabel, type League, type Round, type Runner } from '../records/records-data';

export interface RaceResult {
  id: number;
  title: string;
  subtitle: string;
  score: string;
  outcome: string;
  finalRank: number | null;
  fields: Field[];
  rounds: Round[];
  runners: Runner[];
  league?: League;
}

function eventIds(rows: { id: number }[], runners: Runner[]) {
  return [...new Set([...rows.map((r) => r.id), ...runners.map((r) => r.event)])].sort(
    (a, b) => b - a
  );
}

export function meetingResults(
  rounds: Round[],
  runners: Runner[],
  meetings: MeetingCatalog
): RaceResult[] {
  return eventIds(rounds, runners).map((id) => {
    const rows = rounds.filter((r) => r.id === id).sort((a, b) => a.round - b.round);
    const wins = rows.reduce((sum, r) => sum + r.wins, 0);
    const losses = rows.reduce((sum, r) => sum + r.losses, 0);
    const final = rows.findLast((r) => r.final != null && r.final > 0)?.final ?? null;
    const team = runners.filter((r) => r.event === id);
    const meeting = meetings.get(id);
    const label = meeting?.name ?? 'Champions Meeting';
    const league = rows.at(-1)?.league;

    return {
      id,
      title: label + ' #' + id,
      subtitle: [league && recordLabel(league), courseLabel(meeting)].filter(Boolean).join(' / '),
      score: rows.length ? wins + 'W / ' + losses + 'L' : '-',
      outcome: finalLabel(final),
      finalRank: final,
      fields: mergeFields([...rows.map((r) => r.fields ?? []), ...team.map((r) => r.fields)]),
      rounds: rows,
      runners: team
    };
  });
}

function finalLabel(rank: number | null) {
  if (rank === 1) return 'Final won';
  if (rank !== null && rank > 1) return 'Final #' + rank;
  return 'No final result';
}

export function leagueResults(leagues: League[], runners: Runner[]): RaceResult[] {
  return eventIds(leagues, runners).map((id) => {
    const league = leagues.find((row) => row.id === id);
    let outcome = '-';
    const team = runners.filter((r) => r.event === id);
    if (league?.final && league.final > 0) outcome = finalLabel(league.final);
    else if (league?.rank) outcome = '#' + league.rank.toLocaleString('en-US');
    else if (league?.finalist) outcome = 'Finalist';

    return {
      id,
      title: 'League of Heroes #' + id,
      subtitle: [league?.region.toUpperCase(), league?.team].filter(Boolean).join(' / '),
      score: league?.score != null ? league.score.toLocaleString('en-US') + ' pts' : '-',
      outcome,
      finalRank: league?.final ?? null,
      fields: mergeFields([league?.fields ?? [], ...team.map((r) => r.fields)]),
      rounds: [],
      runners: team,
      league
    };
  });
}

export function eventPerformance(item: RaceResult, mode: 'cm' | 'loh') {
  const starts =
    mode === 'cm'
      ? item.rounds.reduce((sum, r) => sum + r.wins + r.losses, 0)
      : item.runners.reduce((sum, r) => sum + (r.races ?? 0), 0);
  const wins =
    mode === 'cm'
      ? item.rounds.reduce((sum, r) => sum + r.wins, 0)
      : item.runners.reduce((sum, r) => sum + r.wins, 0);
  const rate = starts ? Math.round((wins * 1000) / starts) / 10 : null;
  return { item, starts, wins, value: mode === 'cm' ? rate : (item.league?.score ?? null) };
}
export function runnerHistory(items: RaceResult[], resolve: (r: Runner) => number | undefined) {
  const groups = new Map<
    string,
    {
      card: number | undefined;
      first: Runner;
      starts: number;
      wins: number;
      podium: number;
      rows: Runner[];
    }
  >();
  for (const item of items) {
    for (const runner of item.runners) {
      const card = resolve(runner);
      const id = card ? 'card' + card : 'veteran' + runner.veteran;
      const group = groups.get(id) ?? {
        card,
        first: runner,
        starts: 0,
        wins: 0,
        podium: 0,
        rows: Array<Runner>()
      };
      if (runner.races != null) {
        group.starts += runner.races;
        group.wins += runner.wins;
        group.podium += runner.wins + runner.second + runner.third;
      }
      group.rows.push(runner);
      groups.set(id, group);
    }
  }
  return [...groups.values()].sort((a, b) => b.starts - a.starts);
}
