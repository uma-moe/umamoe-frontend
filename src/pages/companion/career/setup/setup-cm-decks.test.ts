import { describe, expect, it } from 'vitest';
import type { Performer } from '@/pages/competitive/hakuraku-types';
import { aggregateCmTeamDecks } from './setup-cm-decks';

const sampleTeams: Performer[] = [
  {
    id: 't1',
    owner: { id: 'o1', names: ['Player 1'] },
    wins: 10,
    n: 20,
    ci: [0.3, 0.7],
    memberWins: [5, 3, 2],
    members: [
      {
        id: 'm1',
        card: 100601,
        chara: 1006,
        style: 2,
        racingStyle: 2,
        score: 25000,
        deck: [
          { position: 1, id: 30028, lb: 4, exp: 0 },
          { position: 2, id: 30010, lb: 4, exp: 0 }
        ]
      },
      {
        id: 'm2',
        card: 100101,
        chara: 1001,
        style: 3,
        racingStyle: 3,
        score: 24500,
        deck: [
          { position: 1, id: 30028, lb: 2, exp: 0 },
          { position: 2, id: 30016, lb: 4, exp: 0 }
        ]
      }
    ]
  },
  {
    id: 't2',
    owner: { id: 'o2', names: ['Player 2'] },
    wins: 8,
    n: 20,
    ci: [0.2, 0.6],
    memberWins: [4, 2, 2],
    members: [
      {
        id: 'm3',
        card: 100201,
        chara: 1002,
        style: 2,
        racingStyle: 2,
        score: 24000,
        deck: [
          { position: 1, id: 30028, lb: 4, exp: 0 },
          { position: 2, id: 30036, lb: 4, exp: 0 }
        ]
      }
    ]
  }
];

describe('aggregateCmTeamDecks', () => {
  it('computes support card usage percentages across all styles and per style', () => {
    const all = aggregateCmTeamDecks(sampleTeams, null);
    expect(all.deckCount).toBe(3);
    expect(all.metrics.get(30028)?.usagePct).toBeCloseTo(100, 1);
    expect(all.metrics.get(30010)?.usagePct).toBeCloseTo(33.33, 1);

    const pace = aggregateCmTeamDecks(sampleTeams, 2);
    expect(pace.deckCount).toBe(2);
    expect(pace.metrics.get(30028)?.usagePct).toBeCloseTo(100, 1);
    expect(pace.metrics.get(30010)?.usagePct).toBeCloseTo(50, 1);
    expect(pace.metrics.get(30016)).toBeUndefined();
  });
});
