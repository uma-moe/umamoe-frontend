import type { CollectionViewer } from '../collection-access';
import type { CharacterData } from '@/lib/game-data/characters';
import {
  matchesSupportSearch,
  supportCardDisplay,
  supportTypeName
} from '@/lib/game-data/support-cards/support-card-details';
import { loadSupportCards } from '@/lib/game-data/support-cards/support-cards';
import { companionRepository, type GameRegion } from '@/pages/companion/companion-repository';
import { loadSetupCatalog } from '@/pages/companion/career/setup/setup-catalog';
import { supportLevels } from './support-levels';
import { recordsRepository } from '../../records/records-repository';
import { collectionProgress, type Population } from '../../records/collection-progress';

interface RosterRequest {
  viewer?: CollectionViewer;
  accountId: string;
  region: GameRegion;
  characters: ReadonlyMap<number, CharacterData>;
  supports: boolean;
}

export async function loadRoster({
  accountId,
  region,
  characters,
  supports,
  viewer = 'owner'
}: RosterRequest) {
  if (!supports) {
    const rows = await recordsRepository.trainees(accountId, region, viewer);
    const catalog: number[] = [];

    for (const [id, card] of characters) {
      // Zero-rarity forms are placeholders, but a synced record always belongs to its owner.
      if (card.rarity === 0) continue;
      if (region === 'jp' || card.isReleased_en) catalog.push(id);
    }

    const trainee = ({ id, potentialLevel, stars, hints }: (typeof rows)[number]) => {
      const card = characters.get(id);

      return {
        id,
        potentialLevel,
        stars,
        hints,
        hintTotal: hints?.reduce((sum, hint) => sum + hint.level, 0) ?? null,
        baseRarity: card?.rarity ?? null,
        name: card?.name ?? 'Uma #' + id,
        subtitle: card?.subtitle ?? '',
        kind: 'trainee' as const
      };
    };

    return collectionProgress(rows.map(trainee), catalog, (id) =>
      trainee({ id, potentialLevel: null, stars: null, hints: null })
    );
  }

  const [rows, cards, setup] = await Promise.all([
    viewer === 'owner'
      ? companionRepository.getSupportRoster(accountId, region)
      : recordsRepository.publicSupports(accountId, region),
    loadSupportCards(),
    loadSetupCatalog('', region)
  ]);
  const catalog = new Map(cards.map((card) => [Number(card.id), card]));
  const available = cards
    .filter((card) => region === 'jp' || card.isReleased_en)
    .map((card) => Number(card.id));

  const support = (id: number, row?: (typeof rows)[number]) => {
    const card = catalog.get(id);
    const effects = setup.supports?.supportCardEffects.get(id) ?? null;
    const limitBreak = row?.limit_break ?? null;
    const display = card ? supportCardDisplay(card) : null;
    const type = card ? supportTypeName(card.type) : null;
    const grade = card?.rarity ?? effects?.rarity ?? 0;
    const rarity = ['', 'R', 'SR', 'SSR'][grade] ?? '';
    const name = display?.character ?? 'Card #' + id;
    const subtitle = display?.title === name ? '' : (display?.title ?? '');

    return {
      kind: 'support' as const,
      id,
      name,
      subtitle,
      type,
      grade,
      rarity,
      limitBreak,
      effects,
      hintIds: setup.supports?.supportCardHintSkills.get(id) ?? [],
      ...supportLevels({
        grade,
        limitBreak,
        level: row?.level,
        experience: row?.experience,
        levelsMap: setup.supports?.supportCardLevels
      })
    };
  };
  const owned = rows.map((row) => support(row.support_card_id, row));

  return collectionProgress(owned, available, (id) => support(id));
}

export type RosterEntry = ReturnType<Awaited<ReturnType<typeof loadRoster>>['items']>[number];

function rank(item: RosterEntry) {
  return item.kind === 'support' ? item.limitBreak : item.potentialLevel;
}

