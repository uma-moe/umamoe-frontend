import type { IconName } from '../icon-types';

export interface NavigationSubItem {
  id: string;
  label: string;
  href: string;
  badge?: string;
  current?: boolean;
}

export interface NavigationItem extends NavigationSubItem {
  icon: IconName;
  expanded?: boolean;
  children?: NavigationSubItem[];
  /** A section with no page of its own: the tree lists its children and links nothing above them. */
  groupOnly?: boolean;
}

export type NavigationVariant = 'rail' | 'sheet';
