import { appHttp } from '@/services/http/app-http';

export const pageSize = 50;

function count(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid ranking value.');
  return value;
}

function readEntry(value: unknown) {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error('Invalid ranking entry.');
  const fields = new Map<string, unknown>(Object.entries(value));
  const id = fields.get('account_id');
  const account = typeof id === 'string' && /^\d+$/.test(id) ? id : null;
  const name = fields.get('name');
  const share = fields.get('share_id');
  const card = fields.get('card_id');
  const scenario = fields.get('scenario_id');
  const titles = fields.get('titles');
  const trophies = fields.get('trophies');

  return {
    rank: count(fields.get('position')),
    total: count(fields.get('total')),
    score: count(fields.get('score')),
    account,
    name: account && typeof name === 'string' && name.trim() ? name : null,
    share: account && typeof share === 'string' && share ? share : null,
    fullLog: fields.get('full_log') === true,
    card: card == null ? null : count(card),
    scenario: scenario == null ? null : count(scenario),
    titles: titles == null ? null : count(titles),
    trophies: trophies == null ? null : count(trophies)
  };
}

export interface BoardFilter {
  board: string;
  region?: string;
  scenario?: string;
  independent?: boolean;
  card?: string;
  offset: number;
}

export async function fetchStandings(filter: BoardFilter) {
  const result = await appHttp.request<unknown>('/api/v4/companion/rankings', {
    query: { ...filter }
  });
  if (!Array.isArray(result)) throw new Error('Invalid rankings.');
  return result.map(readEntry);
}
