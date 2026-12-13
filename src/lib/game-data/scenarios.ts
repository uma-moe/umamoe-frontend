import { scenarioLogo } from '@/lib/game-assets/art-links';

export interface Scenario {
  id: number;
  /** The name the global client uses, or the best-known English name for scenarios it has not released. */
  label: string;
  /** Older and Japanese-era names that queries written before the rename still use. */
  aliases?: string[];
  image: string;
}

// card_rarity_data base stats plus single_mode_scenario.max_* in the Global and JP masters.
// The scenario caps can be raised by inheritance, up to the game's upper limit.
const baseCaps: Readonly<Record<number, readonly [number, number, number, number, number]>> = {
  1: [1400, 1400, 1400, 1400, 1400],
  2: [1300, 1300, 1300, 1300, 1800],
  3: [1600, 1300, 1300, 1500, 1300],
  4: [1200, 1900, 1200, 1200, 1500],
  5: [1500, 1400, 1500, 1300, 1300],
  6: [1600, 1600, 1500, 1500, 1300],
  7: [1700, 1500, 1500, 1500, 1300],
  8: [1750, 1000, 1700, 1700, 1350],
  9: [1750, 1700, 1500, 1300, 1300],
  10: [1850, 1600, 1600, 1500, 1450],
  11: [1850, 1700, 1700, 1600, 1300],
  12: [1900, 1800, 1700, 1700, 1400],
  13: [2100, 1700, 1700, 1700, 1800]
};

export function scenarioStatCaps(id: number | null) {
  const values = id === null ? undefined : baseCaps[id];
  if (!values) return null;

  const [speed, stamina, power, guts, wit] = values;
  return { speed, stamina, power, guts, wit, upperLimit: id === 13 ? 2500 : 2000 };
}

export const scenarios: Scenario[] = [
  {
    id: 1,
    label: 'URA Finale',
    aliases: ['URA Finals', 'URA'],
    image: scenarioLogo(1)
  },
  {
    id: 2,
    label: 'Unity Cup',
    aliases: ['Aoharu', 'Aoharu Cup'],
    image: scenarioLogo(2)
  },
  {
    id: 3,
    label: 'Grand Concert',
    aliases: ['Grand Live', 'GL'],
    image: scenarioLogo(3)
  },
  {
    id: 4,
    label: 'Trackblazer',
    aliases: ['MANT', 'Make a New Track'],
    image: scenarioLogo(4)
  },
  {
    id: 5,
    label: 'Grandmasters',
    aliases: ['Grand Masters'],
    image: scenarioLogo(5)
  },
  {
    id: 6,
    label: 'Project L’Arc',
    aliases: ['LArc', "L'Arc"],
    image: scenarioLogo(6)
  },
  {
    id: 7,
    label: 'U.A.F.',
    aliases: ['UAF'],
    image: scenarioLogo(7)
  },
  {
    id: 8,
    label: 'Great Food Festival',
    image: scenarioLogo(8)
  },
  {
    id: 9,
    label: 'Run! Mecha Umamusume',
    image: scenarioLogo(9)
  },
  {
    id: 10,
    label: 'The Twinkle Legends',
    image: scenarioLogo(10)
  },
  {
    id: 11,
    label: 'Design Your Island',
    image: scenarioLogo(11)
  },
  {
    id: 12,
    label: 'The Everlasting Yukoma Hot Springs',
    image: scenarioLogo(12)
  },
  {
    id: 13,
    label: 'Beyond Dreams',
    image: scenarioLogo(13)
  }
];

/** The scenario's display name, or undefined for an id this list does not know yet. */
export function scenarioLabel(id: number): string | undefined {
  return scenarios.find((scenario) => scenario.id === id)?.label;
}
