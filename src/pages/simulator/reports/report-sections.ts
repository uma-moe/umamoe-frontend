import type { IconName } from '@/components/icon-types';

export type ReportSectionId = 'results' | 'runner' | 'race' | 'skills' | 'matchups' | 'replay';

/** A section of the results page and its jump tab; a phone shows the tab's `short` name. */
export interface ReportSection {
  id: ReportSectionId;
  icon: IconName;
  label: string;
  short: string;
}

export const REPORT_SECTIONS: ReportSection[] = [
  { id: 'results', icon: 'rankings', label: 'Results', short: 'Results' },
  { id: 'runner', icon: 'user', label: 'Uma details', short: 'Uma' },
  { id: 'race', icon: 'chart', label: 'Race', short: 'Race' },
  { id: 'skills', icon: 'star', label: 'Skills', short: 'Skills' },
  { id: 'matchups', icon: 'users', label: 'Matchups', short: 'Matchups' },
  { id: 'replay', icon: 'race', label: 'Race replay', short: 'Replay' }
];

/** The attribute a section carries, which the page reads to tell the section in view. */
export const SECTION_ATTRIBUTE = 'data-report-section';
