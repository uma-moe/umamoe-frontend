import { describe, expect, it, vi } from 'vitest';

const request = vi.fn();

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

const payload = {
  champions_id: 23,
  ordinal: 23,
  card_id: 100602,
  scenario_id: 4,
  style: 'senko' as const,
  targets: { speed: 1200, stamina: 700, power: 900, guts: 500, wiz: 1100, skills: [200331] },
  deck: [{ role: 'train', kind: 'speed', picks: [30135], why: 'speed' }],
  parents: [{ blue: ['speed'], pink: ['mile'], white: [], note: null }]
};

describe('careerPlanRepository', () => {
  it('lists a trainer plans with the goal filters', async () => {
    request.mockResolvedValue([]);
    const { careerPlanListPath, careerPlanRepository } = await import('./career-plan-repository');

    await careerPlanRepository.list('123456', { championsId: 23, cardId: 100602 });

    expect(request).toHaveBeenLastCalledWith(
      '/api/v4/career-plans/123456?champions_id=23&card_id=100602'
    );
    expect(careerPlanListPath('123456')).toBe('/api/v4/career-plans/123456');
  });

  it('saves with PUT on the account collection so one plan per shape is enforced server side', async () => {
    request.mockResolvedValue({});
    const { careerPlanRepository } = await import('./career-plan-repository');

    await careerPlanRepository.save('123456', payload);

    expect(request).toHaveBeenLastCalledWith('/api/v4/career-plans/123456', {
      method: 'PUT',
      body: payload
    });
  });

  it('shares, unshares, deletes and opens a shared plan by id', async () => {
    request.mockResolvedValue({});
    const { careerPlanRepository, sharedCareerPlanPath } = await import('./career-plan-repository');

    await careerPlanRepository.setVisibility('123456', 'plan-1', 'public');
    expect(request).toHaveBeenLastCalledWith('/api/v4/career-plans/123456/plan-1/share', {
      method: 'PATCH',
      body: { visibility: 'public' }
    });

    await careerPlanRepository.setVisibility('123456', 'plan-1', 'private');
    expect(request).toHaveBeenLastCalledWith('/api/v4/career-plans/123456/plan-1/share', {
      method: 'PATCH',
      body: { visibility: 'private' }
    });

    await careerPlanRepository.remove('123456', 'plan-1');
    expect(request).toHaveBeenLastCalledWith('/api/v4/career-plans/123456/plan-1', {
      method: 'DELETE'
    });

    await careerPlanRepository.shared('abc/def');
    expect(request).toHaveBeenLastCalledWith('/api/v4/career-plans/shared/abc%2Fdef');
    expect(sharedCareerPlanPath('abc')).toBe('/api/v4/career-plans/shared/abc');
  });
});
