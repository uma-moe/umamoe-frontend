import {
  rankTextIcon,
  scenarioLogo,
  skillIcon,
  statIcon,
  statusRankIcon,
  supportCardFull,
  supportCardHalf,
  supportRarityIcon,
  umaPortrait,
  type StatIcon,
  type SupportRarity
} from '@/lib/game-assets/art-links';
import type { CharacterData } from '@/lib/game-data/characters';
import type { G1RaceBannerEntry } from '@/lib/game-data/racing/races';
import {
  resolveEncodedSkill,
  skillPointTotal,
  skillRarity,
  sortEncodedSkills,
  type SkillData
} from '@/lib/game-data/skills/skills';
import type { SupportCardData } from '@/lib/game-data/support-cards/support-cards';
import { supportTypeName } from '@/lib/game-data/support-cards/support-card-details';
import { aptitudeGrade, scenarioName, totalStats } from '@/lib/profile/profile-display';
import {
  encodedSkills,
  resolveVeteranFactors,
  veteranCreationTime,
  type FactorTone,
  type ResolvedVeteranFactor
} from '@/lib/profile/veterans/profile-veterans';
import {
  getRankInfoFromLabel,
  getRankInfoFromScore,
  getStatRankInfo,
  type RankInfo
} from '@/lib/rank';
import { veteranSupportCards } from '@/lib/veterans/records/veteran-profile';
import type { ProfileVeteran, SuccessionChara } from '@/pages/profile/profile-repository';

export interface UmaScreenshotOptions {
  compact: boolean;
  showSkills: boolean;
  showSkillPoints: boolean;
  showSupportCards: boolean;
  showSparks: boolean;
  showLooped: boolean;
  showBonusAffinity: boolean;
  showSharedRaces: boolean;
  noteOverride?: string;
}

export const DEFAULT_UMA_SCREENSHOT_OPTIONS: UmaScreenshotOptions = {
  compact: false,
  showSkills: true,
  showSkillPoints: true,
  showSupportCards: true,
  showSparks: true,
  showLooped: false,
  showBonusAffinity: true,
  showSharedRaces: true
};

export interface ScreenshotStatItem {
  key: 'speed' | 'stamina' | 'power' | 'guts' | 'wiz';
  label: string;
  value: number;
  statIconUrl: string;
  rankInfo: RankInfo;
  rankIconUrl: string;
}

export interface ScreenshotAptitudeItem {
  label: string;
  grade: string;
  gradeIconUrl: string;
}

export interface ScreenshotSupportCardItem {
  supportCardId: number;
  name: string;
  artUrl: string;
  fallbackArtUrl: string;
  rarity: SupportRarity;
  rarityIconUrl: string;
  typeName: string;
  typeIconUrl: string;
  limitBreak: number;
  level: number;
}

export interface ScreenshotSkillItem {
  id: number;
  name: string;
  level: number;
  showLevel: boolean;
  iconUrl?: string;
  rarity: 'normal' | 'gold' | 'evolved' | 'special' | 'unique-inherited' | 'unique-main';
}

export interface ScreenshotSparkItem {
  id: number;
  name: string;
  stars: number;
  tone: FactorTone;
  looped: boolean;
}

export interface ScreenshotSparkNode {
  role: 'main' | 'p1' | 'p2' | 'gp';
  cardId: number | null;
  name: string;
  portraitUrl?: string;
  blue: ScreenshotSparkItem | null;
  pink: ScreenshotSparkItem | null;
  green: ScreenshotSparkItem | null;
  whites: ScreenshotSparkItem[];
}

export interface ScreenshotAffinitySummary {
  mainPortraitUrl?: string;
  p1PortraitUrl?: string;
  p2PortraitUrl?: string;
  p1Bonus: number;
  p2Bonus: number;
  selfMaxBonus: number;
  totalMin: number;
  totalMax: number;
}

