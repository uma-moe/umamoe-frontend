import type { IconName } from '@/components/icon-types';
import { ordinalPlace } from '@/lib/race/replay/race-display';
import {
  companionRepository,
  type CareerRaceDetailResponse,
  type CareerRaceItem,
  type CareerRaceSetDetailResponse,
  type CareerRaceSetListFilters,
  type CareerRaceSetSummary,
  type CareerRaceShareResponse,
  type CareerRaceVisibility,
  type DeleteCareerRaceSetResponse,
  type PublicCareerRaceShareResponse,
  type UpdateCareerRaceShareRequest
} from '@/pages/companion/companion-repository';
import { HttpError } from '@/services/http/http-client';
import { resourceCache } from '@/services/resources/resource-cache';
import { fields } from '../../../records/records-data';
import { isReplayVisibility, validShareId } from '../replay-sharing';

export type {
  CareerRaceDetailResponse,
  CareerRaceItem,
  CareerRaceSetDetailResponse,
  CareerRaceSetListFilters,
  CareerRaceSetSummary,
  CareerRaceShareResponse,
  CareerRaceVisibility,
  DeleteCareerRaceSetResponse,
  PublicCareerRaceShareResponse,
  UpdateCareerRaceShareRequest
};

interface RaceCatalogEntry {
  race_id?: number;
  race_instance_id?: number;
  name?: string;
  schedule?: Array<{ program_id?: number }>;
}

export interface CareerRaceNotice {
  tone: 'info' | 'warning';
  title: string;
  message: string;
}

export interface CareerRaceErrorDisplay {
  icon: IconName;
  title: string;
  description: string;
  retryable: boolean;
}

let careerRaceNamesPromise: Promise<ReadonlyMap<number, string>> | undefined;
resourceCache.onUpdate((name) => {
  if (name === 'race_to_saddle_mapping') careerRaceNamesPromise = undefined;
});

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function optionalInteger(value: unknown, fieldName: string): number | null {
  if (value === null || value === undefined) return null;
  if (!isInteger(value)) throw new Error(`Invalid career race ${fieldName}`);
  return value;
}

function integerArray(value: unknown, fieldName: string): number[] {
  if (!Array.isArray(value) || !value.every(isInteger)) {
    throw new Error(`Invalid career race ${fieldName}`);
  }
  return value;
}

function stringArray(value: unknown, fieldName: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => validCareerRaceId(item))) {
    throw new Error(`Invalid career race ${fieldName}`);
  }
  return value;
}

export function validCareerRaceId(value: unknown): value is string {
  return validShareId(value);
}

export function isCareerRaceVisibility(value: unknown): value is CareerRaceVisibility {
  return isReplayVisibility(value);
}

export function careerRaceSharePath(setId: unknown, replayId: unknown): string | null {
  if (!validCareerRaceId(setId) || !validCareerRaceId(replayId)) return null;
  return `/shares/career-races/${encodeURIComponent(setId)}/${encodeURIComponent(replayId)}`;
}

export function careerRaceShareLink(setId: unknown, replayId: unknown): string | null {
  const path = careerRaceSharePath(setId, replayId);
  return path ? new URL(path, window.location.origin).href : null;
}

export function readCareerRaceSetSummary(data: unknown): CareerRaceSetSummary {
  if (!fields(data)) throw new Error('Invalid career race set');

  const {
    set_id,
    account_id,
    is_career_known,
    region,
    recorded_at,
    signed,
    replay_ids,
    turns,
    race_ids,
    ranks,
    visibility,
    redact_trainer,
    packed
  } = data;

  if (
    !validCareerRaceId(set_id) ||
    typeof account_id !== 'string' ||
    typeof is_career_known !== 'boolean' ||
    typeof region !== 'string' ||
    typeof recorded_at !== 'string' ||
    typeof signed !== 'boolean' ||
    !isCareerRaceVisibility(visibility) ||
    typeof redact_trainer !== 'boolean' ||
    typeof packed !== 'boolean'
  ) {
    throw new Error('Invalid career race set');
  }

  return {
    set_id,
    account_id,
    is_career_known,
    region,
    recorded_at,
    signed,
    replay_ids: stringArray(replay_ids, 'replay_ids'),
    turns: integerArray(turns, 'turns'),
    race_ids: integerArray(race_ids, 'race_ids'),
    ranks: integerArray(ranks, 'ranks'),
    visibility,
    redact_trainer,
    packed
  };
}

