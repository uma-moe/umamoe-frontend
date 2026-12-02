import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMPANION_SESSION_STORAGE_KEY,
  ensureCompanionSession,
  readStoredCompanionSession,
  saveStoredCompanionSession,
  type CompanionSessionsClient
} from './companion-sessions';

describe('companion-sessions (reuse-first)', () => {
  beforeEach(() => {
    window.localStorage.removeItem(COMPANION_SESSION_STORAGE_KEY);
  });

  it('reuses an active locally stored token without minting or revoking', async () => {
    saveStoredCompanionSession({
      sessionId: 'sess-1',
      deviceName: 'Browser Companion',
      token: 'uma_cmp_existing123',
      tokenPrefix: 'uma_cmp_existing',
      createdAt: '2026-12-02T00:00:00Z'
    });

    const repo: CompanionSessionsClient = {
      listSessions: vi.fn(async () => [
        {
          session_id: 'sess-1',
          device_name: 'Browser Companion',
          token_prefix: 'uma_cmp_existing',
          scopes: ['ingest:write'],
          last_used_at: null,
          revoked_at: null,
          created_at: '2026-12-02T00:00:00Z'
        },
        {
          session_id: 'sess-other',
          device_name: 'Work PC',
          token_prefix: 'uma_cmp_other999',
          scopes: ['ingest:write'],
          last_used_at: null,
          revoked_at: null,
          created_at: '2026-12-01T00:00:00Z'
        }
      ]),
      createSession: vi.fn(),
      revokeSession: vi.fn()
    };

    const result = await ensureCompanionSession({ repo });

    expect(result.minted).toBe(false);
    expect(result.session.token).toBe('uma_cmp_existing123');
    expect(result.replacedSessionIds).toEqual([]);
    expect(repo.createSession).not.toHaveBeenCalled();
    expect(repo.revokeSession).not.toHaveBeenCalled();
  });

  it('mints when local token is missing and revokes only stale same-device sessions', async () => {
    const repo: CompanionSessionsClient = {
      listSessions: vi.fn(async () => [
        {
          session_id: 'sess-old-browser',
          device_name: 'Browser Companion',
          token_prefix: 'uma_cmp_oldbrows',
          scopes: ['ingest:write'],
          last_used_at: null,
          revoked_at: null,
          created_at: '2026-12-01T00:00:00Z'
        },
        {
          session_id: 'sess-gaming-pc',
          device_name: 'Gaming PC',
          token_prefix: 'uma_cmp_gamingpc',
          scopes: ['ingest:write'],
          last_used_at: null,
          revoked_at: null,
          created_at: '2026-12-01T00:00:00Z'
        }
      ]),
      createSession: vi.fn(async (deviceName = 'Browser Companion') => ({
        session_id: 'sess-new-browser',
        device_name: deviceName,
        token: 'uma_cmp_new456',
        token_prefix: 'uma_cmp_new456',
        scopes: ['ingest:write'],
        created_at: '2026-12-02T12:00:00Z'
      })),
      revokeSession: vi.fn(async (sessionId: string) => ({
        status: 'revoked',
        session_id: sessionId
      }))
    };

    const result = await ensureCompanionSession({ repo });

    expect(result.minted).toBe(true);
    expect(result.session.sessionId).toBe('sess-new-browser');
    expect(result.session.token).toBe('uma_cmp_new456');
    expect(result.replacedSessionIds).toEqual(['sess-old-browser']);
    expect(repo.createSession).toHaveBeenCalledWith('Browser Companion');
    expect(repo.revokeSession).toHaveBeenCalledTimes(1);
    expect(repo.revokeSession).toHaveBeenCalledWith('sess-old-browser');
    expect(readStoredCompanionSession()?.token).toBe('uma_cmp_new456');
  });

  it('rotates when forceRotate is true while keeping other device sessions intact', async () => {
    saveStoredCompanionSession({
      sessionId: 'sess-1',
      deviceName: 'Browser Companion',
      token: 'uma_cmp_existing123',
      tokenPrefix: 'uma_cmp_existing',
      createdAt: '2026-12-02T00:00:00Z'
    });

    const repo: CompanionSessionsClient = {
      listSessions: vi.fn(async () => [
        {
          session_id: 'sess-1',
          device_name: 'Browser Companion',
          token_prefix: 'uma_cmp_existing',
          scopes: ['ingest:write'],
          last_used_at: null,
          revoked_at: null,
          created_at: '2026-12-02T00:00:00Z'
        },
        {
          session_id: 'sess-other',
          device_name: 'Work PC',
          token_prefix: 'uma_cmp_other999',
          scopes: ['ingest:write'],
          last_used_at: null,
          revoked_at: null,
          created_at: '2026-12-01T00:00:00Z'
        }
      ]),
      createSession: vi.fn(async (deviceName = 'Browser Companion') => ({
        session_id: 'sess-2',
        device_name: deviceName,
        token: 'uma_cmp_rotated789',
        token_prefix: 'uma_cmp_rotated7',
        scopes: ['ingest:write'],
        created_at: '2026-12-02T12:30:00Z'
      })),
      revokeSession: vi.fn(async (sessionId: string) => ({
        status: 'revoked',
        session_id: sessionId
      }))
    };

    const result = await ensureCompanionSession({ forceRotate: true, repo });

    expect(result.minted).toBe(true);
    expect(result.replacedSessionIds).toEqual(['sess-1']);
    expect(repo.revokeSession).toHaveBeenCalledTimes(1);
    expect(repo.revokeSession).toHaveBeenCalledWith('sess-1');
  });
});
