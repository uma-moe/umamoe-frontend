/** The most races one Monte Carlo request may run, as the simulator accepts them. */
export const MAX_MONTE_CARLO_RUNS = 10_000;

/** A thousand races settle win rates to about a point and a half, and leave rare scenarios enough runs to read. */
export const DEFAULT_MONTE_CARLO_RUNS = 1000;

/** The comparison endpoint races at most this many of a batch's seeds for each alternative. */
export const MAX_COMPARISON_RACES = 1000;
