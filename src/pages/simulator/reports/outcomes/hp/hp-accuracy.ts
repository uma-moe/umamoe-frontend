/**
 * How the HP calculator did on Champions Meeting fields, from the simulator's `check_hp_calculator.py`. Run it again and
 * update these when the simulated field changes or a new meeting is in.
 *
 * She "had enough" with a full spurt from the first check and HP left at the finish. `answers` groups fields by a
 * similar answer: what it said on average, and in how many she had enough. A call is `right` when it said 50% or more
 * and she had, or less and she had not.
 */
export const HP_ACCURACY = {
  meetings: 'CM11 and CM17 to CM20, 1,600 to 3,200 m',
  races: 2489,
  /** With the usual debuffs, as when nobody knows the rivals. */
  usual: {
    right: 82,
    answers: [
      { said: 2, held: 3, races: 248 },
      { said: 22, held: 22, races: 214 },
      { said: 52, held: 48, races: 447 },
      { said: 79, held: 80, races: 783 },
      { said: 97, held: 95, races: 797 }
    ]
  },
  /** With the debuffs her opponents owned. */
  room: {
    right: 86,
    answers: [
      { said: 2, held: 2, races: 314 },
      { said: 22, held: 21, races: 252 },
      { said: 51, held: 43, races: 291 },
      { said: 80, held: 78, races: 599 },
      { said: 97, held: 97, races: 1033 }
    ]
  },
  /** With the debuffs that hit her, which only the race itself can tell. */
  hit: {
    right: 88,
    answers: [
      { said: 2, held: 2, races: 394 },
      { said: 21, held: 20, races: 207 },
      { said: 52, held: 47, races: 236 },
      { said: 80, held: 77, races: 550 },
      { said: 97, held: 97, races: 1102 }
    ]
  },
  withRealBuilds: 87
};