export function readCareerRaceSetList(data: unknown): CareerRaceSetSummary[] {
  if (!Array.isArray(data)) throw new Error('Invalid career race set list');
  return data.map(readCareerRaceSetSummary);
}

function readCareerRaceItem(data: unknown): CareerRaceItem {
  if (!fields(data)) throw new Error('Invalid career race entry');

  const { replay_id, turn, race_id, rank } = data;
  if (
    !validCareerRaceId(replay_id) ||
    !isInteger(turn) ||
    !isInteger(race_id) ||
    !isInteger(rank)
  ) {
    throw new Error('Invalid career race entry');
  }

  return { replay_id, turn, race_id, rank };
}

export function readCareerRaceSetDetail(data: unknown): CareerRaceSetDetailResponse {
  const summary = readCareerRaceSetSummary(data);
  if (!fields(data) || !Array.isArray(data.races)) {
    throw new Error('Invalid career race set detail');
  }

  return {
    ...summary,
    races: data.races.map(readCareerRaceItem)
  };
}

export function readCareerRaceDetail(
  data: unknown,
  expectedAccountId: string,
  expectedSetId: string,
  expectedReplayId: string
): CareerRaceDetailResponse {
  if (!fields(data)) throw new Error('Invalid career race response');

  const {
    set_id,
    replay_id,
    account_id,
    region,
    turn,
    race_id,
    rank,
    visibility,
    redact_trainer,
    recorded_at,
    sim_status,
    sim_engine_build,
    payload
  } = data;

  if (
    set_id !== expectedSetId ||
    replay_id !== expectedReplayId ||
    account_id !== expectedAccountId ||
    typeof region !== 'string' ||
    !isCareerRaceVisibility(visibility) ||
    typeof redact_trainer !== 'boolean' ||
    typeof recorded_at !== 'string' ||
    (sim_status !== undefined && typeof sim_status !== 'string') ||
    (sim_engine_build !== undefined && typeof sim_engine_build !== 'string')
  ) {
    throw new Error('Invalid career race response');
  }

  return {
    set_id,
    replay_id,
    account_id,
    region,
    turn: optionalInteger(turn, 'turn'),
    race_id: optionalInteger(race_id, 'race_id'),
    rank: optionalInteger(rank, 'rank'),
    visibility,
    redact_trainer,
    recorded_at,
    ...(sim_status !== undefined ? { sim_status } : {}),
    ...(sim_engine_build !== undefined ? { sim_engine_build } : {}),
    ...(payload !== undefined ? { payload } : {})
  };
}

export function readCareerRaceShare(
  data: unknown,
  expectedSetId: string,
  expectedVisibility: CareerRaceVisibility
): CareerRaceShareResponse {
  if (
    !fields(data) ||
    data.set_id !== expectedSetId ||
    data.visibility !== expectedVisibility ||
    typeof data.redact_trainer !== 'boolean'
  ) {
    throw new Error('Invalid career race visibility response');
  }

  return {
    set_id: expectedSetId,
    visibility: expectedVisibility,
    redact_trainer: data.redact_trainer
  };
}

export function readDeleteCareerRaceSet(
  data: unknown,
  expectedSetId: string
): DeleteCareerRaceSetResponse {
  if (!fields(data) || data.deleted !== true || data.set_id !== expectedSetId) {
    throw new Error('Invalid career race delete response');
  }

  return { deleted: true, set_id: data.set_id };
}

export function readPublicCareerRaceShare(
  data: unknown,
  expectedSetId: string,
  expectedReplayId: string
): PublicCareerRaceShareResponse {
  if (!fields(data)) throw new Error('Invalid shared career race');

  const {
    set_id,
    replay_id,
    account_id,
    region,
    turn,
    race_id,
    rank,
    visibility,
    redact_trainer,
    recorded_at,
    sim_status,
    is_owner,
    payload
  } = data;

  if (
    set_id !== expectedSetId ||
    replay_id !== expectedReplayId ||
    (account_id !== null && typeof account_id !== 'string') ||
    typeof region !== 'string' ||
    !isCareerRaceVisibility(visibility) ||
    typeof redact_trainer !== 'boolean' ||
    typeof recorded_at !== 'string' ||
    typeof is_owner !== 'boolean' ||
    (sim_status !== undefined && typeof sim_status !== 'string') ||
    (visibility === 'private' && !is_owner)
  ) {
    throw new Error('Invalid shared career race');
  }

  return {
    set_id,
    replay_id,
    account_id,
    region,
    turn: optionalInteger(turn, 'turn'),
    race_id: optionalInteger(race_id, 'race_id'),
    rank: optionalInteger(rank, 'rank'),
    visibility,
    redact_trainer,
    recorded_at,
    is_owner,
    ...(sim_status !== undefined ? { sim_status } : {}),
    ...(payload !== undefined ? { payload } : {})
  };
}

