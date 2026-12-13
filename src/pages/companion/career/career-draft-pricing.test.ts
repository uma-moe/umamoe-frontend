import { describe, expect, it } from 'vitest';
import { draftToBuildCode } from './career-draft-pricing';

const targets = {
  min_speed: 1200,
  min_stamina: 700,
  min_power: 900,
  min_guts: 500,
  min_wiz: 1100,
  skills: { needed: [200331, 200332], nice: [200341, 200331], avoid: [200351] }
};

describe('draftToBuildCode', () => {
  it('turns a plan into a simulator runner at the plan targets', () => {
    const code = draftToBuildCode({ cardId: 100602, style: 'senko', targets });

    expect(code?.courseId).toBeUndefined();
    expect(code?.uma1).toMatchObject({
      outfitId: '100602',
      speed: 1200,
      stamina: 700,
      power: 900,
      guts: 500,
      wisdom: 1100,
      strategy: 'Senkou',
      aptitudes: ['senko']
    });
  });

  it('prices the needed and nice skills once each and leaves the avoided ones out', () => {
    const code = draftToBuildCode({ cardId: 100602, style: 'senko', targets });

    expect(code?.uma1?.skills).toEqual(['200331', '200332', '200341']);
  });

  it('maps every plan style to the simulator strategy', () => {
    const styles = { nige: 'Nige', senko: 'Senkou', sashi: 'Sasi', oikomi: 'Oikomi' };
    for (const [style, strategy] of Object.entries(styles)) {
      const code = draftToBuildCode({ cardId: 100101, style, targets });
      expect(code?.uma1?.strategy).toBe(strategy);
    }
  });

  it('refuses a plan with no stat targets to price', () => {
    const code = draftToBuildCode({
      cardId: 100602,
      style: 'senko',
      targets: {
        min_speed: 0,
        min_stamina: 0,
        min_power: 0,
        min_guts: 0,
        min_wiz: 0,
        skills: { needed: [], nice: [], avoid: [] }
      }
    });

    expect(code).toBeNull();
  });
});
