import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_TRAINING_DISPLAY,
  OFFER_DETAILS,
  loadTrainingDisplay,
  readTrainingDisplay,
  saveTrainingDisplay
} from './training-display';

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

  it('keeps valid choices and ignores unknown or non-boolean values', () => {
    const display = readTrainingDisplay({
      panels: { training: 'false', skills: false, other: true },
      header: ['mood'],
      rows: { failRate: 0 },
      footer: { fans: false }
    });

    expect(display.panels).toEqual({ ...DEFAULT_TRAINING_DISPLAY.panels, skills: false });
    expect(display.header).toEqual(DEFAULT_TRAINING_DISPLAY.header);
    expect(display.rows.failRate).toBe(true);
    expect(display.footer.fans).toBe(false);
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
