import { appHttp } from '@/services/http/app-http';
import type { CareerPlanStyle, CareerPlanVisibility } from './career-plan-repository';

/** One planned race, identified by the game's `(year, program_id)` pair. The rest is denormalized for display. */
export interface RaceScheduleEntry {
  year: number;
  program_id: number;
  turn: string;
  name: string;
  grade: string;
}

export interface RaceScheduleRecord {
  schedule_id: string;
  account_id: string;
  name: string;
  card_id: number | null;
  scenario_id: number | null;
  style: CareerPlanStyle | null;
  entries: RaceScheduleEntry[];
  note: string | null;
  visibility: CareerPlanVisibility;
  share_id: string | null;
  share_path: string | null;
  created_at: string;
  updated_at: string;
}

/** Upserted by `name`. The scope fields only filter the picker list, they never pick a schedule. */
export interface RaceScheduleUpsertPayload {
  name: string;
  card_id?: number | null;
  scenario_id?: number | null;
  style?: CareerPlanStyle | null;
  entries: RaceScheduleEntry[];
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

export const raceScheduleRepository = {
  list: (accountId: string, query: RaceScheduleListQuery = {}) =>
    appHttp.request<RaceScheduleRecord[]>(raceScheduleListPath(accountId, query)),
  save: (accountId: string, payload: RaceScheduleUpsertPayload) =>
    appHttp.request<RaceScheduleRecord>(raceScheduleListPath(accountId), {
      method: 'PUT',
      body: { ...payload }
    }),
  remove: (accountId: string, scheduleId: string) =>
    appHttp.request<{ deleted: number }>(raceSchedulePath(accountId, scheduleId), {
      method: 'DELETE'
    }),
  setVisibility: (accountId: string, scheduleId: string, visibility: CareerPlanVisibility) =>
    appHttp.request<RaceScheduleRecord>(raceScheduleSharePath(accountId, scheduleId), {
      method: 'PATCH',
      body: { visibility }
    }),
  shared: (shareId: string) => appHttp.request<SharedRaceSchedule>(sharedRaceSchedulePath(shareId))
};
