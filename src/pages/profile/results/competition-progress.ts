import { readable } from 'svelte/store';
import type { CompetitionPhase } from '@/lib/game-data/profile/profile-catalog';
import type { RaceResult } from './results';

export const competitionTime = readable(Date.now(), (set) => {
  set(Date.now());
  const timer = setInterval(() => set(Date.now()), 60000);
  return () => clearInterval(timer);
});

type EventKind = CompetitionPhase['kind'];

export function phaseLabel(kind: EventKind, phase: number | null, step?: number | null) {
  if (phase == null) return '';

  if (kind === 'cm') return ['Registration', 'Round 1', 'Round 2', 'Final'][phase] ?? '';

  if (phase === 0) return 'Team selection';
  if (phase === 1) return step === 2 ? 'Main stage tally' : 'Main stage';
  if (phase === 2)
    return (
      ['Extra stage', 'Extra stage entry', 'Matchmaking', 'Cheering', 'Extra races'][step ?? 0] ??
      'Extra stage'
    );
  return '';
}

export function activeCompetitions(phases: CompetitionPhase[], kind: EventKind, now: number) {
  return phases.filter((row) => row.kind === kind && row.start <= now && now <= row.end);
}

export function activePhase(active: CompetitionPhase[], id: number, region?: string) {
  const server = region?.toLowerCase() || 'global';
  return active.find((row) => row.id === id && row.region === server);
}

export function scheduleTime(instant: number) {
  return new Date(instant).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export function reportProgress(item: RaceResult) {
  if (item.kind === 'loh') {
    const league = item.league;
    return {
      region: league?.region,
      phase: phaseLabel('loh', league?.stage ?? null, league?.stageStep),
      finished: league?.finalRank != null || Boolean(league?.extra?.finishes.length),
      updated: league?.updated ?? ''
    };
  }

  const latest = item.rounds.at(-1);
  const finished = item.rounds.some((row) => {
    if ((row.final ?? 0) > 0) return true;
    if (row.round !== 3) return false;

    return (row.wins === 1 && row.losses === 0) || (row.wins === 0 && row.losses === 1);
  });
  return {
    region: item.meeting.region,
    phase: phaseLabel('cm', latest?.round ?? null),
    finished,
    updated: latest?.updated || latest?.date || ''
  };
}
