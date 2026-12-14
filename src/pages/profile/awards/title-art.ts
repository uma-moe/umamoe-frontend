import { characterIcon, rankTextIcon, raceBanner, scenarioLogo } from '@/lib/game-assets/art-links';
import { artLink } from '@/lib/game-assets/art-trees';
import { getRankInfoFromLabel } from '@/lib/rank';
import type { ProfileCatalog } from '@/lib/game-data/profile/profile-catalog';
import type { Entry } from './catalog';

export const titleStar = artLink('ui/stars/filled.webp');

export function titleArt(
  entry: Entry,
  names: ReadonlyMap<number, string>,
  catalog?: ProfileCatalog
) {
  const rank = /^Reach Team Rank ([A-GS]+\+?)$/.exec(entry.detail)?.[1];
  if (rank) return rankTextIcon(getRankInfoFromLabel(rank).iconIndex);
  for (const [id, name] of names) {
    if (name && entry.name.startsWith(name + ' ')) return characterIcon(id);
  }
  if (entry.detail.includes('URA Finale')) return scenarioLogo(1);
  if (entry.name.includes('Unity Cup')) return scenarioLogo(2);
  if (catalog) {
    for (const race of catalog.trophies.values()) {
      if (race.name && entry.detail.includes(race.name)) return raceBanner(race.banner);
    }
  }
  return titleStar;
}
