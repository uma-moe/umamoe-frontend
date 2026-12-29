import { isStatBlock, type BuiltInBlock, type TrainingSection } from './training-layout';
import { isHudPart, partDefinition } from './hud-parts';
import type { CardPreferences } from './training-display';

interface PanelSize {
  width: number;
  height: number;
  summaryBelow: { width: number; height: number };
  growFrom: { width: number; height: number };
}

// Keep the chosen text size between the summary and growth thresholds.
export const PANEL_SIZES: Record<TrainingSection | 'status', PanelSize> = {
  header: {
    width: 640,
    height: 170,
    summaryBelow: { width: 240, height: 68 },
    growFrom: { width: 680, height: 184 }
  },
  status: {
    width: 640,
    height: 110,
    summaryBelow: { width: 240, height: 52 },
    growFrom: { width: 680, height: 124 }
  },
  timeline: {
    width: 280,
    height: 38,
    summaryBelow: { width: 240, height: 34 },
    growFrom: { width: 560, height: 96 }
  },
  setup: {
    width: 380,
    height: 48,
    summaryBelow: { width: 270, height: 34 },
    growFrom: { width: 640, height: 64 }
  },
  training: {
    width: 500,
    height: 380,
    summaryBelow: { width: 240, height: 115 },
    growFrom: { width: 624, height: 400 }
  },
  skills: {
    width: 320,
    height: 260,
    summaryBelow: { width: 230, height: 108 },
    growFrom: { width: 580, height: 400 }
  },
  spotlight: {
    width: 380,
    height: 320,
    summaryBelow: { width: 270, height: 100 },
    growFrom: { width: 640, height: 400 }
  },
  deck: {
    width: 320,
    height: 346,
    summaryBelow: { width: 230, height: 72 },
    growFrom: { width: 320, height: 372 }
  },
  scenario: {
    width: 310,
    height: 230,
    summaryBelow: { width: 224, height: 86 },
    growFrom: { width: 340, height: 264 }
  },
  details: {
    width: 300,
    height: 270,
    summaryBelow: { width: 216, height: 80 },
    growFrom: { width: 340, height: 304 }
  },
  footer: {
    width: 320,
    height: 38,
    summaryBelow: { width: 230, height: 28 },
    growFrom: { width: 640, height: 56 }
  }
};

export function fitTrainingPanel(
  block: BuiltInBlock | 'status',
  width: number,
  height: number,
  detail?: CardPreferences['detail']
) {
  if (detail === 'summary') return { compact: true, zoom: 1 };
  if (block !== 'status' && isStatBlock(block)) return { compact: false, zoom: 1 };

  if (detail === 'full') return { compact: false, zoom: 1 };

  if (block !== 'status' && isHudPart(block)) {
    const part = partDefinition(block);
    // On some turns a reading is a little taller than usual, so leave room before it grows.
    const scale = Math.min(width / part.width, height / (part.height * 1.1));
    return { compact: false, zoom: Math.max(1, Math.min(4, scale)) };
  }

  const size = PANEL_SIZES[block];

  const min = size.summaryBelow;
  const compact = width < min.width || height < min.height;
  const growth = Math.min(width / size.growFrom.width, height / size.growFrom.height);
  return { compact, zoom: Math.max(1, Math.min(2, growth)) };
}
