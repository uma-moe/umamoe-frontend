import type { CharacterData } from '@/lib/game-data/characters';
import type { ParsedRaceCapture } from '@/lib/race/capture/race-capture-parser';
import { runnerName } from '@/pages/competitive/race-analysis/race-character-display';
import { appHttp } from '@/services/http/app-http';
import { fields } from '../../records/records-data';
import { getSharedReplay } from '../../collection/replays/replay-sharing';
import { recordsRepository } from '../../records/records-repository';
import type { Lobby } from './win-rates';

export interface MeetingReplayRef extends Lobby {
  replayId?: string;
  canReconstruct?: boolean;
  localCapture?: ParsedRaceCapture;
  localPayload?: unknown;
  shareId?: string;
}

export type ReplaySource = MeetingReplayRef | { replayId: string };

export interface MeetingPlayback {
  kind: 'seed' | 'recording' | 'local';
  capture: ParsedRaceCapture;
  lobby?: Lobby;
}

interface ReplayRequest {
  source: ReplaySource;
  accountId: string;
  characters: ReadonlyMap<number, CharacterData>;
  signal: AbortSignal;
}

type Parser = typeof import('@/lib/race/capture/race-capture-parser');

export function uniqueReplays(races: MeetingReplayRef[], replayIds: string[]) {
  const sources: ReplaySource[] = [];
  const ids = new Set<string>();
  const lobbies = new Set<string>();
  for (const race of races) {
    const stored = race.replayId || race.shareId || race.canReconstruct;
    if (!stored && !race.localCapture && race.localPayload == null) continue;

    const lobby = [race.meeting, race.round, race.race].join('/');
    if (lobbies.has(lobby) || (race.replayId && ids.has(race.replayId))) continue;

    sources.push(race);
    lobbies.add(lobby);
    if (race.replayId) ids.add(race.replayId);
  }

  for (const replayId of replayIds) {
    if (!replayId || ids.has(replayId)) continue;

    sources.push({ replayId });
    ids.add(replayId);
  }

  return sources;
}

function readSeededRace(value: unknown, parser: Parser) {
  if (!fields(value) || !fields(value.capture) || !fields(value.resimulation))
    throw new Error('Missing race inputs.');

  const seed = value.capture.random_seed;
  if (
    typeof seed !== 'number' ||
    !Number.isInteger(seed) ||
    seed < -2147483648 ||
    seed > 2147483647 ||
    seed !== value.resimulation.seed
  )
    throw new Error('The reconstructed race does not match the recorded seed.');

  const courseId = value.courseId;
  if (
    typeof courseId !== 'number' ||
    !Number.isSafeInteger(courseId) ||
    courseId <= 0 ||
    courseId !== value.capture.course_id
  )
    throw new Error('The reconstructed course does not match this race.');

  const capture = parser.parseRaceCapture(value.capture, 'CM.json', {
    allowUndecodableScenario: true
  });
  if (!capture.runners.length || capture.randomSeed !== seed || capture.courseId !== courseId)
    throw new Error('Invalid race inputs.');

  return parser.applyResimulation(capture, value.resimulation);
}

async function reconstruct(account: string, lobby: Lobby, parser: Parser, signal: AbortSignal) {
  const path =
    '/api/v4/companion/cm/' +
    encodeURIComponent(account) +
    '/win-rates/' +
    [lobby.meeting, lobby.round, lobby.race].join('/') +
    '/replay';
  const data = await appHttp.request<unknown>(path, {
    signal,
    browserProof: true,
    cache: 'no-store'
  });
  signal.throwIfAborted();

  return readSeededRace(data, parser);
}

function recording(payload: unknown, parser: Parser) {
  // A saved simulator export may contain a reroll. Read only the original recording.
  const input = fields(payload) && fields(payload.capture) ? payload.capture : payload;
  const capture = parser.parseRaceCapture(input, 'CM.json');
  if (capture.detailed) throw new Error('Expected an original recording.');

  return capture;
}

async function resolvePlayback(
  { source, accountId, signal }: ReplayRequest,
  parser: Parser
): Promise<MeetingPlayback> {
  const race = 'meeting' in source ? source : undefined;
  if (race?.localCapture || race?.localPayload != null) {
    const local = race.localCapture;
    if (local && !local.detailed) return { kind: 'local', capture: local };

    return { kind: 'local', capture: recording(local?.original ?? race.localPayload, parser) };
  }

  if (source.replayId || race?.shareId) {
    try {
      const payload = source.replayId
        ? await recordsRepository.replay(accountId, source.replayId, signal)
        : (await getSharedReplay(race?.shareId ?? '', signal)).payload;
      signal.throwIfAborted();

      const capture = recording(payload, parser);
      if (!capture.frames.length) throw new Error('Incomplete recording.');

      return { kind: 'recording', capture };
    } catch (error) {
      signal.throwIfAborted();
      if (!race?.canReconstruct || race.shareId) throw error;
    }
  }

  if (!race?.canReconstruct) throw new Error('No recording for this race.');

  return { kind: 'seed', capture: await reconstruct(accountId, race, parser, signal) };
}

export async function readMeetingReplay(request: ReplayRequest): Promise<MeetingPlayback> {
  const parser = await import('@/lib/race/capture/race-capture-parser');
  request.signal.throwIfAborted();
  const { kind, capture } = await resolvePlayback(request, parser);
  if (!capture.runners.length || !capture.frames.length) throw new Error('Incomplete recording.');

  const runners = capture.runners.map((runner) => ({
    ...runner,
    name: runnerName(runner, request.characters)
  }));
  const lobby = 'meeting' in request.source ? request.source : undefined;
  return { kind, capture: { ...capture, runners }, lobby };
}
