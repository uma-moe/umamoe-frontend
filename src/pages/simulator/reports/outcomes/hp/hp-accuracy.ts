/**
 * How the HP calculator did on Champions Meeting races, from the simulator's `check_hp_calculator.py`. Run it again and
 * update these when the simulated field changes or a new meeting is in.
 *
 * She "had enough" with a full spurt from the first check and HP left at the finish. A call is right when the calculator
 * said 50% or more and she had, or less and she had not.
 */
export const HP_ACCURACY = {
  meetings: 'CM11 and CM17 to CM20',
  races: 2489,
  /** Races grouped by a similar answer: what it said on average, and in how many she had enough. */
  answers: [
    { said: 2, held: 2, races: 314 },
    { said: 22, held: 21, races: 252 },
    { said: 51, held: 43, races: 291 },
    { said: 80, held: 78, races: 599 },
    { said: 97, held: 97, races: 1033 }
  ],
  distances: [
    { metres: 1600, right: 95, withRealBuilds: 95 },
    { metres: 2000, right: 85, withRealBuilds: 87 },
    { metres: 2200, right: 83, withRealBuilds: 86 },
    { metres: 2500, right: 85, withRealBuilds: 86, racedAgain: true },
    { metres: 3200, right: 80, withRealBuilds: 82, racedAgain: true }
  ] as Array<{ metres: number; right: number; withRealBuilds: number; racedAgain?: boolean }>
};
