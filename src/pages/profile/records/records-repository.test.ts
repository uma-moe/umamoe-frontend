import { afterEach, expect, it, vi } from 'vitest';
import { appHttp } from '@/services/http/app-http';
import { HttpError } from '@/services/http/http-client';
import { recordsRepository } from './records-repository';

const rounds = [{ cm_id: 1, round_no: 1, wins: 0, losses: 5 }];

function httpFailure(status: number) {
  return new HttpError(status, 'Unavailable', '/chara-stats', null, new Response(null, { status }));
}

afterEach(() => vi.restoreAllMocks());

it('keeps synced rounds when runner stats are unavailable', async () => {
  vi.spyOn(appHttp, 'request')
    .mockResolvedValueOnce(rounds)
    .mockRejectedValueOnce(httpFailure(503));

  const meeting = await recordsRepository.meetings('42');

  expect(meeting.results).toMatchObject([{ id: 1, round: 1, wins: 0, losses: 5 }]);
  expect(meeting.runnersUnavailable).toBe(true);
});

it.each([401, 403])('respects a runner access denial (%i)', async (status) => {
  const denied = httpFailure(status);
  vi.spyOn(appHttp, 'request').mockResolvedValueOnce(rounds).mockRejectedValueOnce(denied);

  await expect(recordsRepository.meetings('42')).rejects.toBe(denied);
});

it('does not claim the trainer has no results when runner history is unavailable', async () => {
  const missing = httpFailure(404);
  vi.spyOn(appHttp, 'request').mockResolvedValueOnce([]).mockRejectedValueOnce(missing);

  await expect(recordsRepository.meetings('42')).rejects.toBe(missing);
});

it('does not surface partial results after navigation cancels a request', async () => {
  const pending = new AbortController();
  vi.spyOn(appHttp, 'request')
    .mockResolvedValueOnce(rounds)
    .mockRejectedValueOnce(new TypeError('Network failure'));

  const request = recordsRepository.meetings('42', pending.signal);
  pending.abort();

  await expect(request).rejects.toBe(pending.signal.reason);
});
