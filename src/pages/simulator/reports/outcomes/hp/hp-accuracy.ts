/**
 * How the HP calculator did on Champions Meeting races, from the simulator's `check_hp_calculator.py`. Run it again and
 * update these when the simulated field changes or a new meeting is in.
 *
 * A full spurt starts at the first check and has HP left at the finish. A call is right when the calculator said 50% or
 * more and she had one, or less and she had none.
 */
export const HP_ACCURACY = {
  meetings: 'CM11 and CM17 to CM20',
  races: 2489,
  /** Races grouped by a similar answer: what it said on average, and in how many she spurted fully. */
  answers: [
    { said: 2, held: 3, races: 301 },
    { said: 22, held: 20, races: 254 },
    { said: 51, held: 43, races: 291 },
    { said: 80, held: 78, races: 613 },
    { said: 97, held: 96, races: 1030 }
  ],
  distances: [
    { metres: 1600, right: 95, withRealBuilds: 95 },
    { metres: 2000, right: 85, withRealBuilds: 87 },
    { metres: 2200, right: 83, withRealBuilds: 86 },
    { metres: 2500, right: 85, withRealBuilds: 86, racedAgain: true },
    { metres: 3200, right: 79, withRealBuilds: 82, racedAgain: true }
  ] as Array<{ metres: number; right: number; withRealBuilds: number; racedAgain?: boolean }>
};
