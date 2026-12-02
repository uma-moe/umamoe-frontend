import {
  companionRepository,
  type CompanionSessionSummary,
  type CreateCompanionSessionResponse
} from './companion-repository';

export const COMPANION_SESSION_STORAGE_KEY = 'uma:companion-device-session';
export const DEFAULT_BROWSER_DEVICE_NAME = 'Browser Companion';

export interface StoredCompanionSession {
  sessionId: string;
  deviceName: string;
  token: string;
  tokenPrefix: string;
  createdAt: string;
}

export interface CompanionSessionsClient {
  listSessions(includeRevoked?: boolean): Promise<CompanionSessionSummary[]>;
  createSession(deviceName?: string): Promise<CreateCompanionSessionResponse>;
  revokeSession(sessionId: string): Promise<{ status: string; session_id: string }>;
}

export interface EnsureCompanionSessionResult {
  session: StoredCompanionSession;
  minted: boolean;
  replacedSessionIds: string[];
  sessions: CompanionSessionSummary[];
}

export function defaultBrowserDeviceName(): string {
  return DEFAULT_BROWSER_DEVICE_NAME;
}

export function readStoredCompanionSession(): StoredCompanionSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(COMPANION_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCompanionSession>;
    if (
      typeof parsed.sessionId !== 'string' ||
      !parsed.sessionId ||
      typeof parsed.token !== 'string' ||
      !parsed.token.startsWith('uma_cmp_')
    ) {
      return null;
    }
    return {
      sessionId: parsed.sessionId,
      deviceName:
        typeof parsed.deviceName === 'string' && parsed.deviceName.trim()
          ? parsed.deviceName
          : DEFAULT_BROWSER_DEVICE_NAME,
      token: parsed.token,
      tokenPrefix:
        typeof parsed.tokenPrefix === 'string' && parsed.tokenPrefix
          ? parsed.tokenPrefix
          : parsed.token.slice(0, 16),
      createdAt:
        typeof parsed.createdAt === 'string' && parsed.createdAt
          ? parsed.createdAt
          : new Date().toISOString()
    };
  } catch {
    return null;
  }
}

export function saveStoredCompanionSession(session: StoredCompanionSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(COMPANION_SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* Storage may be unavailable in private browsing modes. */
  }
}

export function clearStoredCompanionSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(COMPANION_SESSION_STORAGE_KEY);
  } catch {
    /* Ignore storage cleanup errors. */
  }
}

/**
 * Reuse-first companion token resolution:
 * - Keeps and reuses an existing locally stored token when still active on the server.
 * - Only mints a new token if the local token is missing, revoked, or `forceRotate` is requested,
 *   and then revokes only superseded stale session(s) for that same `device_name`.
 */
export async function ensureCompanionSession(
  options: {
    deviceName?: string;
    forceRotate?: boolean;
    repo?: CompanionSessionsClient;
  } = {}
): Promise<EnsureCompanionSessionResult> {
  const repo = options.repo ?? companionRepository;
  const sessions = await repo.listSessions(false);
  const stored = readStoredCompanionSession();

  if (
    !options.forceRotate &&
    stored &&
    sessions.some((s) => s.session_id === stored.sessionId && s.revoked_at === null)
  ) {
    return {
      session: stored,
      minted: false,
      replacedSessionIds: [],
      sessions
    };
  }

  const targetName = (
    options.deviceName?.trim() ||
    stored?.deviceName ||
    defaultBrowserDeviceName()
  ).slice(0, 128);

  const staleIds = new Set<string>();
  for (const existing of sessions) {
    if (existing.revoked_at !== null) continue;
    if (existing.device_name === targetName) staleIds.add(existing.session_id);
    if (stored && existing.session_id === stored.sessionId) staleIds.add(existing.session_id);
  }

  const created = await repo.createSession(targetName);
  const nextSession: StoredCompanionSession = {
    sessionId: created.session_id,
    deviceName: created.device_name,
    token: created.token,
    tokenPrefix: created.token_prefix,
    createdAt: created.created_at
  };
  saveStoredCompanionSession(nextSession);

  const replacedSessionIds: string[] = [];
  for (const oldId of staleIds) {
    if (oldId === created.session_id) continue;
    try {
      await repo.revokeSession(oldId);
      replacedSessionIds.push(oldId);
    } catch {
      /* Best-effort cleanup of stale duplicate session; new token already active. */
    }
  }

  const updatedSessions: CompanionSessionSummary[] = [
    {
      session_id: created.session_id,
      device_name: created.device_name,
      token_prefix: created.token_prefix,
      scopes: created.scopes,
      last_used_at: null,
      revoked_at: null,
      created_at: created.created_at
    },
    ...sessions.filter(
      (s) => s.session_id !== created.session_id && !replacedSessionIds.includes(s.session_id)
    )
  ];

  return {
    session: nextSession,
    minted: true,
    replacedSessionIds,
    sessions: updatedSessions
  };
}
