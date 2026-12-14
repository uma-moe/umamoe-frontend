import { isStatBlock, type TrainingBlock, type TrainingSection } from './training-layout';

interface PanelSize {
  width: number;
  height: number;
  scrollHeight?: number;
  growFrom: { width: number; height: number };
}

// Start shrinking at the compact layout's dimensions. Grow only once full rows and controls fit.
const PANEL_SIZES: Record<TrainingSection | 'status', PanelSize> = {
  header: { width: 640, height: 170, scrollHeight: 95, growFrom: { width: 680, height: 184 } },
  status: { width: 640, height: 110, scrollHeight: 72, growFrom: { width: 680, height: 124 } },
  timeline: { width: 430, height: 84, growFrom: { width: 560, height: 96 } },
  setup: { width: 380, height: 48, growFrom: { width: 640, height: 64 } },
  training: { width: 500, height: 340, scrollHeight: 160, growFrom: { width: 624, height: 400 } },
  skills: { width: 320, height: 260, scrollHeight: 150, growFrom: { width: 580, height: 400 } },
  spotlight: { width: 380, height: 320, scrollHeight: 140, growFrom: { width: 640, height: 400 } },
  deck: { width: 320, height: 310, scrollHeight: 100, growFrom: { width: 320, height: 336 } },
  scenario: { width: 310, height: 230, scrollHeight: 120, growFrom: { width: 340, height: 264 } },
  details: { width: 300, height: 270, scrollHeight: 112, growFrom: { width: 340, height: 304 } },
  footer: { width: 320, height: 38, growFrom: { width: 640, height: 56 } }
};

export function fitTrainingPanel(block: TrainingBlock | 'status', width: number, height: number) {
  if (block !== 'status' && isStatBlock(block)) return { compact: false, zoom: 1 };

  const size = PANEL_SIZES[block];
  const minZoom = 0.72;
  const maxZoom = 2;
  const compact =
    width < size.width * minZoom || height < (size.scrollHeight ?? size.height) * minZoom;

  const fit = Math.min(width / size.width, height / size.height);
  if (fit < 1) return { compact, zoom: Math.max(minZoom, fit) };

  const growth = Math.min(width / size.growFrom.width, height / size.growFrom.height);
  return { compact, zoom: Math.max(1, Math.min(maxZoom, growth)) };
}
