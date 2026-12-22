import type { CompetitionRegion } from '@/lib/game-data/profile/profile-catalog';
import { percent, type Round } from '../../records/records-data';
import type { TeamRecord } from '../team-record';
import type { Lobby, LobbyOutcome } from './win-rates';

interface Results {
  wins: number;
  races: number;
}

export interface RaceForecast extends Results {
  rate: string;
  target: Lobby | 'next';
}

function estimate(target: RaceForecast['target'], { wins, races }: Results): RaceForecast {
  // Start with one win per team so a single win or loss cannot put the estimate at 100% or 0%.
  return { target, wins, races, rate: percent(wins + 1, races + 3) };
}

export function estimateBeforeRace(rows: LobbyOutcome[], target: Lobby) {
  let wins = 0;
  let races = 0;
  for (const row of rows) {
    if (row.meeting !== target.meeting || row.round > target.round) continue;
    if (row.round === target.round && row.race >= target.race) continue;

    if (row.won) wins++;
    races++;
  }

  return estimate(target, { wins, races });
}

export interface UpcomingRace extends Lobby {
  account: string;
  region: CompetitionRegion;
}

export function nextLobby({
  account,
  region,
  meeting,
  phase,
  rounds,
  outcomes
}: {
  account: string;
  region: CompetitionRegion;
  meeting: number;
  phase?: number;
  rounds: Round[];
  outcomes: LobbyOutcome[];
}): UpcomingRace | undefined {
  if (phase !== 1 && phase !== 2 && phase !== 3) return undefined;

  let completed = 0;
  for (const row of rounds) {
    if (row.id !== meeting) continue;
    if (row.round > phase || (row.round === 3 && row.final != null && row.final > 0))
      return undefined;
    if (row.round === phase) completed += (row.wins ?? 0) + (row.losses ?? 0);
  }

  for (const row of outcomes) {
    if (row.meeting !== meeting) continue;
    if (row.round > phase) return undefined;
    if (row.round === phase) completed = Math.max(completed, row.race);
  }

  if (completed >= (phase === 3 ? 1 : 40)) return undefined;

  return { account, region, meeting, round: phase, race: completed + 1 };
}

interface CupHistory {
  phase?: number;
  record?: TeamRecord | null;
  outcomes: LobbyOutcome[];
}

export function cupForecast({ phase, record, outcomes }: CupHistory): RaceForecast | null {
  const latest = outcomes.at(-1);
  const live = phase === 1 || phase === 2 || phase === 3;
  const finalRecorded = latest?.round === 3;
  if (!live || finalRecorded) {
    return latest ? estimateBeforeRace(outcomes, latest) : null;
  }

  // The cup record can include completed races that have no replay or simulation.
  if (record && record.races >= outcomes.length) return estimate('next', record);

  const wins = outcomes.reduce((total, row) => total + Number(row.won), 0);
  return estimate('next', { wins, races: outcomes.length });
}
