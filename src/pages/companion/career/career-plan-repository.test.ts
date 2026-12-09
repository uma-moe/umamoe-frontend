import { describe, expect, it, vi } from 'vitest';
import type { CareerPlanUpsertPayload } from './career-plan-repository';

const request = vi.fn();

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

const payload: CareerPlanUpsertPayload = {
  region: 'jp',
  name: 'default',
  card_id: 100602,
  scenario_id: 4,
  style: 'senko',
  targets: {
    min_speed: 1200,
    min_stamina: 700,
    min_power: 900,
    min_guts: 500,
    min_wiz: 1100,
    skills: { needed: [200331], nice: [200341], avoid: [] }
  },
  deck: [{ role: 'train', kind: 'speed', picks: [30135], why: 'speed' }],
  parents: [{ blue: [10], pink: [320], white: [], note: null }]
};

describe('careerPlanRepository', () => {
  it('lists a trainer plans filtered by trainee, scenario and style', async () => {
    request.mockResolvedValue([]);
    const { careerPlanListPath, careerPlanRepository } = await import('./career-plan-repository');

    await careerPlanRepository.list('123456', {
      region: 'jp',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko'
    });

    expect(request).toHaveBeenLastCalledWith(
      '/api/v4/career-plans/123456?region=jp&card_id=100602&scenario_id=4&style=senko'
    );
    expect(careerPlanListPath('123456')).toBe('/api/v4/career-plans/123456');
  });

  it('saves a named plan with PUT on the account collection', async () => {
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
