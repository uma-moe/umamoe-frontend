import { describe, expect, it, vi } from 'vitest';

const request = vi.fn();

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

vi.mock('@/lib/game-data/racing/races', () => ({
  loadRaceProgramLookup: async () =>
    new Map([
      [
        624,
        {
          id: '624',
          programId: 624,
          raceInstanceId: 624,
          name: 'Asahi Hai Futurity Stakes',
          grade: 'G1',
          month: 12,
          half: 1,
          turnLabel: '12/1',
          years: ['junior']
        }
      ]
    ])
}));

describe('careerDraftRepository', () => {
  it('builds the recommendation path from the trainee, the plan name, the schedule and the region', async () => {
    const { careerDraftPath } = await import('./career-draft-repository');

    const path = careerDraftPath({
      accountId: '123456789012',
      cardId: 100602,
      scenarioId: 4,
      style: 'senko',
      name: 'cm23 mile',
      scheduleId: 'schedule-1',
      region: 'global'
    });

    expect(path).toBe(
      '/api/v4/recommendations/career/123456789012?card_id=100602&scenario_id=4&style=senko&name=cm23+mile&schedule_id=schedule-1&region=global'
    );
  });

  it('encodes the account id', async () => {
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

  it('fills the scheduled races from the race catalog', async () => {
    request.mockResolvedValue({
      schedule: { schedule_id: 'schedule-1', name: 'g1s', entries: [{ year: 1, program_id: 624 }] }
    });
    const { careerDraftRepository } = await import('./career-draft-repository');

    const draft = await careerDraftRepository.getDraft({
      accountId: '123456789012',
      cardId: 100602,
      scenarioId: 4,
      region: 'global'
    });

    expect(draft.schedule?.entries).toEqual([
      { year: 1, program_id: 624, turn: '12_01', name: 'Asahi Hai Futurity Stakes', grade: 'G1' }
    ]);
  });
});
