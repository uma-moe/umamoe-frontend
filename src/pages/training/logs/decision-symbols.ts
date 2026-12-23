import type { IconName } from '@/components/icon-types';
import type { AnalyzedTurnRow } from '../training-analysis';
import { statNames } from './compare';

export const actionIcons = {
  rest: { icon: 'moon', label: 'Rest', color: 'var(--text-secondary)' },
  race: { icon: 'flag', label: 'Race', color: 'var(--color-warning)' },
  recreation: { icon: 'heart', label: 'Recreation', color: 'var(--accent-purple)' },
  infirmary: { icon: 'monitor-heart', label: 'Infirmary', color: 'var(--color-danger)' },
  training: { icon: 'activity', label: 'Training', color: 'var(--color-accent)' },
  unknown: { icon: 'help', label: 'Unknown', color: 'var(--text-muted)' }
} satisfies Record<AnalyzedTurnRow['action'], { icon: IconName; label: string; color: string }>;

export function decisionSymbol(row?: AnalyzedTurnRow) {
  if (!row) return null;

  if (row.action === 'training' && row.facility !== null) {
    const stat = statNames[row.facility];
    if (stat) return stat;
  }

  return actionIcons[row.action];
}
