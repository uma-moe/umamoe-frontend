import { describe, it, expect } from 'vitest';
import { readReports } from './competition';
import { safeAuthReturnTo } from '@/services/auth/auth-login';
import { metadataForPath } from '@/services/site/seo';

const row = {
  kind: 'cm',
  event: 4,
  account_id: '123',
  name: 'Ada',
  cards: [101101],
  updated_at: '2026-11-06',
  rounds: 3,
  wins: 0,
  losses: 1
};

describe('competition uploads', () => {
  it('uses the team record regardless of final placement', () => {
    const [loss, winner] = readReports([row, { ...row, final: 1, wins: 4 }], 'cm');
    expect(loss).toMatchObject({ record: { rate: '0%' }, href: '/logs/cm/123/4' });
    expect(winner?.record?.rate).toBe('80%');
  });

  it('keeps JP detail links separate and accepts legacy Global uploads', () => {
    const [global, jp] = readReports([row, { ...row, region: 'jp' }], 'cm');

    expect(global).toMatchObject({ region: 'global', href: '/logs/cm/123/4' });
    expect(jp).toMatchObject({ region: 'jp', href: '/logs/cm/123/4?region=jp' });
    expect(() => readReports([{ ...row, region: 'unknown' }], 'cm')).toThrow();
  });

  it('keeps LoH points separate from the team record when races are missing', () => {
    const league = { ...row, kind: 'loh', score: 0, ranking: 1 };
    const [ranked, partial] = readReports([league, { ...league, wins: null, losses: null }], 'loh');
    expect(ranked).toMatchObject({ rank: 1, score: 0, record: { rate: '0%' } });
    expect(partial?.record).toBeNull();
  });

  it('keeps main ranking separate from Extra Stage entry and finish', () => {
    const league = { ...row, kind: 'loh', ranking: 17, stage: 2, score: 32900 };
    const [spectator, entrant, finisher] = readReports(
      [league, { ...league, finalist: true, final: 0 }, { ...league, final: 2 }],
      'loh'
    );

    expect(spectator).toMatchObject({ rank: 17, finalist: false, finalRank: null });
    expect(entrant).toMatchObject({ rank: 17, finalist: true, finalRank: null, finished: false });
    expect(finisher).toMatchObject({ rank: 17, finalist: true, finalRank: 2, finished: true });
  });

  it('accepts pending points and distinguishes zeroes from missing results', () => {
    const [pending, started] = readReports(
      [
        { ...row, kind: 'loh', stage: 0, score: null, wins: null, losses: null },
        { ...row, kind: 'loh', stage: 1, stage_step: 1, score: 0 }
      ],
      'loh'
    );
    expect(pending).toMatchObject({ phase: 0, score: null, record: null, finished: false });
    expect(started).toMatchObject({ phase: 1, step: 1, score: 0, record: { rate: '0%' } });
  });

  it('uses the last recorded round even when earlier rounds are missing', () => {
    const [partial, finished] = readReports(
      [
        { ...row, rounds: 1, round_no: 2 },
        { ...row, rounds: 1, round_no: 3, final_played: true }
      ],
      'cm'
    );
    expect(partial).toMatchObject({ phase: 2, finished: false });
    expect(finished).toMatchObject({ phase: 3, finished: true });
  });

  it('rejects invalid trainer paths or reports for the wrong competition', () => {
    expect(() => readReports([{ ...row, account_id: '../x' }], 'cm')).toThrow();
    expect(() => readReports([row], 'loh')).toThrow();
    expect(() => readReports([{ ...row, cards: [null] }], 'cm')).toThrow();
  });

  it.each([null, '123', 'Trainer 123'])(
    'keeps links usable without exposing an ID for %s',
    (name) => {
      const [report] = readReports([{ ...row, name }], 'cm');

      expect(report).toMatchObject({ name: 'Unknown', href: '/logs/cm/123/4' });
    }
  );

  it('accepts anonymous CM reports without a trainer link', () => {
    const [anon] = readReports(
      [{ ...row, account_id: null, name: null, cards: [], anonymous: true }],
      'cm'
    );
    expect(anon).toMatchObject({
      anonymous: true,
      account: null,
      name: 'Anonymous',
      href: null,
      cards: [],
      record: { rate: '0%' }
    });
    expect(() => readReports([{ ...row, kind: 'loh', account_id: null }], 'loh')).toThrow();
  });

  it('keeps Logs routes out of search and accepts only known login destinations', () => {
    for (const path of [
      '/logs',
      '/logs/cm',
      '/logs/loh',
      '/logs/cm/current',
      '/logs/loh/current',
      '/replays/sample_ID-42',
      '/shares/career-races/set_1/replay-2',
      '/run/sample_ID-42',
      '/training/runs/sample_ID-42',
      '/logs/cm/123/5'
    ]) {
      expect(metadataForPath(path).index).toBe(false);
      expect(safeAuthReturnTo(path)).toBe(path);
    }
    expect(safeAuthReturnTo('/logs/cm/1/../../settings')).toBeNull();
    expect(safeAuthReturnTo('/logs/other/123/5')).toBeNull();
    expect(safeAuthReturnTo('/run/../settings')).toBeNull();
    expect(safeAuthReturnTo('/replays/../settings')).toBeNull();
    expect(safeAuthReturnTo('/shares/career-races/../settings')).toBeNull();
    expect(safeAuthReturnTo('/shares/career-races/only-one')).toBeNull();
  });
});
