import { describe, expect, it } from 'vitest';
import { draftToBuildCode } from './career-draft-pricing';

const targets = {
  speed: 1200,
  stamina: 700,
  power: 900,
  guts: 500,
  wiz: 1100,
  skills: [200331, 200332]
};

describe('draftToBuildCode', () => {
  it('turns a plan into a simulator runner at the plan targets', () => {
    const code = draftToBuildCode({ cardId: 100602, style: 'senko', courseId: 10611, targets });

    expect(code?.courseId).toBe(10611);
    expect(code?.uma1).toMatchObject({
      outfitId: '100602',
      speed: 1200,
      stamina: 700,
      power: 900,
      guts: 500,
      wisdom: 1100,
      strategy: 'Senkou',
      aptitudes: ['senko'],
      skills: ['200331', '200332']
    });
  });

  it('maps every plan style to the simulator strategy', () => {
    const styles = { nige: 'Nige', senko: 'Senkou', sashi: 'Sasi', oikomi: 'Oikomi' };
    for (const [style, strategy] of Object.entries(styles)) {
      const code = draftToBuildCode({ cardId: 100101, style, courseId: null, targets });
      expect(code?.uma1?.strategy).toBe(strategy);
      expect(code?.courseId).toBeUndefined();
    }
  });

  it('refuses a plan with no stat targets to price', () => {
    expect(
      draftToBuildCode({
        cardId: 100602,
        style: 'senko',
        courseId: null,
        targets: { speed: 0, stamina: 0, power: 0, guts: 0, wiz: 0, skills: [] }
      })
    ).toBeNull();
  });
});