export interface ScreenshotSharedRaceItem {
  groupId: number;
  name: string;
  shortName: string;
  bannerUrl: string;
  stars: 1 | 2 | 3;
  order: number;
}

export interface UmaScreenshotModel {
  cardId: number;
  trainedCharaId: number | null;
  name: string;
  subtitle: string;
  portraitUrl: string;
  rankScore: number;
  rankInfo: RankInfo;
  rankIconUrl: string;
  rarity: number;
  scenarioId: number | null;
  scenarioLabel: string;
  scenarioLogoUrl?: string;
  noteLine: string;
  totalStatsValue: number;
  stats: ScreenshotStatItem[];
  aptitudes: {
    track: ScreenshotAptitudeItem[];
    distance: ScreenshotAptitudeItem[];
    style: ScreenshotAptitudeItem[];
  };
  supportCards: ScreenshotSupportCardItem[];
  skills: ScreenshotSkillItem[];
  effectiveSkillPoints: number | null;
  sparks: {
    main: ScreenshotSparkNode;
    parents: ScreenshotSparkNode[];
    grandparents: ScreenshotSparkNode[];
  };
  affinity: ScreenshotAffinitySummary | null;
  sharedRaces: ScreenshotSharedRaceItem[];
}

export interface UmaScreenshotLookup {
  characters: ReadonlyMap<number, CharacterData>;
  skills: ReadonlyMap<number, SkillData>;
  supportCards: ReadonlyMap<number, SupportCardData>;
  g1GroupBySaddle?: ReadonlyMap<number, number>;
  g1BannerByGroup?: ReadonlyMap<number, G1RaceBannerEntry>;
  trainerName?: string;
}

function supportRarityFromNumber(rarity: number | undefined): SupportRarity {
  if (rarity === 3) return 'SSR';
  if (rarity === 2) return 'SR';
  return 'R';
}

function maxSupportLevel(rarity: SupportRarity, limitBreak: number): number {
  const clamped = Math.max(0, Math.min(4, Math.trunc(limitBreak)));
  const base = rarity === 'SSR' ? 30 : rarity === 'SR' ? 25 : 20;
  return base + clamped * 5;
}

function cleanSubtitle(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw
    .trim()
    .replace(/^\[|\]$/g, '')
    .trim();
  return trimmed ? `[${trimmed}]` : '';
}

function sparkNodeFromFactors(
  role: ScreenshotSparkNode['role'],
  cardId: number | null,
  factors: ResolvedVeteranFactor[],
  characters: ReadonlyMap<number, CharacterData>,
  sharedWhiteIds: ReadonlySet<number>
): ScreenshotSparkNode {
  const charData = cardId ? characters.get(cardId) : undefined;
  let blue: ScreenshotSparkItem | null = null;
  let pink: ScreenshotSparkItem | null = null;
  let green: ScreenshotSparkItem | null = null;
  const whites: ScreenshotSparkItem[] = [];

  for (const factor of factors) {
    const item: ScreenshotSparkItem = {
      id: factor.id,
      name: factor.name,
      stars: Math.max(1, Math.min(3, factor.level || 1)),
      tone: factor.tone,
      looped: factor.tone === 'white' && sharedWhiteIds.has(factor.id)
    };
    if (factor.tone === 'blue' && !blue) blue = item;
    else if (factor.tone === 'pink' && !pink) pink = item;
    else if (factor.tone === 'green' && !green) green = item;
    else if (factor.tone === 'white') whites.push(item);
  }

  return {
    role,
    cardId,
    name: charData?.name ?? (cardId ? `Uma #${cardId}` : 'Unknown'),
    portraitUrl: cardId ? umaPortrait(cardId) : undefined,
    blue,
    pink,
    green,
    whites
  };
}

function g1GroupSet(
  saddleIds: readonly number[] | null | undefined,
  groupBySaddle: ReadonlyMap<number, number>
): Set<number> {
  const out = new Set<number>();
  if (!saddleIds) return out;
  for (const id of saddleIds) {
    const groupId = groupBySaddle.get(Number(id));
    if (groupId !== undefined) out.add(groupId);
  }
  return out;
}

