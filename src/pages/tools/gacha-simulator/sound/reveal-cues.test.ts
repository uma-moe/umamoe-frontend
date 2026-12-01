import { describe, expect, it } from 'vitest';
import type { GachaRarity } from '@/lib/gacha-simulator/gacha-draw';
import { REVEAL_TIMINGS, revealLitLead, scanSpan } from '../gacha-reveal';
import { landedCues, revealCues, type RevealCue } from './reveal-cues';

const { hold, leadIn, stagger, scan, rainbow } = REVEAL_TIMINGS;

function named(cues: readonly RevealCue[], name: RevealCue['name']): RevealCue[] {
  return cues.filter((cue) => cue.name === name);
}

describe('the sounds of a support pull', () => {
  const rarities: GachaRarity[] = [1, 2, 3];
  const cues = revealCues({ kind: 'support', rarities, waves: 0, beat: scan });

  it('deals first, then turns each card a stagger apart', () => {
    const turns = named(cues, 'turn').map((cue) => cue.at);

    expect(cues[0]).toEqual({ at: 0, name: 'deal', index: 0 });
    expect(turns).toEqual([hold + leadIn, hold + leadIn + stagger, hold + leadIn + 2 * stagger]);
  });

  it('sounds each face as its turn lands, by rarity', () => {
    const firstFace = hold + revealLitLead('support');

    expect(named(cues, 'land')).toEqual([{ at: firstFace, name: 'land', index: 0 }]);
    expect(named(cues, 'chime')).toEqual([{ at: firstFace + stagger, name: 'chime', index: 1 }]);
    expect(named(cues, 'sparkle')).toEqual([
      { at: firstFace + 2 * stagger, name: 'sparkle', index: 2 }
    ]);
  });

  it('moves every card past the tenth with the tenth', () => {
    const elevenPlain: GachaRarity[] = Array(11).fill(1);

    const turnTimes = named(
      revealCues({ kind: 'support', rarities: elevenPlain, waves: 0, beat: scan }),
      'turn'
    ).map((cue) => cue.at);

    expect(turnTimes).toHaveLength(11);
    expect(turnTimes[10]).toBe(turnTimes[9]);
  });
});

describe('the sounds of a trainee pull', () => {
  it('takes a holo board gold, then rainbow, before the gates open', () => {
    const rarities: GachaRarity[] = [1, 1, 1, 1, 1, 1, 2, 1, 1, 3];

    const cues = revealCues({ kind: 'character', rarities, waves: 2, beat: rainbow });

    const gatesOpen = hold + scanSpan({ waves: 2, beat: rainbow });
    const firstFace = gatesOpen + revealLitLead('character');
    expect(named(cues, 'gold-wave')).toEqual([{ at: hold, name: 'gold-wave', index: 0 }]);
    expect(named(cues, 'rainbow-wave')).toEqual([
      { at: hold + rainbow, name: 'rainbow-wave', index: 0 }
    ]);
    expect(named(cues, 'gates')).toEqual([{ at: gatesOpen, name: 'gates', index: 0 }]);
    expect(named(cues, 'chime')).toEqual([
      { at: firstFace + 6 * stagger, name: 'chime', index: 6 }
    ]);
    expect(named(cues, 'sparkle')).toEqual([
      { at: firstFace + 9 * stagger, name: 'sparkle', index: 9 }
    ]);
  });

  it('gives each row its own gold wave without a holo', () => {
    const rarities: GachaRarity[] = [2, 1, 1, 1, 1, 1, 1, 2, 1, 1];

    const cues = revealCues({ kind: 'character', rarities, waves: 2, beat: scan });

    expect(named(cues, 'gold-wave').map((cue) => cue.at)).toEqual([hold, hold + scan]);
    expect(named(cues, 'rainbow-wave')).toEqual([]);
  });

  it('opens a plain board with the gates alone', () => {
    const rarities: GachaRarity[] = [1, 1, 1];

    const cues = revealCues({ kind: 'character', rarities, waves: 1, beat: scan });

    expect(cues.map((cue) => cue.name)).toEqual(['deal', 'gates']);
  });
});

describe('a pull shown at once', () => {
  it('sounds only its best card', () => {
    expect(landedCues([1, 2, 1])).toEqual([{ at: 0, name: 'chime', index: 0 }]);
    expect(landedCues([1, 3, 2])).toEqual([{ at: 0, name: 'sparkle', index: 0 }]);
    expect(landedCues([1])).toEqual([{ at: 0, name: 'land', index: 0 }]);
  });

  it('stays silent with nothing drawn', () => {
    expect(landedCues([])).toEqual([]);
  });
});
