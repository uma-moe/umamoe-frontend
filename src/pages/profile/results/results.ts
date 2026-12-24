import { meetingRecord, teamRecord, type TeamRecord } from './team-record';
import { mergeFields, mergeMeetingFields, type Field } from './race-fields';
import {
  courseLabel,
  type CompetitionRegion,
  type MeetingCatalog
} from '@/lib/game-data/profile/profile-catalog';
import { recordLabel, type League, type Round, type Runner } from '../records/records-data';

interface CompetitionResult {
  id: number;
  title: string;
  subtitle: string;
  record: TeamRecord | null;
  fields: Field[];
  rounds: Round[];
  runners: Runner[];
}

export type MeetingResult = CompetitionResult & {
  kind: 'cm';
  meeting: { event: number; league: string; fullEntry: boolean; region: CompetitionRegion };
};

export type LeagueResult = CompetitionResult & { kind: 'loh'; league: League | undefined };

export type RaceResult = MeetingResult | LeagueResult;

function eventIds(rows: { id: number }[], runners: Runner[]) {
  return [...new Set([...rows.map((r) => r.id), ...runners.map((r) => r.event)])].sort(
    (a, b) => b - a
  );
}

export function meetingResults(
  rounds: Round[],
  runners: Runner[],
  meetings: MeetingCatalog,
  {
    uploads = [],
    region = rounds.find((row) => row.region)?.region ?? 'global'
  }: { uploads?: readonly number[]; region?: CompetitionRegion } = {}
): MeetingResult[] {
  const ids = eventIds([...rounds, ...uploads.map((id) => ({ id }))], runners);
  return ids.map((id) => {
    const rows = rounds.filter((r) => r.id === id).sort((a, b) => a.round - b.round);
    const { record, fullEntry } = meetingRecord(rows);
    const team = runners.filter((r) => r.event === id);
    const meeting = meetings.get(id);
    const league = rows.at(-1)?.league ?? '';

    return {
      id,
      kind: 'cm',
      title: meeting?.name ?? 'Champions Meeting #' + id,
      subtitle: [league && recordLabel(league), courseLabel(meeting)].filter(Boolean).join(' / '),
      record,
      meeting: { event: id, league, fullEntry, region },
      fields: mergeMeetingFields([
        ...rows.map((r) => r.fields ?? []),
        ...team.map((r) => r.fields)
      ]),
      rounds: rows,
      runners: team
    };
  });
}

export function leagueResults(leagues: League[], runners: Runner[]): LeagueResult[] {
  return eventIds(leagues, runners).map((id) => {
    const league = leagues.find((row) => row.id === id);
    const team = runners
      .filter((r) => r.event === id)
      .map((runner) => {
        const card = league?.cards.get(runner.veteran);
        return card && !runner.card ? { ...runner, card } : runner;
      });

    return {
      id,
      kind: 'loh',
      title: 'League of Heroes #' + id,
      subtitle: [league?.region.toUpperCase(), league?.team].filter(Boolean).join(' / '),
      record: teamRecord(league?.wins, league?.losses),
      fields: mergeFields([league?.fields ?? [], ...team.map((r) => r.fields)]),
      rounds: [],
      runners: team,
      league
    };
  });
}

export function leagueProgress({ score, perfect }: League) {
  if (score == null || perfect == null || perfect <= 0 || score < 0 || score > perfect) return null;

  return { score, perfect, shortfall: perfect - score };
}
