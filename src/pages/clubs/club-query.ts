import type { ClubQuery } from './community-types';

export const clubSortOptions = [
  { value: 'rank', label: 'Rank' },
  { value: 'fans', label: 'Total fans' },
  { value: 'daily', label: 'Daily gain' },
  { value: 'name', label: 'Name' },
  { value: 'members', label: 'Members' }
];

export const clubPageSizeOptions = [20, 50, 100].map((value) => ({
  value: String(value),
  label: String(value)
}));

export interface ClubsRouteState {
  page: number;
  pageSize: string;
  search: string;
  searchKey: 'query' | 'name';
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  joinStyle: 'all' | 'open' | 'approval' | 'closed';
  openSpots: boolean;
  policy: string;
}

export function readClubsRouteState(search: string): ClubsRouteState {
  const query = new URLSearchParams(search);
  const requestedPage = Number(query.get('page') ?? 0);
  const page = Number.isSafeInteger(requestedPage) && requestedPage >= 0 ? requestedPage + 1 : 1;
  const pageSize = clubPageSizeOptions.some((option) => option.value === query.get('pageSize'))
    ? query.get('pageSize')!
    : '100';

  const text = query.get('query') || query.get('name') || '';
  const searchKey: 'query' | 'name' = !query.get('query') && query.get('name') ? 'name' : 'query';
  const requestedSort = query.get('sortBy');
  const sortBy =
    requestedSort && clubSortOptions.some((option) => option.value === requestedSort)
      ? requestedSort
      : 'rank';

  const sortOrder: 'asc' | 'desc' = query.get('sortOrder') === 'desc' ? 'desc' : 'asc';
  const requestedJoin = query.get('joinStyle');
  const joinStyle =
    requestedJoin === 'open' || requestedJoin === 'approval' || requestedJoin === 'closed'
      ? requestedJoin
      : 'all';

  const openSpots = query.get('hasSpots') === 'true';
  const policy = /^\d+$/.test(query.get('policy') ?? '') ? query.get('policy')! : 'all';

  return {
    page,
    pageSize,
    search: text,
    searchKey,
    sortBy,
    sortOrder,
    joinStyle,
    openSpots,
    policy
  };
}

export function clubsQueryFromSearch(search: string): ClubQuery {
  const state = readClubsRouteState(search);
  return {
    page: state.page - 1,
    pageSize: Number(state.pageSize),
    query: state.searchKey === 'query' ? state.search || undefined : undefined,
    name: state.searchKey === 'name' ? state.search || undefined : undefined,
    sortBy: state.sortBy,
    sortOrder: state.sortOrder
  };
}

export function clubDefaultPeriod(now = Date.now()): { year: number; month: number } {
  const jst = new Date(now + 9 * 60 * 60 * 1000);
  jst.setUTCDate(jst.getUTCDate() - 1);
  return {
    year: jst.getUTCFullYear(),
    month: jst.getUTCMonth() + 1
  };
}
