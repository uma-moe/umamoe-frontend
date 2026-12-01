import { describe, expect, it } from 'vitest';
import { PULL_RECORDINGS, pullTakes } from './pull-recordings';
import chime1 from './recordings/chime-1.mp3?no-inline';
import chime2 from './recordings/chime-2.mp3?no-inline';
import goldWave1 from './recordings/gold-wave-1.mp3?no-inline';
import goldWave2 from './recordings/gold-wave-2.mp3?no-inline';
import sparkle from './recordings/sparkle.mp3?no-inline';
import turn1 from './recordings/turn-1.mp3?no-inline';
import turn2 from './recordings/turn-2.mp3?no-inline';
import turn3 from './recordings/turn-3.mp3?no-inline';
import type { RevealCue, RevealCueName } from './reveal-cues';

function cue(name: RevealCueName, index: number, at = index * 45): RevealCue {
  return { at, name, index };
}

describe('the recordings of a pull', () => {
  it('walks the takes of a card sound along the board', () => {
    const turns = [0, 1, 2, 3].map((index) => cue('turn', index));

    const urls = pullTakes(turns).map((take) => take.url);

    expect(urls).toEqual([turn1, turn2, turn3, turn1]);
  });

  it('keeps each cue on its own time', () => {
    const takes = pullTakes([cue('deal', 0, 0), cue('gates', 0, 810)]);

    expect(takes.map((take) => take.at)).toEqual([0, 810]);
  });

  it('climbs the chimes in the order rare cards show, wherever they sit', () => {
    const rareCards = [cue('chime', 4), cue('chime', 9)];

    const urls = pullTakes(rareCards).map((take) => take.url);

    expect(urls).toEqual([chime1, chime2]);
  });

  it('rings a second top-rarity card as a chime over the run of the first', () => {
    const pull = [cue('chime', 1), cue('sparkle', 3), cue('sparkle', 8)];

    const urls = pullTakes(pull).map((take) => take.url);

    expect(urls).toEqual([chime1, sparkle, chime2]);
  });

  it('plays the second gold wave a step higher', () => {
    const waves = [cue('gold-wave', 0, 300), cue('gold-wave', 1, 450)];

    const urls = pullTakes(waves).map((take) => take.url);

    expect(urls).toEqual([goldWave1, goldWave2]);
  });

  it('lists every recording once', () => {
    expect(new Set(PULL_RECORDINGS).size).toBe(PULL_RECORDINGS.length);
    expect(PULL_RECORDINGS).toHaveLength(17);
  });
});