export function stage(item: RosterEntry) {
  const value = rank(item);
  if (value == null) return '';

  const max = item.kind === 'support' ? 4 : 5;
  if (value === max) return 'max';
  return value === max - 1 ? 'next' : 'lower';
}

export function traineeProgress(items: readonly RosterEntry[]) {
  const stars = { synced: 0, max: 0 };
  const hints = { synced: 0, upgraded: 0 };

  for (const item of items) {
    if (item.kind !== 'trainee') continue;

    if (item.stars !== null) {
      stars.synced++;
      if (item.stars === 5) stars.max++;
    }

    if (item.hintTotal !== null) {
      hints.synced++;
      if (item.hintTotal > 0) hints.upgraded++;
    }
  }

  return { stars, hints };
}

function compareRank(a: RosterEntry, b: RosterEntry, order: 'rank' | 'rank-asc') {
  const first = rank(a);
  const second = rank(b);

  if (first == null) return second == null ? 0 : 1;
  if (second == null) return -1;

  return order === 'rank-asc' ? first - second : second - first;
}

function rarityRank(item: RosterEntry) {
  return item.kind === 'support' ? item.grade : (item.baseRarity ?? 0);
}

interface RosterFilters {
  search: string;
  rarity: string;
  specialty: string;
  upgrade: string;
  stars: string;
  hints: string;
  order: string;
  population: Population;
}

export function filterRoster(
  entries: readonly RosterEntry[],
  { search, rarity, specialty, upgrade, stars, hints, order, population }: RosterFilters
) {
  const matches = entries.filter((item) => {
    if (item.kind === 'support') {
      if (upgrade === 'lower') {
        if (stage(item) !== 'lower') return false;
      } else if (upgrade && item.limitBreak !== Number(upgrade)) return false;
      if (rarity && rarity !== item.rarity) return false;
      if (specialty && specialty !== item.type) return false;
    } else {
      if (rarity && Number(rarity) !== item.baseRarity) return false;
      if (upgrade && Number(upgrade) !== item.potentialLevel) return false;
      if (stars && Number(stars) !== item.stars) return false;
      if (hints === 'upgraded' && (item.hintTotal ?? 0) === 0) return false;
      if (hints === 'none' && item.hintTotal !== 0) return false;
    }

    if (!search) return true;

    const fields = [item.name, item.subtitle, String(item.id)];

    if (item.kind === 'support') {
      if (/^(ssr|sr|r)$/.test(search) && item.rarity) return item.rarity.toLowerCase() === search;
      return matchesSupportSearch([...fields, item.rarity, item.type].join(' '), search);
    }

    return fields.some((text) => text.toLowerCase().includes(search));
  });

  function compare(a: RosterEntry, b: RosterEntry) {
    if (order === 'community' || order === 'popular') {
      if (population.status !== 'ready') return 0;

      const ownersA = population.owners.get(a.id) ?? 0;
      const ownersB = population.owners.get(b.id) ?? 0;

      return order === 'popular' ? ownersB - ownersA : ownersA - ownersB;
    }

    if (order === 'rank' || order === 'rank-asc') return compareRank(a, b, order);
    if (order === 'rarity') return rarityRank(b) - rarityRank(a);

    if (a.kind === 'trainee' && b.kind === 'trainee') {
      if (order === 'stars') return (b.stars ?? -1) - (a.stars ?? -1);
      if (order === 'hints') return (b.hintTotal ?? -1) - (a.hintTotal ?? -1);
    }

    if (a.kind === 'support' && b.kind === 'support') {
      if (order === 'level') return (b.level ?? -1) - (a.level ?? -1);
      if (order === 'type') {
        const byType = (a.type ?? '').localeCompare(b.type ?? '');
        return byType || b.grade - a.grade;
      }
    }

    return 0;
  }

  return matches.sort((a, b) => {
    const difference = compare(a, b);
    if (difference !== 0) return difference;

    const nameOrder = a.name.localeCompare(b.name);
    return (order === 'name-desc' ? -nameOrder : nameOrder) || a.id - b.id;
  });
}
