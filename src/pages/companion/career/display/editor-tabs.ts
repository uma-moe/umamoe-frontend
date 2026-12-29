import type { TabItem } from '@/components/navigation/Tabs.svelte';
import type { TrainingBlock } from './training-layout';

export type EditorTab = 'widgets' | 'layouts' | 'look';

export const EDITOR_TABS: (TabItem & { id: EditorTab })[] = [
  { id: 'widgets', label: 'Widgets' },
  { id: 'layouts', label: 'Layouts' },
  { id: 'look', label: 'Look' }
];

export function readEditorTab(value: string): EditorTab {
  return EDITOR_TABS.find((tab) => tab.id === value)?.id ?? 'widgets';
}

/** What the editor needs from the career on screen. */
export interface LayoutEditSource {
  /** Names of the cards in the deck, which replace the slot numbers. */
  names: Partial<Record<TrainingBlock, string>>;
  /** Whether this career has anything to show in the block. */
  isAvailable: (block: TrainingBlock) => boolean;
  getWidgetData: () => string;
}
