import type { RunShareResponse, TrainingRunRow } from '@/pages/companion/companion-repository';

export type ShareableRun = Pick<
  TrainingRunRow,
  | 'run_id'
  | 'account_id'
  | 'visibility'
  | 'share_id'
  | 'share_scope'
  | 'redact_trainer'
  | 'has_turn_log'
  | 'run_mode'
  | 'turn_count'
  | 'status'
>;

export type SavedRunShare = Pick<
  ShareableRun,
  'run_id' | 'visibility' | 'share_id' | 'share_scope' | 'redact_trainer'
>;

export type ShareSettings = Pick<SavedRunShare, 'visibility' | 'share_scope' | 'redact_trainer'>;

export function canShareTurns(run: ShareableRun) {
  return run.run_mode === 'manual' && run.has_turn_log && run.turn_count > 0;
}

export function shareSettings(
  run: ShareableRun,
  options: {
    visibility: ShareableRun['visibility'];
    includeLog: boolean;
    showTrainer: boolean | undefined;
  }
): ShareSettings {
  const shared = options.visibility !== 'private';
  const full = shared && options.includeLog && canShareTurns(run);
  const named = options.showTrainer ?? options.visibility === 'public';

  return {
    visibility: options.visibility,
    share_scope: full ? 'full_replay' : 'summary_only',
    redact_trainer: !shared || !named
  };
}

export function confirmedShare(
  runId: string,
  settings: ShareSettings,
  result: RunShareResponse
): SavedRunShare {
  const validLink =
    settings.visibility === 'private'
      ? result.share_id === null
      : typeof result.share_id === 'string' && /^[\w-]+$/.test(result.share_id);

  if (
    !validLink ||
    result.run_id !== runId ||
    result.visibility !== settings.visibility ||
    result.share_scope !== settings.share_scope ||
    result.redact_trainer !== settings.redact_trainer
  ) {
    throw new Error('Unexpected run sharing response');
  }

  return { run_id: runId, share_id: result.share_id, ...settings };
}
