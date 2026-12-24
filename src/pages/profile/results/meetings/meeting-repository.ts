import { createRequestPacer } from '@/services/http/request-pacer';
import { appHttp } from '@/services/http/app-http';
import { meetingRound } from '../race-fields';
import { fields } from '../../records/records-data';
import type { MatchupUpload } from './matchup-input';
import {
  readOutcome,
  readOutcomes,
  readSimulation,
  sameLobby,
  type Lobby,
  type LobbyOutcome
} from './win-rates';

function url(account: string) {
  return '/api/v4/companion/cm/' + encodeURIComponent(account) + '/win-rates';
}

export async function winRates(account: string, signal: AbortSignal, meeting?: number) {
  const response = await appHttp.request<unknown>(url(account), {
    signal,
    cache: 'no-store',
    query: { cm_id: meeting }
  });
  return readOutcomes(response);
}

const simulationRequests = createRequestPacer({ limit: 40, windowMs: 60000 });

export async function forecastMatchup(account: string, input: MatchupUpload, signal: AbortSignal) {
  const result = await simulationRequests.send(
    () =>
      appHttp.request<unknown>(url(account) + '/forecast', {
        method: 'POST',
        browserProof: true,
        rateLimitNotice: false,
        cache: 'no-store',
        signal,
        body: { ...input }
      }),
    signal
  );

  const forecast = readSimulation(result);
  const target = { meeting: input.cm_id, round: input.round_no, race: input.race_num };
  if (!sameLobby(forecast, target)) throw new Error('Unexpected matchup forecast.');

  return forecast.teamWins;
}

export async function drawRaceMoods(account: string, lobby: LobbyOutcome, signal: AbortSignal) {
  const path = [url(account), lobby.meeting, lobby.round, lobby.race, 'mood-draws'].join('/');
  const result = await simulationRequests.send(
    () =>
      appHttp.request<unknown>(path, {
        method: 'POST',
        browserProof: true,
        rateLimitNotice: false,
        signal
      }),
    signal
  );

  const row = readOutcome(result);
  const sameResult = row.won === lobby.won && row.teamWins === lobby.teamWins;
  if (!sameLobby(row, lobby) || !sameResult || row.dealtTeamWins == null) {
    throw new Error('Unexpected CM mood simulation result.');
  }

  return { ...lobby, dealtTeamWins: row.dealtTeamWins, canDrawMoods: false };
}

export interface SavedRace {
  id: string;
  recorded: string;
  meeting?: number;
  round?: number;
  race?: number;
}

function raceNumber(value: unknown) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;

  return undefined;
}

export function readSavedRaces(value: unknown, account: string) {
  if (!Array.isArray(value)) throw new Error('Invalid replay list.');

  const rows: SavedRace[] = [];
  for (const entry of value) {
    if (!fields(entry) || String(entry.account_id) !== account) continue;
    if (entry.race_kind !== 'cm' && entry.race_kind !== 'champions_meeting') continue;
    if (typeof entry.replay_id !== 'string' || !entry.replay_id) continue;
    if (typeof entry.recorded_at !== 'string' || !Number.isFinite(Date.parse(entry.recorded_at)))
      continue;

    const summary = fields(entry.summary) ? entry.summary : {};
    const round = raceNumber(summary.round_no);
    rows.push({
      id: entry.replay_id,
      recorded: entry.recorded_at,
      meeting: raceNumber(entry.cm_id) ?? raceNumber(summary.cm_id),
      round: round == null ? undefined : meetingRound(round),
      race: raceNumber(summary.race_num)
    });
  }

  return { rows, count: value.length };
}

export async function savedRaces(account: string, offset: number, signal: AbortSignal) {
  // Backend matches both 'cm' and legacy 'champions_meeting' when race_kind=cm.
  const limit = 200;
  const response = await appHttp.request<unknown>(
    '/api/v4/companion/replays/' + encodeURIComponent(account),
    {
      query: { race_kind: 'cm', limit, offset },
      signal,
      cache: 'no-store'
    }
  );
  const { rows, count } = readSavedRaces(response, account);
  return { rows, next: count < limit ? null : offset + count };
}

export async function matchRecording(
  account: string,
  replayId: string,
  lobby: Lobby,
  signal: AbortSignal
) {
  const result = await appHttp.request<unknown>(
    url(account) + '/replays/' + encodeURIComponent(replayId),
    {
      method: 'POST',
      browserProof: true,
      signal,
      body: { cm_id: lobby.meeting, round_no: lobby.round, race_num: lobby.race }
    }
  );

  const row = readOutcome(result);
  if (!sameLobby(row, lobby) || row.replayId !== replayId)
    throw new Error('Unexpected race result.');

  return row;
}
