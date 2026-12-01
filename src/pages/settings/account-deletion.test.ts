import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getAuthToken } from '@/services/auth/auth-token';
import { HttpError } from '@/services/http/http-client';
import { deleteAccount } from './account-deletion';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/http/app-http', () => ({ appHttp: { request } }));

function refusal(status: number, statusText: string): HttpError {
  return new HttpError(status, statusText, '/api/auth/me', null, new Response());
}

beforeEach(() => {
  request.mockReset();
  localStorage.setItem('auth_token', 'signed-in');
});

afterEach(() => localStorage.clear());

it('deleting the account ends the session', async () => {
  request.mockResolvedValueOnce({ status: 'deleted' });

  await deleteAccount();

  expect(request.mock.calls).toEqual([['/api/auth/me', { method: 'DELETE' }]]);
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
