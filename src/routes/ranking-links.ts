export const awardsPath = '/rankings/achievements';

export const rankingLinks = [
  { id: 'awards', label: 'Achievements', href: awardsPath },
  { id: 'titles', label: 'Titles', href: awardsPath + '?category=titles' },
  { id: 'trophies', label: 'Trophies', href: awardsPath + '?category=trophies' },
  { id: 'completionists', label: 'Completionists', href: awardsPath + '?category=completionists' },
  { id: 'fans', label: 'Fans', href: '/rankings' }
] as const;

export type RankingBoard = (typeof rankingLinks)[number]['id'];
export type AwardBoard = Exclude<RankingBoard, 'fans'>;

export function awardBoard(value: unknown): AwardBoard {
  if (value === 'titles' || value === 'trophies' || value === 'completionists') return value;

  return 'awards';
}

export function currentRanking(pathname: string, search: URLSearchParams) {
  if (pathname === '/rankings') return 'fans';
  if (pathname === awardsPath) return awardBoard(search.get('category'));

  return undefined;
}