function overlapCount(left: ReadonlySet<number>, right: ReadonlySet<number>): number {
  let count = 0;
  for (const value of left) {
    if (right.has(value)) count += 1;
  }
  return count;
}

function readExtraSupportExp(veteran: ProfileVeteran, cardId: number): number | null {
  const rawList = (veteran as unknown as Record<string, unknown>).support_card_list;
  if (!Array.isArray(rawList)) return null;
  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    if (Number(rec.support_card_id) !== cardId) continue;
    if (typeof rec.level === 'number' && Number.isFinite(rec.level) && rec.level > 0) {
      return Math.trunc(rec.level);
    }
  }
  return null;
}

function readMemo(veteran: ProfileVeteran): string {
  const rawMemo = (veteran as unknown as Record<string, unknown>).memo;
  return typeof rawMemo === 'string' ? rawMemo.trim() : '';
}

export function buildUmaScreenshotModel(
  veteran: ProfileVeteran,
  lookup: UmaScreenshotLookup,
  options: Partial<UmaScreenshotOptions> = {}
): UmaScreenshotModel {
  const cardId = veteran.card_id ?? 0;
  const charData = cardId ? lookup.characters.get(cardId) : undefined;
  const name = charData?.name ?? (cardId ? `Uma #${cardId}` : 'Unknown Uma');
  const subtitle = cleanSubtitle(charData?.subtitle);
  const rankScore = veteran.rank_score ?? 0;
  const rankInfo = getRankInfoFromScore(rankScore);
  const scenarioId = veteran.scenario_id ?? null;
  const scenarioLabelText = scenarioId ? scenarioName(scenarioId) : '';

  const statDefs: ReadonlyArray<{
    key: ScreenshotStatItem['key'];
    label: string;
    iconKey: StatIcon;
    value: number;
  }> = [
    { key: 'speed', label: 'Speed', iconKey: 'speed', value: veteran.speed ?? 0 },
    { key: 'stamina', label: 'Stamina', iconKey: 'stamina', value: veteran.stamina ?? 0 },
    { key: 'power', label: 'Power', iconKey: 'power', value: veteran.power ?? 0 },
    { key: 'guts', label: 'Guts', iconKey: 'guts', value: veteran.guts ?? 0 },
    { key: 'wiz', label: 'Wit', iconKey: 'wit', value: veteran.wiz ?? 0 }
  ];

  const stats: ScreenshotStatItem[] = statDefs.map((entry) => {
    const info = getStatRankInfo(entry.value);
    return {
      key: entry.key,
      label: entry.label,
      value: entry.value,
      statIconUrl: statIcon(entry.iconKey),
      rankInfo: info,
      rankIconUrl: statusRankIcon(info.iconIndex)
    };
  });

  const makeApt = (label: string, raw: number | null | undefined): ScreenshotAptitudeItem => {
    const letter = aptitudeGrade(raw);
    return {
      label,
      grade: letter,
      gradeIconUrl: statusRankIcon(getRankInfoFromLabel(letter).iconIndex)
    };
  };

  const aptitudes = {
    track: [
      makeApt('Turf', veteran.proper_ground_turf),
      makeApt('Dirt', veteran.proper_ground_dirt)
    ],
    distance: [
      makeApt('Sprint', veteran.proper_distance_short),
      makeApt('Mile', veteran.proper_distance_mile),
      makeApt('Medium', veteran.proper_distance_middle),
      makeApt('Long', veteran.proper_distance_long)
    ],
    style: [
      makeApt('Front', veteran.proper_running_style_nige),
      makeApt('Pace', veteran.proper_running_style_senko),
      makeApt('Late', veteran.proper_running_style_sashi),
      makeApt('End', veteran.proper_running_style_oikomi)
    ]
  };

  const rawSupports = veteranSupportCards(veteran).slice(0, 6);
  const supportCards: ScreenshotSupportCardItem[] = rawSupports.map((entry) => {
    const cardData = lookup.supportCards.get(entry.support_card_id);
    const rarity = supportRarityFromNumber(cardData?.rarity);
    const lb = entry.limit_break_count ?? 4;
    const typeName = cardData ? supportTypeName(cardData.type) : 'Speed';
    const explicitLevel = readExtraSupportExp(veteran, entry.support_card_id);
    return {
      supportCardId: entry.support_card_id,
      name: cardData?.name ?? `Support ${entry.support_card_id}`,
      artUrl: supportCardFull(entry.support_card_id),
      fallbackArtUrl: supportCardHalf(entry.support_card_id),
      rarity,
      rarityIconUrl: supportRarityIcon(rarity),
      typeName,
      typeIconUrl: statIcon(typeName.toLowerCase() as StatIcon),
      limitBreak: Math.max(0, Math.min(4, lb)),
      level: explicitLevel ?? maxSupportLevel(rarity, lb)
    };
  });

  const rawEncodedSkills = encodedSkills(veteran);
  const sortedSkills = sortEncodedSkills(lookup.skills, rawEncodedSkills);
  const skills: ScreenshotSkillItem[] = sortedSkills.map((encodedId) => {
    const resolved = resolveEncodedSkill(lookup.skills, encodedId);
    const rarity = skillRarity(resolved.skill, resolved.inherited);
    return {
      id: resolved.skill?.skill_id ?? encodedId,
      name: resolved.skill?.name ?? `Skill ${encodedId}`,
      level: resolved.level,
      showLevel: rarity === 'unique-main',
      iconUrl: skillIcon(resolved.skill?.icon),
      rarity
    };
  });

  const effectiveSkillPoints = rawEncodedSkills.length
    ? skillPointTotal(lookup.skills, rawEncodedSkills)
    : null;

  const successors = veteran.succession_chara_array ?? [];
  const p1Raw =
    successors.find((item) => item.position_id === 10) ??
    successors.find((item) => item.position_id === 1) ??
    null;
  const p2Raw =
    successors.find((item) => item.position_id === 20) ??
    successors.find((item) => item.position_id === 2) ??
    null;
  const gpRaw = successors.filter((item) => [11, 12, 21, 22].includes(item.position_id));

  const mainFactors = resolveVeteranFactors(veteran);
  const p1Factors = p1Raw ? resolveVeteranFactors(p1Raw) : [];
  const p2Factors = p2Raw ? resolveVeteranFactors(p2Raw) : [];

  const whiteFrequency = new Map<number, number>();
  for (const list of [mainFactors, p1Factors, p2Factors]) {
    const seen = new Set<number>();
    for (const factor of list) {
      if (factor.tone !== 'white' || seen.has(factor.id)) continue;
      seen.add(factor.id);
      whiteFrequency.set(factor.id, (whiteFrequency.get(factor.id) ?? 0) + 1);
    }
  }
  const sharedWhiteIds = new Set<number>();
  for (const [id, count] of whiteFrequency.entries()) {
    if (count >= 2) sharedWhiteIds.add(id);
  }

  const mainSparkNode = sparkNodeFromFactors(
    'main',
    cardId || null,
    mainFactors,
    lookup.characters,
    sharedWhiteIds
  );
  const parents: ScreenshotSparkNode[] = [];
  if (p1Raw) {
    parents.push(
      sparkNodeFromFactors('p1', p1Raw.card_id, p1Factors, lookup.characters, sharedWhiteIds)
    );
  }
  if (p2Raw) {
    parents.push(
      sparkNodeFromFactors('p2', p2Raw.card_id, p2Factors, lookup.characters, sharedWhiteIds)
    );
  }
  const grandparents: ScreenshotSparkNode[] = gpRaw.map((gp: SuccessionChara) =>
    sparkNodeFromFactors(
      'gp',
      gp.card_id,
      resolveVeteranFactors(gp),
      lookup.characters,
      sharedWhiteIds
    )
  );

  let affinity: ScreenshotAffinitySummary | null = null;
  const sharedRaces: ScreenshotSharedRaceItem[] = [];

  if (lookup.g1GroupBySaddle && lookup.g1GroupBySaddle.size > 0) {
    const mainGroups = g1GroupSet(veteran.win_saddle_id_array, lookup.g1GroupBySaddle);
    const p1Groups = g1GroupSet(p1Raw?.win_saddle_id_array, lookup.g1GroupBySaddle);
    const p2Groups = g1GroupSet(p2Raw?.win_saddle_id_array, lookup.g1GroupBySaddle);

    const p1Bonus = overlapCount(mainGroups, p1Groups) * 3;
    const p2Bonus = overlapCount(mainGroups, p2Groups) * 3;
    const selfMaxBonus = mainGroups.size * 3;

    if (mainGroups.size > 0 || p1Groups.size > 0 || p2Groups.size > 0) {
      affinity = {
        mainPortraitUrl: cardId ? umaPortrait(cardId) : undefined,
        p1PortraitUrl: p1Raw?.card_id ? umaPortrait(p1Raw.card_id) : undefined,
        p2PortraitUrl: p2Raw?.card_id ? umaPortrait(p2Raw.card_id) : undefined,
        p1Bonus,
        p2Bonus,
        selfMaxBonus,
        totalMin: p1Bonus + p2Bonus,
        totalMax: p1Bonus + p2Bonus + selfMaxBonus
      };
    }

    if (lookup.g1BannerByGroup && lookup.g1BannerByGroup.size > 0) {
      const allGroups = new Set<number>([...mainGroups, ...p1Groups, ...p2Groups]);
      for (const groupId of allGroups) {
        const banner = lookup.g1BannerByGroup.get(groupId);
        if (!banner) continue;
        const count =
          Number(mainGroups.has(groupId)) +
          Number(p1Groups.has(groupId)) +
          Number(p2Groups.has(groupId));
        if (count < 1) continue;
        sharedRaces.push({
          groupId,
          name: banner.name,
          shortName: banner.shortName,
          bannerUrl: banner.image,
          stars: Math.min(3, count) as 1 | 2 | 3,
          order: banner.order
        });
      }
      sharedRaces.sort(
        (left, right) =>
          right.stars - left.stars || left.order - right.order || left.groupId - right.groupId
      );
    }
  }

  const createdMs = veteranCreationTime(veteran);
  const createdStr = createdMs ? new Date(createdMs).toISOString().slice(0, 10) : '';
  const memo = readMemo(veteran);
  const noteLine =
    options.noteOverride?.trim() ||
    memo ||
    [lookup.trainerName?.trim(), createdStr].filter(Boolean).join(' · ') ||
    '-';

  return {
    cardId,
    trainedCharaId: veteran.trained_chara_id ?? null,
    name,
    subtitle,
    portraitUrl: umaPortrait(cardId),
    rankScore,
    rankInfo,
    rankIconUrl: rankTextIcon(rankInfo.iconIndex),
    rarity: veteran.rarity ?? 3,
    scenarioId,
    scenarioLabel: scenarioLabelText,
    scenarioLogoUrl: scenarioId ? scenarioLogo(scenarioId) : undefined,
    noteLine,
    totalStatsValue: totalStats(veteran),
    stats,
    aptitudes,
    supportCards,
    skills,
    effectiveSkillPoints,
    sparks: {
      main: mainSparkNode,
      parents,
      grandparents
    },
    affinity,
    sharedRaces
  };
}

export function screenshotFileName(model: Pick<UmaScreenshotModel, 'name' | 'rankScore'>): string {
  const slug =
    model.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'uma';
  return model.rankScore > 0 ? `${slug}-${model.rankScore}.png` : `${slug}.png`;
}
