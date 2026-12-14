import { loadTrainingCatalog } from '@/lib/game-data/training-catalog';
import { appHttp } from '@/services/http/app-http';
import {
  companionRepository,
  type TrainingRunDetail
} from '@/pages/companion/companion-repository';
import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
import { analyzeTrainingRun, supportCardTypeToIndex } from '../training-analysis';
import { ownerRunPath, sharedRunPath, buildDetailFromShared } from '../run-links';

export type LogSource = { kind: 'public' } | { kind: 'owner'; account: string };
export type LogTarget =
  | { kind: 'shared'; share: string }
  | { kind: 'owner'; account: string; run: string }
  | { kind: 'example'; variant: 'a' | 'b' | 'gm' };
export interface LogFilter {
  card?: string;
  scenario?: string;
  support?: string;
  region?: string;
  trainer?: string;
  offset: number;
  best: boolean;
}

export const pageSize = 25;

export function logKey(target: LogTarget) {
  if (target.kind === 'example') return 'example.' + target.variant;
  if (target.kind === 'shared') return 'public.' + target.share;
  return 'mine.' + target.account + '.' + target.run;
}

export function comparisonPath(a?: string, b?: string) {
  const search = new URLSearchParams();
  if (a) search.set('a', a);
  if (b) search.set('b', b);
  return search.size ? '/training?' + search.toString() : '/training';
}

export function parseLogKey(key: string): LogTarget | null {
  if (key === 'example.gm') return { kind: 'example', variant: 'gm' };
  if (key === 'example.a' || key === 'example.b')
    return { kind: 'example', variant: key === 'example.a' ? 'a' : 'b' };
  const shared = /^public\.([a-zA-Z0-9_-]{1,64})$/.exec(key);
  if (shared?.[1]) return { kind: 'shared', share: shared[1] };
  const mine = /^mine\.(\d{1,20})\.([a-zA-Z0-9_-]{1,64})$/.exec(key);
  if (mine?.[1] && mine[2]) return { kind: 'owner', account: mine[1], run: mine[2] };
  return null;
}

function count(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
    throw new Error('Invalid run summary');
  return value;
}

function finalStats(raw: unknown) {
  if (!raw || typeof raw !== 'object') return null;

  const values = new Map<string, unknown>(Object.entries(raw));
  const stats = Array.isArray(raw)
    ? raw.slice(0, 5)
    : [
        values.get('speed'),
        values.get('stamina'),
        values.get('power'),
        values.get('guts'),
        values.get('wit') ?? values.get('wiz')
      ];
  if (stats.length !== 5 || !stats.every(Number.isSafeInteger)) return null;

  return stats.map(count);
}

function deckCards(raw: unknown) {
  if (!Array.isArray(raw)) return [];

  const cards: { id: number; lb: number | null }[] = [];
  for (const entry of raw.slice(0, 6)) {
    if (typeof entry === 'number' && entry > 0 && Number.isSafeInteger(entry)) {
      cards.push({ id: entry, lb: null });
      continue;
    }

    if (!entry || typeof entry !== 'object') continue;
    const data = new Map<string, unknown>(Object.entries(entry));
    const id = data.get('support_card_id') ?? data.get('card_id') ?? data.get('id');
    const lb = data.get('limit_break_count') ?? data.get('limit_break') ?? data.get('lb');
    if (typeof id !== 'number' || id <= 0 || !Number.isSafeInteger(id)) continue;

    cards.push({
      id,
      lb: typeof lb === 'number' && Number.isInteger(lb) && lb >= 0 && lb <= 4 ? lb : null
    });
  }
  return cards;
}

function summary(record: unknown, source: LogSource) {
  if (
    typeof record !== 'object' ||
    !record ||
    !('reference' in record) ||
    typeof record.reference !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,64}$/.test(record.reference)
  )
    throw new Error('Invalid log reference');
  const ref = record.reference;
  const target: LogTarget =
    source.kind === 'public'
      ? { kind: 'shared', share: ref }
      : { kind: 'owner', account: source.account, run: ref };
  const fields = new Map<string, unknown>(Object.entries(record));
  const card = fields.get('card_id');
  const name = fields.get('name');
  const score = fields.get('rank_score');
  const date = fields.get('completed_at');
  const region = fields.get('region');
  return {
    key: logKey(target),
    stats: finalStats(fields.get('final_stats')),
    deck: deckCards(fields.get('deck')),
    fallback: card == null ? 'Unknown trainee' : 'Trainee #' + count(card),
    href: source.kind === 'owner' ? ownerRunPath(source.account, ref) : sharedRunPath(ref),
    name: typeof name === 'string' && name.trim() ? name : null,
    card: card == null ? null : count(card),
    scenario: count(fields.get('scenario_id')),
    turns: count(fields.get('turn_count')),
    score: score == null ? null : count(score),
    region: typeof region === 'string' ? region.toUpperCase() : '-',
    date: typeof date === 'string' ? date : null
  };
}

