import { describe, expect, it } from 'vitest';
import { decodeGachaPoolMembers } from './gacha-pool-members';

describe('published gacha pool members', () => {
  it('lists a chain start in full and every rarity it names', () => {
    const pools = decodeGachaPoolMembers({
      version: 42,
      character: [
        {
          gacha_id: 30001,
          changes: [
            { rarity: 1, members: [100501] },
            { rarity: 2, members: [100401] },
            { rarity: 3, members: [100301, 100101, 100201] }
          ]
        }
      ],
      support: []
    });

    expect(pools.character.get(30001)).toEqual({
      1: [100501],
      2: [100401],
      3: [100301, 100101, 100201]
    });
    expect(pools.support.size).toBe(0);
  });

  it('takes removed cards out of the list before it and puts added cards at its end', () => {
    const pools = decodeGachaPoolMembers({
      character: [
        { gacha_id: 30001, changes: [{ rarity: 3, members: [100101, 100201, 100301] }] },
        { gacha_id: 30002, changes: [{ rarity: 3, added: [100601], removed: [100201] }] }
      ]
    });

    expect(pools.character.get(30001)?.[3]).toEqual([100101, 100201, 100301]);
    expect(pools.character.get(30002)?.[3]).toEqual([100101, 100301, 100601]);
  });

  it('keeps the pool before it for a scout without changes', () => {
    const pools = decodeGachaPoolMembers({
      support: [
        { gacha_id: 30003, changes: [{ rarity: 3, members: [30001, 30002] }] },
        { gacha_id: 30005 },
        { gacha_id: 30007, changes: [{ rarity: 2, added: [20001] }] }
      ]
    });

    expect(pools.support.get(30005)).toEqual({ 1: [], 2: [], 3: [30001, 30002] });
    expect(pools.support.get(30007)).toEqual({ 1: [], 2: [20001], 3: [30001, 30002] });
  });

  it('replaces a list when a later scout names it in full, even with no cards', () => {
    const pools = decodeGachaPoolMembers({
      character: [
        {
          gacha_id: 30001,
          changes: [
            { rarity: 2, members: [100401] },
            { rarity: 3, members: [100101, 100201] }
          ]
        },
        {
          gacha_id: 30002,
          changes: [
            { rarity: 2, members: [] },
            { rarity: 3, members: [100201, 100101] }
          ]
        }
      ]
    });

    expect(pools.character.get(30002)).toEqual({ 1: [], 2: [], 3: [100201, 100101] });
  });

  it('chains the card types apart', () => {
    const pools = decodeGachaPoolMembers({
      character: [{ gacha_id: 30001, changes: [{ rarity: 3, members: [100101] }] }],
      support: [{ gacha_id: 30002, changes: [{ rarity: 3, added: [30001] }] }]
    });

    expect(pools.character.has(30002)).toBe(false);
    expect(pools.support.get(30002)?.[3]).toEqual([30001]);
  });

  it('ends a chain at the first scout it cannot read, since later ones build on it', () => {
    const pools = decodeGachaPoolMembers({
      character: [
        { gacha_id: 30001, changes: [{ rarity: 3, members: [100101] }] },
        { gacha_id: 30002, changes: [{ rarity: 4, added: [100201] }] },
        { gacha_id: 30003, changes: [{ rarity: 3, added: [100301] }] }
      ],
      support: [
        { gacha_id: 30004, changes: [{ rarity: 3, members: [30001] }] },
        { gacha_id: 30006, changes: [{ rarity: 3, added: ['30002'] }] }
      ]
    });

    expect([...pools.character.keys()]).toEqual([30001]);
    expect([...pools.support.keys()]).toEqual([30004]);
  });

  it('has no pools for a resource of another shape', () => {
    for (const resource of [undefined, null, [], 'pools', { character: {} }]) {
      const pools = decodeGachaPoolMembers(resource);

      expect(pools.character.size).toBe(0);
      expect(pools.support.size).toBe(0);
    }
  });
});