export function careerRaceItems(set: CareerRaceSetSummary): CareerRaceItem[] {
  return set.replay_ids.map((replay_id, index) => ({
    replay_id,
    turn: set.turns[index] ?? 0,
    race_id: set.race_ids[index] ?? 0,
    rank: set.ranks[index] ?? 0
  }));
}

export function careerRaceTitle(
  race: { race_id: number | null; turn: number | null },
  raceNames?: ReadonlyMap<number, string>,
  turnRaceNames?: ReadonlyMap<number, string>
): string {
  if (race.turn != null && race.turn > 0) {
    const byTurn = turnRaceNames?.get(race.turn);
    if (byTurn) return byTurn;
  }

  if (race.race_id != null && race.race_id > 0) {
    const byId = raceNames?.get(race.race_id);
    if (byId) return byId;
    return `Race #${race.race_id}`;
  }

  return 'Career race';
}

export function careerRaceSetTitle(
  set: CareerRaceSetSummary,
  raceNames?: ReadonlyMap<number, string>
): string {
  if (set.is_career_known) {
    return 'Career run';
  }

  if (set.replay_ids.length === 1) {
    return careerRaceTitle({ race_id: set.race_ids[0] ?? 0, turn: set.turns[0] ?? 0 }, raceNames);
  }

  return 'Unlinked career races';
}

export function careerRaceMetaParts(race: {
  turn: number | null;
  rank: number | null;
  region?: string;
}): string[] {
  const parts: string[] = [];
  if (race.turn != null && race.turn > 0) parts.push(`Turn ${race.turn}`);
  if (race.rank != null && race.rank > 0) parts.push(`${ordinalPlace(race.rank)} place`);
  if (race.region === 'jp') parts.push('JP');
  else if (race.region === 'global') parts.push('Global');
  return parts;
}

export function careerRaceSetSummaryText(set: CareerRaceSetSummary): string {
  const total = set.replay_ids.length;
  const raceText = total === 1 ? '1 race' : `${total} races`;
  const wins = set.ranks.filter((rank) => rank === 1).length;
  if (total === 1) {
    const rank = set.ranks[0] ?? 0;
    const turn = set.turns[0] ?? 0;
    const parts = [raceText];
    if (turn > 0) parts.push(`T${turn}`);
    if (rank > 0) parts.push(ordinalPlace(rank));
    return parts.join(', ');
  }

  const parts = [raceText];
  if (wins > 0) parts.push(wins === 1 ? '1 win' : `${wins} wins`);
  return parts.join(', ');
}

export function careerRaceSimNotice(simStatus?: string | null): CareerRaceNotice | null {
  switch (simStatus) {
    case 'pending':
      return {
        tone: 'info',
        title: 'Verification pending',
        message: 'This career race is still waiting for simulator verification.'
      };
    case 'unverifiable':
      return {
        tone: 'warning',
        title: 'Unverified recording',
        message: 'This career race could not be verified by the simulator.'
      };
    case 'mismatch':
      return {
        tone: 'warning',
        title: 'Simulation difference',
        message: 'The reconstructed replay differed from the original recording.'
      };
    default:
      return null;
  }
}

