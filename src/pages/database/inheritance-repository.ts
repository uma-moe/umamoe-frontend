import { appHttp } from '@/services/http/app-http';
import type { UqlValidation } from '@/lib/inheritance/uql/uql';
import {
  inheritanceSearchQuery,
  normalizeInheritanceSearch,
  type ApiInheritanceSearchResult,
  type InheritanceRecord,
  type InheritanceSearchFilters,
  type InheritanceSearchResult,
  type InheritanceFilterMode
} from '@/lib/inheritance/search/inheritance-search';

export interface BorrowInteractionContext {
  borrow_key?: string | null;
  inheritance_id?: number | null;
  support_card_id?: number | null;
  support_card_limit_break?: number | null;
  support_card_experience?: number | null;
}

export interface BorrowInteractionResponse {
  success: boolean;
  accepted: boolean;
  trainer_id: string;
  copy_count?: number;
  total_count?: number;
}

export interface BookmarkSnapshotContext extends BorrowInteractionContext {}

type BookmarkPayload = ApiInheritanceSearchResult['items'][number];

function normalizeBookmarks(items: BookmarkPayload[]): InheritanceRecord[] {
  return normalizeInheritanceSearch({
    items,
    total: items.length,
    page: 0,
    limit: Math.max(1, items.length),
    total_pages: items.length ? 1 : 0
  }).records;
}

export interface InheritanceSearchRequest {
  filters: InheritanceSearchFilters;
  /** Zero-based. */
  page: number;
  limit: number;
  mode?: InheritanceFilterMode;
  validation?: UqlValidation;
}

// Long enough for a hover preload or a quick return to Database, short enough to stay current.
const SEARCH_RESULT_TTL_MS = 60_000;
const MAX_CACHED_SEARCHES = 24;
const searchResults = new Map<string, { result: InheritanceSearchResult; expiresAt: number }>();
const preloadedSearches = new Map<string, Promise<InheritanceSearchResult>>();

function searchPath({ filters, page, limit, mode, validation }: InheritanceSearchRequest): string {
  return `/search/query?${inheritanceSearchQuery(filters, page, limit, mode, validation).toString()}`;
}

function freshSearchResult(path: string): InheritanceSearchResult | undefined {
  const entry = searchResults.get(path);
  if (entry && entry.expiresAt > Date.now()) return entry.result;

  searchResults.delete(path);
  return undefined;
}

function rememberSearchResult(path: string, result: InheritanceSearchResult): void {
  searchResults.delete(path);
  searchResults.set(path, { result, expiresAt: Date.now() + SEARCH_RESULT_TTL_MS });
  for (const oldest of searchResults.keys()) {
    if (searchResults.size <= MAX_CACHED_SEARCHES) break;
    searchResults.delete(oldest);
  }
}

async function requestSearch(path: string, signal?: AbortSignal): Promise<InheritanceSearchResult> {
  const payload = await appHttp.request<ApiInheritanceSearchResult>(path, { signal });
  const result = normalizeInheritanceSearch(payload);
  rememberSearchResult(path, result);
  return result;
}

/** Waits for a shared request, but lets this caller stop waiting without cancelling it for others. */
function untilAborted<T>(shared: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return shared;
  if (signal.aborted) return Promise.reject(signal.reason);

  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    shared.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

export const inheritanceRepository = {
  /** A fresh result for this exact request, read synchronously so a return to Database can render at once. */
  cachedSearch(request: InheritanceSearchRequest): InheritanceSearchResult | undefined {
    return freshSearchResult(searchPath(request));
  },
  search(
    request: InheritanceSearchRequest,
    signal?: AbortSignal
  ): Promise<InheritanceSearchResult> {
    const path = searchPath(request);
    const cached = freshSearchResult(path);
    if (cached) return Promise.resolve(cached);

    const preloaded = preloadedSearches.get(path);
    if (preloaded) return untilAborted(preloaded, signal);

    return requestSearch(path, signal);
  },
  /** Starts the page's first search ahead of navigation, shared with the page's own request. */
  preloadSearch(request: InheritanceSearchRequest): Promise<InheritanceSearchResult> {
    const path = searchPath(request);
    const cached = freshSearchResult(path);
    if (cached) return Promise.resolve(cached);

    const pending = preloadedSearches.get(path);
    if (pending) return pending;

    const preload = requestSearch(path).finally(() => preloadedSearches.delete(path));
    preloadedSearches.set(path, preload);
    return preload;
  },
  async submitTrainer(trainerId: string): Promise<void> {
    await appHttp.request('/api/tasks/submit', { method: 'POST', body: { trainer_id: trainerId } });
  },
  async reportUnavailable(trainerId: string): Promise<void> {
    await appHttp.request(`/api/tasks/report-unavailable/${encodeURIComponent(trainerId)}`, {
      method: 'POST',
      body: {}
    });

    for (const [path, { result }] of searchResults) {
      if (result.records.some((record) => record.accountId === trainerId))
        searchResults.delete(path);
    }
  },
  async bookmarks(): Promise<InheritanceRecord[]> {
    return normalizeBookmarks(await appHttp.request<BookmarkPayload[]>('/api/auth/bookmarks'));
  },
  async addBookmark(accountId: string, context: BookmarkSnapshotContext): Promise<void> {
    await appHttp.request(`/api/auth/bookmarks/${encodeURIComponent(accountId)}`, {
      method: 'POST',
      body: { ...context }
    });
  },
  async removeBookmark(accountId: string): Promise<void> {
    await appHttp.request(`/api/auth/bookmarks/${encodeURIComponent(accountId)}`, {
      method: 'DELETE'
    });
  },
  async bulkDeleteBookmarks(
    payload: { accountIds: string[] } | { all: true }
  ): Promise<{ status: string; removed_count: number }> {
    return appHttp.request('/api/auth/bookmarks/bulk-delete', {
      method: 'POST',
      body: 'all' in payload ? { all: true } : { account_ids: payload.accountIds }
    });
  },
  async trackBorrowCopy(
    trainerId: string,
    context: BorrowInteractionContext
  ): Promise<BorrowInteractionResponse> {
    return appHttp.request(`/api/borrow/${encodeURIComponent(trainerId)}/copy`, {
      method: 'POST',
      body: { ...context }
    });
  },
  async trackBorrowViews(
    views: Array<BorrowInteractionContext & { trainer_id: string }>
  ): Promise<void> {
    if (views.length)
      await appHttp.request('/api/borrow/views', { method: 'POST', body: { views } });
  }
};
