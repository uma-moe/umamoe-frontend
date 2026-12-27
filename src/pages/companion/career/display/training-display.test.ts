import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TRAINING_DISPLAY,
  OFFER_DETAILS,
  hideTrainingBlock,
  loadTrainingDisplay,
  readTrainingDisplay,
  resetTrainingLayout,
  withLayoutFit,
  saveTrainingDisplay
} from './training-display';
import { splitStats } from './training-grid';

describe('Hiding Career Helper blocks', () => {
  it('keeps the turn header available', () => {
    const display = readTrainingDisplay({ header: { mood: false } });

    expect(hideTrainingBlock(display, 'header')).toBe(display);
  });

  it.each(['timeline', 'setup', 'training', 'skills', 'deck', 'scenario'] as const)(
    'hides only %s without changing the saved layout',
    (block) => {
      const saved = readTrainingDisplay({ rows: { failRate: false } });
      const expectedPanels = { ...saved.panels, [block]: false };

      const next = hideTrainingBlock(saved, block);

      expect(saved.panels[block]).toBe(true);
      expect(next).toEqual({ ...saved, panels: expectedPanels });
    }
  );

  it('hides events and previews together without hiding the details tabs', () => {
    const saved = readTrainingDisplay(null);

    const next = hideTrainingBlock(saved, 'spotlight');

    expect(next.panels).toEqual({
      ...DEFAULT_TRAINING_DISPLAY.panels,
      events: false,
      preRace: false
    });
    expect(saved).toEqual(DEFAULT_TRAINING_DISPLAY);
  });

  it('hides goals and pace independently of the scenario panel', () => {
    const saved = readTrainingDisplay(null);

    const next = hideTrainingBlock(saved, 'details');

    expect(next.panels).toEqual({ ...DEFAULT_TRAINING_DISPLAY.panels, goals: false, pace: false });
    expect(saved).toEqual(DEFAULT_TRAINING_DISPLAY);
  });

  it('hides every footer item while keeping fans and inspiration elsewhere', () => {
    const saved = readTrainingDisplay(null);

    const next = hideTrainingBlock(saved, 'footer');

    expect(next).toEqual({
      ...DEFAULT_TRAINING_DISPLAY,
      footer: { counters: false, levels: false, fans: false, inspiration: false }
    });
    expect(saved).toEqual(DEFAULT_TRAINING_DISPLAY);
  });
});