export function describeCareerRaceLoadError(
  error: unknown,
  simStatus?: string | null
): CareerRaceErrorDisplay {
  if (error instanceof HttpError) {
    if (error.status === 401 || error.status === 403 || error.status === 404) {
      return {
        icon: 'lock',
        title: 'Career race unavailable',
        description: 'This career race is private, has been removed, or has no saved recording.',
        retryable: false
      };
    }

    if (error.status === 503) {
      return {
        icon: 'warning',
        title: 'Replay simulator busy',
        description: 'Could not reconstruct this career race right now. Retry shortly.',
        retryable: true
      };
    }

    if (error.status === 400) {
      return {
        icon: 'warning',
        title: 'Career race cannot be replayed',
        description: 'The saved setup for this race is incomplete or unsupported.',
        retryable: false
      };
    }
  }

  if (simStatus === 'pending') {
    return {
      icon: 'hourglass',
      title: 'Replay is being prepared',
      description: 'This career race is waiting for verification. Try again shortly.',
      retryable: true
    };
  }

  if (simStatus === 'unverifiable') {
    return {
      icon: 'warning',
      title: 'Replay unavailable',
      description: 'This career race could not be verified and has no playable recording.',
      retryable: false
    };
  }

  return {
    icon: 'warning',
    title: 'Could not load career race',
    description: 'Check your connection and try again.',
    retryable: true
  };
}

export async function loadCareerRaceNames(): Promise<ReadonlyMap<number, string>> {
  careerRaceNamesPromise ??= resourceCache
    .load<{ races?: RaceCatalogEntry[] }>('race_to_saddle_mapping')
    .then((data) => {
      const names = new Map<number, string>();
      for (const race of data.races ?? []) {
        if (!race.name) continue;
        if (isInteger(race.race_instance_id) && race.race_instance_id > 0) {
          names.set(race.race_instance_id, race.name);
        }
        if (isInteger(race.race_id) && race.race_id > 0 && !names.has(race.race_id)) {
          names.set(race.race_id, race.name);
        }
        for (const slot of race.schedule ?? []) {
          if (isInteger(slot.program_id) && slot.program_id > 0 && !names.has(slot.program_id)) {
            names.set(slot.program_id, race.name);
          }
        }
      }
      return names;
    })
    .catch(() => {
      careerRaceNamesPromise = undefined;
      return new Map<number, string>();
    });

  return careerRaceNamesPromise;
}

export async function fetchCareerRaceSets(
  accountId: string,
  filters: CareerRaceSetListFilters = {},
  signal?: AbortSignal
): Promise<CareerRaceSetSummary[]> {
  const data = await companionRepository.listCareerRaceSets(accountId, filters, signal);
  return readCareerRaceSetList(data);
}

export async function fetchCareerRaceSet(
  accountId: string,
  setId: string,
  signal?: AbortSignal
): Promise<CareerRaceSetDetailResponse> {
  if (!validCareerRaceId(setId)) throw new Error('Invalid career race set ID');
  const data = await companionRepository.getCareerRaceSet(accountId, setId, signal);
  return readCareerRaceSetDetail(data);
}

export async function fetchCareerRace(
  accountId: string,
  setId: string,
  replayId: string,
  signal?: AbortSignal
): Promise<CareerRaceDetailResponse> {
  if (!validCareerRaceId(setId) || !validCareerRaceId(replayId)) {
    throw new Error('Invalid career race ID');
  }
  const data = await companionRepository.getCareerRace(accountId, setId, replayId, true, signal);
  return readCareerRaceDetail(data, accountId, setId, replayId);
}

export async function updateCareerRaceSetShare(
  accountId: string,
  setId: string,
  body: UpdateCareerRaceShareRequest
): Promise<CareerRaceShareResponse> {
  if (!validCareerRaceId(setId)) throw new Error('Invalid career race set ID');
  const data = await companionRepository.updateCareerRaceShare(accountId, setId, body);
  return readCareerRaceShare(data, setId, body.visibility);
}

export async function removeCareerRaceSet(
  accountId: string,
  setId: string
): Promise<DeleteCareerRaceSetResponse> {
  if (!validCareerRaceId(setId)) throw new Error('Invalid career race set ID');
  const data = await companionRepository.deleteCareerRaceSet(accountId, setId);
  return readDeleteCareerRaceSet(data, setId);
}

export async function fetchSharedCareerRace(
  setId: string,
  replayId: string,
  signal?: AbortSignal
): Promise<PublicCareerRaceShareResponse> {
  if (!validCareerRaceId(setId) || !validCareerRaceId(replayId)) {
    throw new Error('Invalid career race link');
  }
  const data = await companionRepository.getSharedCareerRace(setId, replayId, true, signal);
  return readPublicCareerRaceShare(data, setId, replayId);
}
