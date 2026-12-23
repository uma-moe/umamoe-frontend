import type { TrainingRunRow } from '@/pages/companion/companion-repository';
import { appHttp } from '@/services/http/app-http';
import { asRec, extractRawTurnList } from '../../training-analysis';
import { itemNames, programNames, raceRewards } from './rewards';

export const sourceNames = {
  races: 'Career races',
  career_finish: 'Career finish',
  team_trials: 'Team Trials',
  daily_race: 'Daily races',
  jobs: 'Jobs'
};
export type RewardSource = keyof typeof sourceNames;
type Items = ReadonlyMap<number, number>;
type Receipt = { time: string; items: Items };
export type Payout = Receipt & {
  source: Exclude<RewardSource, 'races'>;
  veteran: number | null;
};
export type RaceReceipt = Receipt & {
  source: 'races';
  runId: string;
  turn: number;
  name: string;
  chances: Items;
};
export type RewardResult = RaceReceipt | Payout;

function positive(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
}

export function itemLabel(id: number) {
  const name = itemNames[id];
  return name && name !== 'Unused' ? name : 'Item ' + id;
}

function readPayout(value: unknown, region: string): Payout[] {
  const row = asRec(value);
  const source = row?.source;
  if (
    !row ||
    row.region !== region ||
    (source !== 'team_trials' &&
      source !== 'career_finish' &&
      source !== 'daily_race' &&
      source !== 'jobs')
  )
    throw Error('Unknown reward source');
  const time = row.observed_at;
  const veteran = row.trained_chara_id ?? null;
  if (
    typeof time !== 'string' ||
    !Number.isFinite(Date.parse(time)) ||
    (veteran !== null && (!positive(veteran) || source !== 'career_finish'))
  )
    throw Error('Invalid reward record');
  if (!Array.isArray(row.results) || !row.results.length || row.results.length > 100)
    throw Error('Missing reward results');
  return row.results.map((result: unknown) => {
    const record = asRec(result);
    if (!record) throw Error('Invalid reward items');
    const items = new Map<number, number>();
    for (const [key, amount] of Object.entries(record)) {
      const id = Number(key);
      if (!positive(id) || String(id) !== key || !positive(amount))
        throw Error('Invalid reward item');
      items.set(id, amount);
    }
    return { source, time, veteran, items };
  });
}

export async function playRewards(
  account: string,
  region: string,
  signal: AbortSignal,
  veteran?: number
) {
  const data = await appHttp.request<unknown>(
    '/api/v4/companion/play-rewards/' + encodeURIComponent(account),
    {
      signal,
      query: { region, trained_chara_id: veteran }
    }
  );
  if (!Array.isArray(data)) throw Error('Invalid reward history');
  const results = data.flatMap((row: unknown) => readPayout(row, region));
  if (veteran != null && results.some((r) => r.veteran !== veteran))
    throw Error('Unexpected veteran');
  return results;
}

function raceItems(raw: unknown) {
  if (!Array.isArray(raw)) return null;
  const items = new Map<number, number>();
  for (const entry of raw) {
    const item = asRec(entry);
    const id = item?.item_id;
    const qty = item?.item_num ?? item?.number;
    if (!positive(id) || !positive(qty)) return null;
    items.set(id, (items.get(id) ?? 0) + qty);
  }
  return items;
}

function raceChancesFor(name: string, rank: unknown, items: Items) {
  const chances = new Map<number, number>();
  const drops = raceRewards(name)?.drops ?? [];
  const eligible = drops.filter((drop) => !drop.win || !positive(rank) || rank === 1);
  for (const drop of eligible) {
    if (drop.bonuses.length || drop.percent >= 100 || drop.percent <= 0 || (drop.win && rank !== 1))
      continue;
    // A win bonus can award the very same item as a normal finish roll.
    if (eligible.some((other) => other !== drop && other.id === drop.id)) continue;
    if (items.has(drop.id) && items.get(drop.id) !== drop.amount) continue;
    chances.set(drop.id, drop.percent / 100);
  }
  return chances;
}