describe('Career Helper display', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('keeps existing Matrix choices until a new layout is applied', () => {
    localStorage.setItem('uma:companion-table-rows-v2', JSON.stringify({ evScore: false }));

    const previous = loadTrainingDisplay();
    expect(previous.rows.evScore).toBe(false);
    expect(previous.rows.recommendation).toBe(true);

    const next = readTrainingDisplay({ panels: { skills: false }, header: { energy: false } });
    expect(saveTrainingDisplay(next)).toBe(true);
    expect(loadTrainingDisplay()).toEqual(next);
  });

  it('saves individual visibility without hiding the header stats or losing split positions', () => {
    const wide = splitStats({ header: { x: 8, y: 4, w: 170, h: 48 } }, 'wide');
    const tall = { header: { x: 0, y: 0, w: 96, h: 56 } };
    const saved = readTrainingDisplay({
      gridVersion: 2,
      grids: { wide, tall },
      stats: { stamina: false }
    });

    const hidden = hideTrainingBlock(saved, 'power');

    expect(saved.stats.power).toBe(true);
    expect(hidden.stats).toEqual({
      ...DEFAULT_TRAINING_DISPLAY.stats,
      stamina: false,
      power: false
    });
    expect(hidden.header.stats).toBe(true);
    expect(hidden.rows.statBreakdown).toBe(true);
    expect(saveTrainingDisplay(hidden)).toBe(true);

    const restored = loadTrainingDisplay();
    expect(restored.grids).toEqual({ wide, tall });
    expect(restored.stats).toEqual(hidden.stats);
  });

  it('keeps valid choices and ignores unknown or non-boolean values', () => {
    const display = readTrainingDisplay({
      panels: { training: 'false', skills: false, other: true },
      header: ['mood'],
      stats: { speed: 0, guts: false, unknown: true },
      rows: { failRate: 0 },
      footer: { fans: false }
    });

    expect(display.panels).toEqual({ ...DEFAULT_TRAINING_DISPLAY.panels, skills: false });
    expect(display.header).toEqual(DEFAULT_TRAINING_DISPLAY.header);
    expect(display.stats).toEqual({ ...DEFAULT_TRAINING_DISPLAY.stats, guts: false });
    expect(display.rows.failRate).toBe(true);
    expect(display.footer.fans).toBe(false);
  });

  it('converts saved layouts once, including when reopening the visibility editor', () => {
    const wide = { training: { x: 5, y: 10, w: 17, h: 20 } };
    const tall = { training: { x: 0, y: 12, w: 12, h: 18 } };
    const saved = { grids: { wide, tall }, rows: { failRate: false } };
    localStorage.setItem('uma:companion-training-display-v1', JSON.stringify(saved));

    const display = loadTrainingDisplay();
    expect(display.grids).toEqual({
      wide: { training: { x: 40, y: 40, w: 136, h: 80 } },
      tall: { training: { x: 0, y: 48, w: 96, h: 72 } }
    });
    expect(display.rows.failRate).toBe(false);
    expect(readTrainingDisplay(display)).toEqual(display);

    expect(saveTrainingDisplay(display)).toBe(true);
    expect(loadTrainingDisplay()).toEqual(display);
  });

  it('keeps the first fit independently for each grid until its layout resets', () => {
    const grid = { training: { x: 0, y: 40, w: 80, h: 80 } };
    const display = readTrainingDisplay({ gridVersion: 2, grids: { wide: grid, tall: grid } });
    const wide = withLayoutFit(display, 'wide', 1004);
    const both = withLayoutFit(wide, 'tall', 1602);
    const extended = withLayoutFit(both, 'wide', 1412);
    expect(saveTrainingDisplay(extended)).toBe(true);

    const restored = loadTrainingDisplay();
    expect(restored.fitHeights).toEqual({ wide: 1004, tall: 1602 });
    const reset = resetTrainingLayout(restored, 'wide');
    expect(reset.grids).toEqual({ wide: undefined, tall: grid });
    expect(reset.fitHeights).toEqual({ tall: 1602 });
  });

  it('ignores malformed fit heights', () => {
    const display = readTrainingDisplay({ fitHeights: { wide: '600', tall: 100000 } });
    expect(display.fitHeights).toEqual({});
  });

  it('persists independent card settings and drops invalid or unknown preferences', () => {
    const draft = readTrainingDisplay({
      cards: {
        training: { size: 125, detail: 'full', other: 1 },
        timeline: { size: '90', detail: 'summary' },
        skill: { size: 135 },
        speed: { size: 95, detail: 'invalid' },
        header: { size: 200 },
        deck: [],
        widget1: { size: 115 }
      }
    });

    expect(saveTrainingDisplay(draft)).toBe(true);
    const saved = loadTrainingDisplay();

    expect(saved.cards).toEqual({
      training: { size: 125, detail: 'full' },
      timeline: { detail: 'summary' },
      speed: { size: 95 }
    });
    expect(saved.grids).toEqual(DEFAULT_TRAINING_DISPLAY.grids);
  });

  it('only resets the invalid grid when opening a saved layout', () => {
    const wide = { training: { x: 40, y: 40, w: 136, h: 80 } };
    const display = readTrainingDisplay({
      gridVersion: 2,
      grids: { wide, tall: wide },
      panels: { skills: false }
    });

    expect(display.grids).toEqual({ wide, tall: undefined });
    expect(display.panels.skills).toBe(false);
  });

  it('recovers an empty training table without resetting the other sections', () => {
    const rows = Object.fromEntries(OFFER_DETAILS.map((key) => [key, false]));
    const display = readTrainingDisplay({ rows, panels: { timeline: false } });

    expect(display.rows).toEqual(DEFAULT_TRAINING_DISPLAY.rows);
    expect(display.panels.timeline).toBe(false);
  });

  it('recovers from invalid JSON', () => {
    localStorage.setItem('uma:companion-training-display-v1', '{');

    expect(loadTrainingDisplay()).toEqual(DEFAULT_TRAINING_DISPLAY);
  });

  it('can apply changes for this tab when storage is blocked', () => {
    vi.stubGlobal('localStorage', undefined);
    const display = loadTrainingDisplay();
    display.panels.skills = false;

    expect(saveTrainingDisplay(display)).toBe(false);
    expect(loadTrainingDisplay().panels.skills).toBe(true);
  });
});
