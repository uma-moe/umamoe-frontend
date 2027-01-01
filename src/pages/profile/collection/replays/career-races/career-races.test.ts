import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError } from '@/services/http/http-client';
import {
  careerRaceItems,
  careerRaceMetaParts,
  careerRaceSetSummaryText,
  careerRaceSetTitle,
  careerRaceShareLink,
  careerRaceSharePath,
  careerRaceSimNotice,
  careerRaceTitle,
  describeCareerRaceLoadError,
  readCareerRaceDetail,
  readCareerRaceSetDetail,
  readCareerRaceSetList,
  readCareerRaceShare,
  readDeleteCareerRaceSet,
  readPublicCareerRaceShare
} from './career-races';

const { request, copyText } = vi.hoisted(() => ({
  request: vi.fn(),
  copyText: vi.fn()
}));

vi.mock('@/services/http/app-http', () => ({
  appHttp: { request }
}));

vi.mock('@/lib/clipboard', () => ({
  copyText
}));

function makeHttpError(status: number, statusText: string) {
  return new HttpError(status, statusText, '/api/test', null, new Response(null, { status }));
}

const sampleSet = {
  set_id: '00000000-0000-0000-0000-000000000200',
  account_id: '123456789012',
  is_career_known: true,
  region: 'global',
  recorded_at: '2026-12-30T20:00:00Z',
  signed: true,
  replay_ids: ['00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000202'],
  turns: [22, 34],
  race_ids: [910099, 0],
  ranks: [1, 3],
  visibility: 'private' as const,
  redact_trainer: false,
  packed: true
};

describe('career race validators', () => {
  it('validates list, set detail, race detail, share, delete, and public share payloads', () => {
    const list = readCareerRaceSetList([sampleSet]);
    expect(list).toHaveLength(1);
    expect(list[0]?.set_id).toBe(sampleSet.set_id);

    const detail = readCareerRaceSetDetail({
      ...sampleSet,
      races: [
        { replay_id: sampleSet.replay_ids[0], turn: 22, race_id: 910099, rank: 1 },
        { replay_id: sampleSet.replay_ids[1], turn: 34, race_id: 0, rank: 3 }
      ]
    });
    expect(detail.races).toHaveLength(2);

    const race = readCareerRaceDetail(
      {
        set_id: sampleSet.set_id,
        replay_id: sampleSet.replay_ids[0],
        account_id: sampleSet.account_id,
        region: 'global',
        turn: 22,
        race_id: 910099,
        rank: 1,
        visibility: 'unlisted',
        redact_trainer: true,
        recorded_at: '2026-12-30T20:00:00Z',
        sim_status: 'verified',
        sim_engine_build: 'sim-1',
        payload: { race_scenario: 'AAA=' }
      },
      sampleSet.account_id,
      sampleSet.set_id,
      sampleSet.replay_ids[0]!
    );
    expect(race.sim_status).toBe('verified');
    expect(race.payload).toEqual({ race_scenario: 'AAA=' });

    const share = readCareerRaceShare(
      { set_id: sampleSet.set_id, visibility: 'public', redact_trainer: true },
      sampleSet.set_id,
      'public'
    );
    expect(share.redact_trainer).toBe(true);

    const removed = readDeleteCareerRaceSet(
      { deleted: true, set_id: sampleSet.set_id },
      sampleSet.set_id
    );
    expect(removed.deleted).toBe(true);

    const publicShare = readPublicCareerRaceShare(
      {
        set_id: sampleSet.set_id,
        replay_id: sampleSet.replay_ids[0],
        account_id: null,
        region: 'global',
        turn: 22,
        race_id: 910099,
        rank: 1,
        visibility: 'public',
        redact_trainer: true,
        recorded_at: '2026-12-30T20:00:00Z',
        sim_status: 'verified',
        is_owner: false,
        payload: { race_scenario: 'AAA=' }
      },
      sampleSet.set_id,
      sampleSet.replay_ids[0]!
    );
    expect(publicShare.account_id).toBeNull();
    expect(publicShare.is_owner).toBe(false);
  });

  it('rejects malformed or mismatched career race responses', () => {
    expect(() => readCareerRaceSetList({ not: 'array' })).toThrow();
    expect(() => readCareerRaceSetDetail({ ...sampleSet, races: 'bad' })).toThrow();
    expect(() =>
      readCareerRaceShare(
        { set_id: sampleSet.set_id, visibility: 'private', redact_trainer: false },
        sampleSet.set_id,
        'public'
      )
    ).toThrow();
    expect(() =>
      readPublicCareerRaceShare(
        {
          set_id: sampleSet.set_id,
          replay_id: sampleSet.replay_ids[0],
          account_id: null,
          region: 'global',
          turn: null,
          race_id: null,
          rank: null,
          visibility: 'private',
          redact_trainer: true,
          recorded_at: '2026-12-30T20:00:00Z',
          is_owner: false
        },
        sampleSet.set_id,
        sampleSet.replay_ids[0]!
      )
    ).toThrow();
  });
});

