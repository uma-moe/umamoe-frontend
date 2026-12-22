import { recordsRepository } from '../../records/records-repository';
import type { Pull, Samples } from './pull-history';
import { timelineRepository, type TimelineRecord } from '@/pages/timeline/timeline-repository';
import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
import type { CharacterData } from '@/lib/game-data/characters';
import { supportCardHalf, umaOutfitIcon } from '@/lib/game-assets/art-links';

export async function loadPulls(accountId: string, signal: AbortSignal) {
  const first = await recordsRepository.scouts(accountId, 0, signal);
  const { pulls, total } = first;
  if (!Number.isSafeInteger(total) || total < pulls.length) throw new Error('Invalid pull count');
  if (!pulls.length || pulls.length === total) return first;

  const seen = new Set(pulls.map((item) => item.uid));
  while (pulls.length < total) {
    signal.throwIfAborted();
    const page = await recordsRepository.scouts(accountId, pulls.length, signal);
    if (page.total !== total || !page.pulls.length || pulls.length + page.pulls.length > total) {
      throw new Error('Pull history changed while loading');
    }

    for (const pull of page.pulls) {
      if (seen.has(pull.uid)) throw new Error('Overlapping pull history pages');
      seen.add(pull.uid);
      pulls.push(pull);
    }
  }

  return first;
}

export interface Banner {
  name: string;
  image?: string;
  pickups?: TimelineRecord['pickups'];
  standard: boolean;
  featured: ReadonlySet<number>;
}

export function indexBanners(events: TimelineRecord[]) {
  const banners = new Map<number, Banner>();
  for (const event of events) {
    if (event.predicted || event.preliminary) continue;
    const ids = new Set(event.gachaIds);
    if (event.gachaId !== undefined) ids.add(event.gachaId);
    if (!ids.size) continue;
    const names = event.pickups?.map((item) => item.name) ?? [];
    const name = names.length > 0 && names.length <= 2 ? names.join(' / ') : event.title;
    const standard =
      event.gachaType === 3 &&
      (event.eventType === 'character_banner' || event.eventType === 'support_card_banner');
    const featured = new Set(standard ? event.pickupCardIds : []);
    for (const id of ids)
      banners.set(id, { name, image: event.image, pickups: event.pickups, standard, featured });
  }

  return banners;
}

export async function loadPullCatalog(characters: ReadonlyMap<number, CharacterData>) {
  try {
    const timeline = await timelineRepository.load();
    return {
      characters,
      supports: timeline.catalog.supports,
      banners: indexBanners(timeline.events)
    };
  } catch {
    // Older resource catalogs may not have a banner timeline.
    const cards = await loadSupportCards();
    const supports = new Map(cards.map((card) => [Number(card.id), card]));
    return { characters, supports, banners: new Map<number, Banner>() };
  }
}

export type PullCatalog = Awaited<ReturnType<typeof loadPullCatalog>>;

export function bannerName(id: number | null, catalog: PullCatalog) {
  if (id === null) return 'Unknown banner';
  return catalog.banners.get(id)?.name ?? 'Banner #' + id;
}

export function pullName(item: Pull, catalog: PullCatalog) {
  if (item.id === null) return 'Unknown';
  const names = item.type === 'support' ? catalog.supports : catalog.characters;
  return names.get(item.id)?.name ?? 'Card #' + item.id;
}

export function pullImage(item: Pull) {
  if (!item.id) return undefined;
  return item.type === 'support' ? supportCardHalf(item.id) : umaOutfitIcon(item.id, 'normal');
}

export function bannerOptions(pulls: Pull[], samples: Samples, catalog: PullCatalog) {
  const counts = new Map<number, number>();
  for (const pull of pulls) {
    if (pull.banner !== null) counts.set(pull.banner, (counts.get(pull.banner) ?? 0) + 1);
  }
  if (!pulls.length) {
    for (const row of samples) counts.set(row.group, (counts.get(row.group) ?? 0) + row.attempts);
  }
  return [
    { value: 'all', label: 'All banners' },
    ...(pulls.some((p) => p.type === 'support') && pulls.some((p) => p.type === 'character')
      ? [
          { value: 'character', label: 'All trainees' },
          { value: 'support', label: 'All support cards' }
        ]
      : []),
    ...Array.from(counts, ([id, count]) => ({
      value: String(id),
      label: bannerName(id, catalog),
      description:
        (catalog.banners.has(id) ? '#' + id + ' / ' : '') +
        count.toLocaleString() +
        (count === 1 ? ' pull' : ' pulls')
    }))
  ];
}

export function reconcilePulls(pulls: Pull[], catalog: PullCatalog) {
  // Some Companion captures default every missing rarity to 3. Card IDs have fixed scout rarities.
  const corrected = new Set<string>();
  const resolved = pulls.map((pull) => {
    if (pull.id === null) return pull;
    const cards = pull.type === 'support' ? catalog.supports : catalog.characters;
    const rank = cards.get(pull.id)?.rarity;
    const rarity = rank === 1 || rank === 2 || rank === 3 ? rank : pull.rarity;
    const banner = pull.banner === null ? undefined : catalog.banners.get(pull.banner);
    const pickup = pull.pickup || Boolean(banner?.featured.has(pull.id));
    if (rarity !== pull.rarity) corrected.add(pull.type + '/' + pull.banner);
    if (rarity === pull.rarity && pickup === pull.pickup) return pull;
    return { ...pull, rarity, pickup };
  });

  return { pulls: resolved, corrected };
}
