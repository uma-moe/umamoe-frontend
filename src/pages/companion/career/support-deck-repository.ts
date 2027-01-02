import { appHttp } from '@/services/http/app-http';
import type { GameRegion } from '../companion-live-state';
import type { CareerPlanDeckSlotPayload } from './career-plan-repository';

export interface SupportDeckRecord {
  deck_id: string;
  account_id: string;
  region?: GameRegion;
  name: string;
  slots: CareerPlanDeckSlotPayload[];
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupportDeckUpsertPayload {
  region?: GameRegion;
  name: string;
  slots: CareerPlanDeckSlotPayload[];
  note?: string | null;
}

export interface SupportDeckListQuery {
  region?: GameRegion;
}

function enc(value: string): string {
  return encodeURIComponent(value);
}

export function supportDeckListPath(accountId: string, query: SupportDeckListQuery = {}): string {
  const params = new URLSearchParams();
  if (query.region) params.set('region', query.region);
  const suffix = params.toString();
  return `/api/v4/support-decks/${enc(accountId)}${suffix ? `?${suffix}` : ''}`;
}

export function supportDeckPath(accountId: string, deckId: string): string {
  return `/api/v4/support-decks/${enc(accountId)}/${enc(deckId)}`;
}

/** HTTP repository for account-synced support deck presets. */
export const supportDeckRepository = {
  list: (accountId: string, query: SupportDeckListQuery = {}) =>
    appHttp.request<SupportDeckRecord[]>(supportDeckListPath(accountId, query)),
  save: (accountId: string, payload: SupportDeckUpsertPayload) =>
    appHttp.request<SupportDeckRecord>(supportDeckListPath(accountId), {
      method: 'PUT',
      body: { ...payload }
    }),
  remove: (accountId: string, deckId: string) =>
    appHttp.request<{ deleted: number }>(supportDeckPath(accountId, deckId), {
      method: 'DELETE'
    })
};
