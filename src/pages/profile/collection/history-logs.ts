import {
  compactRaceReceipts,
  raceReceipts,
  type RaceReceipt
} from '@/pages/training/report/rewards/receipts';
import { appHttp } from '@/services/http/app-http';
import type { TrainingRunRow } from '@/pages/companion/companion-repository';
import { collectionPath, type CollectionViewer } from './collection-access';
import { loadCatalog, summarizeLog } from '@/pages/training/logs/log-repository';
import { fields } from '../records/records-data';
import { careerLuck, type CareerLuck } from './career-luck';

const DERIVED_BATCH_SIZE = 100;
const RAW_HISTORY_BATCH_SIZE = 5;

function intValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : null;
}

function intArray(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const nums: number[] = [];
  for (const item of value) {
    const parsed = intValue(item);
    if (parsed !== null) nums.push(parsed);
  }
  return nums;
}

function expandCompactTurn(raw: unknown): Record<string, unknown> | null {
  if (!fields(raw)) return null;
  const turn = intValue(raw.t);
  if (turn === null || turn < 1) return null;

  if (raw.flat === true) {
    const turnObj: Record<string, unknown> = { turn };
    if (typeof raw.a === 'string' && raw.a) turnObj.action = raw.a;
    if (typeof raw.f === 'boolean') turnObj.training_failed = raw.f;
    if (Array.isArray(raw.s) && raw.s.length >= 5) turnObj.stats = raw.s;

    if (Array.isArray(raw.b)) {
      const evaluations: Array<{ chara_id: number; bond: number }> = [];
      for (const pair of raw.b) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const charaId = intValue(pair[0]);
        const bond = intValue(pair[1]);
        if (charaId !== null && bond !== null) evaluations.push({ chara_id: charaId, bond });
      }
      if (evaluations.length) turnObj.evaluations = evaluations;
    }

    if (Array.isArray(raw.facs)) {
      const facilities: Record<string, unknown>[] = [];
      for (const entry of raw.facs) {
        if (!Array.isArray(entry) || entry.length < 3) continue;
        const facility = intValue(entry[0]);
        if (facility === null || facility < 0 || facility > 4) continue;
        const facObj: Record<string, unknown> = { facility };
        const failRate = intValue(entry[1]);
        if (failRate !== null) facObj.fail_rate = failRate;
        const partnerIds = intArray(entry[2]);
        if (partnerIds !== null) {
          facObj.partners = partnerIds.map((charaId) => ({ chara_id: charaId }));
        }
        facilities.push(facObj);
      }
      if (facilities.length) turnObj.facilities = facilities;
    }

    return turnObj;
  }

  const charaInfo: Record<string, unknown> = { turn };
  if (Array.isArray(raw.s) && raw.s.length >= 5) {
    const stats = intArray(raw.s.slice(0, 5));
    if (stats && stats.length === 5) {
      charaInfo.speed = stats[0];
      charaInfo.stamina = stats[1];
      charaInfo.power = stats[2];
      charaInfo.guts = stats[3];
      charaInfo.wiz = stats[4];
    }
  }
  const fans = intValue(raw.fn);
  if (fans !== null) charaInfo.fans = fans;
  const totalRaces = intValue(raw.tr);
  if (totalRaces !== null) charaInfo.total_races = totalRaces;
  const vital = intValue(raw.e);
  if (vital !== null) charaInfo.vital = vital;
  const mood = intValue(raw.m);
  if (mood !== null) charaInfo.motivation = mood;

  if (Array.isArray(raw.b)) {
    const evals: Array<{ target_id: number; evaluation: number }> = [];
    for (const pair of raw.b) {
      if (!Array.isArray(pair) || pair.length < 2) continue;
      const targetId = intValue(pair[0]);
      const evaluation = intValue(pair[1]);
      if (targetId !== null && evaluation !== null) {
        evals.push({ target_id: targetId, evaluation });
      }
    }
    if (evals.length) charaInfo.evaluation_info_array = evals;
  }

  const effects = intArray(raw.c);
  if (effects && effects.length) charaInfo.chara_effect_id_array = effects;

  const commandInfoArray: Record<string, unknown>[] = [];
  if (Array.isArray(raw.cmds)) {
    for (const cmd of raw.cmds) {
      if (!Array.isArray(cmd) || cmd.length < 4) continue;
      const commandId = intValue(cmd[0]);
      if (commandId === null) continue;
      const cmdObj: Record<string, unknown> = { command_id: commandId };
      const failRate = intValue(cmd[1]);
      if (failRate !== null) cmdObj.failure_rate = failRate;
      const partners = intArray(cmd[2]);
      if (partners !== null) cmdObj.training_partner_array = partners;
      const hints = intArray(cmd[3]);
      if (hints !== null) cmdObj.tips_event_partner_array = hints;
      if (Array.isArray(cmd[4]) && cmd[4].length >= 5) {
        const params: Array<{ target_type: number; value: number }> = [];
        for (let idx = 0; idx < 5; idx += 1) {
          const val = intValue(cmd[4][idx]);
          if (val !== null && val !== 0) params.push({ target_type: idx + 1, value: val });
        }
        if (params.length) cmdObj.params_inc_dec_info_array = params;
      }
      commandInfoArray.push(cmdObj);
    }
  }

  const singleModeLoadCommon: Record<string, unknown> = {
    chara_info: charaInfo,
    ...(commandInfoArray.length ? { home_info: { command_info_array: commandInfoArray } } : {})
  };
  const home: Record<string, unknown> = {
    single_mode_load_common: singleModeLoadCommon,
    ...(fields(raw.sc) ? raw.sc : {})
  };
  const payload: Record<string, unknown> = { home };
  if (typeof raw.a === 'string' && raw.a) payload.action = raw.a;
  if (typeof raw.f === 'boolean') payload.training_failed = raw.f;

  return { turn, payload };
}

