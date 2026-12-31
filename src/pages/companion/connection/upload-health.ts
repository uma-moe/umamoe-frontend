const CONNECTIONS = ['connected', 'not_connected', 'removed', 'banned'] as const;
const SERVER_CHECKS = ['official', 'unconfirmed', 'broken', 'custom_server'] as const;
const PROBLEM_STATES = ['refused', 'skipped', 'waiting'] as const;

export type UploadHealthConnection = (typeof CONNECTIONS)[number];
export type UploadHealthServerCheck = (typeof SERVER_CHECKS)[number];
export type UploadProblemState = (typeof PROBLEM_STATES)[number];

export interface UploadProblem {
  seq: number;
  kind: string;
  trainer: string | null;
  state: UploadProblemState;
  reason: string | null;
  saved_at: number;
  done_at: number | null;
  retryable: boolean;
}

export interface UploadHookConflict {
  reason: string;
  module: string | null;
}

export interface UploadHealth {
  connection: UploadHealthConnection;
  server_check: UploadHealthServerCheck;
  settings_broken: boolean;
  disk_full: boolean;
  label: string;
  waiting: number;
  refused: number;
  skipped: number;
  expired: number;
  held_unconfirmed: number;
  dropped_unconfirmed: number;
  last_sent_kind: string | null;
  last_sent_at: string | null;
  hook_conflict?: UploadHookConflict | null;
  problems: UploadProblem[];
}

export interface UploadProblemDisplay {
  seq: number;
  kindLabel: string;
  detail: string;
  state: UploadProblemState;
  retryable: boolean;
}

export interface UploadHealthNoticeInfo {
  title: string;
  details: string[];
  items: UploadProblemDisplay[];
  overflowCount: number;
  canRetry: boolean;
  canDismiss: boolean;
}

const MAX_DISPLAY_PROBLEMS = 5;

const KIND_LABELS: Record<string, string> = {
  career: 'Career run',
  training_run: 'Career run',
  run: 'Career run',
  veterans: 'Veterans',
  trained_chara: 'Veterans',
  race: 'Race replay',
  replay: 'Race replay',
  race_replay: 'Race replay',
  support_roster: 'Support roster',
  roster: 'Support roster',
  cm: 'Champions Meeting',
  cm_results: 'Champions Meeting',
  loh: 'League of Heroes',
  loh_results: 'League of Heroes',
  gacha: 'Scouts',
  gacha_pulls: 'Scouts',
  pulls: 'Scouts',
  economy: 'Inventory',
  achievements: 'Achievements',
  events: 'Events',
  trainees: 'Trainees',
  profile: 'Profile'
};

const REASON_LABELS: Record<string, string> = {
  not_linked: 'Trainer ID is not linked',
  sync_off: 'Sync is turned off',
  sync_disabled: 'Sync is turned off',
  not_connected: 'Umapyon is not connected',
  removed: 'This PC was removed from your account',
  banned: 'Uploads are blocked for this account',
  disk_full: 'Disk is full',
  server_unconfirmed: 'Game server could not be confirmed',
  custom_server: 'Custom game server',
  unauthorized: 'Sign in to reconnect Umapyon',
  rate_limited: 'Rate limited, try again shortly',
  network: 'Could not reach uma.moe',
  network_error: 'Could not reach uma.moe',
  timeout: 'Request timed out',
  invalid_payload: 'Upload format was rejected',
  bad_request: 'Upload was rejected',
  too_large: 'Upload was too large'
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return fallback;
  return Math.trunc(value);
}

function asOptionalInt(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.trunc(value);
}

function asOptionalText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asBool(value: unknown): boolean {
  return value === true;
}

