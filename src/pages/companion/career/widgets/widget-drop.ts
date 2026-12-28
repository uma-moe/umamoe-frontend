import { createContext } from 'svelte';
import type { TrainingGrid } from '../display/training-grid';
import type { WidgetId } from './widget';

export interface WidgetDrop {
  preview?: (id: WidgetId, point: { x: number; y: number }) => TrainingGrid | undefined;
  clear?: () => void;
}

export const [getWidgetDrop, setWidgetDrop] = createContext<WidgetDrop>();
