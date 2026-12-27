import { afterEach, describe, expect, it, vi } from 'vitest';
import { appHttp } from '@/services/http/app-http';
import { answerTrainerLink, loadTrainerLinks } from './trainer-links';

describe('trainer links', () => {
  afterEach(() => vi.restoreAllMocks());

  it('keeps trainers it understands and drops everything else', async () => {
    vi.spyOn(appHttp, 'request').mockResolvedValue({
      trainers: [
        { account_id: '123456789012', trainer_name: 'Lars', state: 'proven' },
        { account_id: '555555555555', trainer_name: null, state: 'taken' },
        { account_id: '666666666666', state: 'a later state' },
        { account_id: 7, state: 'proven' },
        null
      ]
    });

    expect(await loadTrainerLinks()).toEqual([
      { accountId: '123456789012', trainerName: 'Lars', state: 'proven' },
      { accountId: '555555555555', trainerName: null, state: 'taken' }
    ]);
  });

  it('treats an answer without trainers as an empty list', async () => {
    vi.spyOn(appHttp, 'request').mockResolvedValue({});

    expect(await loadTrainerLinks()).toEqual([]);
  });

  it('sends the answer for one trainer', async () => {
    const request = vi.spyOn(appHttp, 'request').mockResolvedValue({ state: 'linked' });

    await answerTrainerLink('123456789012', true);

    expect(request).toHaveBeenCalledWith('/api/v4/companion/trainer-proofs/answer', {
      method: 'POST',
      body: { account_id: '123456789012', link: true }
    });
  });
});
