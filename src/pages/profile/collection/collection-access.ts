import { ownerRunPath, sharedRunPath } from '@/pages/training/run-links';

export type CollectionViewer = 'owner' | 'visitor';

type Resource = 'roster' | 'trainees' | 'gacha' | 'luck' | 'training-history';

export function collectionPath(resource: Resource, accountId: string, viewer: CollectionViewer) {
  const section = viewer === 'visitor' ? '/public/' : '/';
  return '/api/v4/companion/' + resource + section + encodeURIComponent(accountId);
}

export function careerPath(viewer: CollectionViewer, account: string, id: string) {
  return viewer === 'owner' ? ownerRunPath(account, id) : sharedRunPath(id);
}
