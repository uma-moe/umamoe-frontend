import { CAREER_STAT_KEYS, CAREER_STAT_LABELS } from '@/components/game/career-types';
import type { CareerStatKey } from '@/components/game/career-types';
import type { TrainingSection } from './training-layout';

export const SUPPORT_CARDS = ['card1', 'card2', 'card3', 'card4', 'card5', 'card6'] as const;
export type SupportCardPart = (typeof SUPPORT_CARDS)[number];

export const OFFERS = [
  'offerSpeed',
  'offerStamina',
  'offerPower',
  'offerGuts',
  'offerWit'
] as const;
export type OfferPart = (typeof OFFERS)[number];

const READINGS = [
  'calendar',
  'mood',
  'conditions',
  'energy',
  'skillPoints',
  'fans',
  'rating',
  'advisory',
  ...OFFERS,
  'actions',
  'raceCallout',
  ...SUPPORT_CARDS,
  'staff',
  'fanFest',
  'learned',
  'pace',
  'counters',
  'levels',
  'fanCheck',
  'inspiration'
] as const;

/** A piece of a panel that can also stand on the HUD by itself. */
export type HudPart = CareerStatKey | (typeof READINGS)[number];
export const HUD_PARTS: readonly HudPart[] = [...CAREER_STAT_KEYS, ...READINGS];

interface PartDefinition {
  label: string;
  /** The panel that shows the part until it is taken out. */
  panel: TrainingSection;
  /** Size in pixels at the normal text size. */
  width: number;
  height: number;
}

function stat(key: CareerStatKey): PartDefinition {
  return { label: CAREER_STAT_LABELS[key].full, panel: 'header', width: 128, height: 64 };
}

function offer(key: CareerStatKey): PartDefinition {
  const label = `${CAREER_STAT_LABELS[key].full} training`;
  return { label, panel: 'training', width: 128, height: 256 };
}

function supportCard(slot: number): PartDefinition {
  return { label: `Support card ${slot}`, panel: 'deck', width: 340, height: 44 };
}

const PARTS: Record<HudPart, PartDefinition> = {
  speed: stat('speed'),
  stamina: stat('stamina'),
  power: stat('power'),
  guts: stat('guts'),
  wit: stat('wit'),
  calendar: { label: 'Date and turn', panel: 'header', width: 192, height: 32 },
  mood: { label: 'Mood', panel: 'header', width: 102, height: 32 },
  conditions: { label: 'Conditions', panel: 'header', width: 256, height: 32 },
  energy: { label: 'Energy', panel: 'header', width: 256, height: 48 },
  skillPoints: { label: 'Skill points', panel: 'header', width: 96, height: 48 },
  fans: { label: 'Fans', panel: 'header', width: 96, height: 48 },
  rating: { label: 'Rating', panel: 'header', width: 230, height: 48 },
  advisory: { label: 'Training advice', panel: 'header', width: 320, height: 44 },
  offerSpeed: offer('speed'),
  offerStamina: offer('stamina'),
  offerPower: offer('power'),
  offerGuts: offer('guts'),
  offerWit: offer('wit'),
  actions: { label: 'Rest, Rec and Race', panel: 'training', width: 384, height: 56 },
  raceCallout: { label: 'Race shortcut', panel: 'training', width: 288, height: 36 },
  card1: supportCard(1),
  card2: supportCard(2),
  card3: supportCard(3),
  card4: supportCard(4),
  card5: supportCard(5),
  card6: supportCard(6),
  staff: { label: 'Staff', panel: 'deck', width: 288, height: 44 },
  fanFest: { label: 'Fan Fest', panel: 'deck', width: 288, height: 28 },
  learned: { label: 'Learned skills', panel: 'skills', width: 384, height: 84 },
  pace: { label: 'Run pace', panel: 'details', width: 320, height: 260 },
  counters: { label: 'Run counters', panel: 'footer', width: 340, height: 32 },
  levels: { label: 'Facility levels', panel: 'footer', width: 340, height: 32 },
  fanCheck: { label: 'Fan check', panel: 'footer', width: 192, height: 32 },
  inspiration: { label: 'Inspiration timer', panel: 'footer', width: 192, height: 32 }
};

export function isHudPart(value: unknown): value is HudPart {
  return HUD_PARTS.some((part) => part === value);
}

export function partDefinition(part: HudPart): PartDefinition {
  return PARTS[part];
}

export function partsOf(panel: TrainingSection): HudPart[] {
  return HUD_PARTS.filter((part) => PARTS[part].panel === panel);
}

const FAMILIES: { label: string; parts: readonly HudPart[] }[] = [
  { label: 'stats', parts: CAREER_STAT_KEYS },
  { label: 'trainings', parts: OFFERS },
  { label: 'support cards', parts: SUPPORT_CARDS }
];

/** The parts that show the same thing as `block` for another stat or card. */
export function familyOf(block: unknown) {
  return FAMILIES.find(({ parts }) => parts.some((part) => part === block));
}

export function offerStat(part: HudPart): CareerStatKey | undefined {
  const index = OFFERS.findIndex((offer) => offer === part);
  return CAREER_STAT_KEYS[index];
}

export function offerPart(key: string): OfferPart | undefined {
  return OFFERS[CAREER_STAT_KEYS.findIndex((stat) => stat === key)];
}

/** Deck slot from 1 to 6. */
export function cardSlot(part: unknown): number | undefined {
  const index = SUPPORT_CARDS.findIndex((card) => card === part);
  return index === -1 ? undefined : index + 1;
}
