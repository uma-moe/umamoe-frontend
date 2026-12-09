import { skillPointTotal, type SkillData } from '@/lib/game-data/skills/skills';
import type {
  Card,
  DetailAptitudeField,
  DetailFilter,
  DetailStatField,
  Requirement,
  Runner,
  TeamMatcher
} from './hakuraku-types';

export const SHORT_STYLE: Record<number, string> = {
  1: 'Front',
  2: 'Pace',
  3: 'Late',
  4: 'End',
  5: 'Runaway',
  6: 'Debuffer'
};

const aliases: Record<string, number> = {
  front: 1,
  'front runner': 1,
  pace: 2,
  'pace chaser': 2,
  late: 3,
  'late surger': 3,
  end: 4,
  closer: 4,
  'end closer': 4,
  runaway: 5,
  debuffer: 6,
  debuff: 6
};

export const normalize = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const assignments = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0]
];

const STAT_INDEX: Record<Exclude<DetailStatField, 'skillPoints'>, number> = {
  speed: 0,
  stamina: 1,
  power: 2,
  guts: 3,
  wit: 4
};

const APTITUDE_INDEX: Record<DetailAptitudeField, number> = {
  distance: 0,
  surface: 1,
  style: 2
};

const hasMatcherCriteria = (slot: TeamMatcher) =>
  slot.card !== undefined || slot.chara !== undefined || slot.style !== undefined;

export const hasRequirement = (slot: Requirement) =>
  hasMatcherCriteria(slot) ||
  Boolean(slot.anyOf?.some(hasMatcherCriteria)) ||
  Boolean(slot.details?.length);

type MatchableMember = Pick<
  Runner,
  'card' | 'chara' | 'style' | 'skillPoints' | 'stats' | 'aptitudes' | 'skills' | 'deck'
>;

function aptitudeGradeNumber(raw: string | undefined): number {
  if (!raw || !/^[SABCDEFG]$/i.test(raw)) return 0;
  return 'gfedcbas'.indexOf(raw.toLowerCase()) + 1;
}

function memberSkillPoints(
  member: MatchableMember,
  skillCatalog?: ReadonlyMap<number, SkillData>
): number | undefined {
  if (skillCatalog && member.skills !== undefined) {
    const computed = skillPointTotal(
      skillCatalog,
      member.skills.map(([id]) => id)
    );
    if (computed !== null) return computed;
  }

  return typeof member.skillPoints === 'number' &&
    Number.isFinite(member.skillPoints) &&
    member.skillPoints >= 0
    ? member.skillPoints
    : undefined;
}

function detailMatches(
  member: MatchableMember,
  filter: DetailFilter,
  skillCatalog?: ReadonlyMap<number, SkillData>
): boolean {
  if (filter.kind === 'number') {
    const value =
      filter.field === 'skillPoints'
        ? memberSkillPoints(member, skillCatalog)
        : member.stats?.[STAT_INDEX[filter.field]];
    if (typeof value !== 'number' || !Number.isFinite(value)) return false;
    if (filter.min !== undefined && value < filter.min) return false;
    if (filter.max !== undefined && value > filter.max) return false;
    return true;
  }

  if (filter.kind === 'aptitude') {
    const grade = aptitudeGradeNumber(member.aptitudes?.[APTITUDE_INDEX[filter.field]]);
    if (grade < 1) return false;

    if (filter.mode === 'exact') return grade === filter.grade;
    if (filter.mode === 'not') return grade !== filter.grade;
    if (filter.mode === 'atLeast') return grade >= filter.grade;
    return grade <= filter.grade;
  }

  if (filter.kind === 'skill') {
    const hasSkill = Boolean(member.skills?.some(([id]) => id === filter.id));
    return filter.exclude ? !hasSkill : hasSkill;
  }

  const hasSupport = Boolean(
    member.deck?.some(
      (card) => card.id === filter.id && (filter.lb === undefined || card.lb === filter.lb)
    )
  );
  return filter.exclude ? !hasSupport : hasSupport;
}

const matcherMatches = (member: MatchableMember, slot: TeamMatcher): boolean =>
  (slot.card === undefined || member.card === slot.card) &&
  (slot.chara === undefined || member.chara === slot.chara) &&
  (slot.style === undefined || member.style === slot.style);

const memberMatches = (
  member: MatchableMember,
  slot: Requirement,
  skillCatalog?: ReadonlyMap<number, SkillData>
): boolean => {
  const baseMatches = slot.anyOf?.length
    ? slot.anyOf.some((option) => matcherMatches(member, option))
    : matcherMatches(member, slot);

  if (!baseMatches) return false;
  if (!slot.details?.length) return true;

  return slot.details.every((filter) => detailMatches(member, filter, skillCatalog));
};

export function matchesTeam(
  members: MatchableMember[],
  slots: Requirement[],
  skillCatalog?: ReadonlyMap<number, SkillData>
): boolean {
  if (members.length !== 3) return false;
  const excluded = slots.filter((slot) => slot.exclude && hasRequirement(slot));
  if (excluded.some((slot) => members.some((member) => memberMatches(member, slot, skillCatalog))))
    return false;
  const included = slots.filter((slot) => !slot.exclude && hasRequirement(slot));
  if (included.length > 3) return false;
  const padded: Requirement[] = [
    ...included,
    ...Array.from({ length: 3 - included.length }, () => ({}))
  ];

  return assignments.some((order) =>
    padded.every((slot, index) => {
      const memberIndex = order[index];
      const member = memberIndex === undefined ? undefined : members[memberIndex];
      return member !== undefined && memberMatches(member, slot, skillCatalog);
    })
  );
}

