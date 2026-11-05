/**
 * Skill priority for looping, from the "Loop Skills" community sheet.
 *
 * Ranks whites per running style, so `Prudent Positioning` and `Restraint` do not score
 * alike. Tiers are the sheet's own, tightest first. `mention` is "Honourable Mentions",
 * `extra` is "Other skills worth considering with extra SP".
 */
export type LoopStyle = 'front' | 'pace' | 'late' | 'end';

export type LoopTier =
  'URA' | 'T0' | 'T0.5' | 'T1' | 'T1.5' | 'T2' | 'T3' | 'T3.5' | 'T4' | 'T5' | 'mention' | 'extra';

/** A player's own rating. `ignore` drops the skill from scoring without forgetting it. */
export type TierOverride = LoopTier | 'ignore';

/** Tightest first. Drives tier pickers and badge order. */
export const LOOP_TIER_ORDER: readonly LoopTier[] = [
  'URA',
  'T0',
  'T0.5',
  'T1',
  'T1.5',
  'T2',
  'T3',
  'T3.5',
  'T4',
  'T5',
  'mention',
  'extra'
];

export const LOOP_TIER_LABEL: Record<LoopTier, string> = {
  URA: 'URA scenario',
  T0: 'T0',
  'T0.5': 'T0.5',
  T1: 'T1',
  'T1.5': 'T1.5',
  T2: 'T2',
  T3: 'T3',
  'T3.5': 'T3.5',
  T4: 'T4',
  T5: 'T5',
  mention: 'honourable mention',
  extra: 'extra SP'
};

/** Every value an override may hold, for pickers and validation. */
export const TIER_OVERRIDE_OPTIONS: readonly TierOverride[] = [...LOOP_TIER_ORDER, 'ignore'];

export function isLoopTier(value: unknown): value is LoopTier {
  return typeof value === 'string' && LOOP_TIER_ORDER.includes(value as LoopTier);
}

export function isTierOverride(value: unknown): value is TierOverride {
  return value === 'ignore' || isLoopTier(value);
}

type TierGroup = readonly [LoopTier, readonly string[]];

/**
 * Names are the game's own. The sheet compresses whole families into one row
 * ("Distance Straights/Corners"), so those are expanded below.
 */
const TIERS: Record<LoopStyle, readonly TierGroup[]> = {
  front: [
    ['URA', ['Racing Spirit: Stamina']],
    ['T0', ['Dodging Danger', 'Prudent Positioning', 'Ignited Spirit WIT', 'Groundwork']],
    ['T1', ['Tail Held High', 'Firm Resolve', 'Mad Dash', 'Risky Business', 'Opening Leg Adept']],
    ['T1.5', ['Front Runner Straightaways ○', 'Front Runner Corners ○']],
    ['T2', ["Playtime's Over!", 'Fast-Paced', "Leader's Pride", 'Early Lead']],
    ['T3', ['High Speed', 'Middle Leg Adept', 'Slipstream', 'Ramp Up']],
    ['T5', ['Front Savvy', 'Restraint']],
    [
      'mention',
      [
        'Racing Spirit: Mood',
        'Straightaway Adept',
        'Uma Stan',
        'Downhill Speedster',
        'Homestretch Haste',
        'No Hesitation',
        "Goin' First",
        'Swift Takeoff',
        "Ocean's Blessing",
        'Switch Over Pro'
      ]
    ],
    ['extra', ['Unyielding Spirit', 'Speed Eater', 'Productive Plan', 'Sprinting Gear', 'Ignition']]
  ],
  pace: [
    ['URA', ['Racing Spirit: Stamina', 'Racing Spirit: Power']],
    ['T0', ['Uma Stan', 'Nimble Navigator']],
    ['T0.5', ['Decisive Blow', 'Restless Step', 'Opening Leg Adept']],
    ['T1', ['Tail Held High', 'Risky Business', 'Aggressive']],
    [
      'T1.5',
      [
        "Playtime's Over!",
        'Slipstream',
        'Head-On',
        'Pace Chaser Corners ○',
        'Pace Chaser Straightaways ○'
      ]
    ],
    ['T2', ['Leap Premonition', 'Ramp Up', 'Latch On', 'On the Attack']],
    ['T3', ['High Speed', 'Middle Leg Adept']],
    ['T4', ['Groundwork', 'Shrewd Step', 'Restraint']],
    [
      'mention',
      [
        'My True Strength',
        'Ess Mood',
        'Straightaway Adept',
        'Corner Adept ○',
        'Downhill Speedster',
        'Homestretch Haste',
        "Ocean's Blessing",
        'Switch Over Pro'
      ]
    ],
    ['extra', ['Unyielding Spirit', 'Speed Eater', 'Productive Plan', 'All Set', 'Sprinting Gear']]
  ],
  late: [
    ['URA', ['Racing Spirit: Stamina', 'Racing Spirit: Power']],
    ['T0', ['Uma Stan', 'Nimble Navigator']],
    ['T0.5', ['Pedal to the Metal', 'Unrestrained Passion', 'Opening Leg Adept']],
    ['T1', ['Tail Held High', 'Risky Business', 'Full Throttle']],
    [
      'T1.5',
      [
        "Playtime's Over!",
        'Slipstream',
        'Slick Surge',
        'Late Surger Corners ○',
        'Late Surger Straightaways ○',
        '1,500,000 CC',
        'Preliminary Preparation'
      ]
    ],
    ['T2', ['Start the Charge', 'Ramp Up', 'Latch On', 'Position Pilfer']],
    ['T3', ['High Speed', 'Middle Leg Adept', 'Fearless', 'Outer Swell']],
    ['T3.5', ["Sun's Blessing"]],
    ['T4', ['Restraint']],
    [
      'mention',
      [
        'Scramble',
        'Ess Mood',
        'Straightaway Adept',
        'Corner Adept ○',
        'Downhill Speedster',
        'Homestretch Haste',
        'Groundwork',
        'Pressure',
        'Switch Over Pro'
      ]
    ],
    [
      'extra',
      ['Unyielding Spirit', 'Speed Eater', 'Leap Forward', 'Free Spirited', 'Sprinting Gear']
    ]
  ],
  end: [
    ['URA', ['Racing Spirit: Stamina', 'Racing Spirit: Power']],
    ['T0', ['Uma Stan', 'Nimble Navigator']],
    ['T0.5', ['Boiling Blood', 'Opening Leg Adept']],
    ['T1', ['Tail Held High', 'Risky Business', 'Straightaway Spurt', 'No Reluctance']],
    [
      'T1.5',
      ["Playtime's Over!", 'Slipstream', 'End Closer Corners ○', 'End Closer Straightaways ○']
    ],
    ['T2', ['Sufficient Thrust', 'Ramp Up', 'Masterful Gambit']],
    ['T3', ['High Speed', 'Middle Leg Adept', 'Sharp Steps']],
    ['T3.5', ["Sun's Blessing", "Breakin' Out"]],
    ['T4', ['Early Start', 'Restraint']],
    [
      'mention',
      [
        'Ess Mood',
        'Straightaway Adept',
        'Downhill Speedster',
        'Homestretch Haste',
        'Groundwork',
        'Switch Over Pro'
      ]
    ],
    ['extra', ['Unyielding Spirit', 'Leap Forward', 'Free Spirited', 'Sprinting Gear']]
  ]
};

