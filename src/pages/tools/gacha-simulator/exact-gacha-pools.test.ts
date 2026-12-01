import { describe, expect, it } from 'vitest';
import type { GachaKind, GachaPool, GachaPoolSource } from '@/lib/gacha-simulator/gacha-draw';
import { exactGachaPool, type ExactGachaPools } from './exact-gacha-pools';
import type { GachaBanner } from './gacha-simulator-repository';

const GACHA_ID = 30149;

function pool(source: GachaPoolSource, kind: GachaKind = 'support'): GachaPool {
  return { id: GACHA_ID, kind, cost: 150, guaranteedRarity: 2, source, entries: [] };
}

function banner(source: GachaPoolSource, kind: GachaKind = 'support'): GachaBanner {
  return { event: { gachaId: GACHA_ID } as GachaBanner['event'], pool: pool(source, kind) };
}

describe('the game pool behind a banner', () => {
  const live = pool('live');
  const preliminary = pool('preliminary');
  const both: ExactGachaPools = {
    live: new Map([[GACHA_ID, live]]),
    preliminary: new Map([[GACHA_ID, preliminary]])
  };

  it('gives a released banner the current game data', () => {
    expect(exactGachaPool(banner('live'), both)).toBe(live);
  });

  it('gives a preliminary banner the preliminary data, or the current data without it', () => {
    const currentOnly: ExactGachaPools = { live: both.live, preliminary: new Map() };

    expect(exactGachaPool(banner('preliminary'), both)).toBe(preliminary);
    expect(exactGachaPool(banner('preliminary'), currentOnly)).toBe(live);
  });

  it('leaves a JP banner on its planner pool', () => {
    expect(exactGachaPool(banner('estimated'), both)).toBeUndefined();
  });

  it('has nothing before the game data is read, or for a pool of the other kind', () => {
    expect(exactGachaPool(banner('live'), undefined)).toBeUndefined();
    expect(exactGachaPool(banner('live', 'character'), both)).toBeUndefined();
  });
});
