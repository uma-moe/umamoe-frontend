import { readTraineeLevel } from '@/lib/game-data/cards/trainee-upgrades';
import { companionRepository } from '@/pages/companion/companion-repository';
import { fields } from '@/pages/profile/records/records-data';
import { completion } from '../../logs/completion';
import type { SkillData } from '@/lib/game-data/skills/skills';
import { finalStats, logKey, parseLogKey } from '../../logs/log-repository';
import { effectiveSp, finalSkillIds } from '../effective-sp';
import { statNames } from '../../logs/compare';
import type { BuildMetric } from '../benchmarks';
import { ownerRunPath } from '../../run-links';

export interface FinalBuild {
  finalStats: number[] | null;
  stats: number | null;
}

export interface RecentRun extends FinalBuild {
  potentialLevel?: number;
  key: string;
  card: number;
  scenario: number;
  region: 'global' | 'jp';
  mode: 'manual' | 'independent';
  rating: number;
  hasTurns: boolean;
  day: string | null;
  href: string;
}

function recordedStats(raw: unknown): FinalBuild {
  const values = finalStats(raw);
  return { finalStats: values, stats: values?.reduce((sum, value) => sum + value, 0) ?? null };
}

export function linkedBuild(state: unknown) {
  if (!fields(state)) return null;

  const values = state.finalStats;
  if (
    values != null &&
    (!Array.isArray(values) ||
      values.length !== 5 ||
      !values.every((v) => Number.isSafeInteger(v) && v >= 0))
  )
    return null;

  const sp = state.effectiveSp;
  if (sp != null && (typeof sp !== 'number' || !Number.isSafeInteger(sp) || sp < 0)) return null;
  if (values == null && sp == null) return null;

  return { ...recordedStats(values), sp: sp ?? null };
}

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function readRun(account: string, row: unknown) {
  if (!fields(row) || row.account_id !== account || row.status !== 'completed') return null;
  if (typeof row.run_id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(row.run_id)) return null;
  if (!positive(row.card_id) || !positive(row.scenario_id) || !positive(row.rank_score))
    return null;
  if (row.run_mode !== 'manual' && row.run_mode !== 'independent') return null;
  if (row.region !== 'global' && row.region !== 'jp') return null;

  const date = completion(typeof row.completed_at === 'string' ? row.completed_at : null);
  const run: RecentRun = {
    key: logKey({ kind: 'owner', account, run: row.run_id }),
    card: row.card_id,
    potentialLevel: fields(row.summary_metrics)
      ? readTraineeLevel(row.summary_metrics.talent_level)
      : undefined,
    scenario: row.scenario_id,
    region: row.region,
    mode: row.run_mode,
    rating: row.rank_score,
    hasTurns: row.has_turn_log === true,
    ...recordedStats(row.final_stats),
    day: date?.day ?? null,
    href: ownerRunPath(account, row.run_id)
  };

  return { run, completed: date ? Date.parse(date.dateTime) : -Infinity };
}

export function buildValue(run: FinalBuild, measure: BuildMetric, sp: number | null) {
  if (measure === 'Effective SP') return sp;
  if (measure === 'Total stats') return run.stats;

  return run.finalStats?.[statNames.indexOf(measure)] ?? null;
}

export type RunSp =
  { status: 'loading' | 'unavailable' } | { status: 'ready'; value: number | null };

export async function loadRunSp(run: RecentRun, skills: ReadonlyMap<number, SkillData>) {
  const target = parseLogKey(run.key);
  if (target?.kind !== 'owner') return null;

  // Only the detail route verifies the final skill list against the saved veteran.
  const detail = await companionRepository.getRunDetail(target.account, target.run);
  if (detail.account_id !== target.account || detail.run_id !== target.run) return null;

  return effectiveSp(skills, finalSkillIds(detail.summary_metrics?.final_skill_ids));
}

export async function loadRecentRuns(accounts: readonly string[]) {
  const sources = await Promise.allSettled(
    [...new Set(accounts)].map(async (account) => {
      const rows = await companionRepository.listRuns(account, { status: 'completed', limit: 25 });
      if (!Array.isArray(rows)) throw new Error('Invalid run history');

      return rows.map((row) => readRun(account, row)).filter((row) => row !== null);
    })
  );

  const completed = sources.flatMap((source) =>
    source.status === 'fulfilled' ? source.value : []
  );
  completed.sort((a, b) => b.completed - a.completed);

  return {
    runs: completed.map((entry) => entry.run),
    failed: sources.some((source) => source.status === 'rejected')
  };
}
