import { beforeEach, expect, it, vi } from 'vitest';
import { captureFile } from '../../../../../tests/e2e/fixtures/race-capture';
import { fields } from '../../records/records-data';
import { appHttp } from '@/services/http/app-http';
import { recordsRepository } from '../../records/records-repository';
import { readMeetingReplay, uniqueReplays } from './meeting-replay';

vi.mock('@/services/http/app-http', () => ({ appHttp: { request: vi.fn() } }));
vi.mock('../../records/records-repository', () => ({ recordsRepository: { replay: vi.fn() } }));

const lobby = { meeting: 23, round: 2, race: 4 };
const owner = { accountId: '12345', characters: new Map(), signal: new AbortController().signal };
const payload = recordedRace();

function recordedRace() {
  const race: unknown = JSON.parse(captureFile('owner.json').buffer.toString());
  if (!fields(race)) throw new Error('Invalid capture fixture.');

  return race;
}

function reconstruction(seed: number) {
  return {
    courseId: 10606,
    capture: {
      course_id: 10606,
      random_seed: seed,
      race_horse_data_array: payload.race_horse_data_array
    },
    resimulation: {
      seed,
      engineBuild: 'fixture',
      replay: {
        data: payload.race_scenario,
        encoding: 'base64',
        compression: 'gzip',
        format: 'uma-race-binary'
      },
      annotations: { schemaVersion: 7, flags: {}, horses: [{ horseIndex: 0, spans: [] }] }
    }
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

it.each([0, -2147483648])(
  'uses the original race seed %i when no recording exists',
  async (seed) => {
    vi.mocked(appHttp.request).mockResolvedValue(reconstruction(seed));
    const source = { ...lobby, canReconstruct: true };

    const result = await readMeetingReplay({ ...owner, source });

    expect(result.kind).toBe('seed');
    expect(result.capture.randomSeed).toBe(seed);
    expect(result.capture.frames.length).toBeGreaterThan(1);
    expect(appHttp.request).toHaveBeenCalledWith(
      '/api/v4/companion/cm/12345/win-rates/23/2/4/replay',
      {
        signal: owner.signal,
        browserProof: true,
        cache: 'no-store'
      }
    );
    expect(recordsRepository.replay).not.toHaveBeenCalled();
  }
);

it('rejects a reroll or a different course for the selected race', async () => {
  const response = reconstruction(23);
  response.resimulation.seed = 24;
  vi.mocked(appHttp.request)
    .mockResolvedValueOnce(response)
    .mockResolvedValueOnce({ ...reconstruction(23), courseId: 10444 });
  const source = { ...lobby, canReconstruct: true };

  await expect(readMeetingReplay({ ...owner, source })).rejects.toThrow('recorded seed');
  await expect(readMeetingReplay({ ...owner, source })).rejects.toThrow('course');
});

it('prefers a full recording over a reconstruction', async () => {
  vi.mocked(recordsRepository.replay).mockResolvedValue(payload);
  const source = { ...lobby, replayId: 'recording', canReconstruct: true };

  const result = await readMeetingReplay({ ...owner, source });

  expect(result.kind).toBe('recording');
  expect(appHttp.request).not.toHaveBeenCalled();
  expect(result.capture.detailed).toBeUndefined();
  expect(recordsRepository.replay).toHaveBeenCalledWith(owner.accountId, 'recording', owner.signal);
});

it('reads an imported scenario locally and discards an embedded reroll', async () => {
  const source = {
    ...lobby,
    localPayload: { capture: payload, resimulation: reconstruction(42).resimulation }
  };

  const result = await readMeetingReplay({ ...owner, source });

  expect(result.kind).toBe('local');
  expect(result.capture.detailed).toBeUndefined();
  expect(recordsRepository.replay).not.toHaveBeenCalled();
  expect(appHttp.request).not.toHaveBeenCalled();
});

it('plays an imported archive entry containing a nested capture without a reroll', async () => {
  const source = { ...lobby, round: 0, localPayload: { capture: payload } };

  const result = await readMeetingReplay({ ...owner, source });

  expect(result.kind).toBe('local');
  expect(result.lobby?.round).toBe(0);
  expect(result.capture.frames.length).toBeGreaterThan(1);
  expect(appHttp.request).not.toHaveBeenCalled();
});

it('falls back to the saved seed for a missing owner recording', async () => {
  vi.mocked(recordsRepository.replay).mockRejectedValue(new Error('Missing'));
  vi.mocked(appHttp.request).mockResolvedValue(reconstruction(34));
  const source = { ...lobby, replayId: 'saved', canReconstruct: true };

  const result = await readMeetingReplay({ ...owner, source });

  expect(result.kind).toBe('seed');
  expect(result.capture.randomSeed).toBe(34);
});

it('cancels an owner download without triggering a fallback simulation', async () => {
  const controller = new AbortController();
  const source = { ...lobby, replayId: 'saved', canReconstruct: true };
  vi.mocked(recordsRepository.replay).mockImplementation(async () => {
    controller.abort();
    throw new Error('Request interrupted.');
  });

  await expect(
    readMeetingReplay({ ...owner, source, signal: controller.signal })
  ).rejects.toMatchObject({ name: 'AbortError' });
  expect(appHttp.request).not.toHaveBeenCalled();
});

it('reads a full public race for analysis, respecting revoked shares', async () => {
  const source = { ...lobby, shareId: 'public-cm', canReconstruct: true };
  vi.mocked(appHttp.request)
    .mockResolvedValueOnce({
      share_id: source.shareId,
      visibility: 'public',
      race_kind: 'cm',
      payload
    })
    .mockRejectedValueOnce(new Error('Revoked'));

  const result = await readMeetingReplay({ ...owner, source });

  expect(result.kind).toBe('recording');
  await expect(readMeetingReplay({ ...owner, source })).rejects.toThrow('Revoked');
  expect(recordsRepository.replay).not.toHaveBeenCalled();
  expect(appHttp.request).toHaveBeenCalledTimes(2);
});

it('keeps repeated race numbers in separate rounds but counts each race and saved ID once', () => {
  const first = { ...lobby, canReconstruct: true };
  const second = { ...lobby, round: 1, replayId: 'a' };

  const entries = uniqueReplays([first, first, second, { ...lobby, race: 6 }], ['a', 'b', 'b']);

  expect(entries).toEqual([first, second, { replayId: 'b' }]);
});
