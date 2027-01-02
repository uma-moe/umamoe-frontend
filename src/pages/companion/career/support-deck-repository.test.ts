import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  supportDeckListPath,
  supportDeckPath,
  supportDeckRepository
} from './support-deck-repository';

const { request } = vi.hoisted(() => ({
  request: vi.fn()
}));

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

describe('supportDeckRepository', () => {
  beforeEach(() => {
    request.mockReset();
    request.mockResolvedValue([]);
  });

  it('builds list and item paths with encoded ids and optional region filter', () => {
    expect(supportDeckListPath('123456', { region: 'jp' })).toBe(
      '/api/v4/support-decks/123456?region=jp'
    );
    expect(supportDeckListPath('123456')).toBe('/api/v4/support-decks/123456');
    expect(supportDeckPath('id/slash', 'deck-1')).toBe('/api/v4/support-decks/id%2Fslash/deck-1');
  });

  it('lists, saves, and deletes support decks', async () => {
    await supportDeckRepository.list('123456', { region: 'global' });
    expect(request).toHaveBeenLastCalledWith('/api/v4/support-decks/123456?region=global');

    const payload = {
      region: 'global' as const,
      name: 'Mile Core',
      slots: [{ role: 'train', kind: 'speed', picks: [30028], why: null }],
      note: '2 speed core'
    };
    await supportDeckRepository.save('123456', payload);
    expect(request).toHaveBeenLastCalledWith('/api/v4/support-decks/123456', {
      method: 'PUT',
      body: payload
    });

    await supportDeckRepository.remove('123456', 'deck-1');
    expect(request).toHaveBeenLastCalledWith('/api/v4/support-decks/123456/deck-1', {
      method: 'DELETE'
    });
  });
});