export function expandCompactLuckLog(raw: unknown): { turns: Record<string, unknown>[] } | null {
  if (!fields(raw) || raw.v !== 1 || raw.truncated === true || !Array.isArray(raw.turns)) {
    return null;
  }

  const turns: Record<string, unknown>[] = [];
  for (const entry of raw.turns) {
    const expanded = expandCompactTurn(entry);
    if (expanded) turns.push(expanded);
  }
  return { turns };
}

function isDerivedEndpointMissing(error: unknown): boolean {
  if (!fields(error)) return false;
  return error.status === 404 || error.status === 405 || error.status === 501;
}

export async function publicLuckRuns(
  accountId: string,
  signal: AbortSignal
): Promise<TrainingRunRow[]> {
  const data = await appHttp.request<unknown>(
    collectionPath('luck', accountId, 'visitor') + '/runs',
    { signal, cache: 'no-store' }
  );
  if (!Array.isArray(data)) throw new Error('Invalid public training history');

  return data.map((record: unknown) => {
    if (!fields(record)) throw new Error('Invalid public training run');
    const row = summarizeLog(record, { kind: 'public' });
    const mode = record.run_mode;
    const token = record.reference;
    if (row.trainerAccount !== accountId || typeof token !== 'string' || row.hasTurnLog === null)
      throw new Error('Unexpected public training run');
    if (mode !== 'manual' && mode !== 'independent') throw new Error('Unknown training mode');

    // Public history uses the share token as its local key. Owner IDs are never requested.
    return {
      account_id: accountId,
      run_id: token,
      share_id: token,
      visibility: 'public',
      redact_trainer: false,
      share_scope: row.hasTurnLog ? 'full_replay' : 'summary_only',
      status: 'completed',
      run_mode: mode,
      has_turn_log: row.hasTurnLog,
      turn_count: row.turns,
      last_turn: row.turns,
      card_id: row.card,
      scenario_id: row.scenario,
      rank_score: row.score,
      region: row.region.toLowerCase(),
      completed_at: row.date,
      deck: Array.isArray(record.deck) ? record.deck : [],
      sparks: fields(record.sparks) ? record.sparks : {},
      final_stats: fields(record.final_stats) ? record.final_stats : {},
      summary_metrics: {},
      parents: [],
      trained_chara_id: null,
      luck_score: null,
      started_at: null,
      r2_key: null,
      r2_prefix: null,
      r2_turns_prefix: null,
      r2_archived_key: null,
      r2_size_bytes: null,
      created_at: row.date ?? '',
      updated_at: row.date ?? ''
    };
  });
}

