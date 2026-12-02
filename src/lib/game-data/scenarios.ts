import { scenarioLogo } from '@/lib/game-assets/art-links';

export interface Scenario {
  id: number;
  /** The name the global client uses, or the best-known English name for scenarios it has not released. */
  label: string;
  /** Older and Japanese-era names that queries written before the rename still use. */
  aliases?: string[];
  image: string;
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
