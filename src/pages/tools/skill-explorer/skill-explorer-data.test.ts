import { describe, expect, it, vi } from 'vitest';
import { dayAllows } from './cm/race-day';
import {
  averageStyles,
  explorerFileUrl,
  headlinePoint,
  parseIndex,
  parseScope,
  scopePath,
  SECTIONS,
  wrWeightedMean,
  type SkillPoint
} from './skill-explorer-data';

function sections(firstSection: number, permille: number): number[] {
  const shares = new Array<number>(SECTIONS).fill(0);
  shares[firstSection] = permille;
  return shares;
}

function point(overrides: Partial<SkillPoint>): SkillPoint {
  return {
    skillId: 200011,
    win: 0,
    winAlone: 0,
    expected: 0,
    rate: 0,
    mean: 0,
    courses: 1,
    sections: new Array<number>(SECTIONS).fill(0),
    forced: 0,
    ...overrides
  };
}

const courseFile = {
  courses: 1,
  styles: {
    '1': [[200011, 4.8, 3.2, 0.9, 0.5, 1, sections(12, 900)]],
    '2': [],
    '3': [],
    '4': []
  },
  builds: { '1': [200011], '2': [], '3': [], '4': [] },
  partners: { '1': { '200011': [[200331, 0.21]] }, '2': {}, '3': {}, '4': {} }
};

