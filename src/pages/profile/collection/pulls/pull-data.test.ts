import { expect, it } from 'vitest';
import { readScoutBanners } from '@/lib/timeline/events/scout-banners';
import type { TimelineRecord } from '@/pages/timeline/timeline-repository';
import { indexBanners } from './pull-data';

const spotlight: TimelineRecord = {
  id: 'support',
  title: 'Spring scout',
  typeLabel: 'Support scout',
  date: new Date('2026-03-01'),
  dateLabel: '1 Mar 2026',
  eventType: 'support_card_banner',
  gachaId: 30,
  gachaIds: [],
  gachaType: 3,
  pickupCardIds: [30028],
  pickups: [{ id: '30028', name: 'Kitasan Black', kind: 'support', image: 'card.webp' }],
  image: 'spring.webp',
  relatedCharacters: [],
  relatedSupportCards: [],
  relatedSupportCardNames: [],
  plannerRewardAvailable: false,
  tags: []
};

it('uses the game title and rarity floor for tickets without a calendar event', () => {
  const scouts = readScoutBanners({
    20004: {
      name: 'SR+ Guaranteed Make Debut Scout Race 1',
      kind: 'ticket',
      card_type: 2,
      guaranteed_rarity: 2
    },
    20011: {
      name: '2★+ Guaranteed Make Debut Scout Race 3',
      kind: 'ticket',
      card_type: 1,
      guaranteed_rarity: 2
    }
  });

  const banners = indexBanners([], scouts);

  expect(banners.get(20004)).toMatchObject({
    name: 'SR+ Guaranteed Make Debut Scout Race 1',
    pool: 'support',
    oddsLabel: 'SR+ ticket',
    standard: false
  });
  expect(banners.get(20011)).toMatchObject({
    pool: 'character',
    oddsLabel: '2★+ ticket',
    standard: false
  });
});

it('keeps the paid scout name and distinguishes a guaranteed slot from featured pulls', () => {
  const scouts = readScoutBanners({
    50020: { name: 'Lap 2 SSR Guaranteed Scout', kind: 'paid', card_type: 2, guaranteed_rarity: 3 }
  });
  const event = { ...spotlight, gachaId: 50020, gachaType: 5, eventType: 'paid_banner' };

  const banner = indexBanners([event], scouts).get(50020);

  expect(banner).toMatchObject({
    name: 'Lap 2 SSR Guaranteed Scout',
    image: 'spring.webp',
    oddsLabel: 'SSR guaranteed slot',
    standard: false
  });
  expect(banner?.featured.size).toBe(0);
});

it('applies the verified rates to each banner ID separately even when a timeline event is shared', () => {
  const scouts = readScoutBanners({
    30: { name: 'Support Card Scout', kind: 'standard', card_type: 2 },
    31: { name: 'Boosted scout', kind: 'boosted', card_type: 2 }
  });

  const banners = indexBanners([{ ...spotlight, gachaIds: [30, 31] }], scouts);

  expect(banners.get(30)).toMatchObject({ name: 'Kitasan Black', standard: true, pool: 'support' });
  expect(banners.get(30)?.featured.has(30028)).toBe(true);
  expect(banners.get(31)).toMatchObject({
    name: 'Boosted scout',
    oddsLabel: 'Boosted rates',
    standard: false
  });
});

it('uses verified standard rates even without a spotlight calendar event', () => {
  const scouts = readScoutBanners({
    40: { name: 'Support Card Scout', kind: 'standard', card_type: 2 },
    41: { name: 'Pretty Derby Scout', kind: 'standard', card_type: 1 }
  });
  const event = { ...spotlight, gachaId: 40, gachaType: 1, eventType: 'standard_pool' };

  const banners = indexBanners([event], scouts);

  expect(banners.get(40)).toMatchObject({
    name: 'Support Card Scout',
    pool: 'support',
    standard: true
  });
  expect(banners.get(40)?.featured.size).toBe(0);
  expect(banners.get(41)).toMatchObject({ pool: 'character', standard: true });
});

it('still shows a timeline name without assuming standard odds in older resources', () => {
  const banners = indexBanners([spotlight], readScoutBanners(undefined));

  expect(banners.get(30)).toMatchObject({ name: 'Kitasan Black', standard: false });
});

it('keeps name-only entries but rejects malformed or contradictory rate metadata', () => {
  const scouts = readScoutBanners({
    50020: { name: 'Lap 2 SSR Guaranteed Scout', kind: 'unknown' },
    11: { name: 'No pool', kind: 'standard' },
    12: { name: 'New format', kind: 'limited', card_type: 2 },
    13: { name: 'Guaranteed', kind: 'standard', card_type: 2, guaranteed_rarity: 3 },
    14: null,
    15: { name: '' },
    '16.5': { name: 'Invalid' },
    '017': { name: 'Invalid' }
  });

  const banners = indexBanners([], scouts);

  expect(banners.size).toBe(4);
  expect(banners.get(50020)?.name).toBe('Lap 2 SSR Guaranteed Scout');
  expect([...banners.values()].some((banner) => banner.standard)).toBe(false);
});
