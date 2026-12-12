import {
  resolveScheduleEntries,
  type RaceScheduleEntry,
  type StoredRaceScheduleEntry
} from '@/lib/game-data/racing/race-schedule-import';
import { loadRaceProgramLookup } from '@/lib/game-data/racing/races';
import { appHttp } from '@/services/http/app-http';
import type { GameRegion } from '../companion-live-state';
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
  /** Filled from the race catalog and in career order. */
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

/** The API keeps only `year` and `program_id` per scheduled race. */
type CareerDraftResponse = Omit<CareerDraftRecommendation, 'schedule'> & {
  schedule: (Omit<CareerDraftSchedule, 'entries'> & { entries: StoredRaceScheduleEntry[] }) | null;
};

export interface CareerDraftRequest {
  accountId: string;
  cardId: number;
  scenarioId: number;
  style?: string;
  name?: string;
  scheduleId?: string;
  /** Picks both the roster and the plans, since a Global and a JP account can share an id. */
  region: GameRegion;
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
  query.set('region', request.region);
  return `/api/v4/recommendations/career/${enc(request.accountId)}?${query.toString()}`;
}

async function getDraft(request: CareerDraftRequest): Promise<CareerDraftRecommendation> {
  const response = await appHttp.request<CareerDraftResponse>(careerDraftPath(request));
  if (!response.schedule) return { ...response, schedule: null };

  const programs = await loadRaceProgramLookup();
  const entries = resolveScheduleEntries(response.schedule.entries, programs);
  return { ...response, schedule: { ...response.schedule, entries } };
}

export const careerDraftRepository = { getDraft };
