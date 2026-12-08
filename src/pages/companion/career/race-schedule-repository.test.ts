import { describe, expect, it, vi } from 'vitest';
import type { RaceScheduleUpsertPayload } from './race-schedule-repository';

const request = vi.fn();

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

const payload: RaceScheduleUpsertPayload = {
  name: 'mile g1',
  card_id: 100602,
  entries: [
    {
      year: 2,
      program_id: 100201,
      turn: '05_02',
      name: 'Tokyo Yushun (Japanese Derby)',
      grade: 'G1'
    }
  ]
};

describe('raceScheduleRepository', () => {
  it('lists the account schedules filtered by the optional scope', async () => {
    request.mockResolvedValue([]);
    const { raceScheduleListPath, raceScheduleRepository } =
      await import('./race-schedule-repository');

    await raceScheduleRepository.list('123456', { cardId: 100602, scenarioId: 4, style: 'sashi' });

    expect(request).toHaveBeenLastCalledWith(
      '/api/v4/race-schedules/123456?card_id=100602&scenario_id=4&style=sashi'
    );
    expect(raceScheduleListPath('123456')).toBe('/api/v4/race-schedules/123456');
  });

  it('saves a schedule with PUT on the account collection', async () => {
    request.mockResolvedValue({});
    const { raceScheduleRepository } = await import('./race-schedule-repository');

    await raceScheduleRepository.save('123456', payload);

    expect(request).toHaveBeenLastCalledWith('/api/v4/race-schedules/123456', {
      method: 'PUT',
      body: payload
    });
  });

  it('shares, deletes and opens a shared schedule by id', async () => {
    request.mockResolvedValue({});
    const { raceScheduleRepository, sharedRaceSchedulePath } =
      await import('./race-schedule-repository');

    await raceScheduleRepository.setVisibility('123456', 'schedule-1', 'unlisted');
    expect(request).toHaveBeenLastCalledWith('/api/v4/race-schedules/123456/schedule-1/share', {
      method: 'PATCH',
      body: { visibility: 'unlisted' }
    });

    await raceScheduleRepository.remove('id/slash', 'schedule-1');
    expect(request).toHaveBeenLastCalledWith('/api/v4/race-schedules/id%2Fslash/schedule-1', {
      method: 'DELETE'
    });

    await raceScheduleRepository.shared('abc/def');
    expect(request).toHaveBeenLastCalledWith('/api/v4/race-schedules/shared/abc%2Fdef');
    expect(sharedRaceSchedulePath('abc')).toBe('/api/v4/race-schedules/shared/abc');
  });
});
