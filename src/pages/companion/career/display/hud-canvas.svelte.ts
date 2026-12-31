import { createContext, type Snippet } from 'svelte';
import type { GridRect } from './training-grid';
import type { BuiltInBlock, TrainingBlock } from './training-layout';

export interface Point {
  x: number;
  y: number;
}

/** What the editor sidebar can do with the grid that is on screen. */
export interface CanvasSurface {
  readonly placed: TrainingBlock[];
  readonly columns: number;
  /** Draws a block with live values, for the previews in the sidebar. */
  readonly draw: Snippet<[BuiltInBlock]>;
  rect: (block: TrainingBlock) => GridRect | undefined;
  /** Outlines where the block would land. Returns false outside the HUD. */
  preview: (block: TrainingBlock, point: Point) => boolean;
  drop: (block: TrainingBlock, point: Point) => boolean;
  clearPreview: () => void;
  add: (block: TrainingBlock) => void;
  move: (block: TrainingBlock, rect: GridRect) => void;
  toFront: (block: TrainingBlock) => void;
  toBack: (block: TrainingBlock) => void;
  fitHeight: (block: TrainingBlock) => void;
  /** Keeps parts as tall as their content after a setting changed what they show. */
  refit: () => void;
}

export class HudCanvas {
  surface = $state.raw<CanvasSurface>();
  /** Tabs, account and window controls. The page header is hidden while a career turn is on screen. */
  pageMenu = $state.raw<Snippet>();
}

export const [getHudCanvas, setHudCanvas] = createContext<HudCanvas>();
