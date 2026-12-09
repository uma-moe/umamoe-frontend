import { describe, expect, it, vi } from 'vitest';
import type { RaceScheduleUpsertPayload } from './race-schedule-repository';

const request = vi.fn();

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

vi.mock('@/lib/game-data/racing/races', () => ({
  loadRaceProgramLookup: async () =>
    new Map([
      [
        100201,
        {
          id: '100201',
          programId: 100201,
          raceInstanceId: 100201,
          name: 'Tokyo Yushun (Japanese Derby)',
          grade: 'G1',
          month: 5,
          half: 2,
          turnLabel: '5/2',
          years: ['classic']
        }
      ]
    ])
}));

const derby = {
  year: 2,
  program_id: 100201,
  turn: '05_02',
  name: 'Tokyo Yushun (Japanese Derby)',
  grade: 'G1'
};

const payload: RaceScheduleUpsertPayload = {
  name: 'mile g1',
  card_id: 100602,
  entries: [derby]
};

function storedSchedule(entries: Array<{ year: number; program_id: number }>) {
  return { schedule_id: 'schedule-1', name: 'mile g1', entries };
}

describe('raceScheduleRepository', () => {
  it('lists the account schedules filtered by the optional scope', async () => {
    request.mockResolvedValue([]);
    const { raceScheduleListPath, raceScheduleRepository } =
      await import('./race-schedule-repository');

    await raceScheduleRepository.list('123456', {
      region: 'jp',
      cardId: 100602,
      scenarioId: 4,
      style: 'sashi'
    });

    expect(request).toHaveBeenLastCalledWith(
      '/api/v4/race-schedules/123456?region=jp&card_id=100602&scenario_id=4&style=sashi'
    );
    expect(raceScheduleListPath('123456')).toBe('/api/v4/race-schedules/123456');
  });

  it('fills listed races from the race catalog', async () => {
    request.mockResolvedValue([storedSchedule([{ year: 2, program_id: 100201 }])]);
    const { raceScheduleRepository } = await import('./race-schedule-repository');

    const [schedule] = await raceScheduleRepository.list('123456');

    expect(schedule?.entries).toEqual([derby]);
  });

  it('saves only the race identity with PUT on the account collection', async () => {
    request.mockResolvedValue(storedSchedule([{ year: 2, program_id: 100201 }]));
    const { raceScheduleRepository } = await import('./race-schedule-repository');

    const saved = await raceScheduleRepository.save('123456', payload);

    expect(request).toHaveBeenLastCalledWith('/api/v4/race-schedules/123456', {
      method: 'PUT',
      body: { ...payload, entries: [{ year: 2, program_id: 100201 }] }
    });
    expect(saved.entries).toEqual([derby]);
  });

  it('shares, deletes and opens a shared schedule by id', async () => {
    request.mockResolvedValue(storedSchedule([]));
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

    request.mockResolvedValue({ schedule: storedSchedule([]), trainer_name: null, mine: false });
    await raceScheduleRepository.shared('abc/def');
    expect(request).toHaveBeenLastCalledWith('/api/v4/race-schedules/shared/abc%2Fdef');
    expect(sharedRaceSchedulePath('abc')).toBe('/api/v4/race-schedules/shared/abc');
  });
});
