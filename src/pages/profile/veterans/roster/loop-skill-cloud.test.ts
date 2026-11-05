import { afterEach, describe, expect, it, vi } from 'vitest';
import { appHttp } from '@/services/http/app-http';
import { HttpError } from '@/services/http/http-client';
import { loopSkillRepository } from './loop-skill-cloud';

afterEach(() => vi.restoreAllMocks());

function conflict(body: unknown): HttpError {
  return new HttpError(409, 'Conflict', '/api/loop-skills/preferences', body, new Response(null));
}

describe('loop skill preferences transport', () => {
  it('reads a tier map back into keys the resolver uses', async () => {
    vi.spyOn(appHttp, 'request').mockResolvedValue({
      revision: 2,
      overrides: { 'Uma Stan': 'T0', "Playtime's Over!": 'ignore' },
      updated_at: '2026-11-01T00:00:00Z'
    });

    await expect(loopSkillRepository.load()).resolves.toEqual({
      revision: 2,
      overrides: { 'uma stan': 'T0', 'playtime s over': 'ignore' },
      updatedAt: '2026-11-01T00:00:00Z'
    });
  });

  it('survives a malformed row', async () => {
    vi.spyOn(appHttp, 'request').mockResolvedValue({
      revision: 'nope',
      overrides: { Good: 'T1', Bad: 'T99', Worse: 5 }
    });

    await expect(loopSkillRepository.load()).resolves.toMatchObject({
      revision: 0,
      overrides: { good: 'T1' }
    });
  });

  it('sends the base revision so the server can reject stale writes', async () => {
    const request = vi
      .spyOn(appHttp, 'request')
      .mockResolvedValue({ revision: 3, overrides: {}, updated_at: null });

    await loopSkillRepository.save(2, { 'uma stan': 'T0' });

    expect(request).toHaveBeenCalledWith('/api/loop-skills/preferences', {
      method: 'PUT',
      body: { base_revision: 2, overrides: { 'uma stan': 'T0' } },
      signal: undefined
    });
  });

  it('returns the server copy on a conflict instead of throwing', async () => {
    vi.spyOn(appHttp, 'request').mockRejectedValue(
      conflict({ revision: 9, overrides: { 'uma stan': 'T5' }, updated_at: 'x' })
    );

    await expect(loopSkillRepository.save(3, { 'uma stan': 'T0' })).resolves.toMatchObject({
      conflict: true,
      state: { revision: 9, overrides: { 'uma stan': 'T5' } }
    });
  });

  it('reports a clean save as no conflict', async () => {
    vi.spyOn(appHttp, 'request').mockResolvedValue({
      revision: 4,
      overrides: {},
      updated_at: null
    });
    await expect(loopSkillRepository.save(3, {})).resolves.toMatchObject({
      conflict: false,
      state: { revision: 4 }
    });
  });

  it('still throws on real failures', async () => {
    vi.spyOn(appHttp, 'request').mockRejectedValue(new Error('offline'));
    await expect(loopSkillRepository.save(1, {})).rejects.toThrow('offline');
  });
});
