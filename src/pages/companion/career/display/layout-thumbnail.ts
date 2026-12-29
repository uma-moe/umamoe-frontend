import type { CompanionStageLayout } from '../../companion-scale';
import { populateTrainingGrid, type GridRect } from './training-grid';
import { HUD_PARTS } from './hud-parts';
import { trainingRows, type TrainingBlock, type TrainingSection } from './training-layout';
import type { LayoutPreset } from './training-display';
import type { WidgetId } from '../widgets/widget';

export interface ThumbnailPanel {
  id: TrainingBlock;
  rect: GridRect;
}

function showsBlock({ panels, footer }: LayoutPreset['settings'], block: TrainingSection) {
  switch (block) {
    case 'header':
      return true;
    // These two only open for an event, a race or an armed setup.
    case 'spotlight':
    case 'setup':
      return false;
    case 'details':
      return panels.goals || panels.pace;
    case 'footer':
      return Object.values(footer).some(Boolean);
    default:
      return panels[block];
  }
}

export function thumbnailPanels(
  settings: LayoutPreset['settings'],
  widgets: WidgetId[],
  layout: CompanionStageLayout
): ThumbnailPanel[] {
  const saved = settings.grids[layout];
  const rows = trainingRows({
    layout,
    order: settings.order,
    editing: true,
    visible: (block) => showsBlock(settings, block)
  });
  const grid = populateTrainingGrid({
    rows,
    layout,
    grid: saved,
    parts: HUD_PARTS.filter((part) => saved?.[part]),
    widgets
  });

  const panels: ThumbnailPanel[] = [];
  let id: TrainingBlock;
  for (id in grid) {
    const rect = grid[id];
    if (rect) panels.push({ id, rect });
  }

  return panels.sort((a, b) => (grid[a.id]?.layer ?? 0) - (grid[b.id]?.layer ?? 0));
}
