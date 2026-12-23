import type { IconName } from '@/components/icon-types';

export const collectionSections = [
  { id: 'collection', label: 'Trainees', group: 'collection', visibility: 'trainees' },
  { id: 'supports', label: 'Support cards', group: 'collection', visibility: 'support_cards' },
  { id: 'scouts', label: 'Pulls', group: 'collection', visibility: 'pulls' },
  { id: 'runs', label: 'Runs', group: 'collection', visibility: 'runs' },
  { id: 'luck', label: 'Rolling luck', group: 'collection', visibility: 'rolling_luck' },
  { id: 'replays', label: 'Replays', group: 'collection', visibility: 'replays' }
] as const;

const sections = [
  { id: 'cm', label: 'Champions Meeting', group: 'results', visibility: 'cm_results' },
  { id: 'loh', label: 'League of Heroes', group: 'results', visibility: 'loh_results' },
  { id: 'events', label: 'Events', group: 'results', visibility: 'events' },
  { id: 'achievements', label: 'Trophies', group: 'awards', visibility: 'achievements' },
  { id: 'titles', label: 'Titles', group: 'awards', visibility: 'achievements' },
  { id: 'missions', label: 'Missions', group: 'awards', visibility: 'achievements' },
  ...collectionSections
] as const;

export type ProfileSection = (typeof sections)[number];
export type CollectionSection = Exclude<(typeof collectionSections)[number]['id'], 'luck'>;

export function profileSection(path: string, view?: unknown) {
  const slug = path.split('/').filter(Boolean).at(-1);
  const id = slug === 'runs' && view === 'luck' ? 'luck' : slug;
  return sections.find((section) => section.id === id) ?? sections[0];
}

interface ProfileLink {
  id: ProfileSection['group'];
  label: string;
  icon: IconName;
  href: string;
}

const shortLabels: Partial<Record<ProfileSection['id'], string>> = {
  cm: 'CM',
  loh: 'LoH',
  supports: 'Supports',
  luck: 'Luck'
};

export function profileGroups(accountId: string, hiddenCollection: readonly string[] | null) {
  const base = '/profile/' + accountId;
  const tabs: ProfileLink[] = [
    { id: 'results', label: 'Results', icon: 'trophy', href: base + '/cm' },
    { id: 'awards', label: 'Catalog', icon: 'star', href: base + '/achievements' }
  ];
  const first = sectionLinks(accountId, 'collection', false, hiddenCollection)[0];
  if (first) tabs.push({ id: 'collection', label: 'Collection', icon: 'cards', href: first.href });

  return tabs;
}

export function sectionLinks(
  accountId: string,
  group: ProfileSection['group'],
  compact = false,
  hiddenCollection: readonly string[] | null = []
) {
  return sections
    .filter((section) => {
      if (section.group !== group) return false;
      if (section.group !== 'collection') return true;

      return hiddenCollection !== null && !hiddenCollection.includes(section.visibility);
    })
    .map(({ id, label }) => ({
      id,
      label: compact ? (shortLabels[id] ?? label) : label,
      ariaLabel: label,
      href: '/profile/' + accountId + '/' + (id === 'luck' ? 'runs?view=luck' : id)
    }));
}
