import { describe, expect, it } from 'vitest';
import type { ChoiceRewardOptionPayload } from '../../companion-live-state';
import { buildDateOptions } from './date-options';

const ENERGY_PARAM = 10;
const MOOD_PARAM = 20;

function gain(paramType: number, amount: number) {
  return { display_id: 1, effect_value_0: paramType, effect_value_1: amount, effect_value_2: 0 };
}

function singleChoice(...branches: ReturnType<typeof gain>[][]): ChoiceRewardOptionPayload[] {
  return [
    {
      choice_number: 1,
      branches: branches.map((gains, index) => ({ branch_index: index, gains }))
    }
  ];
}

const UNLOCK_STORY = 100;
const FIRST_DATE_STORY = 101;

const supportChains = new Map([[30001, [UNLOCK_STORY, FIRST_DATE_STORY, 102, 103]]]);

const eventEffectsCache = new Map<number, ChoiceRewardOptionPayload[]>([
  [
    UNLOCK_STORY,
    [
      {
        choice_number: 1,
        branches: [
          {
            branch_index: 0,
            gains: [{ display_id: 11, effect_value_0: 1, effect_value_1: 0, effect_value_2: 0 }]
          }
        ]
      }
    ]
  ],
  [
    FIRST_DATE_STORY,
    singleChoice(
      [gain(ENERGY_PARAM, 20), gain(MOOD_PARAM, 1)],
      [gain(ENERGY_PARAM, 40), gain(MOOD_PARAM, 1)]
    )
  ]
]);

const riko = {
  name: 'Riko Kashimoto',
  supportCardId: 30001,
  isFriendOrGroup: true,
  chainStep: 1
};

describe('buildDateOptions', () => {
  it('averages the possible results of the next date', () => {
    const [date] = buildDateOptions({
      deckPartners: [riko],
      supportChains,
      eventEffectsCache,
      energy: 20,
      maxEnergy: 100
    });

    expect(date).toMatchObject({
      partnerName: 'Riko Kashimoto',
      datesLeft: 3,
      averageEnergy: 30,
      energyRange: { min: 20, max: 40 },
      averageMood: 1
    });
  });

  it('keeps the full energy for display but only counts usable energy', () => {
    const [date] = buildDateOptions({
      deckPartners: [riko],
      supportChains,
      eventEffectsCache,
      energy: 75,
      maxEnergy: 100
    });

    expect(date).toMatchObject({
      energyRange: { min: 20, max: 40 },
      averageUsableEnergy: 22.5
    });
  });

  it.each([
    { case: 'dates are not unlocked yet', partner: { ...riko, chainStep: 0 } },
    { case: 'the chain is finished', partner: { ...riko, chainStep: 4 } },
    { case: 'the card is not a pal or group card', partner: { ...riko, isFriendOrGroup: false } }
  ])('skips a card when $case', ({ partner }) => {
    const dates = buildDateOptions({
      deckPartners: [partner],
      supportChains,
      eventEffectsCache,
      energy: 50,
      maxEnergy: 100
    });

    expect(dates).toEqual([]);
  });

  it('returns no dates when the event rewards data is missing', () => {
    const dates = buildDateOptions({
      deckPartners: [riko],
      supportChains,
      eventEffectsCache: new Map(),
      energy: 50,
      maxEnergy: 100
    });

    expect(dates).toEqual([]);
  });
});
