import {
  resolveScheduleEntries,
  type RaceScheduleEntry,
  type StoredRaceScheduleEntry
} from '@/lib/game-data/racing/race-schedule-import';
import { loadRaceProgramLookup } from '@/lib/game-data/racing/races';
import { appHttp } from '@/services/http/app-http';
import type { CareerPlanStyle, CareerPlanVisibility } from './career-plan-repository';

export interface RaceScheduleRecord {
  schedule_id: string;
  account_id: string;
  name: string;
  card_id: number | null;
  scenario_id: number | null;
  style: CareerPlanStyle | null;
  /** Filled from the race catalog and in career order. */
  entries: RaceScheduleEntry[];
  note: string | null;
  visibility: CareerPlanVisibility;
  share_id: string | null;
  share_path: string | null;
  created_at: string;
  updated_at: string;
}

/** The API keeps only `year` and `program_id` per race, in the order they were saved. */
type RaceScheduleResponse = Omit<RaceScheduleRecord, 'entries'> & {
  entries: StoredRaceScheduleEntry[];
};

interface SharedRaceScheduleResponse extends Omit<SharedRaceSchedule, 'schedule'> {
  schedule: RaceScheduleResponse;
}

/** Upserted by `name`. The scope fields only filter the picker list, they never pick a schedule. */
export interface RaceScheduleUpsertPayload {
  name: string;
  card_id?: number | null;
  scenario_id?: number | null;
  style?: CareerPlanStyle | null;
  entries: StoredRaceScheduleEntry[];
  note?: string | null;
}

export interface SharedRaceSchedule {
  schedule: RaceScheduleRecord;
  trainer_name: string | null;
  mine: boolean;
}

export interface RaceScheduleListQuery {
  cardId?: number;
  scenarioId?: number;
  style?: CareerPlanStyle;
}

function enc(value: string): string {
  return encodeURIComponent(value);
}

export function raceScheduleListPath(accountId: string, query: RaceScheduleListQuery = {}): string {
  const params = new URLSearchParams();
  if (query.cardId) params.set('card_id', String(query.cardId));
  if (query.scenarioId) params.set('scenario_id', String(query.scenarioId));
  if (query.style) params.set('style', query.style);
  const suffix = params.toString();
  return `/api/v4/race-schedules/${enc(accountId)}${suffix ? `?${suffix}` : ''}`;
}

export function raceSchedulePath(accountId: string, scheduleId: string): string {
  return `/api/v4/race-schedules/${enc(accountId)}/${enc(scheduleId)}`;
}

export function raceScheduleSharePath(accountId: string, scheduleId: string): string {
  return `${raceSchedulePath(accountId, scheduleId)}/share`;
}

export function sharedRaceSchedulePath(shareId: string): string {
  return `/api/v4/race-schedules/shared/${enc(shareId)}`;
}

async function resolveSchedule(response: RaceScheduleResponse): Promise<RaceScheduleRecord> {
  const programs = await loadRaceProgramLookup();
  return { ...response, entries: resolveScheduleEntries(response.entries, programs) };
}

export const raceScheduleRepository = {
  list: async (accountId: string, query: RaceScheduleListQuery = {}) => {
    const responses = await appHttp.request<RaceScheduleResponse[]>(
      raceScheduleListPath(accountId, query)
    );
    return Promise.all(responses.map(resolveSchedule));
  },
  save: async (accountId: string, payload: RaceScheduleUpsertPayload) => {
    const entries = payload.entries.map(({ year, program_id }) => ({ year, program_id }));
    const response = await appHttp.request<RaceScheduleResponse>(raceScheduleListPath(accountId), {
      method: 'PUT',
      body: { ...payload, entries }
    });
    return resolveSchedule(response);
  },
  remove: (accountId: string, scheduleId: string) =>
    appHttp.request<{ deleted: number }>(raceSchedulePath(accountId, scheduleId), {
      method: 'DELETE'
    }),
  setVisibility: async (
    accountId: string,
    scheduleId: string,
    visibility: CareerPlanVisibility
  ) => {
    const response = await appHttp.request<RaceScheduleResponse>(
      raceScheduleSharePath(accountId, scheduleId),
      { method: 'PATCH', body: { visibility } }
    );
    return resolveSchedule(response);
  },
  shared: async (shareId: string): Promise<SharedRaceSchedule> => {
    const response = await appHttp.request<SharedRaceScheduleResponse>(
      sharedRaceSchedulePath(shareId)
    );
    return { ...response, schedule: await resolveSchedule(response.schedule) };
  }
};
