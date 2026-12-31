import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getAuthToken } from '@/services/auth/auth-token';
import { HttpError } from '@/services/http/http-client';
import { deleteAccount, describeDeletionFailure } from './account-deletion';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/http/app-http', () => ({ appHttp: { request } }));

function refusal(status: number, statusText: string, body: unknown = null): HttpError {
  return new HttpError(status, statusText, '/api/auth/me', body, new Response());
}

beforeEach(() => {
  request.mockReset();
  localStorage.setItem('auth_token', 'signed-in');
});

afterEach(() => localStorage.clear());

it('deleting the account ends the session', async () => {
  request.mockResolvedValueOnce({ status: 'deleted' });

  await deleteAccount();

  expect(request.mock.calls).toEqual([
    ['/api/auth/me', { method: 'DELETE', signOutOnUnauthorized: false }]
  ]);
  expect(getAuthToken()).toBeUndefined();
});

it('an account that is already gone still ends the session', async () => {
  request.mockRejectedValueOnce(refusal(404, 'Not Found'));

  await deleteAccount();

  expect(getAuthToken()).toBeUndefined();
});

it('a refused deletion keeps the session so it can be retried', async () => {
  const readOnly = refusal(403, 'Forbidden');
  request.mockRejectedValueOnce(readOnly);

  const deletion = deleteAccount();

  await expect(deletion).rejects.toBe(readOnly);
  expect(getAuthToken()).toBe('signed-in');
});

it('an ended session asks to sign in again instead of retrying', () => {
  const expired = refusal(401, 'Unauthorized', {
    error: 'Your session has expired. Sign in again.',
    status: 401
  });

  const failure = describeDeletionFailure(expired);

  expect(failure).toEqual({
    message: 'Your session has expired. Sign in again to delete your account.',
    sessionEnded: true
  });
});

it('a refusal shows the reason the backend gave, without the status line', () => {
  const readOnly = refusal(403, 'Forbidden', {
    error: 'This environment is read-only for user writes.',
    status: 403
  });

  const failure = describeDeletionFailure(readOnly);

  expect(failure).toEqual({
    message: 'This environment is read-only for user writes.',
    sessionEnded: false
  });
});

it('a failure without a usable reply still gets a readable message', () => {
  const emptyReply = describeDeletionFailure(refusal(502, 'Bad Gateway', '<html>'));
  const noReply = describeDeletionFailure(new TypeError('Failed to fetch'));

  expect(emptyReply.message).toBe('Your account could not be deleted. Please try again.');
  expect(noReply.message).toBe(
    'Your account could not be deleted. Check your connection and try again.'
  );
});
