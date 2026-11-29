import { setupResourceFixtures } from '../../../../tests/fixtures/resource-setup';

import { describe, expect, it } from 'vitest';
import {
  assignRaceWinSlots,
  loadOptimalRaceRecommendations,
  loadRaceHistory,
  loadRaceSaddleIndex,
  loadRaceSchedule,
  optimalRaceSchedule,
  raceHistorySchedule
} from './races';

setupResourceFixtures();

describe('shared Angular race catalog', () => {
  it('assigns wins in array order to distinct slots, matching race history', async () => {
    const schedule = await loadRaceSchedule(),
      saddles = await loadRaceSaddleIndex();

    for (const [wins, expected] of [
      [
        [11, 23],
        ['classic-11-2:101901', 'senior-11-2:101801']
      ],
      [
        [23, 11],
        ['classic-11-2:101801', 'senior-11-2:101901']
      ],
      [
        [11, 11],
        ['classic-11-2:101901', 'senior-11-2:101901']
      ],
      [
        [11, 23, 11],
        ['classic-11-2:101901', 'senior-11-2:101801']
      ]
    ] as const) {
      const selected = assignRaceWinSlots(schedule, saddles, wins);
      expect(selected.map((entry) => entry.key)).toEqual(expected);
      expect(selected.map((entry) => entry.winIndex)).toEqual([0, 1]);
      const history = await loadRaceHistory(wins, []);
      expect(
        history.map((entry) => `${entry.year}-${entry.month}-${entry.half}:${entry.id}`)
      ).toEqual(expected);
    }

    expect(assignRaceWinSlots(schedule, saddles, [999999, 11])).toEqual([
      { key: 'classic-11-2:101901', winIndex: 1 }
    ]);
  });

  it('decodes program * 100 + placement and does not duplicate its win saddle', async () => {
    const history = await loadRaceHistory([30], [102]);
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ name: 'February Stakes', position: 2, won: false });
    expect(raceHistorySchedule(history).flatMap((year) => year.slots)).toHaveLength(1);
  });

  it('resolves saddle-only wins and preserves their chronological schedule', async () => {
    const history = await loadRaceHistory([30], []);
    expect(history[0]).toMatchObject({
      name: 'February Stakes',
      position: 1,
      won: true,
      month: 2,
      half: 2
    });
  });

  it('places run results in career order instead of the first free year', async () => {
    const career = [
      ['Hanshin Juvenile Fillies', 623, 'junior'],
      ['Hopeful Stakes', 625, 'junior'],
      ['Oka Sho', 162, 'classic'],
      ['NHK Mile Cup', 164, 'classic'],
      ['Tokyo Yushun (Japanese Derby)', 166, 'classic'],
      ['Japan Dirt Derby', 1023, 'classic'],
      ['Sprinters Stakes', 75, 'classic'],
      ['Shuka Sho', 167, 'classic'],
      ['Mile Championship', 78, 'classic'],
      ['Champions Cup', 80, 'classic'],
      ['Tokyo Daishoten', 1027, 'classic'],
      ['February Stakes', 1, 'senior'],
      ['Osaka Hai', 3, 'senior'],
      ['Tenno Sho (Spring)', 4, 'senior'],
      ['Victoria Mile', 5, 'senior'],
      ['Yasuda Kinen', 73, 'senior'],
      ['Takarazuka Kinen', 74, 'senior'],
      ['Mainichi Okan', 86, 'senior'],
      ['Tenno Sho (Autumn)', 76, 'senior'],
      ['Queen Elizabeth II Cup', 77, 'senior'],
      ['Japan Cup', 79, 'senior'],
      ['Arima Kinen', 81, 'senior']
    ] as const;

    const wonEveryRace = career.map(([, programId]) => programId * 100 + 1);
    const singleRaceSaddles = [
      10, 11, 12, 13, 14, 15, 17, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 32, 34, 35, 38, 65
    ];
    const crownSaddles = [2, 4, 5, 6, 7, 9];

    const history = await loadRaceHistory([...crownSaddles, ...singleRaceSaddles], wonEveryRace);

    expect(history.map((entry) => [entry.name, entry.year])).toEqual(
      career.map(([name, , year]) => [name, year])
    );
  });

  it('keeps a race that was run in both years on both turns', async () => {
    const classicYasuda = 7301,
      classicMileChampionship = 7801,
      seniorYasuda = 7301,
      seniorMileChampionship = 7801,
      seniorArima = 8111;

    const history = await loadRaceHistory(
      [7, 21, 23],
      [classicYasuda, classicMileChampionship, seniorYasuda, seniorMileChampionship, seniorArima]
    );

    expect(history.map((entry) => `${entry.year}:${entry.name}:${entry.position}`)).toEqual([
      'classic:Yasuda Kinen:1',
      'classic:Mile Championship:1',
      'senior:Yasuda Kinen:1',
      'senior:Mile Championship:1',
      'senior:Arima Kinen:11'
    ]);
  });

  it('still shows a run result that arrives out of career order', async () => {
    const seniorFebruaryStakes = 101,
      juniorHopefulStakes = 62501;

    const history = await loadRaceHistory([], [seniorFebruaryStakes, juniorHopefulStakes]);

    expect(history.map((entry) => `${entry.year}:${entry.name}`)).toEqual([
      'junior:Hopeful Stakes',
      'senior:February Stakes'
    ]);
  });

  it('reads a crown saddle as a title, not as another win of its races', async () => {
    const springAutumnMileCrown = 7,
      yasudaKinen = 21,
      mileChampionship = 23;

    const history = await loadRaceHistory(
      [springAutumnMileCrown, yasudaKinen, mileChampionship],
      []
    );

    expect(history.map((entry) => `${entry.year}:${entry.name}`)).toEqual([
      'classic:Yasuda Kinen',
      'classic:Mile Championship'
    ]);
  });

  it('gives a single-year win its turn before a repeatable race takes it', async () => {
    const tennoShoAutumn = 15,
      shukaSho = 28;

    const history = await loadRaceHistory([tennoShoAutumn, shukaSho], []);

    expect(history.map((entry) => `${entry.year}:${entry.name}`)).toEqual([
      'classic:Shuka Sho',
      'senior:Tenno Sho (Autumn)'
    ]);
  });

  it('matches Angular +6/+3 G1 overlap recommendations', async () => {
    const recommendations = await loadOptimalRaceRecommendations([30], [30, 20]);
    expect(
      recommendations.slice(0, 2).map(({ name, affinityGain }) => ({ name, affinityGain }))
    ).toEqual([
      { name: 'February Stakes', affinityGain: 6 },
      { name: 'Takamatsunomiya Kinen', affinityGain: 3 }
    ]);

    expect(optimalRaceSchedule(recommendations).flatMap((year) => year.slots)).toHaveLength(2);
  });

  it('reserves one race per turn and moves repeatable G1s to the next available year', async () => {
    const recommendations = await loadOptimalRaceRecommendations([16, 20], [16, 17, 15]);
    expect(recommendations.find((race) => race.saddleId === 16)).toMatchObject({
      year: 'classic',
      month: 10,
      half: 2,
      affinityGain: 6
    });

    expect(recommendations.find((race) => race.saddleId === 15)).toMatchObject({
      year: 'senior',
      month: 10,
      half: 2
    });

    const slots = optimalRaceSchedule(recommendations).flatMap((year) => year.slots);
    expect(slots.filter((slot) => slot.id.startsWith('senior-3-2-'))).toHaveLength(1);
    expect(new Set(slots.map((slot) => slot.id.split('-').slice(0, 3).join('-'))).size).toBe(
      slots.length
    );
    expect(
      optimalRaceSchedule(recommendations)
        .find((year) => year.id === 'senior')!
        .slots.map((slot) => slot.id.split('-')[1])
    ).toEqual(['3', '10']);
  });
});
