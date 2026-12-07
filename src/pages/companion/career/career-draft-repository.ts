import { appHttp } from '@/services/http/app-http';

export interface CareerDraftTargets {
  speed: number;
  stamina: number;
  power: number;
  guts: number;
  wiz: number;
  skills: number[];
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

export interface CareerDraftCourse {
  champions_id: number;
  ordinal: number;
  course_set_id: number | null;
  ground: number;
  season: number;
  weather: number;
  resolved: boolean;
}

export interface CareerDraftParents {
  blue: string[];
  pink: string[];
  white: string[];
  note: string | null;
}

export interface CareerDraftRecommendation {
  plan_id: string | null;
  source: 'own' | 'community' | 'none';
  owner_account_id: string | null;
  share_id: string | null;
  can_edit: boolean;
  champions_id: number;
  ordinal: number | null;
  card_id: number;
  scenario_id: number;
  style: string;
  course: CareerDraftCourse | null;
  targets: CareerDraftTargets;
  parent_targets: CareerDraftParents[];
  note: string | null;
  slots: CareerDraftSlot[];
  missing: number[];
  friend_candidates: number[];
  inventory_state: 'memory' | 'login' | 'none' | string;
  warnings: CareerDraftWarning[];
}

export interface CareerDraftRequest {
  accountId: string;
  championsId?: number;
  ordinal?: number;
  cardId: number;
  scenarioId: number;
  style?: string;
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
  if (request.championsId) query.set('champions_id', String(request.championsId));
  if (request.ordinal) query.set('ordinal', String(request.ordinal));
  if (request.style) query.set('style', request.style);
  if (request.region) query.set('region', request.region);
  return `/api/v4/recommendations/career/${enc(request.accountId)}?${query.toString()}`;
}

export const careerDraftRepository = {
  getDraft: (request: CareerDraftRequest) =>
    appHttp.request<CareerDraftRecommendation>(careerDraftPath(request))
};
