import { RequestCache } from '../cache/request-cache';
import { appHttp } from '../http/app-http';

export interface SiteStatistics {
  today: { tasks_24h: number };
  freshness: { accounts_24h: number; accounts_7d: number; umas_tracked: number };
}

const cache = new RequestCache();
const statisticsTtlMs = 5 * 60_000;

/** The 30-day figures every landing page shows, read once for all of them. */
export function loadSiteStatistics(): Promise<SiteStatistics> {
  return cache.get('site-statistics', statisticsTtlMs, () =>
    appHttp.request<SiteStatistics>('/api/stats', { query: { days: 30 } })
  );
}