/** Lower is more valuable. `mention` and `extra` slot between whole tiers. */
const RANK: Record<LoopTier, number> = {
  URA: 0,
  T0: 0,
  'T0.5': 0.5,
  T1: 1,
  'T1.5': 1.5,
  T2: 2,
  mention: 2.5,
  T3: 3,
  'T3.5': 3.5,
  T4: 4,
  extra: 4.5,
  T5: 5
};

/** Everything at least this tight is worth building a lineage around. */
export const CORE_LOOP_RANK = 1.5;

/** The sheet's style-agnostic families, expanded to the game's individual skills. */
const FAMILIES: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'extra',
    ['Sprint', 'Mile', 'Medium', 'Long'].flatMap((distance) =>
      ['Straights', 'Corners'].map((kind) => `${distance} ${kind} ○`)
    )
  ],
  [
    'extra',
    [
      'Left-Handed ○',
      'Right-Handed ○',
      'Spring Runner ○',
      'Summer Runner ○',
      'Fall Runner ○',
      'Winter Runner ○',
      'Firm Conditions ○',
      'Wet Conditions ○',
      'Standard Distance ○',
      'Non-Standard Distance ○'
    ]
  ]
];

function key(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Stable lookup key for a skill name, tolerant of case and punctuation drift. */
export function loopSkillKey(name: string): string {
  return key(name);
}

const INDEX: ReadonlyMap<string, ReadonlyMap<LoopStyle, LoopTier>> = (() => {
  const index = new Map<string, Map<LoopStyle, LoopTier>>();
  const add = (name: string, style: LoopStyle | undefined, tier: LoopTier) => {
    const id = key(name);
    let byStyle = index.get(id);
    if (!byStyle) index.set(id, (byStyle = new Map()));
    if (style) byStyle.set(style, tier);
    else
      for (const style of ['front', 'pace', 'late', 'end'] as LoopStyle[]) byStyle.set(style, tier);
  };

  for (const [style, groups] of Object.entries(TIERS) as Array<[LoopStyle, readonly TierGroup[]]>)
    for (const [tier, names] of groups) for (const name of names) add(name, style, tier);

  for (const [tier, names] of FAMILIES)
    for (const name of names) add(name, undefined, tier as LoopTier);

  return index;
})();

/**
 * Best tier this skill reaches across the given styles, or undefined for a skill the
 * sheet does not rank. Styles left out never contribute, so a front-only skill reads
 * as unranked for a back-line player.
 */
export function loopSkillTier(
  name: string,
  styles: readonly LoopStyle[] = ['front', 'pace', 'late', 'end']
): LoopTier | undefined {
  const byStyle = INDEX.get(key(name));
  if (!byStyle) return undefined;
  let best: LoopTier | undefined;
  for (const style of styles) {
    const tier = byStyle.get(style);
    if (tier && (best === undefined || RANK[tier] < RANK[best])) best = tier;
  }
  return best;
}

export function loopTierRank(tier: LoopTier | undefined): number {
  return tier === undefined ? Number.POSITIVE_INFINITY : RANK[tier];
}
