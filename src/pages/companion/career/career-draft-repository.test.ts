import { describe, expect, it, vi } from 'vitest';

const request = vi.fn();

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

describe('careerDraftRepository', () => {
  it('builds the recommendation path from the trainee, the plan name and the picked schedule', async () => {
    request.mockResolvedValue({});
    const { careerDraftPath, careerDraftRepository } = await import('./career-draft-repository');

    const path = careerDraftPath({
      accountId: '123456789012',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      name: 'cm23 mile',
      scheduleId: 'schedule-1'
    });
    await careerDraftRepository.getDraft({
      accountId: '123456789012',
      cardId: 100602,
      scenarioId: 4
    });

    expect(path).toBe(
      '/api/v4/recommendations/career/123456789012?card_id=100602&scenario_id=4&style=senko&name=cm23+mile&schedule_id=schedule-1'
    );
    expect(request).toHaveBeenLastCalledWith(
      '/api/v4/recommendations/career/123456789012?card_id=100602&scenario_id=4'
    );
  });

  it('encodes the account id and keeps the region when one is given', async () => {
    const { careerDraftPath } = await import('./career-draft-repository');

    const path = careerDraftPath({
      accountId: 'id with/slash',
      cardId: 100602,
      scenarioId: 1,
      region: 'jp'
    });

    expect(path).toBe(
      '/api/v4/recommendations/career/id%20with%2Fslash?card_id=100602&scenario_id=1&region=jp'
    );
  });
});
