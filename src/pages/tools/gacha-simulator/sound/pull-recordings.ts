import chime1 from './recordings/chime-1.mp3?no-inline';
import chime2 from './recordings/chime-2.mp3?no-inline';
import chime3 from './recordings/chime-3.mp3?no-inline';
import chime4 from './recordings/chime-4.mp3?no-inline';
import chime5 from './recordings/chime-5.mp3?no-inline';
import deal from './recordings/deal.mp3?no-inline';
import gates from './recordings/gates.mp3?no-inline';
import goldWave1 from './recordings/gold-wave-1.mp3?no-inline';
import goldWave2 from './recordings/gold-wave-2.mp3?no-inline';
import land1 from './recordings/land-1.mp3?no-inline';
import land2 from './recordings/land-2.mp3?no-inline';
import land3 from './recordings/land-3.mp3?no-inline';
import rainbowWave from './recordings/rainbow-wave.mp3?no-inline';
import sparkle from './recordings/sparkle.mp3?no-inline';
import turn1 from './recordings/turn-1.mp3?no-inline';
import turn2 from './recordings/turn-2.mp3?no-inline';
import turn3 from './recordings/turn-3.mp3?no-inline';
import type { RevealCue, RevealCueName } from './reveal-cues';

type Takes = readonly [string, ...string[]];

/** The recordings behind each cue. Their levels are mixed into the files, so they play as they are. */
const TAKES: Record<RevealCueName, Takes> = {
  deal: [deal],
  turn: [turn1, turn2, turn3],
  land: [land1, land2, land3],
  // Five two-note figures, each a step above the last.
  chime: [chime1, chime2, chime3, chime4, chime5],
  sparkle: [sparkle],
  'gold-wave': [goldWave1, goldWave2],
  'rainbow-wave': [rainbowWave],
  gates: [gates]
};

export const PULL_RECORDINGS: readonly string[] = Object.values(TAKES).flat();

export interface PullTake {
  /** Milliseconds after the pull lands on the board. */
  at: number;
  url: string;
}

/** Picks the recording each cue of one pull plays. The cues come in the order they sound. */
export function pullTakes(cues: readonly RevealCue[]): PullTake[] {
  let rareFaces = 0;
  let runHeard = false;

  return cues.map((cue) => {
    // The top-rarity run rings for seconds, and the same recording again a moment later would only
    // smear it. A further top-rarity card of the pull rings as a chime over the first one's run.
    const repeatsRun = cue.name === 'sparkle' && runHeard;
    if (cue.name === 'sparkle') runHeard = true;

    // A pull's rare cards climb the chimes in the order they show, wherever they sit on the board.
    if (cue.name === 'chime' || repeatsRun) {
      return { at: cue.at, url: takeOf(TAKES.chime, rareFaces++) };
    }

    return { at: cue.at, url: takeOf(TAKES[cue.name], cue.index) };
  });
}

function takeOf(takes: Takes, turn: number): string {
  return takes[turn % takes.length] ?? takes[0];
}
