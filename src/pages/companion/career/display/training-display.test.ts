import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyLayout,
  captureLayout,
  updateWidgets,
  DEFAULT_TRAINING_DISPLAY,
  OFFER_DETAILS,
  isPartEnabled,
  isPartOut,
  panelDisplay,
  setBlockVisible,
  loadTrainingDisplay,
  readTrainingDisplay,
  resetTrainingLayout,
  withLayoutFit,
  saveTrainingDisplay
} from './training-display';
import { energyWidget } from '../widgets/widget-example';
import { copyToFamily, resetPanel } from './hud-options';
import { blockStyle, isBlockTranslucent } from './block-style';
import { hudScaleFactor, lookStyle, readLook } from './hud-look';
import { HUD_PARTS } from './hud-parts';
import { splitStats } from './training-grid';

describe('Hiding Career Helper blocks', () => {
  it('keeps the turn header available', () => {
    const display = readTrainingDisplay({ header: { mood: false } });

    expect(setBlockVisible(display, 'header', false)).toBe(display);
  });

  it.each(['timeline', 'setup', 'training', 'skills', 'deck', 'scenario'] as const)(
    'hides only %s without changing the saved layout',
    (block) => {
      const saved = readTrainingDisplay({ rows: { failRate: false } });
      const expectedPanels = { ...saved.panels, [block]: false };

      const next = setBlockVisible(saved, block, false);

      expect(saved.panels[block]).toBe(true);
      expect(next).toEqual({ ...saved, panels: expectedPanels });
    }
  );

  it('hides events and previews together without hiding the details tabs', () => {
    const saved = readTrainingDisplay(null);

    const next = setBlockVisible(saved, 'spotlight', false);

    expect(next.panels).toEqual({
      ...DEFAULT_TRAINING_DISPLAY.panels,
      events: false,
      preRace: false
    });
    expect(saved).toEqual(DEFAULT_TRAINING_DISPLAY);
  });

  it('hides goals and pace independently of the scenario panel', () => {
    const saved = readTrainingDisplay(null);

    const next = setBlockVisible(saved, 'details', false);

    expect(next.panels).toEqual({ ...DEFAULT_TRAINING_DISPLAY.panels, goals: false, pace: false });
    expect(saved).toEqual(DEFAULT_TRAINING_DISPLAY);
  });

  it('hides every footer item while keeping fans and inspiration elsewhere', () => {
    const saved = readTrainingDisplay(null);

    const next = setBlockVisible(saved, 'footer', false);

    expect(next).toEqual({
      ...DEFAULT_TRAINING_DISPLAY,
      footer: { counters: false, levels: false, fans: false, inspiration: false }
    });
    expect(saved).toEqual(DEFAULT_TRAINING_DISPLAY);
  });
});

describe('Parts outside their panel', () => {
  const grid = { header: { x: 0, y: 0, w: 96, h: 40 }, energy: { x: 0, y: 40, w: 40, h: 12 } };

  it('leaves a part out of its panel only in the window shape where it stands alone', () => {
    const display = readTrainingDisplay({ gridVersion: 2, grids: { tall: grid } });

    expect(isPartOut(display, 'energy', 'tall')).toBe(true);
    expect(panelDisplay(display, 'tall').header.energy).toBe(false);
    expect(panelDisplay(display, 'wide')).toBe(display);
    expect(display.header.energy).toBe(true);
  });

  it('keeps separate footer readings when the footer is hidden', () => {
    const levels = { x: 0, y: 60, w: 50, h: 8 };
    const display = readTrainingDisplay({ gridVersion: 2, grids: { tall: { ...grid, levels } } });

    const hidden = setBlockVisible(display, 'footer', false, 'tall');

    expect(hidden.footer).toEqual({
      counters: false,
      levels: true,
      fans: false,
      inspiration: false
    });
    expect(setBlockVisible(hidden, 'footer', true, 'tall').footer).toEqual(display.footer);
  });

  it.each(HUD_PARTS)('hides and restores %s without touching anything else', (part) => {
    const display = readTrainingDisplay(null);

    const hidden = setBlockVisible(display, part, false);

    expect(isPartEnabled(display, part)).toBe(true);
    expect(isPartEnabled(hidden, part)).toBe(false);
    expect(setBlockVisible(hidden, part, true)).toEqual(display);
    expect(readTrainingDisplay(hidden)).toEqual(hidden);
  });

  it('keeps valid styles for panels, parts and widgets and drops the rest', () => {
    const display = readTrainingDisplay({
      widgets: [energyWidget('widget1')],
      cards: {
        deck: { fill: '#AABBCC', fillOpacity: 40, radius: 99 },
        energy: { textColor: 'red; }', borderWidth: 3, align: 'center' },
        widget1: { padding: 8, size: 120 }
      }
    });

    expect(display.cards).toEqual({
      deck: { fill: '#aabbcc', fillOpacity: 40 },
      energy: { borderWidth: 3, align: 'center' },
      widget1: { padding: 8 }
    });
    expect(updateWidgets(display, []).cards.widget1).toBeUndefined();
  });
});

