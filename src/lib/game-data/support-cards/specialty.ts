export interface Specialty {
  facility: number;
  rarity: number;
  anchors: number[][];
  unique: { level: number; bond: number; priority: number } | null;
  unsupported: boolean;
}

export interface RegionData {
  cards: ReadonlyMap<number, Specialty>;
  thresholds: number[][];
}

function priorityAt(anchors: number[][], level: number) {
  let previousLevel = 0;
  let previousValue = 0;
  for (const [at, value] of anchors) {
    if (at == null || value == null) continue;
    if (level === at) return value;
    if (level < at) {
      if (!previousLevel) return 0;
      const progress = (level - previousLevel) / (at - previousLevel);
      return Math.floor(previousValue + progress * (value - previousValue));
    }

    previousLevel = at;
    previousValue = value;
  }

  return previousValue;
}

export interface SupportLevelState {
  card_id: number;
  limit_break: number;
  level?: number;
  exp?: number;
  assumedLimitBreak?: boolean;
}

export function placementProfile(slot: SupportLevelState, data: RegionData) {
  const card = data.cards.get(slot.card_id);
  if (!card || card.facility < 0 || card.unsupported) return null;

  const thresholds = data.thresholds[card.rarity - 1];
  if (!thresholds) return null;

  const cap = thresholds.length - 5 * (4 - slot.limit_break);
  const exp = slot.exp;
  const fromExp = exp != null ? thresholds.filter((min) => min <= exp).length : undefined;
  const recorded = slot.level ?? fromExp;
  const level = Math.min(cap, recorded ?? cap);
  const priority = priorityAt(card.anchors, level);
  const unique = card.unique && card.unique.level <= level ? card.unique : null;

  return {
    id: slot.card_id,
    facility: card.facility,
    level,
    estimated: recorded == null,
    assumedMax: recorded == null && Boolean(slot.assumedLimitBreak),
    priority,
    unique
  };
}

export type PlacementProfile = NonNullable<ReturnType<typeof placementProfile>>;

export function placementOdds(profile: PlacementProfile, bond: number | undefined) {
  const unique = profile.unique;
  if (unique && unique.bond > 0 && bond == null) return null;

  const bonus = unique && (bond ?? 0) >= unique.bond ? unique.priority : 0;
  // Unique priority multiplies the specialty weight after regular priority is added.
  const weight = (100 + profile.priority) * (1 + bonus / 100);
  const total = weight + 4 * 100 + 50;

  return { on: weight / total, off: 400 / total, absent: 50 / total };
}
