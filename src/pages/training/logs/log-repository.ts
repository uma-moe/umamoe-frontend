import { trainerDisplayName } from '@/lib/profile/trainer-name';
import { readTraineeLevel } from '@/lib/game-data/cards/trainee-upgrades';
import { loadTrainingCatalog } from '@/lib/game-data/training-catalog';
import { appHttp } from '@/services/http/app-http';
import {
  companionRepository,
  type TrainingRunDetail
} from '@/pages/companion/companion-repository';
import { loadCharacters, type CharacterData } from '@/lib/game-data/characters';
import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
import { loadSkills, type SkillData } from '@/lib/game-data/skills/skills';
import {
  analyzeTrainingRun,
  extractDeckWithLimitBreaks,
  supportCardTypeToIndex
} from '../training-analysis';
import type { ShareableRun } from '../run-sharing';
import type { DeckCardSlot } from '../training-types';
import { careerSkills, finalSkillIds } from '../report/effective-sp';
import { ownerRunPath, sharedRunPath, buildDetailFromShared } from '../run-links';
import { readStoredLogScore, storedLogScoreFromRow } from './log-score-state';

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

export function finalStats(raw: unknown) {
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

function deckCards(slots: readonly DeckCardSlot[]) {
  return slots.slice(0, 6).map((slot) => ({
    id: slot.card_id,
    lb: slot.assumedLimitBreak ? null : slot.limit_break
  }));
}

function runCompletion(
  status: unknown,
  date: unknown
): {
  date: string | null;
  unfinished?: 'in_progress' | 'abandoned';
} {
  if (status === 'in_progress' || status === 'abandoned') {
    return { date: null, unfinished: status };
  }

  return { date: typeof date === 'string' ? date : null };
}

export function readLogBuild(fields: ReadonlyMap<string, unknown>, includeFullBuild = true) {
  return {
    potentialLevel: includeFullBuild ? readTraineeLevel(fields.get('talent_level')) : undefined,
    skillIds: includeFullBuild ? finalSkillIds(fields.get('final_skill_ids')) : null,
    stats: finalStats(fields.get('final_stats')),
    deck: deckCards(extractDeckWithLimitBreaks(fields.get('deck'), fields.get('summary_metrics')))
  };
}

export function traineeFallback(card: number | null) {
  return card === null ? 'Unknown trainee' : 'Trainee #' + card;
}

function ownerSharing(
  fields: ReadonlyMap<string, unknown>,
  target: Extract<LogTarget, { kind: 'owner' }>
): ShareableRun | undefined {
  const visibility = fields.get('visibility');
  const scope = fields.get('share_scope');
  const redact = fields.get('redact_trainer');
  const share = fields.get('share_id') ?? null;
  const mode = fields.get('run_mode');
  const status = fields.get('status') ?? 'completed';
  const hasLog = fields.get('has_turn_log');

  if (visibility !== 'private' && visibility !== 'unlisted' && visibility !== 'public') return;
  if (scope !== 'summary_only' && scope !== 'full_replay') return;
  if (typeof redact !== 'boolean' || typeof status !== 'string') return;
  if (mode !== 'manual' && mode !== 'independent') return;
  if (typeof hasLog !== 'boolean') return;
  if (share !== null && (typeof share !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(share))) return;

  return {
    run_id: target.run,
    account_id: target.account,
    visibility,
    share_id: visibility === 'private' ? null : share,
    share_scope: scope,
    redact_trainer: redact,
    status,
    run_mode: mode,
    has_turn_log: hasLog,
    turn_count: count(fields.get('turn_count'))
  };
}

export function summarizeLog(record: unknown, source: LogSource) {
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
  const cardId = fields.get('card_id');
  const card = cardId == null ? null : count(cardId);
  const name = fields.get('name');
  const score = fields.get('rank_score');
  const hasTurnLog = fields.get('has_turn_log');
  const region = fields.get('region');
  const account = fields.get('account_id');
  const redacted = source.kind === 'public' && fields.get('redact_trainer') === true;
  const identified = source.kind === 'public' && !redacted;
  const trainerAccount =
    identified && typeof account === 'string' && /^\d{1,20}$/.test(account) ? account : undefined;
  const sharing = target.kind === 'owner' ? ownerSharing(fields, target) : undefined;
  const playerName =
    source.kind === 'owner'
      ? 'You'
      : trainerDisplayName(typeof name === 'string' ? name : null, trainerAccount, '');

  return {
    ...(trainerAccount && { trainerAccount }),
    ...(sharing && { sharing }),
    key: logKey(target),
    ...readLogBuild(fields),
    fallback: traineeFallback(card),
    href: source.kind === 'owner' ? ownerRunPath(source.account, ref) : sharedRunPath(ref),
    name: redacted ? null : playerName || null,
    card,
    scenario: count(fields.get('scenario_id')),
    turns: count(fields.get('turn_count')),
    hasTurnLog: typeof hasTurnLog === 'boolean' ? hasTurnLog : null,
    score: score == null ? null : count(score),
    ...readStoredLogScore(fields),
    region: typeof region === 'string' ? region.toUpperCase() : '-',
    ...runCompletion(fields.get('status'), fields.get('completed_at'))
  };
}

export type RunSummary = Omit<ReturnType<typeof summarizeLog>, 'href' | 'turns'> & {
  href: string | null;
  turns: number | null;
  ranking?: { rank: number; total: number; analytics: string | null };
};

export function describeRun(log: Log): RunSummary {
  const { report, run } = log;
  let name = run.redact_trainer ? null : report.playerLabel;
  if (log.key.startsWith('mine.')) name = 'You';
  else if (log.key === 'example.gm') name = 'Grandmasters example';
  else if (log.example) name = log.key === 'example.a' ? 'Example 1' : 'Example 2';

  return {
    key: log.key,
    href: log.path,
    name,
    card: report.cardId,
    potentialLevel: report.potentialLevel,
    scenario: report.scenarioId,
    turns: run.turn_count,
    hasTurnLog: run.has_turn_log,
    score: run.rank_score,
    ...storedLogScoreFromRow(run),
    region: run.region.toUpperCase(),
    ...runCompletion(run.status, run.completed_at),
    skillIds: log.buildSkills.map((skill) => skill.skillId),
    stats: log.stats,
    deck: log.deck,
    fallback: log.example ? 'Grass Wonder' : 'Trainee #' + report.cardId
  };
}

export async function listLogs(source: LogSource, filter: LogFilter, signal: AbortSignal) {
  const suffix = source.kind === 'owner' ? '/' + encodeURIComponent(source.account) : '';
  const data = await appHttp.request<unknown>('/api/v4/companion/training-logs' + suffix, {
    cache: 'no-store',
    query: { ...filter },
    signal
  });
  if (!Array.isArray(data)) throw new Error('Invalid log list');
  return data.map((row) => summarizeLog(row, source));
}

export async function listTrainerRuns(
  accountId: string,
  offset: number,
  signal: AbortSignal
): Promise<RunSummary[]> {
  if (!/^\d{1,20}$/.test(accountId)) throw new Error('Invalid trainer account');

  const data = await appHttp.request<unknown>(
    '/api/v4/companion/training-logs/public/' + encodeURIComponent(accountId),
    {
      cache: 'no-store',
      query: { offset },
      signal
    }
  );
  if (!Array.isArray(data)) throw new Error('Invalid public run list');

  return data.map((record) => {
    const row = summarizeLog(record, { kind: 'public' });
    if (row.trainerAccount !== accountId || row.hasTurnLog === null)
      throw new Error('Invalid public run');

    return row;
  });
}

export async function loadRunDirectory() {
  const [characters, supports, abilities] = await Promise.allSettled([
    loadCharacters(),
    loadSupportCards(),
    loadSkills()
  ]);
  const rows = supports.status === 'fulfilled' ? supports.value : [];

  return {
    characters:
      characters.status === 'fulfilled' ? characters.value : new Map<number, CharacterData>(),
    skills: abilities.status === 'fulfilled' ? abilities.value : new Map<number, SkillData>(),
    supports: new Map(rows.map((card) => [Number(card.id), card])),
    incomplete:
      characters.status === 'rejected' ||
      supports.status === 'rejected' ||
      abilities.status === 'rejected'
  };
}

export async function loadCatalog() {
  const [directory, training] = await Promise.all([
    loadRunDirectory(),
    loadTrainingCatalog().catch(() => undefined)
  ]);
  const types = new Map<number, number>();
  for (const [id, card] of directory.supports) types.set(id, supportCardTypeToIndex(card.type));

  return {
    ...directory,
    types,
    incomplete: directory.incomplete || training === undefined,
    training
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
  const deck = deckCards(report.deck);
  const buildSkills = careerSkills(
    finalSkillIds(run.summary_metrics?.final_skill_ids),
    report.learnedSkills
  );

  return {
    key,
    report,
    run,
    path,
    publicLog,
    stats,
    deck,
    buildSkills,
    example: target.kind === 'example'
  };
}

export type Log = Awaited<ReturnType<typeof loadLog>>;