describe('Skill Explorer data', () => {
  it('revalidates the index and versions the other files by its ETag', async () => {
    const index = {
      buildSize: 20,
      model: { variant: 'v5', checkpoint: 'f50e' },
      skills: {},
      courses: []
    };
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify(index), { headers: { etag: 'W/"99aa1c99d7485599"' } })
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      expect(await explorerFileUrl('turf/medium/10504.json.gz')).toBe(
        '/api/sim/skill-explorer/turf/medium/10504.json.gz?v=99aa1c99d7485599'
      );
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/sim/skill-explorer/index.json.gz',
        expect.objectContaining({ cache: 'no-cache' })
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reads scope rows and adds every style averaged', () => {
    const scope = parseScope(courseFile);

    const front = scope.styles['1'][0]!;
    expect(front.win).toBe(4.8);
    expect(front.winAlone).toBe(3.2);
    expect(front.sections[12]).toBeCloseTo(0.9);
    expect(scope.builds?.['1']).toEqual([200011]);
    expect(scope.styles.all[0]!.win).toBeCloseTo(4.8);
  });

  it('attaches the forced value, setup and forced points of a gated skill to its row', () => {
    const scope = parseScope({
      ...courseFile,
      gated: {
        '1': {
          '200011': {
            forced: [5.2, 4.7, 0.9, 0.02],
            setup: { feeders: [200331, 200341], sp: 270, at: 0.1 },
            points: [
              { at: 0.1, win: 4.4, rate: 0.9, mean: 0.12, raced: true },
              { at: 0.3, win: 5.2, rate: 0.9, mean: 0.32 }
            ]
          }
        }
      }
    });

    const gated = scope.styles['1'][0]!.gated!;
    expect(gated.forced).toEqual({ win: 5.2, expected: 4.7, rate: 0.9, mean: 0.02 });
    expect(gated.setup).toEqual({ feeders: [200331, 200341], sp: 270, at: 0.1 });
    expect(gated.points?.[0]).toMatchObject({ at: 0.1, raced: true });
    expect(gated.points?.[0]?.expected).toBeCloseTo(3.96);
    expect(gated.points?.[1]?.raced).toBe(false);
    // Every style averaged keeps the forced value, not the single course's setup.
    expect(scope.styles.all[0]!.gated).toEqual({
      forced: { win: 5.2, expected: 4.7, rate: 0.9, mean: 0.02 }
    });
  });

  it('reads the partners of each skill on a single course', () => {
    const scope = parseScope(courseFile);

    expect(scope.partners?.['1']?.get(200011)).toEqual([{ skillId: 200331, win: 0.21 }]);
    expect(scope.partners?.['2']?.size).toBe(0);
  });

  it('reads the margins its checks cover, every style taking the widest', () => {
    const scope = parseScope({ ...courseFile, margins: { '1': 0.25, '3': 0.4 } });

    expect(scope.margins).toEqual({ '1': 0.25, '3': 0.4, all: 0.4 });
    expect(parseScope(courseFile).margins).toEqual({});
  });

  it('reads value over all races and forced courses, or derives them from an older row', () => {
    const row = [200011, 4, 2, 0.5, 0.25, 3, sections(6, 500)];
    const scope = parseScope({ courses: 3, styles: { '1': [[...row, 1.5, 1]], '2': [row] } });

    expect(scope.styles['1'][0]).toMatchObject({ win: 4, expected: 1.5, forced: 1 });
    expect(scope.styles['2'][0]).toMatchObject({ win: 4, expected: 2, forced: 0 });
  });

  it('rejects rows with the wrong section count', () => {
    const file = { courses: 1, styles: { '1': [[200011, 4, 4, 1, 0.5, 1, [1, 2]]] } };

    expect(() => parseScope(file)).toThrow(/section count/);
  });

  it('normalizes a Front-only skill over its eligible style, including rates and sections', () => {
    const fires = point({
      win: 8,
      winAlone: 4,
      expected: 6,
      rate: 0.75,
      mean: 0.8,
      sections: sections(19, 0.75)
    });
    const neverFires = point({ courses: 0 });

    const [averaged] = averageStyles([[fires], [neverFires], [neverFires], [neverFires]]);

    expect(averaged!.win).toBe(8);
    expect(averaged!.winAlone).toBe(4);
    expect(averaged!.expected).toBe(6);
    expect(averaged!.rate).toBe(0.75);
    expect(averaged!.mean).toBeCloseTo(0.8);
    expect(averaged!.sections[19]).toBe(0.75);
  });

  it('averages equally over eligible styles and weights timing by their proc rates', () => {
    const front = point({ win: 8, rate: 1, mean: 0.25, sections: sections(6, 1) });
    const pace = point({ win: 4, rate: 0.5, mean: 0.75, sections: sections(18, 0.5) });

    const [averaged] = averageStyles([[front], [pace], [], []]);

    expect(averaged!.win).toBe(6);
    expect(averaged!.rate).toBe(0.75);
    expect(averaged!.mean).toBeCloseTo(5 / 12);
    expect(averaged!.sections[6]).toBe(0.5);
    expect(averaged!.sections[18]).toBe(0.25);
  });

  it('keeps a skill that cannot fire on the track as a finite zero in All styles', () => {
    const impossible = point({ courses: 0 });

    const [averaged] = averageStyles([[impossible], [impossible], [impossible], [impossible]]);

    expect(averaged).toEqual(impossible);
  });

  it('reads single-course sectionWins, baselines, raced IDs, and averages sectionWins across styles', () => {
    const frontWins = new Array<number>(SECTIONS).fill(0);
    frontWins[6] = 10; // +1.0 pp/fire
    frontWins[16] = 140; // +14.0 pp/fire
    const paceWins = new Array<number>(SECTIONS).fill(0);
    paceWins[6] = 30; // +3.0 pp/fire
    paceWins[16] = 60; // +6.0 pp/fire

    const frontSecs = new Array<number>(SECTIONS).fill(0);
    frontSecs[6] = 400;
    frontSecs[16] = 200;
    const paceSecs = new Array<number>(SECTIONS).fill(0);
    paceSecs[6] = 400;
    paceSecs[16] = 200;

    const scope = parseScope({
      courses: 1,
      styles: {
        '1': [[200341, 4.0, 2.0, 0.6, 0.4, 1, frontSecs]],
        '2': [[200341, 3.0, 1.5, 0.6, 0.4, 1, paceSecs]],
        '3': [],
        '4': []
      },
      baselines: { '1': { stats: [1500, 750, 1200, 900, 1100], win: 28.5 } },
      raced: { '1': [200341] },
      ci95: { '1': { '200341': 1.2 }, '2': { '200341': 1.6 } },
      sectionWins: {
        '1': { '200341': frontWins },
        '2': { '200341': paceWins }
      }
    });

    const front = scope.styles['1'][0]!;
    expect(front.raced).toBe(true);
    expect(front.ci95).toBeCloseTo(1.2);
    expect(scope.styles.all[0]!.ci95).toBeCloseTo(1.4);
    expect(front.sectionWins?.[16]).toBeCloseTo(14.0);
    expect(scope.baselines?.['1']).toEqual({ stats: [1500, 750, 1200, 900, 1100], win: 28.5 });
    expect(scope.styles.all[0]!.sectionWins?.[6]).toBeCloseTo(2.0);
    expect(scope.styles.all[0]!.sectionWins?.[16]).toBeCloseTo(10.0);
    expect(wrWeightedMean(front.sections, front.sectionWins)).toBeGreaterThan(0.6);
  });

  it('parses real reference build ensembles when present on a single course', () => {
    const scope = parseScope({
      ...courseFile,
      references: {
        '1': [
          {
            card: 102001,
            stats: [1525, 661, 1107, 734, 1114],
            skills: [100201, 200011],
            baseline_win: 35.4,
            source: 'cm22-2026-11-26'
          }
        ]
      }
    });

    expect(scope.references?.['1']).toEqual([
      {
        card: 102001,
        stats: [1525, 661, 1107, 734, 1114],
        skills: [100201, 200011],
        baselineWin: 35.4,
        source: 'cm22-2026-11-26'
      }
    ]);
  });

  it('leaves headlinePoint undefined when a gated skill runs naturally unforced with zero feeders', () => {
    const natural = headlinePoint({
      forced: { win: 4.5, expected: 4.1, rate: 0.9, mean: 0.5 },
      setup: { feeders: [], sp: 0, at: 0.381 },
      points: [
        { at: 0.167, win: 2.0, expected: 1.8, rate: 0.9, mean: 0.17, raced: false },
        { at: 0.542, win: 4.5, expected: 4.1, rate: 0.9, mean: 0.54, raced: false }
      ]
    });

    expect(natural).toBeUndefined();
  });

  it('picks setup.at in headlinePoint even when both setup and optimal points are raced', () => {
    const picked = headlinePoint({
      forced: { win: 6.2, expected: 5.7, rate: 0.92, mean: 0.67 },
      setup: { feeders: [200501], sp: 300, at: 0.75 },
      points: [
        { at: 0.667, win: 6.2, expected: 5.7, rate: 0.92, mean: 0.67, raced: true },
        { at: 0.75, win: 3.1, expected: 2.85, rate: 0.92, mean: 0.75, raced: true }
      ]
    });

    expect(picked?.at).toBe(0.75);
  });

  it('finds a course under its own surface and length, as the simulator serves it', () => {
    const kyoto2200 = {
      courseId: 10808,
      distance: 2200,
      distanceType: 3,
      surface: 1,
      trackId: 10008
    };

    expect(scopePath({ kind: 'course', course: kyoto2200 })).toBe('turf/medium/10808.json.gz');
    expect(scopePath({ kind: 'group', surface: '2', distance: 'all' })).toBe('dirt/all.json.gz');
  });

  it('parses optional live building status from index.json.gz', () => {
    const base = {
      buildSize: 20,
      model: { variant: 'v5b-wide.v5', checkpoint: 'dcf6a5783e2e' },
      skills: {},
      courses: []
    };
    expect(parseIndex(base).building).toBeUndefined();

    const parsed = parseIndex({
      ...base,
      building: {
        stylesDone: 476,
        stylesTotal: 476,
        tier: 3,
        maxTier: 3,
        pendingSkills: [{ id: 108701111, stylesDone: 120, stylesTotal: 476, tier: 2 }]
      }
    });
    expect(parsed.building).toEqual({
      stylesDone: 476,
      stylesTotal: 476,
      tier: 3,
      maxTier: 3,
      pendingSkills: [{ id: 108701111, stylesDone: 120, stylesTotal: 476, tier: 2 }]
    });
  });
});

describe('race days', () => {
  it('holds a skill when some alternative matches the day', () => {
    const springFirm = { season: 1, weather: 1, ground: 1, time: 2 };

    expect(dayAllows('season==1@season==5', springFirm)).toBe(true);
    expect(dayAllows('ground_condition==3', springFirm)).toBe(false);
    expect(dayAllows('weather!=3&distance_rate>=50', springFirm)).toBe(true);
    expect(dayAllows('', springFirm)).toBe(true);
    expect(dayAllows('time==4', springFirm)).toBe(false);
  });
});
