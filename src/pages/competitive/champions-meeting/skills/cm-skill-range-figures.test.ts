import { describe, expect, it } from 'vitest';
import { rangeFigures } from './cm-skill-range-figures';

describe('rangeFigures', () => {
  it('leads every figure with a share and backs it with its count', () => {
    const figures = rangeFigures({
      counts: { procs: 30, entries: 20, wins: 5, teamWins: 8 },
      totalEvents: 120,
      learners: { learned: 50, activated: 40 }
    });

    const readout = figures.map((figure) => [figure.label, figure.share, figure.count]);

    expect(readout).toEqual([
      ['Activation events', '25.0%', '30 events'],
      ['Of activated', '50.0%', '20 runners'],
      ['Of learners', '40.0%', 'of 50'],
      ['Individual win rate', '25.0%', '5 wins'],
      ['Team win rate', '40.0%', '8 wins']
    ]);
  });

  it('shows a hyphen for a share that has nothing to be a share of', () => {
    const figures = rangeFigures({
      counts: { procs: 0, entries: 0, wins: 0, teamWins: 0 },
      totalEvents: 0,
      learners: { learned: 0, activated: 0 }
    });

    expect(figures.map((figure) => figure.share)).toEqual(['-', '-', '-', '-', '-']);
    expect(figures[0]?.count).toBe('0 events');
  });

  it('leaves the counts out while the distances are loading', () => {
    const figures = rangeFigures({
      counts: undefined,
      totalEvents: 0,
      learners: { learned: 50, activated: 40 }
    });

    expect(figures.map((figure) => figure.share + figure.count)).toEqual(['-', '-', '-', '-', '-']);
  });
});
