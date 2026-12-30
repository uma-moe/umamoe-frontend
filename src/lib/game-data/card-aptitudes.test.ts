import { describe, expect, it } from 'vitest';
import {
  CARD_APTITUDE_FIELDS,
  aptitudeStars,
  cardAptitudes,
  inheritedAptitudeGrade
} from './card-aptitudes';

describe('card aptitudes', () => {
  it('decodes a card into ten grades', () => {
    const falcon = cardAptitudes(104601);
    expect(Object.keys(falcon ?? {})).toHaveLength(CARD_APTITUDE_FIELDS.length);
    // Smart Falcon: Dirt A, Mile A, Medium A, Front A, Turf E.
    expect(falcon).toMatchObject({
      proper_ground_turf: 3,
      proper_ground_dirt: 7,
      proper_distance_mile: 7,
      proper_distance_middle: 7,
      proper_running_style_nige: 7
    });
  });

  it('keeps both cards of a character apart where they differ', () => {
    expect(cardAptitudes(100801)).not.toEqual(cardAptitudes(100802));
  });

  it('returns undefined for a card it does not know', () => {
    expect(cardAptitudes(999999)).toBeUndefined();
    expect(cardAptitudes(0)).toBeUndefined();
  });
});

describe('inherited aptitude grades', () => {
  it('follows the star chart', () => {
    const G = 1;
    const F = 2;
    expect(inheritedAptitudeGrade(G, 0)).toBe(G);
    expect(inheritedAptitudeGrade(G, 1)).toBe(F);
    expect(inheritedAptitudeGrade(G, 4)).toBe(3);
    expect(inheritedAptitudeGrade(G, 7)).toBe(4);
    expect(inheritedAptitudeGrade(G, 10)).toBe(5);
  });

  it('stops at A, because S needs a mid-run inheritance', () => {
    const A = 7;
    expect(inheritedAptitudeGrade(A, 10)).toBe(A);
    expect(inheritedAptitudeGrade(5, 10)).toBe(A);
    expect(inheritedAptitudeGrade(4, 3)).toBe(5);
  });

  it('sums pink stars per aptitude, ignoring other sparks', () => {
    const stars = aptitudeStars([
      { type: 1, factorId: 320, level: 3 },
      { type: 1, factorId: 320, level: 2 },
      { type: 1, factorId: 120, level: 1 },
      { type: 0, factorId: 10, level: 3 }
    ]);

    expect(stars.proper_distance_mile).toBe(5);
    expect(stars.proper_ground_dirt).toBe(1);
    expect(stars.proper_ground_turf).toBe(0);
  });
});
