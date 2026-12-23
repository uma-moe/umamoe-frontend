import type {
  PublicRunShareResponse,
  TrainingRunDetail
} from '@/pages/companion/companion-repository';

export function ownerRunPath(_accountId: string, runId: string) {
  return sharedRunPath(runId);
}

export function sharedRunPath(shareId: string) {
  return '/run/' + encodeURIComponent(shareId);
}

export function buildDetailFromShared(shared: PublicRunShareResponse): TrainingRunDetail {
  const owner = shared.is_owner === true;
  const full = owner || shared.share_scope === 'full_replay';
  const visibility =
    shared.visibility === 'public' || shared.visibility === 'private'
      ? shared.visibility
      : 'unlisted';
  return {
    ...shared,
    account_id: owner || !shared.redact_trainer ? (shared.account_id ?? '') : '',
    share_scope: shared.share_scope === 'full_replay' ? 'full_replay' : 'summary_only',
    visibility,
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
