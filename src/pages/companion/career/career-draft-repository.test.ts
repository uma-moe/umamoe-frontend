import { describe, expect, it, vi } from 'vitest';

const request = vi.fn();

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

describe('careerDraftRepository', () => {
  it('builds the recommendation path with the goal and the trainee', async () => {
    request.mockResolvedValue({});

    const { careerDraftPath, careerDraftRepository } = await import('./career-draft-repository');

    expect(
      careerDraftPath({
        accountId: '123456789012',
        ordinal: 23,
        cardId: 100602,
        scenarioId: 4,
        style: 'senko'
      })
    ).toBe(
      '/api/v4/recommendations/career/123456789012?card_id=100602&scenario_id=4&ordinal=23&style=senko'
    );

    await careerDraftRepository.getDraft({
      accountId: '123456789012',
      championsId: 23,
      cardId: 100602,
      scenarioId: 4
    });
    expect(request).toHaveBeenLastCalledWith(
      '/api/v4/recommendations/career/123456789012?card_id=100602&scenario_id=4&champions_id=23'
    );
  });

  it('encodes the account id and keeps the region when one is given', () => {
    return import('./career-draft-repository').then(({ careerDraftPath }) => {
      expect(
        careerDraftPath({
          accountId: 'id with/slash',
          ordinal: 23,
          cardId: 100602,
          scenarioId: 1,
          region: 'jp'
        })
      ).toBe(
        '/api/v4/recommendations/career/id%20with%2Fslash?card_id=100602&scenario_id=1&ordinal=23&region=jp'
      );
    });
  });
});