export function parseQuery(text: string, cards: Record<number, Card>): Requirement[] {
  const tokens: string[] = [];
  let current = '',
    brackets = 0;

  for (const char of text.trim()) {
    if (char === '[') brackets++;
    if (char === ']') brackets--;
    if (brackets < 0) throw new Error('The outfit brackets do not match.');
    if (char === '/' && brackets === 0) {
      tokens.push(current.trim());
      current = '';
    } else current += char;
  }

  if (brackets) throw new Error('Close the outfit bracket before searching.');
  if (current.trim() || tokens.length) tokens.push(current.trim());
  const characters = [...new Map(Object.values(cards).map((card) => [card.chara, card])).values()];
  const parseMatcher = (original: string): TeamMatcher => {
    let token = original.trim();
    const suffix = token.match(/\(([^)]+)\)\s*$/);
    let style: number | undefined;
    if (suffix) {
      style = aliases[normalize(suffix[1] ?? '')];
      if (!style) throw new Error(`Unknown style: ${suffix[1]}.`);
      token = token.slice(0, suffix.index).trim();
    }

    const key = normalize(token);
    if (!key || key === 'any' || token === '*') return style ? { style } : {};

    if (aliases[key]) {
      if (style && style !== aliases[key])
        throw new Error('A teammate cannot match two different styles.');
      return { style: aliases[key] };
    }

    const outfits = Object.entries(cards).filter(
      ([, card]) =>
        normalize(card.name + ' ' + card.outfit) === key ||
        (card.sourceName && normalize(card.sourceName + ' ' + card.sourceOutfit) === key)
    );

    const id = Number(token.replace(/^#/, ''));
    const outfit = outfits.length === 1 ? outfits[0] : undefined;
    const cardId = cards[id] ? id : Number(outfit?.[0]);
    const card = cards[cardId];
    if (card) return { card: cardId, chara: card.chara, ...(style ? { style } : {}) };

    let matches = characters.filter(
      (card) =>
        normalize(card.name) === key || (card.sourceName && normalize(card.sourceName) === key)
    );

    if (!matches.length)
      matches = characters.filter(
        (card) =>
          normalize(card.name).includes(key) ||
          (card.sourceName && normalize(card.sourceName).includes(key))
      );
    const match = matches[0];
    if (!match || matches.length !== 1)
      throw new Error(
        matches.length
          ? `Several Umas match “${token}”. Use the full name.`
          : `No Uma or style matches “${token}”.`
      );
    return { chara: match.chara, ...(style ? { style } : {}) };
  };

  const requirements = tokens.map((original): Requirement => {
    const without = /^\s*(?:without|not)\s+/i.test(original) || /^\s*!/.test(original);
    const token = original.replace(/^\s*(?:without|not)\s+/i, '').replace(/^\s*!\s*/, '');
    const alternatives = token.split('|').map(parseMatcher);
    if (alternatives.length > 1 && alternatives.some((option) => !hasMatcherCriteria(option))) {
      throw new Error('“Any” cannot be combined with alternatives in one team slot.');
    }

    const requirement: Requirement =
      alternatives.length > 1 ? { anyOf: alternatives } : (alternatives[0] ?? {});

    if (without && !hasRequirement(requirement))
      throw new Error('A “Without” filter needs an Uma, outfit, or style.');
    return without ? { ...requirement, exclude: true } : requirement;
  });

  const included = requirements.filter((slot) => !slot.exclude);
  if (included.length > 3)
    throw new Error('Use up to three team slots. Any other filters must be “Without” clauses.');
  while (included.length < 3) included.push({});
  return [...included, ...requirements.filter((slot) => slot.exclude)];
}

export function queryText(slots: Requirement[], cards: Record<number, Card>): string {
  const matcherText = (slot: TeamMatcher): string => {
    const card = slot.card
      ? cards[slot.card]
      : Object.values(cards).find((c) => c.chara === slot.chara);

    const role = slot.style ? SHORT_STYLE[slot.style] : null;
    if (!card) return role ?? 'Any';
    return card.name + (slot.card ? ' ' + card.outfit : '') + (role ? ` (${role})` : '');
  };

  const requirementText = (slot: Requirement) =>
    slot.anyOf?.length ? slot.anyOf.map(matcherText).join(' | ') : matcherText(slot);

  const included = slots.filter((slot) => !slot.exclude).slice(0, 3);
  while (included.length < 3) included.push({});
  const excluded = slots.filter((slot) => slot.exclude && hasRequirement(slot));
  return [
    ...included.map(requirementText),
    ...excluded.map((slot) => `Without ${requirementText(slot)}`)
  ].join(' / ');
}

export function compositionQuery(
  key: string,
  pair?: { card: number; chara: number; style: number }
): Requirement[] {
  const slots: Requirement[] = key.split('-').map((style) => ({ style: Number(style) }));
  if (pair) {
    const index = slots.findIndex((slot) => slot.style === pair.style);
    if (index >= 0) slots[index] = { card: pair.card, chara: pair.chara, style: pair.style };
  }

  return slots;
}
