import type { GachaKind, GachaRarity } from '@/lib/gacha-simulator/gacha-draw';
import { REVEAL_TIMINGS, revealLitLead, scanSpan, type RevealTimings } from '../gacha-reveal';

export type RevealCueName =
  /** The cards land face-down. */
  | 'deal'
  /** A support card starts to turn over. */
  | 'turn'
  /** A plain card shows its face. */
  | 'land'
  /** A middle-rarity card shows its face. */
  | 'chime'
  /** A top-rarity card shows its face. */
  | 'sparkle'
  /** A wave takes a trainee's gates gold. */
  | 'gold-wave'
  /** The second wave takes a holo gate rainbow. */
  | 'rainbow-wave'
  /** The trainees' gates swing open. */
  | 'gates';

export interface RevealCue {
  /** Milliseconds after the pull lands on the board. */
  at: number;
  name: RevealCueName;
  /** The card's place on the board, or which wave it is: a sound that repeats varies by it. */
  index: number;
}

export interface RevealCueInput {
  kind: GachaKind;
  /** The pull's cards in board order. */
  rarities: readonly GachaRarity[];
  /** How many colour waves a trainee's board takes. */
  waves: number;
  /** How long a wave holds before the next one lands. */
  beat: number;
}

const TOP_RARITY = 3;
const MIDDLE_RARITY = 2;
/** The board staggers its first ten cards and moves any later ones with the tenth. */
const LAST_STAGGERED = 9;

/** The sounds of a pull, on the same clock as the reveal the dialog runs. */
export function revealCues(
  input: RevealCueInput,
  timings: RevealTimings = REVEAL_TIMINGS
): RevealCue[] {
  const dealt: RevealCue = { at: 0, name: 'deal', index: 0 };
  const opened =
    input.kind === 'support' ? supportCues(input, timings) : traineeCues(input, timings);

  return [dealt, ...opened].sort((left, right) => left.at - right.at);
}

/** A pull shown at once, as a quick or skipped one is: only its best card is heard. */
export function landedCues(rarities: readonly GachaRarity[]): RevealCue[] {
  if (!rarities.length) return [];

  const best = Math.max(...rarities);
  return [{ at: 0, name: faceCue(best), index: 0 }];
}

function supportCues({ rarities }: RevealCueInput, timings: RevealTimings): RevealCue[] {
  const firstTurn = timings.hold + timings.leadIn;
  const firstFace = timings.hold + revealLitLead('support', timings);

  return rarities.flatMap((rarity, index): RevealCue[] => {
    const wait = staggerOf(index, timings);
    return [
      { at: firstTurn + wait, name: 'turn', index },
      { at: firstFace + wait, name: faceCue(rarity), index }
    ];
  });
}

function traineeCues(
  { rarities, waves, beat }: RevealCueInput,
  timings: RevealTimings
): RevealCue[] {
  const half = Math.ceil(rarities.length / 2);
  const hasHolo = rarities.some((rarity) => rarity >= TOP_RARITY);
  // A holo pull colours every rare gate on the first wave. Without one, each wave takes a row.
  const goldWaveOf = (index: number) => (hasHolo || index < half ? 1 : 2);
  const turnsGold = (wave: number) =>
    rarities.some((rarity, index) => rarity >= MIDDLE_RARITY && goldWaveOf(index) === wave);

  const cues: RevealCue[] = [];
  const secondWave = timings.hold + beat;
  if (turnsGold(1)) cues.push({ at: timings.hold, name: 'gold-wave', index: 0 });
  if (waves >= 2 && hasHolo) cues.push({ at: secondWave, name: 'rainbow-wave', index: 0 });
  else if (waves >= 2 && turnsGold(2)) cues.push({ at: secondWave, name: 'gold-wave', index: 1 });

  const gatesOpen = timings.hold + scanSpan({ waves, beat }, timings);
  cues.push({ at: gatesOpen, name: 'gates', index: 0 });

  // The gates cover a plain trainee's arrival, so only the rare ones are heard on top of them.
  const firstFace = gatesOpen + revealLitLead('character', timings);
  rarities.forEach((rarity, index) => {
    if (rarity >= MIDDLE_RARITY)
      cues.push({ at: firstFace + staggerOf(index, timings), name: faceCue(rarity), index });
  });

  return cues;
}

function staggerOf(index: number, timings: RevealTimings): number {
  return timings.stagger * Math.min(index, LAST_STAGGERED);
}

function faceCue(rarity: number): RevealCueName {
  if (rarity >= TOP_RARITY) return 'sparkle';
  if (rarity >= MIDDLE_RARITY) return 'chime';
  return 'land';
}