export type RunSummary = Omit<ReturnType<typeof summary>, 'href'> & { href: string | null };

export function describeRun(log: Log): RunSummary {
  const { report, run } = log;
  let name = run.redact_trainer ? null : report.playerLabel;
  if (log.key === 'example.gm') name = 'Grandmasters example';
  else if (log.example) name = log.key === 'example.a' ? 'Example 1' : 'Example 2';

  return {
    key: log.key,
    href: log.path,
    name,
    card: report.cardId,
    scenario: report.scenarioId,
    turns: run.turn_count,
    score: run.rank_score,
    region: run.region.toUpperCase(),
    date: run.completed_at,
    stats: log.stats,
    deck: log.deck,
    fallback: log.example ? 'Grass Wonder' : 'Trainee #' + report.cardId
  };
}

export async function listLogs(source: LogSource, filter: LogFilter, signal: AbortSignal) {
  const suffix = source.kind === 'owner' ? '/' + encodeURIComponent(source.account) : '';
  const data = await appHttp.request<unknown>('/api/v4/companion/training-logs' + suffix, {
    query: { ...filter },
    signal
  });
  if (!Array.isArray(data)) throw new Error('Invalid log list');
  return data.map((row) => summary(row, source));
}

export async function loadCatalog() {
  const [trainees, support, abilities, training] = await Promise.allSettled([
    loadCharacters(),
    loadSupportCards(),
    loadSkills(),
    loadTrainingCatalog()
  ]);

  const characters =
    trainees.status === 'fulfilled' ? trainees.value : new Map<number, CharacterData>();
  const cards = support.status === 'fulfilled' ? support.value : [];
  const skills = abilities.status === 'fulfilled' ? abilities.value : new Map<number, SkillData>();
  const incomplete = [trainees, support, abilities, training].some(
    (result) => result.status === 'rejected'
  );

  return {
    characters,
    skills,
    incomplete,
    training: training.status === 'fulfilled' ? training.value : undefined,
    supports: new Map(cards.map((c) => [Number(c.id), c])),
    types: new Map(cards.map((c) => [Number(c.id), supportCardTypeToIndex(c.type)]))
  };
}

export type Catalog = Awaited<ReturnType<typeof loadCatalog>>;

async function getDetail(
  target: LogTarget,
  verified: readonly string[],
  training: Catalog['training']
): Promise<TrainingRunDetail> {
  if (target.kind === 'example') {
    const { exampleRun } = await import('./example');
    return exampleRun(target.variant, training?.global);
  }
  if (target.kind === 'owner') {
    if (!verified.includes(target.account)) throw new Error('Private training log');
    return companionRepository.getRunDetail(target.account, target.run, true);
  }
  return buildDetailFromShared(await companionRepository.getPublicRunShare(target.share, true));
}

export async function loadLog(key: string, verified: readonly string[], catalog: Catalog) {
  const target = parseLogKey(key);
  if (!target) throw new Error('Invalid log reference');
  const run = await getDetail(target, verified, catalog.training);
  const report = analyzeTrainingRun(run, null, catalog.types, catalog.training);
  const publicLog = target.kind === 'shared' && run.visibility === 'public';
  let path: string | null = null;
  if (target.kind === 'example') path = '/training?report=' + key;
  if (target.kind === 'owner') path = ownerRunPath(target.account, target.run);
  if (target.kind === 'shared') path = sharedRunPath(target.share);
  const stats = finalStats(run.final_stats);
  const deck = deckCards(run.deck);
  return { key, report, run, path, publicLog, stats, deck, example: target.kind === 'example' };
}

export type Log = Awaited<ReturnType<typeof loadLog>>;
