import type { AnalyzedTurnRow } from '../../training-analysis';

const actions = ['training', 'rest', 'race', 'recreation', 'infirmary'] as const;

function emptyYear() {
  return {
    turns: 0,
    known: 0,
    training: 0,
    rest: 0,
    race: 0,
    recreation: 0,
    infirmary: 0,
    friendship: 0,
    hasPartners: true,
    gains: 0,
    hasStats: true
  };
}

export function runChoices(turns: AnalyzedTurnRow[]) {
  const years = new Map<string, ReturnType<typeof emptyYear>>();
  let known = 0;
  let inferred = 0;

  for (const [index, turn] of turns.entries()) {
    const year = years.get(turn.phase) ?? emptyYear();
    years.set(turn.phase, year);
    year.turns++;

    if (turn.action !== 'unknown') {
      year[turn.action]++;
      year.known++;
      known++;
      if (turn.inferred) inferred++;
    }

    if (turn.action === 'training') {
      if (turn.isRainbow) year.friendship++;
      else if (!turn.offeredFacilities.some((f) => f.isChosen && f.partnersRecorded)) {
        year.hasPartners = false;
      }
    }

    // The statistics service assigns gains to the snapshot where they first appear.
    const previous = turns[index - 1];
    const continuous = previous?.recorded.stats && previous.turn === turn.turn - 1;
    if (!turn.recorded.stats || (turn.turn !== 1 && !continuous)) year.hasStats = false;

    year.gains += turn.totalStatGain;
  }

  const rows = Array.from(years, ([name, year]) => {
    const rates = actions.map((action) => (year.known ? (100 * year[action]) / year.turns : null));
    const friendship =
      year.training && year.hasPartners ? (100 * year.friendship) / year.training : null;
    return {
      name,
      percentages: [...rates, friendship],
      gain: year.hasStats ? year.gains / year.turns : null
    };
  });

  return { rows, known, inferred };
}