describe('career race formatting and error helpers', () => {
  it('builds safe share paths and rejects invalid IDs', () => {
    expect(careerRaceSharePath('set-1', 'replay-2')).toBe('/shares/career-races/set-1/replay-2');
    expect(careerRaceSharePath('../etc', 'replay-2')).toBeNull();
    expect(careerRaceSharePath('set-1', 'bad/id')).toBeNull();
    expect(careerRaceShareLink('set-1', 'replay-2')).toContain(
      '/shares/career-races/set-1/replay-2'
    );
  });

  it('formats race items, titles, summaries, and metadata cleanly without middots or em-dashes', () => {
    const items = careerRaceItems(sampleSet);
    expect(items).toEqual([
      { replay_id: sampleSet.replay_ids[0], turn: 22, race_id: 910099, rank: 1 },
      { replay_id: sampleSet.replay_ids[1], turn: 34, race_id: 0, rank: 3 }
    ]);

    const raceNames = new Map([[910099, 'Satsuki Sho']]);
    const turnNames = new Map([[22, 'Junior Debut']]);

    expect(careerRaceTitle({ race_id: 910099, turn: 22 }, raceNames, turnNames)).toBe(
      'Junior Debut'
    );
    expect(careerRaceTitle({ race_id: 910099, turn: 22 }, raceNames)).toBe('Satsuki Sho');
    expect(careerRaceTitle({ race_id: 910099, turn: 22 })).toBe('Race #910099');
    expect(careerRaceTitle({ race_id: 0, turn: 0 })).toBe('Career race');

    expect(careerRaceSetTitle(sampleSet, raceNames)).toBe('Career run');
    expect(
      careerRaceSetTitle(
        {
          ...sampleSet,
          is_career_known: false,
          replay_ids: [sampleSet.replay_ids[0]!],
          turns: [22],
          race_ids: [910099],
          ranks: [1]
        },
        raceNames
      )
    ).toBe('Satsuki Sho');

    expect(careerRaceSetSummaryText(sampleSet)).toBe('2 races, 1 win');
    expect(careerRaceMetaParts({ turn: 22, rank: 1, region: 'global' })).toEqual([
      'Turn 22',
      '1st place',
      'Global'
    ]);
    expect(careerRaceMetaParts({ turn: 0, rank: 0 })).toEqual([]);
  });

  it('classifies sim statuses and error responses accurately', () => {
    expect(careerRaceSimNotice('verified')).toBeNull();
    expect(careerRaceSimNotice(undefined)).toBeNull();
    expect(careerRaceSimNotice('pending')?.tone).toBe('info');
    expect(careerRaceSimNotice('unverifiable')?.tone).toBe('warning');
    expect(careerRaceSimNotice('mismatch')?.tone).toBe('warning');

    expect(describeCareerRaceLoadError(makeHttpError(404, 'Not found'))).toMatchObject({
      icon: 'lock',
      retryable: false
    });
    expect(describeCareerRaceLoadError(makeHttpError(503, 'Busy'))).toMatchObject({
      title: 'Replay simulator busy',
      retryable: true
    });
    expect(describeCareerRaceLoadError(makeHttpError(400, 'Bad setup'))).toMatchObject({
      retryable: false
    });
    expect(describeCareerRaceLoadError(null, 'pending')).toMatchObject({
      icon: 'hourglass',
      retryable: true
    });
    expect(describeCareerRaceLoadError(null, 'unverifiable')).toMatchObject({
      retryable: false
    });
  });
});

describe('CareerRaceSharing', () => {
  beforeEach(() => {
    request.mockReset();
    copyText.mockReset();
  });

  it('updates visibility and redact_trainer and copies share links', async () => {
    const { CareerRaceSharing } = await import('./career-race-sharing.svelte');
    const sharing = new CareerRaceSharing(sampleSet.account_id);

    request.mockResolvedValueOnce({
      set_id: sampleSet.set_id,
      visibility: 'unlisted',
      redact_trainer: false
    });
    copyText.mockResolvedValueOnce(true);

    sharing.openOptions(
      {
        setId: sampleSet.set_id,
        title: 'Career run',
        visibility: 'private',
        redactTrainer: false,
        packed: true
      },
      sampleSet.replay_ids[0]
    );
    expect(sharing.prompt).toMatchObject({
      kind: 'options',
      visibility: 'unlisted',
      showTrainer: false
    });

    if (sharing.prompt?.kind === 'options') {
      sharing.prompt = { ...sharing.prompt, showTrainer: true };
    }

    await sharing.savePrompt();

    expect(request).toHaveBeenCalledWith(
      `/api/v4/companion/career-races/${sampleSet.account_id}/${sampleSet.set_id}/share`,
      {
        method: 'PATCH',
        body: { visibility: 'unlisted', redact_trainer: false },
        cache: 'no-store'
      }
    );
    expect(copyText).toHaveBeenCalledWith(
      expect.stringContaining(`/shares/career-races/${sampleSet.set_id}/${sampleSet.replay_ids[0]}`)
    );
    expect(sharing.effective(sampleSet)).toEqual({
      set_id: sampleSet.set_id,
      visibility: 'unlisted',
      redact_trainer: false
    });
  });

  it('guards unpacked career race sets and surfaces 404 packing errors', async () => {
    const { CareerRaceSharing } = await import('./career-race-sharing.svelte');
    const sharing = new CareerRaceSharing(sampleSet.account_id);

    sharing.openOptions({
      setId: sampleSet.set_id,
      title: 'Career run',
      visibility: 'private',
      redactTrainer: false,
      packed: false
    });
    expect(sharing.prompt).toBeUndefined();
    expect(sharing.notice?.title).toBe('Packing in progress');

    request.mockRejectedValueOnce(makeHttpError(404, 'Career race set not found'));
    await sharing.changeVisibility(
      {
        setId: sampleSet.set_id,
        title: 'Career run',
        visibility: 'private',
        redactTrainer: false,
        packed: true
      },
      'public'
    );
    expect(sharing.notice?.tone).toBe('danger');
    expect(sharing.notice?.title).toContain('still being packed');
  });
});
