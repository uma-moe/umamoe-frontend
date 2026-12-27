/**
 * How the HP calculator did on recorded Champions Meeting races, from the simulator's `check_hp_calculator.py`. Run it
 * again and update these when the simulated field changes or a new meeting is in.
 *
 * She "had enough" with a full spurt from the first check and HP left at the finish. The calculator was right when it
 * said 50% or more and she had, or less and she had not.
 */
export const HP_ACCURACY = {
  meetings: 'CM17 to CM19, 1,600 to 2,200 m',
  races: 1489,
  right: 88,
  withRealBuilds: 89,
  bands: [
    { said: '0 to 10%', held: 4, races: 192 },
    { said: '10 to 35%', held: 19, races: 161 },
    { said: '35 to 65%', held: 46, races: 155 },
    { said: '65 to 90%', held: 76, races: 261 },
    { said: '90 to 100%', held: 98, races: 720 }
  ],
  limits: 'Longer races are not part of this check yet.'
} as const;
