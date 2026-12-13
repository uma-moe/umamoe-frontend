import type {
  PublicRunShareResponse,
  TrainingRunDetail
} from '@/pages/companion/companion-repository';

export function ownerRunPath(accountId: string, runId: string) {
  return '/profile/' + encodeURIComponent(accountId) + '/run/' + encodeURIComponent(runId);
}

export function sharedRunPath(shareId: string) {
  return '/training/runs/' + encodeURIComponent(shareId);
}

export function buildDetailFromShared(shared: PublicRunShareResponse): TrainingRunDetail {
  const full = shared.share_scope === 'full_replay';
  return {
    ...shared,
    account_id: shared.redact_trainer ? '' : (shared.account_id ?? ''),
    share_scope: full ? 'full_replay' : 'summary_only',
    visibility: shared.visibility === 'public' ? 'public' : 'unlisted',
    has_turn_log: full && shared.has_turn_log,
    turn_log: full && shared.has_turn_log ? shared.turn_log : undefined,
    last_turn: shared.turn_count,
    r2_key: null,
    r2_prefix: null,
    r2_turns_prefix: null,
    r2_archived_key: null,
    r2_size_bytes: null,
    started_at: null,
    created_at: shared.completed_at ?? '',
    updated_at: shared.completed_at ?? ''
  };
}
