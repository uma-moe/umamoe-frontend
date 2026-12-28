import { describe, expect, it } from 'vitest';
import { MATRIX_ROWS, readHudNumbers } from './hud-numbers';
import { DEFAULT_HUD, readTrainingDisplay } from './training-display';
import { moveTrainingBlock } from './training-layout';

describe('Career HUD preferences', () => {
  it('keeps global readings independent from card and window layout settings', () => {
    const saved = readTrainingDisplay({
      hud: {
        stats: 'numbers',
        partners: 'count',
        deck: 'grid',
        skills: 'columns',
        show: { hintMarkers: false, statRanks: false, sparkChance: 'no' }
      },
      cards: { header: { size: 125 } }
    });

    expect(saved.hud.show).toEqual({
      ...DEFAULT_HUD.show,
      deckHints: false,
      hintMarkers: false,
      statRanks: false
    });
    expect(saved.cards.header?.size).toBe(125);
    expect(saved.grids).toEqual({ wide: undefined, tall: undefined });
    expect(readTrainingDisplay(saved)).toEqual(saved);
  });

  it('keeps only valid positions, sizes and support slots', () => {
    const settings = readHudNumbers({
      bond: { size: 400, position: 'start' },
      slots: { 0: { size: 250 }, 1: { size: 125, position: 'end' }, 7: {} },
      stat: { size: 400, position: 'left' },
      rating: { size: 97 },
      matrix: { evScore: 0, totalGain: 250, energy: '75' }
    });

    expect(settings.bond).toEqual({ size: 400, position: 'start' });
    expect(settings.slots).toEqual({ 1: { size: 125, position: 'end' } });
    expect(settings.stat).toEqual({ size: 100, position: 'inline' });
    expect(settings.rating.size).toBe(100);
    expect(settings.matrix).toMatchObject({ evScore: 100, totalGain: 250, energy: 100 });
  });

  it('validates detached stat overrides separately from grouped stats', () => {
    const settings = readHudNumbers({
      stat: { size: 115 },
      splitStats: { speed: { size: 250, position: 'start' }, other: { size: 150 }, power: false }
    });

    expect(settings.splitStats).toEqual({ speed: { size: 250, position: 'start' } });
    expect(settings.stat).toEqual({ size: 115, position: 'inline' });
  });

  it('keeps hidden matrix rows in position and discards malformed orders', () => {
    const order = moveTrainingBlock([...MATRIX_ROWS], 'energy', 'evScore');
    const saved = readTrainingDisplay({ rows: { energy: false }, numbers: { matrix: { order } } });

    expect(saved.numbers.matrix.order[0]).toBe('energy');
    expect(saved.rows.energy).toBe(false);
    const duplicated = ['evScore', ...order.slice(1)];
    expect(readHudNumbers({ matrix: { order: duplicated } }).matrix.order).toEqual(MATRIX_ROWS);
  });

  it('resets the HUD without changing defaults for another draft', () => {
    const first = readTrainingDisplay(null);
    first.hud.show.bondBars = false;
    first.numbers.bond.position = 'start';

    const second = readTrainingDisplay({ hud: { deck: 'unknown', stats: 1, partners: null } });

    expect(second.hud).toEqual(DEFAULT_HUD);
    expect(second.hud.show.bondBars).toBe(true);
    expect(second.numbers.bond.position).toBe('inline');
  });
});
