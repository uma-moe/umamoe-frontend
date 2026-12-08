import type { RaceScheduleEntry } from '@/lib/game-data/racing/race-schedule-import';
import { appHttp } from '@/services/http/app-http';
import type { CareerPlanParentsPayload, CareerPlanSkillTargets } from './career-plan-repository';

export interface CareerDraftTargets {
  min_speed: number;
  min_stamina: number;
  min_power: number;
  min_guts: number;
  min_wiz: number;
  skills: CareerPlanSkillTargets;
}

export interface CareerDraftPick {
  support_card_id: number;
  owned: boolean;
  limit_break: number | null;
  level: number | null;
}

export interface CareerDraftSlot {
  role: string;
  kind: string | null;
  why: string | null;
  pick: CareerDraftPick | null;
  missing: number[];
}

export interface CareerDraftWarning {
  code: string;
  message: string;
}

export interface CareerDraftSchedule {
  schedule_id: string;
  name: string;
  entries: RaceScheduleEntry[];
}

export type CareerDraftInventoryState = 'memory' | 'login' | 'none';

export interface CareerDraftRecommendation {
  plan_id: string | null;
  name: string | null;
  source: 'own' | 'community' | 'none';
  owner_account_id: string | null;
  share_id: string | null;
  can_edit: boolean;
  card_id: number;
  scenario_id: number;
  style: string;
  targets: CareerDraftTargets;
  parent_targets: CareerPlanParentsPayload[];
  note: string | null;
  slots: CareerDraftSlot[];
  missing: number[];
  friend_candidates: number[];
  schedule: CareerDraftSchedule | null;
  inventory_state: CareerDraftInventoryState;
  stale: boolean;
  warnings: CareerDraftWarning[];
}

export interface CareerDraftRequest {
  accountId: string;
  cardId: number;
  scenarioId: number;
  style?: string;
  name?: string;
  scheduleId?: string;
  region?: string;
}

function enc(value: string): string {
  return encodeURIComponent(value);
}

export function careerDraftPath(request: CareerDraftRequest): string {
  const query = new URLSearchParams({
    card_id: String(request.cardId),
    scenario_id: String(request.scenarioId)
  });
  if (request.style) query.set('style', request.style);
  if (request.name) query.set('name', request.name);
  if (request.scheduleId) query.set('schedule_id', request.scheduleId);
  if (request.region) query.set('region', request.region);
  return `/api/v4/recommendations/career/${enc(request.accountId)}?${query.toString()}`;
}

export const careerDraftRepository = {
  getDraft: (request: CareerDraftRequest) =>
    appHttp.request<CareerDraftRecommendation>(careerDraftPath(request))
};
