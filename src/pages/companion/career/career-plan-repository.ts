import { appHttp } from '@/services/http/app-http';
import type { GameRegion } from '../companion-live-state';

export type CareerPlanVisibility = 'private' | 'unlisted' | 'public';
export type CareerPlanStyle = 'nige' | 'senko' | 'sashi' | 'oikomi';

export const CAREER_PLAN_STYLE_OPTIONS: ReadonlyArray<{ id: CareerPlanStyle; label: string }> = [
  { id: 'nige', label: 'Front runner' },
  { id: 'senko', label: 'Pace chaser' },
  { id: 'sashi', label: 'Late surger' },
  { id: 'oikomi', label: 'End closer' }
];

export const CAREER_PLAN_NAME_MAX_LENGTH = 64;

/** Skill ids by intent. `needed` and `nice` are the wanted skills, `avoid` feeds hint advice. */
export interface CareerPlanSkillTargets {
  needed: number[];
  nice: number[];
  avoid: number[];
}

export interface CareerPlanTargetsPayload {
  min_speed: number;
  min_stamina: number;
  min_power: number;
  min_guts: number;
  min_wiz: number;
  skills: CareerPlanSkillTargets;
}

export interface CareerPlanDeckSlotPayload {
  role: string;
  kind: string | null;
  picks: number[];
  why: string | null;
}

/** Parent spark targets as the game's factor ids. */
export interface CareerPlanParentsPayload {
  blue: number[];
  pink: number[];
  white: number[];
  note: string | null;
}

export interface CareerPlanRecord {
  plan_id: string;
  account_id: string;
  region: GameRegion;
  name: string;
  card_id: number;
  scenario_id: number;
  style: CareerPlanStyle;
  targets: CareerPlanTargetsPayload;
  deck: CareerPlanDeckSlotPayload[];
  parents: CareerPlanParentsPayload[];
  note: string | null;
  visibility: CareerPlanVisibility;
  share_id: string | null;
  share_path: string | null;
  created_at: string;
  updated_at: string;
}

/** Upserted per region on `(name, card_id, scenario_id, style)`. */
export interface CareerPlanUpsertPayload {
  region: GameRegion;
  name: string;
  card_id: number;
  scenario_id: number;
  style: CareerPlanStyle;
  targets: CareerPlanTargetsPayload;
  deck: CareerPlanDeckSlotPayload[];
  parents: CareerPlanParentsPayload[];
  note?: string | null;
}

export interface SharedCareerPlan {
  plan: CareerPlanRecord;
  trainer_name: string | null;
  mine: boolean;
}

export interface CareerPlanListQuery {
  region?: GameRegion;
  cardId?: number;
  scenarioId?: number;
  style?: CareerPlanStyle;
}

function enc(value: string): string {
  return encodeURIComponent(value);
}

export function careerPlanListPath(accountId: string, query: CareerPlanListQuery = {}): string {
  const params = new URLSearchParams();
  if (query.region) params.set('region', query.region);
  if (query.cardId) params.set('card_id', String(query.cardId));
  if (query.scenarioId) params.set('scenario_id', String(query.scenarioId));
  if (query.style) params.set('style', query.style);
  const suffix = params.toString();
  return `/api/v4/career-plans/${enc(accountId)}${suffix ? `?${suffix}` : ''}`;
}

export function careerPlanPath(accountId: string, planId: string): string {
  return `/api/v4/career-plans/${enc(accountId)}/${enc(planId)}`;
}

export function careerPlanSharePath(accountId: string, planId: string): string {
  return `${careerPlanPath(accountId, planId)}/share`;
}

export function sharedCareerPlanPath(shareId: string): string {
  return `/api/v4/career-plans/shared/${enc(shareId)}`;
}

export const careerPlanRepository = {
  list: (accountId: string, query: CareerPlanListQuery = {}) =>
    appHttp.request<CareerPlanRecord[]>(careerPlanListPath(accountId, query)),
  save: (accountId: string, payload: CareerPlanUpsertPayload) =>
    appHttp.request<CareerPlanRecord>(careerPlanListPath(accountId), {
      method: 'PUT',
      body: { ...payload }
    }),
  remove: (accountId: string, planId: string) =>
    appHttp.request<{ deleted: number }>(careerPlanPath(accountId, planId), {
      method: 'DELETE'
    }),
  setVisibility: (accountId: string, planId: string, visibility: CareerPlanVisibility) =>
    appHttp.request<CareerPlanRecord>(careerPlanSharePath(accountId, planId), {
      method: 'PATCH',
      body: { visibility }
    }),
  shared: (shareId: string) => appHttp.request<SharedCareerPlan>(sharedCareerPlanPath(shareId))
};
