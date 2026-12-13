import type { TrainingBlock } from './training-layout';

interface PanelSize {
  width: number;
  height: number;
  scrollHeight?: number;
}

// Panels with their own scrolling lists can be shorter than their full reading height.
const PANEL_SIZES: Record<TrainingBlock, PanelSize> = {
  header: { width: 640, height: 170, scrollHeight: 95 },
  timeline: { width: 430, height: 84 },
  setup: { width: 380, height: 48 },
  training: { width: 500, height: 340, scrollHeight: 160 },
  skills: { width: 320, height: 260, scrollHeight: 150 },
  spotlight: { width: 380, height: 320, scrollHeight: 140 },
  deck: { width: 320, height: 310, scrollHeight: 100 },
  scenario: { width: 310, height: 230, scrollHeight: 120 },
  details: { width: 300, height: 270, scrollHeight: 112 },
  footer: { width: 320, height: 38 }
};

export function fitTrainingPanel(block: TrainingBlock, width: number, height: number) {
  const size = PANEL_SIZES[block];
  const minZoom = 0.72;
  const compact =
    width < size.width * minZoom || height < (size.scrollHeight ?? size.height) * minZoom;
  const zoom = Math.max(minZoom, Math.min(1, width / size.width, height / size.height));

  return { compact, zoom };
}