function raceChances(name: string, info: Record<string, unknown>, rank: unknown, items: Items) {
  const campaigns = info.campaign_id_array;
  if (
    info.race_reward_limit != null ||
    (campaigns != null && (!Array.isArray(campaigns) || campaigns.length))
  )
    return new Map<number, number>();

  return raceChancesFor(name, rank, items);
}

type RunIdentity = Pick<TrainingRunRow, 'run_id' | 'completed_at' | 'created_at' | 'region'>;

export function raceReceipts(run: RunIdentity, log: unknown) {
  const starts = new Map<number, number>();
  const receipts = new Map<number, RaceReceipt>();

  function read(packet: unknown, turnHint?: unknown) {
    const raw = asRec(packet);
    if (!raw) return;
    const data = asRec(raw.single_mode_load_common) ?? raw;
    const history = asRec(data.race_history);
    const info = asRec(data.race_reward_info);
    const start = asRec(data.race_start_info);
    const turn = history?.turn ?? info?.turn ?? turnHint ?? asRec(data.chara_info)?.turn;
    if (!positive(turn)) return;
    if (positive(start?.program_id)) starts.set(turn, start.program_id);
    if (!info) return;
    const items = raceItems(info.race_reward);
    if (!items) return;

    const program = history?.program_id ?? info.program_id ?? data.program_id ?? starts.get(turn);
    const known = run.region === 'global' && positive(program) ? programNames[program] : undefined;
    const existing = receipts.get(turn);
    if (existing && !known && existing.name !== 'Race') return;
    const name = known ?? 'Race';
    const rank = info.result_rank ?? history?.result_rank;
    receipts.set(turn, {
      source: 'races',
      runId: run.run_id,
      turn,
      name,
      time: run.completed_at ?? run.created_at,
      items,
      chances: raceChances(name, info, rank, items)
    });
  }

  function packet(value: unknown, turn?: unknown) {
    const row = asRec(value);
    if (!row) return;
    const response = asRec(row.response) ?? row;
    const data = asRec(response.data) ?? response;
    const history = asRec(data.progress_log_info)?.race_history_array;
    if (Array.isArray(history)) {
      for (const entry of history) read(entry);
    }
    read(data, turn);
  }

  packet(log);
  for (const entry of extractRawTurnList(log)) {
    const row = asRec(entry);
    if (!row) continue;
    const payload = asRec(row.payload) ?? row;
    const turn = row.turn ?? payload.turn;
    packet(payload, turn);
    packet(payload.home, turn);
    if (Array.isArray(payload.events)) {
      for (const event of payload.events) packet(event, turn);
    }
  }
  return [...receipts.values()].sort((a, b) => a.turn - b.turn);
}

export function compactRaceReceipts(run: RunIdentity, raw: unknown): RaceReceipt[] | null {
  if (!Array.isArray(raw)) return null;

  const receipts = new Map<number, RaceReceipt>();
  for (const entry of raw) {
    const row = asRec(entry);
    if (!row || !positive(row.turn)) return null;

    const rawItems = asRec(row.items);
    if (!rawItems) return null;

    const items = new Map<number, number>();
    for (const [key, amount] of Object.entries(rawItems)) {
      const id = Number(key);
      if (!positive(id) || String(id) !== key || !positive(amount)) return null;
      items.set(id, amount);
    }

    const program = row.program_id;
    const known = run.region === 'global' && positive(program) ? programNames[program] : undefined;
    const name = known ?? 'Race';
    const restricted = row.restricted === true;

    receipts.set(row.turn, {
      source: 'races',
      runId: run.run_id,
      turn: row.turn,
      name,
      time: run.completed_at ?? run.created_at,
      items,
      chances: restricted ? new Map<number, number>() : raceChancesFor(name, row.result_rank, items)
    });
  }

  return [...receipts.values()].sort((a, b) => a.turn - b.turn);
}