describe('Career Helper display', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('limits saved image sizes to supported skills panel values', () => {
    const saved = readTrainingDisplay({
      cards: {
        skills: { skillIconSize: 14, portraitSize: 36, learnedIconSize: 25 },
        deck: { skillIconSize: 24 }
      }
    });
    expect(saved.cards.skills).toEqual({
      skillIconSize: 14,
      portraitSize: 36,
      learnedIconSize: 25
    });
    expect(saved.cards.deck).toBeUndefined();

    const invalid = readTrainingDisplay({
      cards: { skills: { skillIconSize: 13, portraitSize: 37, learnedIconSize: '24' } }
    });
    expect(invalid.cards.skills).toBeUndefined();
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

    const hidden = setBlockVisible(saved, 'power', false);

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
        header: { size: 300 },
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

  it('migrates quick controls and keeps subsequent changes in the display', () => {
    localStorage.setItem('uma:companion-training-view-v1', 'tiles');
    localStorage.setItem('uma:companion-gain-mode', 'raw');
    localStorage.setItem('uma:companion-hide-maxed', 'true');

    const display = loadTrainingDisplay();
    expect(display.hud).toMatchObject({ training: 'tiles', gains: 'raw', hideMaxed: true });

    display.hud.training = 'matrix';
    display.hud.gains = 'compensated';
    display.hud.hideMaxed = false;
    saveTrainingDisplay(display);

    expect(loadTrainingDisplay().hud).toEqual(DEFAULT_TRAINING_DISPLAY.hud);
  });

  it('validates names and columns while preserving valid deck preferences', () => {
    const saved = readTrainingDisplay({
      hud: { deck: 'strip', deckNames: 'hidden', deckColumns: 6 }
    });
    expect(readTrainingDisplay(saved).hud).toMatchObject({
      deck: 'strip',
      deckNames: 'hidden',
      deckColumns: 6
    });

    const invalid = readTrainingDisplay({
      hud: { deck: 42, deckNames: true, deckColumns: 7, hideMaxed: 'false' }
    });
    expect(invalid.hud).toEqual(DEFAULT_TRAINING_DISPLAY.hud);
  });

  it('reads every combination of stat names and keeps one label on the trainings', () => {
    for (const names of ['short', 'full', 'both', 'hidden']) {
      const { hud, cards } = readTrainingDisplay({
        hud: { statNames: names, offerNames: names },
        cards: { speed: { label: names } }
      });
      expect(hud).toMatchObject({ statNames: names, offerNames: names });
      expect(cards.speed?.label).toBe(names);
    }

    const unnamed = { offerNames: 'hidden', show: { offerIcons: false } };
    expect(readTrainingDisplay({ hud: unnamed }).hud.offerNames).toBe('short');
    expect(readTrainingDisplay({ hud: { show: { trainingIcons: false } } }).hud.show).toMatchObject(
      { offerIcons: false }
    );
  });

  it('copies the settings of one stat or support card to the others', () => {
    const draft = readTrainingDisplay({
      cards: { speed: { label: 'both', radius: 8 }, wit: { size: 150 }, card1: { stacked: true } },
      numbers: {
        splitStats: { speed: { size: 150, position: 'end' } },
        slots: { 2: { size: 200 } }
      }
    });
    copyToFamily(draft, 'speed');
    expect(draft.cards.wit).toEqual({ label: 'both', radius: 8 });
    expect(draft.numbers.splitStats.wit).toEqual({ size: 150, position: 'end' });

    copyToFamily(draft, 'card1');
    expect(draft.cards.card6).toEqual({ stacked: true });
    expect(draft.numbers.slots).toEqual({});
  });

  it('copies shared marker preferences once and resets only the chosen panel', () => {
    const draft = readTrainingDisplay({
      hud: { deckNames: 'hidden', show: { hintMarkers: false, statIcons: false } },
      panels: { deck: false, skills: false },
      cards: { deck: { size: 125 }, training: { detail: 'summary' } },
      numbers: { slots: { 1: { size: 400 } }, stat: { size: 150 } }
    });
    expect(draft.hud.show).toMatchObject({
      deckHints: false,
      trainingIcons: false,
      deckIcons: false
    });

    resetPanel(draft, 'deck');
    const saved = readTrainingDisplay(draft);

    expect(saved.hud.show).toMatchObject({
      deckHints: true,
      deckIcons: true,
      trainingIcons: false,
      statIcons: false,
      hintMarkers: false
    });
    expect(saved.hud.deckNames).toBe('auto');
    expect(saved.panels).toMatchObject({ deck: true, skills: false });
    expect(saved.cards).toEqual({ training: { detail: 'summary' } });
    expect(saved.numbers.slots).toEqual({});
    expect(saved.numbers.stat.size).toBe(150);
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

describe('Panel-specific appearance', () => {
  it('keeps bounded spacing, timeline and split stat settings across a reload', () => {
    const saved = readTrainingDisplay({
      cards: {
        training: { spacing: -6, statRanks: false },
        timeline: { trackHeight: 22 },
        speed: { size: 90, align: 'right', label: 'hidden', statBar: false, statChanges: false },
        skills: { spacing: 18, groupGap: 0 }
      }
    });
    const reloaded = readTrainingDisplay(JSON.parse(JSON.stringify(saved)));

    expect(reloaded.cards).toEqual({
      training: { spacing: -6 },
      timeline: { trackHeight: 22 },
      speed: { size: 90, align: 'right', label: 'hidden', statBar: false, statChanges: false },
      skills: { spacing: 18, groupGap: 0 }
    });
  });

  it('drops invalid settings without losing the other appearance choices', () => {
    const saved = readTrainingDisplay({
      cards: {
        speed: { statCaps: 'yes', statRanks: false, align: 'float', label: 1 },
        timeline: { trackHeight: 23 },
        deck: { spacing: -8 },
        skills: { spacing: Infinity, groupGap: 22 },
        details: { spacing: 0.1 }
      }
    });

    expect(saved.cards).toEqual({ speed: { statRanks: false } });
  });
});

describe('Saved HUD layouts', () => {
  it('restores independent settings without storing or replacing widget source', () => {
    const draft = readTrainingDisplay({
      cards: { skills: { spacing: 4 } },
      widgets: [energyWidget('widget1')]
    });
    const preset = captureLayout('Training', draft);
    draft.cards = {};
    const updated = {
      ...energyWidget('widget1'),
      source: 'function render() { return "New" }',
      visible: false
    };
    const edited = updateWidgets(draft, [updated]);
    const loaded = applyLayout(edited, preset);

    expect(JSON.stringify(preset)).not.toContain('function render');
    expect(loaded.widgets).toEqual([{ ...updated, visible: true }]);
    expect(loaded.cards).toEqual({ skills: { spacing: 4 } });
    expect(edited.cards).toEqual({});
  });

  it('unlinks a deleted widget before its slot can be reused', () => {
    const display = readTrainingDisplay({
      widgets: [energyWidget('widget1')],
      gridVersion: 2,
      grids: { wide: { widget1: { x: 1, y: 0, w: 60, h: 24 } } }
    });
    display.presets.push(captureLayout('Races', display));
    const deleted = updateWidgets(display, []);
    const reloaded = readTrainingDisplay(JSON.parse(JSON.stringify(deleted)));
    expect(reloaded.presets[0]?.visible).toEqual([]);
    expect(reloaded.presets[0]?.settings.grids.wide).toBeUndefined();
  });

  it('discards unknown preset fields and invalid widget references at the storage boundary', () => {
    const display = readTrainingDisplay({
      presets: [
        null,
        { name: '', settings: {} },
        {
          name: 'A',
          settings: { widgets: [energyWidget('widget1')], panels: { deck: false } },
          visible: ['bad', 'widget1']
        }
      ]
    });
    expect(display.presets).toHaveLength(1);
    expect(display.presets[0]?.visible).toEqual([]);
    expect(display.presets[0]?.settings.panels.deck).toBe(false);
    expect(display.presets[0]?.settings).not.toHaveProperty('widgets');
  });

  it('persists look.scale between 0 and 200 and floors hudScaleFactor safely', () => {
    expect(readTrainingDisplay({ look: { scale: 0 } }).look.scale).toBe(0);
    expect(readTrainingDisplay({ look: { scale: 75 } }).look.scale).toBe(75);
    expect(readTrainingDisplay({ look: { scale: 200 } }).look.scale).toBe(200);
    expect(readTrainingDisplay({ look: { scale: 205 } }).look.scale).toBe(100);
    expect(readTrainingDisplay({ look: { scale: -5 } }).look.scale).toBe(100);
    expect(hudScaleFactor(0)).toBe(0.2);
    expect(hudScaleFactor(75)).toBe(0.75);
    expect(hudScaleFactor(200)).toBe(2);
  });

  it('propagates card and backdrop translucency to nested surface opacity variables', () => {
    expect(isBlockTranslucent(undefined, 100)).toBe(false);
    expect(isBlockTranslucent(undefined, 40)).toBe(true);
    expect(isBlockTranslucent({ fill: '#111111' }, 40)).toBe(false);
    expect(isBlockTranslucent({ fillOpacity: 0 }, 100)).toBe(true);
    expect(isBlockTranslucent({ fillOpacity: 100 }, 0)).toBe(false);

    expect(blockStyle({ fillOpacity: 35 })).toContain('--block-surface-opacity: 35%');
    expect(blockStyle({ fillOpacity: 0 })).toContain(
      'var(--hud-surface-card, var(--card-surface-bg))'
    );
    expect(lookStyle(readLook({ backdrop: 40 }))).toContain('--hud-block-surface-opacity: 40%');
  });
});
