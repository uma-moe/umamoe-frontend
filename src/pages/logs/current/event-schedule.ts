import type { CompetitionPhase } from '@/lib/game-data/profile/profile-catalog';
import type { CompetitionResults } from '@/pages/profile/results/load-competition';
import { activeCompetitions } from '@/pages/profile/results/competition-progress';
import { teamRecord } from '@/pages/profile/results/team-record';
import type { Competition } from '../competition';

export function eventSchedule(data: CompetitionResults, now: number) {
  const kind: Competition = data.kind === 'meetings' ? 'cm' : 'loh';
  const recordedRegion =
    data.kind === 'meetings'
      ? data.items[0]?.meeting.region
      : data.items.find((row) => row.league?.region)?.league?.region.toLowerCase();
  const region = recordedRegion === 'jp' ? 'jp' : 'global';
  const calendar = data.phases.filter((row) => row.kind === kind && row.region === region);
  const current = activeCompetitions(calendar, kind, now)[0];
  const next = calendar.filter((row) => row.start > now).sort((a, b) => a.start - b.start)[0];
  const event = current ?? next;
  const stages = event
    ? calendar.filter((row) => row.id === event.id).sort((a, b) => a.start - b.start)
    : [];
  return { region, current, next, stages };
}

export function stageResult(data: CompetitionResults, phase: CompetitionPhase) {
  if (data.kind !== 'meetings') return null;

  const round = data.items
    .find((row) => row.id === phase.id)
    ?.rounds.find((row) => row.round === phase.phase);
  const results = teamRecord(round?.wins, round?.losses);
  return results ? results.label + ' / ' + results.rate : null;
}

export function remainingTime(ms: number) {
  const minutes = Math.max(1, Math.ceil(ms / 60000));
  const hours = Math.floor(minutes / 60);
  if (hours >= 24)
    return Math.floor(hours / 24) + 'd' + (hours % 24 ? ' ' + (hours % 24) + 'h' : '');
  if (hours > 0) return hours + 'h' + (minutes % 60 ? ' ' + (minutes % 60) + 'm' : '');
  return minutes + 'm';
}
