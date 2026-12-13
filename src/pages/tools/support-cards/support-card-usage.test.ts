import { describe, expect, it } from 'vitest';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
import { isRareCard, parseSupportCardUsage, supportCardUsageRows } from './support-card-usage';

const response = {
  snapshotId: 'cm23',
  totals: {
    owners: 100,
    teams: 150,
    runners: 450,
    runnersWithDeck: 440,
    topTeams: 15,
    topOwners: 10
  },
  cards: [
    {
      id: 30001,
      owners: 20,
      teams: 30,
      runners: 40,
      limitBreaks: [0, 0, 10, 0, 30],
      topOwners: 6,
      teamExposures: 300,
      teamWins: 90,
      teamCI: [0.25, 0.35]
    }
  ]
};

const kitasanBlack: SupportCardData = {
  id: '30001',
  name: 'Kitasan Black',
  rarity: 3,
  type: 'speed',
  release_date: '2025-06-26',
  cardTitle: '[Fire at My Heels]'
};

const catalog = new Map([[30001, kitasanBlack]]);

describe('parseSupportCardUsage', () => {
  it('rejects a response for another snapshot', () => {
    expect(() => parseSupportCardUsage(response, 'cm24')).toThrow(/do not match/);
  });

  it('rejects limit break counts that are not five whole numbers', () => {
    const card = { ...response.cards[0], limitBreaks: [1, 2, 3] };

    expect(() => parseSupportCardUsage({ ...response, cards: [card] }, 'cm23')).toThrow(
      /limit break/
    );
  });
});

describe('supportCardUsageRows', () => {
  it('turns counts into shares of the field and of the top teams', () => {
    const usage = parseSupportCardUsage(response, 'cm23');

    const [row] = supportCardUsageRows(usage, catalog);

    expect(row).toMatchObject({
      name: 'Kitasan Black',
      title: '[Fire at My Heels]',
      type: 'Speed',
      ownerShare: 0.2,
      topShare: 0.6,
      maxLimitBreakShare: 0.75,
      teamWinRate: 0.3
    });
    expect(row?.topLift).toBeCloseTo(3);
  });

  it('leaves the title empty for a card without one', () => {
    const usage = parseSupportCardUsage(response, 'cm23');
    const untitled = new Map([[30001, { ...kitasanBlack, cardTitle: undefined }]]);

    const [row] = supportCardUsageRows(usage, untitled);

    expect(row?.title).toBe('');
  });

  it('keeps a card the catalog does not know under its id', () => {
    const usage = parseSupportCardUsage(response, 'cm23');

    const [row] = supportCardUsageRows(usage, new Map());

    expect(row).toMatchObject({ name: 'Card 30001', type: undefined });
  });
});

describe('isRareCard', () => {
  it('treats cards below half a percent of players as rare', () => {
    expect(isRareCard({ ownerShare: 0.0049 })).toBe(true);
    expect(isRareCard({ ownerShare: 0.005 })).toBe(false);
  });
});
