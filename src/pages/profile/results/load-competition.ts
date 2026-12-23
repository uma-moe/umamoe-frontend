import { loadProfileCatalog, type MeetingCatalog } from '@/lib/game-data/profile/profile-catalog';
import { recordsRepository } from '../records/records-repository';
import { meetingResults, leagueResults } from './results';

const emptyMeetings: MeetingCatalog = new Map();

export async function loadCompetition(section: 'cm' | 'loh', id: string, signal?: AbortSignal) {
  const catalogRequest = loadProfileCatalog().then(
    (catalog) => ({
      phases: catalog.competitions,
      meetings: catalog.meetings,
      meetingsJp: catalog.meetingsJp,
      unavailable: false
    }),
    () => ({ phases: [], meetings: emptyMeetings, meetingsJp: emptyMeetings, unavailable: true })
  );

  if (section === 'loh') {
    const [{ results, runners }, catalog] = await Promise.all([
      recordsRepository.leagues(id),
      catalogRequest
    ]);
    return {
      kind: 'races' as const,
      phases: catalog.phases,
      unavailable: catalog.unavailable,
      items: leagueResults(results, runners)
    };
  }

  const [{ results, runners, runnersUnavailable }, catalog] = await Promise.all([
    recordsRepository.meetings(id, signal),
    catalogRequest
  ]);
  const region = results.find((row) => row.region)?.region;
  const meetings = region === 'jp' ? catalog.meetingsJp : catalog.meetings;

  return {
    kind: 'meetings' as const,
    runnersUnavailable,
    phases: catalog.phases,
    unavailable: catalog.unavailable,
    catalog: meetings,
    items: meetingResults(results, runners, meetings, { region })
  };
}

export type CompetitionResults = Awaited<ReturnType<typeof loadCompetition>>;
