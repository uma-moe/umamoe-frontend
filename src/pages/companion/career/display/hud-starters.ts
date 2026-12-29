import { readTrainingDisplay, resetDisplay, type TrainingDisplay } from './training-display';

export interface HudStarter {
  id: string;
  name: string;
  description: string;
  apply: (draft: TrainingDisplay) => void;
}

export const HUD_STARTERS: HudStarter[] = [
  {
    id: 'standard',
    name: 'Standard',
    description: 'Every panel in its default place',
    apply: () => {}
  },
  {
    id: 'focus',
    name: 'Focus',
    description: 'Status, training offers and events only',
    apply: (draft) => {
      Object.assign(draft.panels, {
        skills: false,
        deck: false,
        timeline: false,
        setup: false,
        scenario: false,
        goals: false,
        pace: false
      });
      Object.assign(draft.rows, { statBreakdown: false, skillPoints: false });
      Object.assign(draft.numbers.matrix, { evScore: 150, totalGain: 125, failRate: 125 });
      Object.assign(draft.footer, { counters: false, levels: false });
    }
  },
  {
    id: 'numbers',
    name: 'Numbers',
    description: 'Values without art, bars or tinted columns',
    apply: (draft) => {
      draft.look.palette = 'plain';
      draft.look.highlight = 'none';
      draft.hud.stats = 'numbers';
      draft.hud.partners = 'initials';
      Object.assign(draft.hud.show, {
        evBars: false,
        deckArt: false,
        bondBars: false,
        raceBanners: false,
        hintPips: false,
        hintLevels: true
      });
      draft.cards.skills = { spacing: -4 };
    }
  },
  {
    id: 'cards',
    name: 'Cards',
    description: 'One card per training',
    apply: (draft) => {
      draft.hud.training = 'tiles';
    }
  }
];

/** Replaces the active layout's settings. Widgets move back to the library. */
export function applyStarter(display: TrainingDisplay, starter: HudStarter): TrainingDisplay {
  const widgets = display.widgets.map((widget) => ({ ...widget, visible: false }));
  const next = structuredClone(resetDisplay({ ...display, widgets }));
  starter.apply(next);

  return readTrainingDisplay(next);
}

export function starterDisplay(starter: HudStarter): TrainingDisplay {
  return applyStarter(readTrainingDisplay(null), starter);
}
