import { beforeEach, expect, it, vi } from 'vitest';
import { HttpError } from '@/services/http/http-client';
import { completionFailureMessage, loginConnections } from './login-connections';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/services/http/app-http', () => ({ appHttp: { request } }));

beforeEach(() => request.mockReset());

it('finishes a connect with the token and the answer about moving the login', async () => {
  request.mockResolvedValueOnce({ status: 'connected', provider: 'discord' });

  const completion = await loginConnections.complete('connect-token', true);

  expect(request.mock.calls).toEqual([
    [
      '/api/auth/connect/complete',
      { method: 'POST', body: { token: 'connect-token', move_login: true } }
    ]
  ]);
  expect(completion).toEqual({ status: 'connected', provider: 'discord' });
});

it('a started connect asks the backend to let the site finish it', async () => {
  request.mockResolvedValueOnce({ url: 'https://discord.com/oauth2', state: 'connect-state' });

  await loginConnections.start('discord');

  expect(request.mock.calls).toEqual([
    [
      '/api/auth/connect/discord',
      { query: { origin: window.location.origin, finish_in_app: true } }
    ]
  ]);
});

it('a refused connect shows the reason the backend gave', () => {
  const expired = new HttpError(
    400,
    'Bad Request',
    '/api/auth/connect/complete',
    { error: 'This connection has expired. Start it again from Account Settings.', status: 400 },
    new Response()
  );

  const message = completionFailureMessage(expired);

  expect(message).toBe('This connection has expired. Start it again from Account Settings.');
});

it('a connect that got no reply still gets a readable message', () => {
  const message = completionFailureMessage(new TypeError('Failed to fetch'));

  expect(message).toBe('The login could not be connected. Check your connection and try again.');
});
