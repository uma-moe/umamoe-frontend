import { describe, it, expect } from 'vitest';
import { matchesTeam, hasRequirement } from '../../../hakuraku-query';
import type { DetailFilter, Requirement } from '../../../hakuraku-types';
import {
  MAX_SLOT_DETAILS,
  buildSkillPickerOptions,
  buildSupportPickerOptions,
  detailsToDraft,
  draftFilterCount,
  draftHasAnyInput,
  draftToDetails,
  emptySlotDraft,
  formatDetailFilter,
  formatSkillDisplay,
  mergeSlotDetails,
  parseSlotDetailsParam,
  sameDetailList,
  sanitizeDetailFilter,
  serializeSlotDetailsParam
} from './slot-details';

describe('slot detail filters', () => {
  it('round-trips stats, aptitudes, skills, and support cards through the draft model', () => {
    const original: DetailFilter[] = [
      { kind: 'number', field: 'speed', min: 1500, max: 1800 },
      { kind: 'number', field: 'wit', max: 1200 },
      { kind: 'number', field: 'skillPoints', min: 3400, max: 4800 },
      { kind: 'aptitude', field: 'surface', mode: 'not', grade: 1 },
      { kind: 'aptitude', field: 'distance', mode: 'atLeast', grade: 8 },
      { kind: 'skill', id: 200331 },
      { kind: 'skill', id: 202051, exclude: true },
      { kind: 'support', id: 30028, lb: 4 },
      { kind: 'support', id: 30014, exclude: true }
    ];

    const draft = detailsToDraft(original);
    const converted = draftToDetails(draft);

    expect(converted.errors).toEqual({});
    expect(converted.details).toEqual(original);
    expect(draftFilterCount(draft)).toBe(9);
    expect(draftHasAnyInput(draft)).toBe(true);
  });

  it('accepts formatted integer stats and rejects invalid bounds or ranges', () => {
    const draft = emptySlotDraft();
    draft.stats.speed = { min: ' 1,600 ', max: '1 850' };
    draft.stats.stamina = { min: '900', max: '800' };
    draft.stats.power = { min: '-10', max: '' };
    draft.stats.guts = { min: '12.5', max: '' };
    draft.stats.wit = { min: '0', max: '100001' };

    const result = draftToDetails(draft);

    expect(result.details).toEqual([{ kind: 'number', field: 'speed', min: 1600, max: 1850 }]);
    expect(result.errors.stamina).toBe('Min cannot exceed Max.');
    expect(result.errorTargets.stamina).toBe('both');
    expect(result.errors.power).toBe('Use a whole number.');
    expect(result.errorTargets.power).toBe('min');
    expect(result.errors.guts).toBe('Use a whole number.');
    expect(result.errors.wit).toBe('Use 0 to 100,000.');
    expect(result.errorTargets.wit).toBe('max');
  });

  it('compares detail lists canonically regardless of order and resolves inherited skill labels cleanly', () => {
    const first: DetailFilter[] = [
      { kind: 'number', field: 'wit', min: 1100 },
      { kind: 'skill', id: 200331 }
    ];
    const reordered: DetailFilter[] = [
      { kind: 'skill', id: 200331 },
      { kind: 'number', field: 'wit', min: 1100 }
    ];
    const different: DetailFilter[] = [
      { kind: 'skill', id: 200331, exclude: true },
      { kind: 'number', field: 'wit', min: 1100 }
    ];

    expect(sameDetailList(first, reordered)).toBe(true);
    expect(sameDetailList(first, different)).toBe(false);

    const skills = new Map([
      [100011, { skill_id: 100011, name: 'Shooting Star', rarity: 4, icon: 'utx_ico_skill_20013' }],
      [910071, { skill_id: 910071, name: 'Angling', rarity: 1, icon: '' }],
      [
        910081,
        { skill_id: 910081, name: 'Red Shift (Inherited)', rarity: 1, icon: '', inherited: true }
      ]
    ]);

    expect(formatSkillDisplay(910071, skills).name).toBe('Angling (Inherited)');
    expect(formatSkillDisplay(910081, skills).name).toBe('Red Shift (Inherited)');
    expect(formatSkillDisplay(900011, skills).name).toBe('Shooting Star (Inherited)');
  });

  it('enforces the 24-detail server limit per runner slot', () => {
    const draft = emptySlotDraft();
    draft.skills = Array.from({ length: MAX_SLOT_DETAILS + 1 }, (_, index) => ({
      id: 200000 + index + 1,
      exclude: false
    }));

    const result = draftToDetails(draft);

    expect(result.errors.limit).toContain('24');
  });

  it('sanitizes untrusted detail filters and URL parameters strictly', () => {
    expect(sanitizeDetailFilter({ kind: 'number', field: 'speed' })).toBeNull();
    expect(
      sanitizeDetailFilter({ kind: 'number', field: 'speed', min: 1200, max: 1000 })
    ).toBeNull();
    expect(
      sanitizeDetailFilter({ kind: 'aptitude', field: 'distance', mode: 'atLeast', grade: 9 })
    ).toBeNull();
    expect(sanitizeDetailFilter({ kind: 'skill', id: 0 })).toBeNull();
    expect(sanitizeDetailFilter({ kind: 'support', id: 30028, lb: 5 })).toBeNull();
    expect(sanitizeDetailFilter({ kind: 'support', id: 30028, lb: 0, exclude: true })).toEqual({
      kind: 'support',
      id: 30028,
      exclude: true,
      lb: 0
    });

    const slotDetails: [DetailFilter[], DetailFilter[], DetailFilter[]] = [
      [{ kind: 'number', field: 'speed', min: 1600 }],
      [],
      [{ kind: 'aptitude', field: 'style', mode: 'exact', grade: 7 }]
    ];
    const detailExclusions: Requirement[] = [
      { style: 6, exclude: true, details: [{ kind: 'skill', id: 200331 }] }
    ];

    const encoded = serializeSlotDetailsParam(slotDetails, detailExclusions);
    const decoded = parseSlotDetailsParam(encoded);

    expect(decoded.slotDetails).toEqual(slotDetails);
    expect(decoded.detailExclusions).toEqual(detailExclusions);
    expect(parseSlotDetailsParam('not-json')).toEqual({
      slotDetails: [[], [], []],
      detailExclusions: []
    });
  });

  it('merges slot details cleanly without mutating base slots or exceeding 12 total clauses', () => {
    const base: Requirement[] = [{ style: 1 }, {}, {}, { style: 6, exclude: true }];
    const merged = mergeSlotDetails(
      base,
      [[{ kind: 'number', field: 'speed', min: 1600 }], [], []],
      [{ exclude: true, details: [{ kind: 'support', id: 30028, lb: 4 }] }]
    );

    expect(base[0]).toEqual({ style: 1 });
    expect(merged).toEqual([
      { style: 1, details: [{ kind: 'number', field: 'speed', min: 1600 }] },
      {},
      {},
      { style: 6, exclude: true },
      { exclude: true, details: [{ kind: 'support', id: 30028, lb: 4 }] }
    ]);
    expect(hasRequirement({ details: [{ kind: 'skill', id: 200331 }] })).toBe(true);
  });

  it('formats concise detail labels without middots, em-dashes, or semicolons', () => {
    const skills = new Map([
      [200331, { skill_id: 200331, name: 'Groundwork', rarity: 1, icon: '' }],
      [910071, { skill_id: 910071, name: 'Angling', rarity: 4, icon: '', inherited: true }]
    ]);
    const supports = new Map([
      [
        '30028',
        {
          id: '30028',
          name: 'Kitasan Black',
          rarity: 3,
          type: 'speed',
          release_date: '2025-01-01',
          isReleased_en: true
        }
      ]
    ]);

    expect(formatDetailFilter({ kind: 'number', field: 'speed', min: 1500, max: 1800 })).toBe(
      'Speed 1,500-1,800'
    );
    expect(formatDetailFilter({ kind: 'number', field: 'stamina', min: 1000 })).toBe(
      'Stamina 1,000+'
    );
    expect(formatDetailFilter({ kind: 'number', field: 'wit', max: 900 })).toBe('Wit <= 900');
    expect(formatDetailFilter({ kind: 'number', field: 'skillPoints', min: 3500, max: 5000 })).toBe(
      'Effective SP 3,500-5,000'
    );
    expect(formatDetailFilter({ kind: 'number', field: 'skillPoints', min: 4000 })).toBe(
      'Effective SP 4,000+'
    );
    expect(formatDetailFilter({ kind: 'number', field: 'skillPoints', max: 3000 })).toBe(
      'Effective SP <= 3,000'
    );
    expect(
      formatDetailFilter({ kind: 'aptitude', field: 'distance', mode: 'atLeast', grade: 8 })
    ).toBe('Distance >= S');
    expect(formatDetailFilter({ kind: 'skill', id: 200331 }, { skills })).toBe('Groundwork');
    expect(formatDetailFilter({ kind: 'skill', id: 910071, exclude: true }, { skills })).toBe(
      'Without Angling (Inherited)'
    );
    expect(formatDetailFilter({ kind: 'support', id: 30028, lb: 4 }, { supports })).toBe(
      'Kitasan Black (SSR Speed) MLB'
    );
    expect(
      formatDetailFilter({ kind: 'support', id: 30028, lb: 0, exclude: true }, { supports })
    ).toBe('Without Kitasan Black (SSR Speed) 0LB');
  });

  it('builds skill and support picker options while excluding already selected IDs', () => {
    const skills = new Map([
      [200331, { skill_id: 200331, name: 'Groundwork', rarity: 1, icon: 'utx_ico_skill_20011' }],
      [910071, { skill_id: 910071, name: 'Angling', rarity: 4, icon: '', inherited: true }],
      [999999, { skill_id: 999999, name: 'Unreleased', rarity: 1, icon: '' }]
    ]);

    const skillOptions = buildSkillPickerOptions(
      skills,
      new Set([200331, 910071]),
      new Set([200331])
    );

    expect(skillOptions.map((option) => option.value)).toEqual(['910071']);
    expect(skillOptions[0]?.label).toBe('Angling (Inherited)');

    const supports = [
      {
        id: '30028',
        name: 'Kitasan Black',
        cardTitle: 'Fire at My Heels',
        rarity: 3,
        type: 'speed',
        release_date: '2025-07-16',
        isReleased_en: true
      },
      {
        id: '30014',
        name: 'Super Creek',
        rarity: 3,
        type: 'stamina',
        release_date: '2025-06-26',
        isReleased_en: true
      }
    ];

    const supportOptions = buildSupportPickerOptions(supports, new Set([30014]));

    expect(supportOptions.map((option) => option.value)).toEqual(['30028']);
    expect(supportOptions[0]?.label).toContain('Kitasan Black');
  });

  it('matches teams on stat bounds, aptitudes, skills, support cards, and exclusions', () => {
    const members = [
      {
        card: 100101,
        chara: 1001,
        style: 1 as const,
        skillPoints: 4200,
        stats: [1650, 950, 1200, 800, 1100] as [number, number, number, number, number],
        aptitudes: ['S', 'A', 'B'] as [string, string, string],
        skills: [
          [200331, 1],
          [910071, 1]
        ] as [number, number][],
        deck: [
          { position: 1, id: 30028, lb: 4, exp: 0 },
          { position: 2, id: 30014, lb: 2, exp: 0 }
        ]
      },
      {
        card: 100201,
        chara: 1002,
        style: 2 as const,
        skillPoints: 3600,
        stats: [1400, 1100, 1000, 700, 900] as [number, number, number, number, number],
        aptitudes: ['A', 'A', 'A'] as [string, string, string],
        skills: [[200132, 1]] as [number, number][],
        deck: [{ position: 1, id: 30028, lb: 1, exp: 0 }]
      },
      {
        card: 100301,
        chara: 1003,
        style: 6 as const,
        skillPoints: 2500,
        stats: [700, 600, 500, 400, 1250] as [number, number, number, number, number],
        aptitudes: ['E', 'A', 'A'] as [string, string, string],
        skills: [[202051, 1]] as [number, number][],
        deck: []
      }
    ];

    const passingSlot: Requirement = {
      style: 1,
      details: [
        { kind: 'number', field: 'speed', min: 1600, max: 1700 },
        { kind: 'number', field: 'skillPoints', min: 4000, max: 4500 },
        { kind: 'aptitude', field: 'distance', mode: 'exact', grade: 8 },
        { kind: 'aptitude', field: 'surface', mode: 'atLeast', grade: 7 },
        { kind: 'aptitude', field: 'style', mode: 'atMost', grade: 6 },
        { kind: 'skill', id: 200331 },
        { kind: 'skill', id: 202051, exclude: true },
        { kind: 'support', id: 30028, lb: 4 }
      ]
    };

    expect(matchesTeam(members, [passingSlot, {}, {}])).toBe(true);
    expect(
      matchesTeam(members, [
        { style: 1, details: [{ kind: 'number', field: 'skillPoints', min: 4500 }] },
        {},
        {}
      ])
    ).toBe(false);
    expect(
      matchesTeam(members, [{ style: 1, details: [{ kind: 'support', id: 30028, lb: 3 }] }, {}, {}])
    ).toBe(false);
    expect(
      matchesTeam(members, [
        { style: 1, details: [{ kind: 'aptitude', field: 'distance', mode: 'not', grade: 8 }] },
        {},
        {}
      ])
    ).toBe(false);
    expect(
      matchesTeam(members, [
        {},
        {},
        {},
        { exclude: true, details: [{ kind: 'skill', id: 202051 }] }
      ])
    ).toBe(false);
    expect(
      matchesTeam(members, [
        {},
        {},
        {},
        { exclude: true, details: [{ kind: 'number', field: 'wit', min: 1300 }] }
      ])
    ).toBe(true);
  });

  it('uses recomputed effective SP when a skill catalog is supplied to matchesTeam', () => {
    const skillCatalog = new Map([
      [
        200151,
        {
          skill_id: 200151,
          name: 'Firm Conditions ◎',
          rarity: 1,
          icon: 'utx_ico_skill_10031.webp',
          baseCost: 110
        }
      ],
      [
        200152,
        {
          skill_id: 200152,
          name: 'Firm Conditions ○',
          rarity: 1,
          icon: 'utx_ico_skill_10031.webp',
          baseCost: 90
        }
      ],
      [
        200153,
        {
          skill_id: 200153,
          name: 'Firm Conditions ×',
          rarity: 1,
          icon: 'utx_ico_skill_10034.webp',
          baseCost: 50
        }
      ],
      [
        200154,
        {
          skill_id: 200154,
          name: 'Firm Course Menace',
          rarity: 2,
          icon: 'utx_ico_skill_10032.webp',
          baseCost: 130
        }
      ],
      [
        201331,
        {
          skill_id: 201331,
          name: 'Technician',
          rarity: 2,
          icon: 'utx_ico_skill_20042.webp',
          baseCost: 120
        }
      ],
      [
        201332,
        {
          skill_id: 201332,
          name: 'Shrewd Step',
          rarity: 1,
          icon: 'utx_ico_skill_20041.webp',
          baseCost: 120
        }
      ],
      [
        100301111,
        {
          skill_id: 100301111,
          name: 'Talented Technique',
          rarity: 6,
          icon: 'utx_ico_skill_20046.webp',
          evolvesFrom: 201331
        }
      ]
    ]);

    const members = [
      {
        card: 100301,
        chara: 1003,
        style: 2 as const,
        skillPoints: 180,
        skills: [
          [200154, 1],
          [100301111, 1]
        ] as [number, number][]
      },
      { card: 100201, chara: 1002, style: 6 as const, skillPoints: 2500, skills: [] },
      { card: 100401, chara: 1004, style: 6 as const, skillPoints: 2500, skills: [] }
    ];

    const slotUnder400: Requirement = {
      style: 2,
      details: [{ kind: 'number', field: 'skillPoints', min: 100, max: 400 }]
    };
    const slotExactEffective: Requirement = {
      style: 2,
      details: [{ kind: 'number', field: 'skillPoints', min: 570, max: 570 }]
    };

    expect(matchesTeam(members, [slotUnder400, {}, {}], skillCatalog)).toBe(false);
    expect(matchesTeam(members, [slotExactEffective, {}, {}], skillCatalog)).toBe(true);
  });
});
