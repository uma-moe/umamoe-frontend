import { trainerDisplayName } from '@/lib/profile/trainer-name';
import { awardBoard, type AwardBoard } from '@/routes/ranking-links';
import { appHttp } from '@/services/http/app-http';

export const pageSize = 50;

function count(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid ranking value.');

  return value;
}

function completedTrainees(raw: unknown) {
  if (raw == null) return [];
  if (!Array.isArray(raw)) throw new Error('Invalid Completionist list.');

  const ids = raw.map(count);
  if (ids.includes(0) || new Set(ids).size !== ids.length) {
    throw new Error('Invalid Completionist trainee.');
  }

  return ids;
}

export function readStanding(value: unknown) {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid ranking entry.');

  const fields = new Map<string, unknown>(Object.entries(value));
  const id = fields.get('account_id');
  const account = typeof id === 'string' && /^\d+$/.test(id) ? id : null;
  const rawName = fields.get('name');
  const name = typeof rawName === 'string' ? rawName : undefined;
  const rawShare = fields.get('share_id');
  const share =
    account && typeof rawShare === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(rawShare)
      ? rawShare
      : null;
  const card = fields.get('card_id');
  const scenario = fields.get('scenario_id');
  const titles = fields.get('titles');
  const trophies = fields.get('trophies');

  return {
    rank: count(fields.get('position')),
    total: count(fields.get('total')),
    score: count(fields.get('score')),
    account,
    name: account ? trainerDisplayName(name, account) : null,
    share,
    fullLog: share !== null && fields.get('full_log') === true,
    card: card == null ? null : count(card),
    scenario: scenario == null ? null : count(scenario),
    completed: account ? completedTrainees(fields.get('completionist_trainee_ids')) : [],
    titles: titles == null ? null : count(titles),
    trophies: trophies == null ? null : count(trophies)
  };
}

export type Standing = ReturnType<typeof readStanding>;

export function readStandings(result: unknown) {
  if (!Array.isArray(result)) throw new Error('Invalid rankings.');

  return result.map(readStanding);
}

export function scoreDifference(score: number, reference: number) {
  const difference = score - reference;
  return (difference > 0 ? '+' : '') + difference.toLocaleString('en-US');
}

function readId(value: string | null) {
  if (!value || !/^[1-9]\d*$/.test(value) || Number(value) > 0x7fff_ffff) return '';

  return value;
}

export function boardPage(value: unknown) {
  const page = Number(readId(String(value ?? '')));
  return page > 0 && (page - 1) * pageSize <= 0xffff_ffff ? page : 1;
}

export function readBoardFilters(search: string) {
  const values = new URLSearchParams(search);
  const category = awardBoard(values.get('category'));
  const region = values.get('region') === 'jp' ? 'jp' : 'global';

  return {
    category,
    region: values.get('region') === 'all' ? 'all' : region,
    support: readId(values.get('support')),
    order: values.get('order') === 'recent' ? 'recent' : 'best',
    mode: values.get('mode') === 'independent' ? 'independent' : 'manual',
    scenario: readId(values.get('scenario')),
    card: readId(values.get('card')),
    page: boardPage(values.get('page'))
  };
}

export type RunFilters = Pick<
  ReturnType<typeof readBoardFilters>,
  'region' | 'mode' | 'card' | 'scenario'
> & { support?: string; order?: string };

export function bestRunSearch(filters: RunFilters, page: number) {
  const params = new URLSearchParams({ view: 'best' });
  if (filters.region !== 'global') params.set('region', filters.region);
  if (filters.order === 'recent') params.set('order', 'recent');
  if (filters.support) params.set('support', filters.support);
  if (filters.mode === 'independent') params.set('mode', filters.mode);
  if (filters.card) params.set('card', filters.card);
  if (filters.scenario) params.set('scenario', filters.scenario);
  if (page > 1) params.set('page', String(page));

  return params.toString();
}

export function trainingLink(filters: RunFilters, view: 'runs' | 'statistics', rating?: number) {
  const params = new URLSearchParams();
  if (view === 'statistics') {
    params.set('view', 'statistics');
    params.set('mode', filters.mode);
  }

  if (filters.card) {
    params.set('card', filters.card);
  }

  if (filters.scenario) params.set('scenario', filters.scenario);
  params.set('region', filters.region);

  if (view === 'statistics' && rating != null) params.set('rating', String(rating));

  return '/training?' + params.toString();
}

export type BoardFilter =
  | { board: AwardBoard }
  | {
      board: 'runs';
      region: string;
      scenario?: string;
      independent: boolean;
      card?: string;
      trainer?: string;
      support?: string;
      newest?: boolean;
    };

export async function boardRows(
  filter: BoardFilter,
  page: number,
  signal: AbortSignal
): Promise<unknown[]> {
  const result = await appHttp.request<unknown>('/api/v4/companion/rankings', {
    query: { ...filter, offset: (page - 1) * pageSize },
    signal
  });

  if (!Array.isArray(result)) throw new Error('Invalid rankings.');

  return result;
}

export async function fetchStandings(filter: BoardFilter, page: number, signal: AbortSignal) {
  const rows = await boardRows(filter, page, signal);
  return rows.map(readStanding);
}
