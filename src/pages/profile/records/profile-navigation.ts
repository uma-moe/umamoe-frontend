import type { IconName } from '@/components/icon-types';

const sections = [
  { id: 'cm', label: 'Champions Meeting', group: 'results', visibility: 'cm_results' },
  { id: 'loh', label: 'League of Heroes', group: 'results', visibility: 'loh_results' },
  { id: 'events', label: 'Events', group: 'results', visibility: 'events' },
  { id: 'achievements', label: 'Trophies', group: 'awards', visibility: 'achievements' },
  { id: 'titles', label: 'Titles', group: 'awards', visibility: 'achievements' },
  { id: 'missions', label: 'Missions', group: 'awards', visibility: 'achievements' },
  { id: 'collection', label: 'Trainees', group: 'collection' },
  { id: 'supports', label: 'Support cards', group: 'collection' },
  { id: 'scouts', label: 'Pulls', group: 'collection' },
  { id: 'runs', label: 'Runs', group: 'collection' },
  { id: 'replays', label: 'Replays', group: 'collection' }
] as const;

export type ProfileSection = (typeof sections)[number];
export type CollectionSection = Extract<ProfileSection, { group: 'collection' }>['id'];

export function profileSection(path: string) {
  const slug = path.split('/').filter(Boolean).at(-1);
  return sections.find((section) => section.id === slug) ?? sections[0];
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
  supports: 'Supports'
};

export function profileGroups(accountId: string, owner: boolean) {
  const base = '/profile/' + accountId;
  const tabs: ProfileLink[] = [
    { id: 'results', label: 'Results', icon: 'trophy', href: base + '/cm' },
    { id: 'awards', label: 'Catalog', icon: 'star', href: base + '/achievements' }
  ];
  if (owner)
    tabs.push({ id: 'collection', label: 'My records', icon: 'lock', href: base + '/collection' });

  return tabs;
}

export function sectionLinks(accountId: string, group: ProfileSection['group'], compact = false) {
  return sections
    .filter((section) => section.group === group)
    .flatMap(({ id, label }) => {
      const href = '/profile/' + accountId + '/' + id;
      const link = {
        id,
        label: compact ? (shortLabels[id] ?? label) : label,
        ariaLabel: label,
        href
      };
      if (id !== 'runs') return [link];

      return [
        link,
        {
          id: 'luck',
          label: compact ? 'Luck' : 'Rolling luck',
          ariaLabel: 'Rolling luck',
          href: href + '?view=luck'
        }
      ];
    });
}
