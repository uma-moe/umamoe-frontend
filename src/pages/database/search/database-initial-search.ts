import {
  emptyInheritanceFilters,
  inheritanceRequestFilters
} from '@/lib/inheritance/search/inheritance-search';
import { automaticInheritanceSort } from '../database-local-results';
import {
  decodeDatabaseFilterState,
  filtersFromCompactState,
  readDatabasePreferences,
  type RestoredDatabasePreferences
} from '../database-preferences';
import type { InheritanceSearchRequest } from '../inheritance-repository';

const lowEndDevice =
  typeof navigator !== 'undefined' &&
  (((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4 ||
    navigator.hardwareConcurrency <= 4);

export const DATABASE_PAGE_SIZE = lowEndDevice ? 8 : 12;
export const DEFAULT_DATABASE_LIST_MODE: 'infinite' | 'paginated' = lowEndDevice
  ? 'paginated'
  : 'infinite';

/** The shared URL filters, or the stored ones. Undefined when a shared URL is malformed and the defaults apply. */
export function restoreDatabaseFilters(
  query: URLSearchParams,
  storage: Storage
): RestoredDatabasePreferences | undefined {
  const sharedState = query.get('filters');
  if (!sharedState) return readDatabasePreferences(storage);

  try {
    const compact = decodeDatabaseFilterState(sharedState);
    const mode = compact.uql ? 'uql' : 'advanced';
    return { mode, compact, filters: filtersFromCompactState(compact, mode), saved: null };
  } catch {
    return undefined;
  }
}

/** A requested result page from a shared link, which also switches the list to pages. */
export function requestedDatabasePage(query: URLSearchParams): number | undefined {
  const page = Number(query.get('page'));
  return Number.isInteger(page) && page > 0 ? page : undefined;
}

/**
 * The first search the Database page sends for this URL and the stored filters. Undefined when
 * that search depends on state only the page has, such as a UQL compile or a saved legacy.
 */
export function initialDatabaseSearch(
  search: string,
  storage: Storage
): InheritanceSearchRequest | undefined {
  const query = new URLSearchParams(search);
  const restored = restoreDatabaseFilters(query, storage);
  const mode = restored?.mode ?? 'basic';
  if (mode === 'uql' || restored?.compact.vet) return undefined;

  const filters = restored?.filters ?? emptyInheritanceFilters();
  const linkedTrainerId = query.get('trainer_id')?.trim();
  if (linkedTrainerId) filters.trainerId = linkedTrainerId;
  filters.sortBy = automaticInheritanceSort(inheritanceRequestFilters(filters, mode));

  const page = requestedDatabasePage(query) ?? 1;
  return { filters, page: page - 1, limit: DATABASE_PAGE_SIZE, mode };
}