function humanizeCode(raw: string): string {
  const spaced = raw.replaceAll('_', ' ').trim();
  if (!spaced) return '';
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function parseUploadProblem(value: unknown): UploadProblem | null {
  if (!isRecord(value)) return null;

  const state = PROBLEM_STATES.find((known) => known === value.state);
  const kind = asOptionalText(value.kind);
  if (!state || !kind) return null;

  const seq = asOptionalInt(value.seq);
  if (seq === null || seq < 0) return null;

  return {
    seq,
    kind,
    trainer: asOptionalText(value.trainer),
    state,
    reason: asOptionalText(value.reason),
    saved_at: asNonNegativeInt(value.saved_at),
    done_at: asOptionalInt(value.done_at),
    retryable: asBool(value.retryable)
  };
}

function parseHookConflict(value: unknown): UploadHookConflict | null {
  if (!isRecord(value)) return null;

  const reason = asOptionalText(value.reason);
  if (!reason) return null;

  return {
    reason,
    module: asOptionalText(value.module)
  };
}

export function parseUploadHealth(value: unknown): UploadHealth | null {
  if (!isRecord(value)) return null;

  const connection = CONNECTIONS.find((known) => known === value.connection);
  const serverCheck = SERVER_CHECKS.find((known) => known === value.server_check);
  if (!connection || !serverCheck) return null;

  const problems = Array.isArray(value.problems)
    ? value.problems
        .map(parseUploadProblem)
        .filter((entry): entry is UploadProblem => entry !== null)
    : [];
  const hookConflict = parseHookConflict(value.hook_conflict);

  return {
    connection,
    server_check: serverCheck,
    settings_broken: asBool(value.settings_broken),
    disk_full: asBool(value.disk_full),
    label: typeof value.label === 'string' ? value.label.trim() : '',
    waiting: asNonNegativeInt(value.waiting),
    refused: asNonNegativeInt(value.refused),
    skipped: asNonNegativeInt(value.skipped),
    expired: asNonNegativeInt(value.expired),
    held_unconfirmed: asNonNegativeInt(value.held_unconfirmed),
    dropped_unconfirmed: asNonNegativeInt(value.dropped_unconfirmed),
    last_sent_kind: asOptionalText(value.last_sent_kind),
    last_sent_at: asOptionalText(value.last_sent_at),
    ...(hookConflict ? { hook_conflict: hookConflict } : {}),
    problems
  };
}

export function formatUploadKind(kind: string): string {
  const normalized = kind.trim().toLowerCase();
  return KIND_LABELS[normalized] ?? humanizeCode(normalized);
}

export function formatUploadReason(reason: string | null): string | null {
  if (!reason) return null;

  const trimmed = reason.trim();
  if (!trimmed) return null;

  const normalized = trimmed.toLowerCase();
  if (REASON_LABELS[normalized]) return REASON_LABELS[normalized];

  if (!trimmed.includes(' ') && trimmed.includes('_')) {
    return humanizeCode(normalized);
  }

  return trimmed.replaceAll('\u2014', ',').replaceAll(';', ',').replaceAll('\u00b7', ',');
}

function problemStateFallback(state: UploadProblemState): string {
  if (state === 'refused') return 'Refused';
  if (state === 'skipped') return 'Skipped';
  return 'Waiting to retry';
}

function countLabel(count: number, singular: string, plural: string): string {
  return count === 1 ? `1 ${singular}` : `${count} ${plural}`;
}

export function summarizeUploadHealth(health: UploadHealth | null): UploadHealthNoticeInfo | null {
  if (!health) return null;

  const actionableProblems = health.problems.filter(
    (problem) => problem.state !== 'waiting' || problem.reason !== null
  );
  const waitingProblems = actionableProblems.filter((problem) => problem.state === 'waiting');

  const headlineIssues: Array<{ title: string; detail: string | null }> = [];

  if (health.server_check === 'broken') {
    headlineIssues.push({
      title: 'Uploads stopped working',
      detail: 'The game server could not be checked, so Umapyon paused uploads.'
    });
  } else if (health.server_check === 'custom_server') {
    headlineIssues.push({
      title: 'Uploads paused for a custom server',
      detail: 'The game is not on an official server, so Umapyon is not uploading.'
    });
  }

  if (health.hook_conflict) {
    const blocker = health.hook_conflict.module;
    headlineIssues.push({
      title: blocker
        ? `Another plugin (${blocker}) is blocking game data`
        : 'Another plugin is blocking game data',
      detail: blocker
        ? `Game requests are active, but ${blocker} intercepted responses before Umapyon could read them.`
        : 'Game requests are active, but another plugin intercepted responses before Umapyon could read them.'
    });
  }

  if (health.disk_full) {
    headlineIssues.push({
      title: 'Disk full, uploads paused',
      detail: 'Free up space on this PC so Umapyon can save and send uploads.'
    });
  }

  if (health.settings_broken) {
    headlineIssues.push({
      title: 'Sync settings could not be read',
      detail: 'Umapyon could not load your sync preferences from uma.moe.'
    });
  }

  if (health.refused > 0) {
    headlineIssues.push({
      title: `${countLabel(health.refused, 'upload was', 'uploads were')} refused`,
      detail: actionableProblems.length === 0 ? 'uma.moe rejected the upload.' : null
    });
  }

  if (health.skipped > 0) {
    const skippedOnlySyncOff =
      actionableProblems.length > 0 &&
      actionableProblems
        .filter((problem) => problem.state === 'skipped')
        .every((problem) => {
          const code = problem.reason?.toLowerCase();
          return code === 'sync_off' || code === 'sync_disabled';
        });
    headlineIssues.push({
      title: skippedOnlySyncOff
        ? `${countLabel(health.skipped, 'upload was', 'uploads were')} skipped while sync was off`
        : `${countLabel(health.skipped, 'upload was', 'uploads were')} skipped`,
      detail:
        actionableProblems.length === 0
          ? 'Skipped while sync was off or before the trainer was linked.'
          : null
    });
  }

  if (health.dropped_unconfirmed > 0) {
    headlineIssues.push({
      title: 'Some game data was dropped',
      detail: `${countLabel(health.dropped_unconfirmed, 'item was', 'items were')} dropped before the server check finished.`
    });
  }

  if (waitingProblems.length > 0) {
    const allNotLinked = waitingProblems.every(
      (problem) => problem.reason?.toLowerCase() === 'not_linked'
    );
    if (allNotLinked) {
      headlineIssues.push({
        title: 'Uploads waiting for a linked trainer',
        detail: 'Link your trainer ID on uma.moe so Umapyon can send queued uploads.'
      });
    } else {
      const count = health.waiting > 0 ? health.waiting : waitingProblems.length;
      headlineIssues.push({
        title: `${countLabel(count, 'upload is', 'uploads are')} waiting to retry`,
        detail: null
      });
    }
  }

  if (headlineIssues.length === 0) return null;

  const [primary, ...secondary] = headlineIssues;
  const details: string[] = [];
  if (primary!.detail) details.push(primary!.detail);
  for (const extra of secondary) {
    details.push(extra.detail ? `${extra.title}. ${extra.detail}` : `${extra.title}.`);
  }

  const items: UploadProblemDisplay[] = actionableProblems
    .slice(0, MAX_DISPLAY_PROBLEMS)
    .map((problem) => ({
      seq: problem.seq,
      kindLabel: formatUploadKind(problem.kind),
      detail: formatUploadReason(problem.reason) ?? problemStateFallback(problem.state),
      state: problem.state,
      retryable: problem.retryable
    }));

  return {
    title: primary!.title,
    details,
    items,
    overflowCount: Math.max(0, actionableProblems.length - items.length),
    canRetry: health.problems.some((problem) => problem.retryable),
    canDismiss: health.refused > 0 || health.skipped > 0 || health.dropped_unconfirmed > 0
  };
}
