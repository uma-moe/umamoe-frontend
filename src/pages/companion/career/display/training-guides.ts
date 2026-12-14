import { overlaps, type GridRect, type TrainingGrid } from './training-grid';
import { TRAINING_BLOCKS, type TrainingBlock } from './training-layout';

function matchingLines(target: GridRect, neighbors: GridRect[], axis: 'x' | 'y') {
  const size = axis === 'x' ? 'w' : 'h';
  const start = target[axis];
  const center = start + target[size] / 2;
  const end = start + target[size];
  const sharesEdge = (position: number) =>
    neighbors.some((rect) => rect[axis] === position || rect[axis] + rect[size] === position);

  const lines: number[] = [];
  if (sharesEdge(start)) lines.push(start);
  if (neighbors.some((rect) => rect[axis] + rect[size] / 2 === center)) lines.push(center);
  if (sharesEdge(end)) lines.push(end);

  return lines;
}

export function placementGuides({
  grid,
  block,
  target
}: {
  grid: TrainingGrid;
  block: TrainingBlock;
  target: GridRect;
}) {
  const neighbors: GridRect[] = [];
  const intersecting: TrainingBlock[] = [];

  for (const id of TRAINING_BLOCKS) {
    const rect = grid[id];
    if (id === block || !rect) continue;

    neighbors.push(rect);
    if (overlaps(target, rect)) intersecting.push(id);
  }

  return {
    vertical: matchingLines(target, neighbors, 'x'),
    horizontal: matchingLines(target, neighbors, 'y'),
    overlaps: intersecting
  };
}
