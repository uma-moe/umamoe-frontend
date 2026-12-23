import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authReady, authUser, recordsAccess } from './auth-state';
import { hideRecords, recheckRecordsAccess } from './records-access';
import { authRepository } from './auth-repository';
import { clearAuthToken, setAuthToken } from './auth-token';
import type { AuthUser } from './auth-types';

const trainer: AuthUser = {
  id: 'trainer',
  display_name: 'Trainer',
  created_at: '2026-01-01',
  records_access: true
};

describe('Companion records access', () => {
  beforeEach(() => {
    setAuthToken('test');
    authUser.set(trainer);
    authReady.set(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    authUser.set(null);
    authReady.set(false);
    clearAuthToken();
  });

  it('requires confirmed access after authentication finishes', () => {
    authReady.set(false);
    expect(get(recordsAccess)).toBe(false);

    authUser.set({ ...trainer, records_access: undefined });
    authReady.set(true);
    expect(get(recordsAccess)).toBe(false);
  });

  it('restores access when another active device still qualifies', async () => {
    vi.spyOn(authRepository, 'me').mockResolvedValue(trainer);
    const check = recheckRecordsAccess();
    expect(get(recordsAccess)).toBe(false);

    await check;
    expect(get(recordsAccess)).toBe(true);
  });

  it('ignores a response that started before all sessions were revoked', async () => {
    vi.spyOn(authRepository, 'me').mockResolvedValue(trainer);
    const check = recheckRecordsAccess();

    hideRecords();
    await check;
    expect(get(recordsAccess)).toBe(false);
  });

  it('keeps records hidden if the account cannot be checked', async () => {
    vi.spyOn(authRepository, 'me').mockRejectedValue(new Error('offline'));
    await recheckRecordsAccess();
    expect(get(recordsAccess)).toBe(false);
  });
});
