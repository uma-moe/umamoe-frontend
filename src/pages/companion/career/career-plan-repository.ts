import { appHttp } from '@/services/http/app-http';

export type CareerPlanVisibility = 'private' | 'unlisted' | 'public';
export type CareerPlanStyle = 'nige' | 'senko' | 'sashi' | 'oikomi';

export interface CareerPlanTargetsPayload {
  speed: number;
  stamina: number;
  power: number;
  guts: number;
  wiz: number;
  skills: number[];
}

export interface CareerPlanDeckSlotPayload {
  role: string;
  kind: string | null;
  picks: number[];
  why: string | null;
}

export interface CareerPlanParentsPayload {
  blue: string[];
  pink: string[];
  white: string[];
  note: string | null;
}

export interface CareerPlanRecord {
  plan_id: string;
  account_id: string;
  champions_id: number;
  ordinal: number | null;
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

export interface CareerPlanUpsertPayload {
  champions_id: number;
  ordinal?: number | null;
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
  championsId?: number;
  cardId?: number;
}

function enc(value: string): string {
  return encodeURIComponent(value);
}

export function careerPlanListPath(accountId: string, query: CareerPlanListQuery = {}): string {
  const params = new URLSearchParams();
  if (query.championsId) params.set('champions_id', String(query.championsId));
  if (query.cardId) params.set('card_id', String(query.cardId));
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
      body: payload as unknown as Record<string, unknown>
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
