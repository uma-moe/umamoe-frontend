import { describe, expect, it } from 'vitest';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-card-details';
import {
  hasRankScores,
  isLowUseCard,
  parseSupportCardUsage,
  supportCardUsageRows
} from './support-card-usage';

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
  styleTotals: {
    '2': { owners: 50, teams: 60, runners: 90, runnersWithDeck: 90, topTeams: 8, topOwners: 5 },
    '3': { owners: 40, teams: 45, runners: 60, runnersWithDeck: 58, topTeams: 4, topOwners: 4 }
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
      teamCI: [0.25, 0.35],
      runnerExposures: 450,
      individualWins: 45,
      styles: {
        '2': {
          owners: 15,
          teams: 20,
          runners: 25,
          limitBreaks: [0, 0, 5, 0, 20],
          topOwners: 5,
          teamExposures: 200,
          teamWins: 80,
          teamCI: [0.33, 0.47],
          runnerExposures: 250,
          individualWins: 20
        }
      }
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

  it('gives each running style its own totals and only the cards that style carries', () => {
    const usage = parseSupportCardUsage(response, 'cm23');

    expect(usage.styles[2]?.totals.owners).toBe(50);
    expect(usage.styles[2]?.cards).toMatchObject([{ id: 30001, owners: 15 }]);
    expect(usage.styles[3]?.cards).toEqual([]);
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
      averageLimitBreak: 3.5,
      teamWinRate: 0.3,
      topThreeRate: undefined
    });
    expect(row?.topLift).toBeCloseTo(3);
    expect(row?.carryShare).toBeCloseTo(1 / 3);
  });

  it('measures a style slice against that style alone', () => {
    const paceChasers = parseSupportCardUsage(response, 'cm23').styles[2];
    if (!paceChasers) throw new Error('The fixture has Pace Chaser usage.');

    const [row] = supportCardUsageRows(paceChasers, catalog);

    expect(row).toMatchObject({ ownerShare: 0.3, topShare: 1, teamWinRate: 0.4 });
  });

  it('leaves the title empty for a card without one', () => {
    const usage = parseSupportCardUsage(response, 'cm23');
    const untitled = new Map([[30001, { ...kitasanBlack, cardTitle: undefined }]]);

    const [row] = supportCardUsageRows(usage, untitled);

    expect(row?.title).toBe('');
  });

  it('reads the top-three rate when the simulation kept finishing orders', () => {
    const [card] = response.cards;
    const withPlacements = {
      ...response,
      cards: [{ ...card, runnerTop3: 225, runnerTop3CI: [0.45, 0.55] }]
    };

    const [row] = supportCardUsageRows(parseSupportCardUsage(withPlacements, 'cm23'), catalog);

    expect(row).toMatchObject({ topThreeRate: 0.5, topThreeRateCI: [0.45, 0.55] });
  });

  it('compares top rank scorers with every scored runner', () => {
    const [card] = response.cards;
    const withRankScores = {
      ...response,
      totals: { ...response.totals, topScorers: 40, scoredRunners: 400 },
      cards: [{ ...card, topScorers: 20, scoredRunners: 40, scoreSum: 600_000 }]
    };

    const [row] = supportCardUsageRows(parseSupportCardUsage(withRankScores, 'cm23'), catalog);

    expect(row?.rankScores?.topScorerShare).toBe(0.5);
    expect(row?.rankScores?.topScorerLift).toBeCloseTo(5);
    expect(row?.rankScores?.averageScore).toBe(15_000);
  });

  it('has no rank view for a slice without scored runners, like debuffers', () => {
    const debuffers = {
      ...response.styleTotals['2'],
      rankScores: { topScorers: 0, scoredRunners: 0 }
    };

    expect(hasRankScores({ totals: debuffers, cards: [] })).toBe(false);
  });

  it('leaves rank scores out for datasets published without them', () => {
    const [row] = supportCardUsageRows(parseSupportCardUsage(response, 'cm23'), catalog);

    expect(row?.rankScores).toBeUndefined();
  });

  it('keeps a card the catalog does not know under its id', () => {
    const usage = parseSupportCardUsage(response, 'cm23');

    const [row] = supportCardUsageRows(usage, new Map());

    expect(row).toMatchObject({ name: 'Card 30001', type: undefined });
  });
});

describe('isLowUseCard', () => {
  it('treats cards below half a percent of players as low use', () => {
    expect(isLowUseCard({ ownerShare: 0.0049 })).toBe(true);
    expect(isLowUseCard({ ownerShare: 0.005 })).toBe(false);
  });
});