export async function collectLuck(
  source: { account: string; viewer: CollectionViewer },
  runs: TrainingRunRow[],
  cache: Map<string, CareerLuck>,
  signal: AbortSignal,
  progress: () => void,
  races?: Map<string, RaceReceipt[]>
) {
  const missing = runs.filter((run) => run.has_turn_log && !cache.has(run.run_id));
  if (!missing.length) return;

  const catalog = await loadCatalog();
  const fallbackRuns: TrainingRunRow[] = [];
  // Derived summaries are owner-only. Visitors use share tokens on the public history route.
  let derivedAvailable = source.viewer === 'owner';

  for (let start = 0; start < missing.length; start += DERIVED_BATCH_SIZE) {
    signal.throwIfAborted();
    const batch = missing.slice(start, start + DERIVED_BATCH_SIZE);
    if (!derivedAvailable) {
      fallbackRuns.push(...batch);
      continue;
    }

    let data: unknown;
    try {
      data = await appHttp.request<unknown>(
        '/api/v4/companion/training-derived/' + encodeURIComponent(source.account),
        {
          query: { ids: batch.map((r) => r.run_id).join(',') },
          signal
        }
      );
    } catch (error) {
      if (signal.aborted) throw error;
      if (isDerivedEndpointMissing(error)) {
        derivedAvailable = false;
        fallbackRuns.push(...batch);
        continue;
      }
      throw error;
    }

    signal.throwIfAborted();
    if (!fields(data)) {
      fallbackRuns.push(...batch);
      continue;
    }

    let updated = false;
    for (const run of batch) {
      const entry = data[run.run_id];
      if (!fields(entry)) {
        fallbackRuns.push(run);
        continue;
      }

      const expanded = expandCompactLuckLog(entry.luck_summary);
      const compactRaces = races ? compactRaceReceipts(run, entry.race_receipts) : null;
      if (!expanded || (races && compactRaces === null)) {
        fallbackRuns.push(run);
        continue;
      }

      if (races && compactRaces !== null) races.set(run.run_id, compactRaces);
      const metrics = careerLuck({ ...run, turn_log: expanded }, catalog);
      if (metrics.size) cache.set(run.run_id, metrics);
      updated = true;
    }

    if (updated) progress();
  }

  for (let start = 0; start < fallbackRuns.length; start += RAW_HISTORY_BATCH_SIZE) {
    signal.throwIfAborted();
    const batch = fallbackRuns.slice(start, start + RAW_HISTORY_BATCH_SIZE);
    const data = await appHttp.request<unknown>(
      collectionPath('training-history', source.account, source.viewer),
      {
        cache: 'no-store',
        query: { ids: batch.map((r) => r.run_id).join(',') },
        signal
      }
    );
    signal.throwIfAborted();
    if (!fields(data)) throw new Error('Invalid history response');

    for (const run of batch) {
      const log = data[run.run_id];
      if (!fields(log) && !Array.isArray(log)) continue;
      races?.set(run.run_id, raceReceipts(run, log));
      const metrics = careerLuck({ ...run, turn_log: log }, catalog);
      if (metrics.size) cache.set(run.run_id, metrics);
    }
    progress();
  }
}
