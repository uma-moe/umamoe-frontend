import type { RankingQuery, RankingTab } from '@/pages/clubs/community-types';

export const months = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
].map((label, index) => ({ value: String(index + 1), label }));

export const pageSizeOptions = [20, 50, 100].map((value) => ({
  value: String(value),
  label: String(value)
}));

export function rankingYears(today: Date) {
  return Array.from({ length: today.getFullYear() - 2020 }, (_, index) => ({
    value: String(2021 + index),
    label: String(2021 + index)
  }));
}

export interface RankingsRouteState {
  tab: RankingTab;
  page: number;
  pageSize: string;
  search: string;
  month: string;
  year: string;
  alltimeSort: string;
  gainsSort: string;
  umaSort: string;
  cardId?: number;
}

const rankingTabs: RankingTab[] = ['monthly', 'alltime', 'gains', 'umas'];
const alltimeSortOptions = ['total_fans', 'total_gain', 'avg_day', 'avg_week', 'avg_month'];
const gainsSortOptions = ['gain_3d', 'gain_7d', 'gain_30d'];

/** Without a picked outfit, each trainer is ranked by their best uma of the chosen value. */
export const umaSortOptions = [
  { value: 'rating', label: 'Rating' },
  { value: 'effective_sp', label: 'Effective SP' },
  { value: 'speed', label: 'Speed' },
  { value: 'stamina', label: 'Stamina' },
  { value: 'power', label: 'Power' },
  { value: 'guts', label: 'Guts' },
  { value: 'wit', label: 'Wit' }
];

export function readRankingsRouteState(search: string, today = new Date()): RankingsRouteState {
  const query = new URLSearchParams(search);
  const years = rankingYears(today);
  const tab = rankingTabs.find((candidate) => candidate === query.get('tab')) ?? 'monthly';

  const page = Math.max(1, Number(query.get('page') ?? 0) + 1);
  const pageSize = pageSizeOptions.some((option) => option.value === query.get('pageSize'))
    ? query.get('pageSize')!
    : '100';

  const text = query.get('query') ?? '';
  const requestedMonth = Number(query.get('month'));
  const month =
    requestedMonth >= 1 && requestedMonth <= 12
      ? String(requestedMonth)
      : String(today.getMonth() + 1);

  const requestedYear = Number(query.get('year'));
  const year = years.some((option) => Number(option.value) === requestedYear)
    ? String(requestedYear)
    : String(today.getFullYear());

  const requestedSort = query.get('sortBy');
  const alltimeSort =
    requestedSort && alltimeSortOptions.includes(requestedSort) ? requestedSort : 'avg_month';

  const gainsSort =
    requestedSort && gainsSortOptions.includes(requestedSort) ? requestedSort : 'gain_30d';

  const umaSort =
    umaSortOptions.find((option) => option.value === requestedSort)?.value ?? 'rating';

  const requestedCardId = Number(query.get('uma'));
  const cardId =
    Number.isSafeInteger(requestedCardId) && requestedCardId > 0 ? requestedCardId : undefined;

  return {
    tab,
    page,
    pageSize,
    search: text,
    month,
    year,
    alltimeSort,
    gainsSort,
    umaSort,
    cardId
  };
}

export function rankingQueryFromState(state: RankingsRouteState): RankingQuery {
  const query = {
    tab: state.tab,
    page: state.page - 1,
    pageSize: Number(state.pageSize),
    query: state.search || undefined
  };

  switch (state.tab) {
    case 'monthly':
      return { ...query, month: Number(state.month), year: Number(state.year) };
    case 'alltime':
      return { ...query, sortBy: state.alltimeSort };
    case 'gains':
      return { ...query, sortBy: state.gainsSort };
    case 'umas':
      return { ...query, sortBy: state.umaSort, cardId: state.cardId };
    default: {
      const unknownTab: never = state.tab;
      throw new Error(`Unknown ranking tab ${String(unknownTab)}`);
    }
  }
}

export function rankingQueryFromSearch(search: string, today = new Date()): RankingQuery {
  return rankingQueryFromState(readRankingsRouteState(search, today));
}
